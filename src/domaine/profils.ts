import type { Compte, DateISO, Lien, Profil, Sexe } from './types';
import { ajouterJours, dateValide, joursEntre, maintenantISO } from './dates';

export const MAX_PROFILS = 10;
export const uuid = (): string => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))]
  .map((o, i) => (i === 6 ? (o & 15) | 64 : i === 8 ? (o & 63) | 128 : o).toString(16).padStart(2, '0')).join('')
  .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

/** RG-PRF-03 */
export const naissanceMin = (aujourdhui: DateISO): DateISO => `${Number(aujourdhui.slice(0, 4)) - 120}${aujourdhui.slice(4)}`.replace('-02-29', '-02-28');
export const naissanceValide = (d: DateISO, aujourdhui: DateISO): boolean =>
  dateValide(d) && d <= aujourdhui && d >= naissanceMin(aujourdhui);

export const ageJours = (p: Pick<Profil, 'dateNaissance'>, aujourdhui: DateISO): number => joursEntre(p.dateNaissance, aujourdhui);
/** Âge en mois sous deux ans, en années au-delà. */
export function age(p: Pick<Profil, 'dateNaissance'>, aujourdhui: DateISO): { n: number; unite: 'mois' | 'ans' } {
  const [a, m, j] = p.dateNaissance.split('-').map(Number);
  const [A, M, J] = aujourdhui.split('-').map(Number);
  const mois = Math.max(0, (A - a) * 12 + (M - m) - (J < j ? 1 : 0));
  return mois < 24 ? { n: mois, unite: 'mois' } : { n: Math.floor(mois / 12), unite: 'ans' };
}
export const nomComplet = (p: Pick<Profil, 'prenom' | 'nom'>): string => `${p.prenom} ${p.nom}`.trim();
export const initiales = (p: Pick<Profil, 'prenom' | 'nom'>): string => ((p.prenom[0] ?? '') + (p.nom[0] ?? '')).toUpperCase();
export const teinte = (lien: Lien): 'adult' | 'child' | 'child2' => (lien === 'Mon fils' ? 'child' : lien === 'Ma fille' ? 'child2' : 'adult');

export const profilsActifs = (c: Pick<Compte, 'profils'>): Profil[] => c.profils.filter((p) => !p.estArchive);
/** RG-PRF-02 */
export const peutAjouter = (c: Pick<Compte, 'profils'>): boolean => profilsActifs(c).length < MAX_PROFILS;

export function creerProfil(v: {
  prenom: string; nom: string; lien: Lien; dateNaissance: DateISO; sexe: Sexe; pays: string; photo?: string; titulaire?: boolean;
}): Profil {
  const le = maintenantISO();
  return {
    id: uuid(), prenom: v.prenom.trim(), nom: v.nom.trim(), lien: v.titulaire ? 'Moi' : v.lien, dateNaissance: v.dateNaissance,
    sexe: v.sexe, photo: v.photo, pinPropre: false, estTitulaire: !!v.titulaire, estArchive: false, pays: v.pays,
    dateCreation: le, dateMaj: le, groupe: '', notes: '', allergies: [], pathologies: [], antecedents: [], contacts: [],
    doses: [], documents: [], traitements: [], prises: [],
    urgence: { active: false, champs: [], directives: '', langues: '' }, acces: [],
  };
}
/** RG-PRF-01 et RG-PRF-06 */
export function archiver(p: Profil): void {
  if (p.estTitulaire) throw new Error('Le profil titulaire ne peut pas être archivé.');
  p.estArchive = true;
}

export type Controle = 'ok' | 'avertir' | 'bloquer';
/** RG-PRF-08 : blocage hors plage absolue, avertissement hors plage plausible pour l'âge. */
export function controleMesure(type: 'taille' | 'poids', v: number, jours: number): Controle {
  const [min, max] = type === 'taille' ? [20, 250] : [0.4, 350];
  if (!(v >= min && v <= max)) return 'bloquer';
  const adulte = jours >= 18 * 365;
  const [pMin, pMax] = type === 'taille' ? (adulte ? [120, 220] : [40, 200]) : adulte ? [30, 200] : [2, 120];
  return v < pMin || v > pMax ? 'avertir' : 'ok';
}
/** RG-PRF-09 : avertissement non bloquant. */
export const telephonePlausible = (t: string): boolean => {
  const n = t.replace(/\D/g, '').length;
  return n >= 8 && n <= 15;
};
/** RG-SEC-01 */
export const pinValide = (pin: string): boolean => /^\d{4,6}$/.test(pin);

/** RG-SAU-03 : plus de 30 jours sans sauvegarde, données modifiées, au plus un rappel par semaine. */
export function rappelSauvegarde(c: Compte, maintenant: Date): boolean {
  const derniere = derniereSauvegarde(c);
  const reference = derniere?.le ?? c.dateCreation;
  const jours = (d: string) => (maintenant.getTime() - Date.parse(d)) / 86400000;
  const vu = c.bandeaux.sauvegarde;
  return jours(reference) > 30 && c.modifieLe > reference && (!vu || jours(vu) >= 7);
}
export const derniereSauvegarde = (c: Compte) => [...c.sauvegardes].reverse().find((s) => s.statut === 'Réussie');
/** Temporisations progressives (RG-SEC-03 et RG-SAU-05), en secondes. */
export function temporisation(echecs: number, seuil: number): number {
  if (echecs < seuil) return 0;
  return [30, 60, 300, 900][Math.min(echecs - seuil, 3)];
}
export const ilYA = (jours: number, d: DateISO): DateISO => ajouterJours(d, -jours);
