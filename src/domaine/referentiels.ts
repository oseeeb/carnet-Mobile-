// Référentiels embarqués en lecture seule (E-08 à E-11).
import donnees from '../donnees/referentiels.json';

export interface Vaccin { code: string; nom: string; maladies: string }
export interface Echeance { pays: string; vaccin: string; dose: number; ageJours: number; ageLibelle: string; tolerance: number; statut: string }
export interface Medicament { code: string; dci: string; classe: string; noms: string[]; formes: string[]; dosages: string[] }

export const VERSION_REFERENTIEL: string = donnees.version;
export const VACCINS: Vaccin[] = donnees.vaccins;
export const ECHEANCES: Echeance[] = donnees.echeances.filter((e) => e.statut === 'actif');
export const MEDICAMENTS: Medicament[] = donnees.medicaments;

/** Les 8 pays du périmètre. Seuls ceux présents dans le référentiel ont un calendrier. */
export const PAYS: [string, string][] = [
  ['CM', 'Cameroun'], ['CD', 'RD Congo'], ['CG', 'Congo'], ['GA', 'Gabon'], ['CF', 'Centrafrique'],
  ['TD', 'Tchad'], ['GQ', 'Guinée équatoriale'], ['ST', 'Sao Tomé-et-Principe'], ['OTHER', 'Autre'],
];
export const calendrierDisponible = (pays: string): boolean => ECHEANCES.some((e) => e.pays === pays);

export const PATHOLOGIES = ['Diabète', 'Hypertension artérielle', 'Drépanocytose', 'Asthme', 'Épilepsie', 'VIH',
  'Tuberculose', 'Hépatite B', 'Insuffisance rénale', 'Insuffisance cardiaque', 'Goutte', 'Ulcère gastrique'];
export const PATHOLOGIES_CRITIQUES = new Set(['Diabète', 'Drépanocytose', 'Asthme', 'Épilepsie', 'Insuffisance cardiaque', 'Insuffisance rénale']);

export const normaliser = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const INDEX = MEDICAMENTS.map((m) => ({ m, cle: normaliser([m.dci, ...m.noms].join(' ')) }));
/** US-28 : auto-complétion à partir de 3 caractères, sur la DCI et les noms commerciaux. */
export function chercherMedicaments(saisie: string, max = 8): Medicament[] {
  const q = normaliser(saisie);
  if (q.length < 3) return [];
  return INDEX.filter((x) => x.cle.includes(q))
    .sort((a, b) => Number(!a.cle.startsWith(q)) - Number(!b.cle.startsWith(q)))
    .slice(0, max).map((x) => x.m);
}
export const nomVaccin = (code: string, libelle?: string): string =>
  code === 'Autre' ? libelle || 'Autre vaccin' : VACCINS.find((v) => v.code === code)?.nom ?? code;
