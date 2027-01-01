// Plan de notifications calculé d'avance puis confié au système (fonctionne hors ligne et application fermée).
import type { Compte, Profil } from './types';
import { ajouterJours, ajouterMinutes, versDateISO, versDate, versLocale } from './dates';
import { profilsActifs } from './profils';
import { ECHEANCES, nomVaccin } from './referentiels';
import { RELANCE_MIN, horsSilence, nouvellePrise, prisesPrevues } from './traitements';
import type { Traducteur } from '../i18n';

export interface Rappel {
  id: string; groupe: string; a: number; titre: string; texte: string;
  /** complet : Pris / Plus tard / Sauté ; sansReport : Pris / Sauté ; aucune : simple information. */
  actions: 'complet' | 'sansReport' | 'aucune';
  /** Écran ouvert au toucher. */
  cible: { page: string; profilId?: string };
}
export const HEURE_VACCINS = '09:00';
const HORIZON_JOURS = 60;

function rappelsPrises(p: Profil, c: Compte, maintenant: Date, t: Traducteur, jusqua: string): Rappel[] {
  const r: Rappel[] = [], ici = versLocale(maintenant);
  const cible = { page: 'treatments', profilId: p.id };
  for (const tr of p.traitements) {
    if (tr.statut !== 'Actif') continue;
    const texte = `${p.prenom} · ${[tr.libelle, tr.dosage].filter(Boolean).join(' · ')}`;
    const existantes = p.prises.filter((x) => x.traitementId === tr.id && (x.statut === 'Planifiée' || x.statut === 'Reportée'));
    const futures = prisesPrevues(tr, tr.genereJusqua, jusqua).map((q) => nouvellePrise(tr, q, c.silence));
    for (const x of [...existantes, ...futures]) {
      if (x.statut === 'Reportée') {
        r.push({ id: `${x.id}#2`, groupe: x.id, a: versDate(x.reporteeA!).getTime(), titre: t('Votre rappel reporté'), texte, actions: 'sansReport', cible });
        continue;
      }
      r.push({ id: `${x.id}#1`, groupe: x.id, a: versDate(x.notifiee).getTime(), titre: t('C’est l’heure de la prise de {h}', { h: x.prevue.slice(11) }), texte, actions: 'complet', cible });
      r.push({ id: `${x.id}#2`, groupe: x.id, a: versDate(ajouterMinutes(x.notifiee, RELANCE_MIN)).getTime(), titre: t('Petit rappel : prise de {h}', { h: x.prevue.slice(11) }), texte, actions: 'sansReport', cible });
    }
  }
  return r.filter((x) => x.a > versDate(ici).getTime());
}

/** RG-VAC-04 (J-7, J0, J+7) et RG-VAC-06 (une seule notification par jour pour le foyer). */
function rappelsVaccins(c: Compte, maintenant: Date, t: Traducteur): Rappel[] {
  const jours = new Map<string, { p: Profil; quand: 'bientot' | 'jour' | 'relance'; vaccin: string }[]>();
  const aujourdhui = versDateISO(maintenant);
  for (const p of profilsActifs(c))
    for (const e of ECHEANCES) {
      if (e.pays !== p.pays || p.doses.some((d) => d.vaccin === e.vaccin && d.numero === e.dose)) continue;
      const cible = ajouterJours(p.dateNaissance, e.ageJours);
      for (const [n, quand] of [[-7, 'bientot'], [0, 'jour'], [7, 'relance']] as const) {
        const j = ajouterJours(cible, n);
        if (j < aujourdhui) continue;
        if (!jours.has(j)) jours.set(j, []);
        jours.get(j)!.push({ p, quand, vaccin: `${nomVaccin(e.vaccin)} (${t('dose {n}', { n: e.dose })})` });
      }
    }
  const r: Rappel[] = [];
  for (const [j, l] of jours) {
    const a = versDate(horsSilence(`${j}T${HEURE_VACCINS}`, c.silence)).getTime();
    if (a <= maintenant.getTime()) continue;
    const profils = [...new Set(l.map((x) => x.p))];
    const seul = profils.length === 1;
    const quand = l.every((x) => x.quand === l[0].quand) ? l[0].quand : 'mixte';
    const titre = quand === 'bientot' ? t('Vaccination dans 7 jours') : quand === 'jour' ? t('Vaccination prévue aujourd’hui')
      : quand === 'relance' ? t('Vaccination à enregistrer') : t('Rappels de vaccination');
    const texte = seul ? `${profils[0].prenom} : ${[...new Set(l.map((x) => x.vaccin))].join(', ')}`
      : t('Échéances pour {noms}', { noms: profils.map((p) => p.prenom).join(', ') });
    r.push({ id: `vac#${j}`, groupe: `vac#${j}`, a, titre, texte, actions: 'aucune',
      cible: seul ? { page: 'vaccines', profilId: profils[0].id } : { page: 'notifications' } });
  }
  return r;
}

/** Plan complet, trié, limité à ce que le système accepte. Le dernier rappel invite à rouvrir l'application si le plan est tronqué. */
export function planifier(c: Compte, maintenant: Date, t: Traducteur, max = 400): Rappel[] {
  if (!c.rappelsActifs) return [];
  const jusqua = `${ajouterJours(versDateISO(maintenant), HORIZON_JOURS)}T23:59`;
  const prises = profilsActifs(c).flatMap((p) => rappelsPrises(p, c, maintenant, t, jusqua)).sort((a, b) => a.a - b.a);
  const vaccins = rappelsVaccins(c, maintenant, t).sort((a, b) => a.a - b.a).slice(0, 12);
  let place = max - vaccins.length;
  const continu = prises.length > place - 1 || profilsActifs(c).some((p) => p.traitements.some((x) => x.statut === 'Actif' && !x.dureeJours));
  if (continu) place -= 1;
  let retenues = prises.slice(0, place);
  // Ne jamais garder une prise sans sa relance.
  if (retenues.length < prises.length) retenues = retenues.filter((x) => !x.id.endsWith('#1') || retenues.some((y) => y.id === x.groupe + '#2'));
  const fin: Rappel[] = continu && retenues.length ? [{
    id: 'prolonger', groupe: 'prolonger', a: retenues[retenues.length - 1].a + 3600000, titre: t('Prolongez vos rappels'),
    texte: t('Ouvrez votre carnet pour continuer à recevoir les rappels de prises.'), actions: 'aucune', cible: { page: 'home' },
  }] : [];
  return [...retenues, ...vaccins, ...fin].sort((a, b) => a.a - b.a);
}
