import type { Compte, DateHeureLocale, DateISO, Prise, Profil, StatutPrise, Traitement } from './types';
import { ajouterJours, ajouterMinutes, jourDe, joursEntre, maintenantISO, versDate, versLocale } from './dates';

/** Délai avant la relance unique, puis avant le classement « non confirmée ». */
export const RELANCE_MIN = 30;
export const GRACE_MIN = 30;
export const CORRECTION_MS = 48 * 3600 * 1000;
export const REPORTS = [30, 60, 120] as const;

/** RG-TRT-03 : répartition dans la plage éveillée 07:00–22:00. */
export function horairesParDefaut(n: number): string[] {
  n = Math.max(1, Math.min(6, Math.trunc(n) || 1));
  if (n === 1) return ['08:00'];
  if (n === 2) return ['08:00', '20:00'];
  if (n === 3) return ['07:00', '13:00', '20:00'];
  return Array.from({ length: n }, (_, i) => `${String(Math.round(7 + (i * 15) / (n - 1))).padStart(2, '0')}:00`);
}

export type ErreurTraitement = 'nom' | 'prises' | 'horaires' | 'duree' | 'debut';
/** RG-TRT-01, 02 et 04. */
export function validerTraitement(t: { libelle: string; medicamentCode?: string; horaires: string[]; dureeJours?: number; dateDebut: DateISO }): ErreurTraitement | null {
  if (!t.medicamentCode && !t.libelle.trim()) return 'nom';
  if (t.horaires.length < 1 || t.horaires.length > 6) return 'prises';
  if (t.horaires.some((h) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) || new Set(t.horaires).size !== t.horaires.length) return 'horaires';
  if (t.dureeJours !== undefined && !(Number.isInteger(t.dureeJours) && t.dureeJours >= 1 && t.dureeJours <= 365)) return 'duree';
  if (!t.dateDebut) return 'debut';
  return null;
}

/** RG-TRT-08 : une notification tombant dans la plage de silence part à sa sortie. */
export function horsSilence(quand: DateHeureLocale, silence: { de: string; a: string }): DateHeureLocale {
  const { de, a } = silence;
  if (!de || !a || de === a) return quand;
  const h = quand.slice(11), j = jourDe(quand);
  if (de < a) return h >= de && h < a ? `${j}T${a}` : quand;
  if (h >= de) return `${ajouterJours(j, 1)}T${a}`;
  return h < a ? `${j}T${a}` : quand;
}

export const dernierJour = (t: Traitement): DateISO | null => (t.dureeJours ? ajouterJours(t.dateDebut, t.dureeJours - 1) : null);
export const joursRestants = (t: Traitement, aujourdhui: DateISO): number | null => {
  const f = dernierJour(t);
  return f ? Math.max(0, joursEntre(aujourdhui > t.dateDebut ? aujourdhui : t.dateDebut, f) + 1) : null;
};
export const progression = (t: Traitement, aujourdhui: DateISO): number => {
  if (!t.dureeJours) return 0;
  return Math.round(Math.min(1, Math.max(0, joursEntre(t.dateDebut, aujourdhui) / t.dureeJours)) * 100);
};

/** Prises théoriques dans ]apres, jusqua], dans les bornes du traitement. */
export function prisesPrevues(t: Traitement, apres: DateHeureLocale, jusqua: DateHeureLocale): DateHeureLocale[] {
  const fin = dernierJour(t), r: DateHeureLocale[] = [];
  let j = jourDe(apres) > t.dateDebut ? jourDe(apres) : t.dateDebut;
  const dernier = fin && fin < jourDe(jusqua) ? fin : jourDe(jusqua);
  for (; j <= dernier; j = ajouterJours(j, 1))
    for (const h of [...t.horaires].sort()) {
      const q = `${j}T${h}`;
      if (q > apres && q <= jusqua) r.push(q);
    }
  return r;
}
export const nouvellePrise = (t: Traitement, prevue: DateHeureLocale, silence: Compte['silence']): Prise =>
  ({ id: `${t.id}_${prevue}`, traitementId: t.id, prevue, notifiee: horsSilence(prevue, silence), statut: 'Planifiée' });

/** Instant au-delà duquel une prise sans réponse devient « non confirmée ». */
export const expiration = (p: Prise): DateHeureLocale =>
  p.statut === 'Reportée' && p.reporteeA ? ajouterMinutes(p.reporteeA, GRACE_MIN) : ajouterMinutes(p.notifiee, RELANCE_MIN + GRACE_MIN);

