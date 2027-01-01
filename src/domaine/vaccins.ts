import type { DateISO, Dose, PrecisionDate, Profil } from './types';
import { ajouterJours, periode } from './dates';
import { ageJours } from './profils';
import { ECHEANCES, type Echeance } from './referentiels';

export type StatutVaccin = 'Reçu' | 'À venir' | 'En retard' | 'Plus tard';
export interface EcheanceSuivie extends Echeance { recue?: Dose; statut: StatutVaccin; date: DateISO }

/** RG-VAC-04 : à venir dans la fenêtre âge cible ± tolérance, en retard au-delà. */
export function suivre(p: Profil, aujourdhui: DateISO): EcheanceSuivie[] {
  const j = ageJours(p, aujourdhui);
  return ECHEANCES.filter((e) => e.pays === p.pays).map((e) => {
    const recue = p.doses.find((d) => d.vaccin === e.vaccin && d.numero === e.dose);
    const statut: StatutVaccin = recue ? 'Reçu'
      : j > e.ageJours + e.tolerance ? 'En retard'
        : j >= e.ageJours - e.tolerance ? 'À venir' : 'Plus tard';
    return { ...e, recue, statut, date: ajouterJours(p.dateNaissance, e.ageJours) };
  });
}
/** Doses reçues qui n'appartiennent pas au calendrier du pays (US-16). */
export const horsCalendrier = (p: Profil): Dose[] =>
  p.doses.filter((d) => !ECHEANCES.some((e) => e.pays === p.pays && e.vaccin === d.vaccin && e.dose === d.numero));

/** US-17 : première dose attendue (à venir, sinon en retard), la plus proche de l'âge actuel. */
export function doseAttendue(p: Profil, aujourdhui: DateISO): EcheanceSuivie | undefined {
  const s = suivre(p, aujourdhui);
  return s.find((e) => e.statut === 'À venir') ?? s.find((e) => e.statut === 'En retard') ?? s.find((e) => e.statut === 'Plus tard');
}

/** RG-VAC-02 : deux doses « Autre » ne sont en double que si leur libellé est le même. */
export const memeDose = (a: Pick<Dose, 'vaccin' | 'numero' | 'libelle'>, b: Pick<Dose, 'vaccin' | 'numero' | 'libelle'>): boolean =>
  a.vaccin === b.vaccin && a.numero === b.numero &&
  (a.vaccin !== 'Autre' || (a.libelle ?? '').trim().toLowerCase() === (b.libelle ?? '').trim().toLowerCase());
export const doublon = (p: Profil, d: Pick<Dose, 'vaccin' | 'numero' | 'libelle'>, saufId?: string): Dose | undefined =>
  p.doses.find((x) => x.id !== saufId && memeDose(x, d));

/** RG-VAC-03, tolérant pour les dates approximatives : la période doit croiser [naissance, aujourd'hui]. */
export function dateDoseValide(date: DateISO, precision: PrecisionDate, naissance: DateISO, aujourdhui: DateISO): boolean {
  const [debut, fin] = periode(date, precision);
  return fin >= naissance && debut <= aujourdhui;
}