/** Génère au fil de l'eau les prises jusqu'à la fin du jour courant. */
export function generer(profil: Profil, silence: Compte['silence'], maintenant: Date): boolean {
  const ici = versLocale(maintenant), finJour = `${jourDe(ici)}T23:59`;
  let change = false;
  const connues = new Set(profil.prises.map((p) => p.id));
  for (const t of profil.traitements) {
    if (t.statut !== 'Actif') continue;
    if (t.genereJusqua < finJour) {
      for (const q of prisesPrevues(t, t.genereJusqua, finJour)) {
        const p = nouvellePrise(t, q, silence);
        if (!connues.has(p.id)) { profil.prises.push(p); connues.add(p.id); }
      }
      t.genereJusqua = finJour; change = true;
    }
  }
  return change;
}
/** Expiration des prises sans réponse (RG-TRT-06) et clôture automatique (RG-TRT-05). */
export function expirer(profil: Profil, maintenant: Date): boolean {
  const ici = versLocale(maintenant);
  let change = false;
  for (const t of profil.traitements) {
    if (t.statut !== 'Actif') continue;
    const fin = dernierJour(t);
    if (fin && jourDe(ici) > fin) { t.statut = 'Terminé'; change = true; }
  }
  for (const p of profil.prises)
    if ((p.statut === 'Planifiée' || p.statut === 'Reportée') && expiration(p) < ici) { p.statut = 'NonConfirmée'; change = true; }
  return change;
}
/** À appeler après avoir appliqué les réponses données depuis les notifications. */
export function synchroniser(profil: Profil, silence: Compte['silence'], maintenant: Date): boolean {
  const g = generer(profil, silence, maintenant);
  return expirer(profil, maintenant) || g;
}

const TRANSITIONS: Record<StatutPrise, StatutPrise[]> = {
  Planifiée: ['Prise', 'Sautée', 'Reportée', 'NonConfirmée'], Reportée: ['Prise', 'Sautée', 'NonConfirmée'],
  Prise: [], Sautée: [], NonConfirmée: [],
};
export const corrigeable = (p: Prise, maintenant: Date): boolean => maintenant.getTime() - versDate(p.prevue).getTime() <= CORRECTION_MS;

/** RG-TRT-06 : transition normale, sinon correction tracée dans les 48 h. */
export function changerStatut(p: Prise, vers: StatutPrise, maintenant: Date, le: string = maintenantISO()): boolean {
  if (p.statut === vers) return false;
  if (TRANSITIONS[p.statut].includes(vers)) {
    p.statut = vers;
    if (vers === 'Prise' || vers === 'Sautée') p.confirmeeLe = le;
    return true;
  }
  if (!corrigeable(p, maintenant) || vers === 'Planifiée' || vers === 'Reportée') return false;
  (p.corrections ??= []).push({ de: p.statut, vers, le });
  p.statut = vers;
  return true;
}

/** RG-TRT-07 : un seul report, avant la relance, pour ne jamais dépasser deux notifications. */
export const reportPossible = (p: Prise, maintenant: Date): boolean =>
  p.statut === 'Planifiée' && !p.reporteeA && versLocale(maintenant) < ajouterMinutes(p.notifiee, RELANCE_MIN);
export function reporter(p: Prise, minutes: number, maintenant: Date, depuis: Date = maintenant): boolean {
  if (p.reporteeA || p.statut === 'Prise' || p.statut === 'Sautée' || minutes < 30 || minutes > 120) return false;
  const base = versLocale(depuis) > p.prevue ? versLocale(depuis) : p.prevue;
  p.reporteeA = ajouterMinutes(base, minutes);
  p.statut = 'Reportée';
  if (expiration(p) < versLocale(maintenant)) p.statut = 'NonConfirmée';
  return true;
}

const retirerFutures = (profil: Profil, t: Traitement, maintenant: Date) => {
  const ici = versLocale(maintenant);
  profil.prises = profil.prises.filter((p) => p.traitementId !== t.id || p.prevue <= ici || p.statut !== 'Planifiée');
};
/** RG-TRT-09 */
export function arreter(profil: Profil, t: Traitement, motif: string, maintenant: Date): void {
  retirerFutures(profil, t, maintenant);
  t.statut = 'Arrêté'; t.motifArret = motif; t.arreteLe = maintenant.toISOString();
}
/** US-30 : les nouveaux horaires ne concernent que les prises futures. */
export function changerHoraires(profil: Profil, t: Traitement, horaires: string[], silence: Compte['silence'], maintenant: Date): void {
  synchroniser(profil, silence, maintenant);
  retirerFutures(profil, t, maintenant);
  t.horaires = [...horaires].sort();
  t.genereJusqua = versLocale(maintenant);
  synchroniser(profil, silence, maintenant);
}
/** US-36 : prises du jour restées sans réponse, à confirmer en une fois au retour dans l'application. */
export const aRattraper = (profil: Profil, aujourdhui: DateISO): Prise[] =>
  profil.prises.filter((p) => p.statut === 'NonConfirmée' && jourDe(p.prevue) === aujourdhui && !p.proposee);
export const prisesDuJour = (profil: Profil, jour: DateISO): Prise[] =>
  profil.prises.filter((p) => jourDe(p.prevue) === jour).sort((a, b) => a.prevue.localeCompare(b.prevue));
