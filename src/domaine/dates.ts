import type { DateHeureLocale, DateISO, Instant, PrecisionDate } from './types';

const p2 = (n: number) => String(n).padStart(2, '0');

export const versDateISO = (d: Date): DateISO => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const versLocale = (d: Date): DateHeureLocale => `${versDateISO(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
/** Interprète une heure murale dans le fuseau de l'appareil. */
export const versDate = (s: DateHeureLocale | DateISO): Date => {
  const [j, h = '12:00'] = s.split('T');
  const [a, m, d] = j.split('-').map(Number);
  const [hh, mm] = h.split(':').map(Number);
  return new Date(a, m - 1, d, hh, mm);
};
export const ajouterJours = (d: DateISO, n: number): DateISO => {
  const [a, m, j] = d.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};
export const ajouterMinutes = (s: DateHeureLocale, n: number): DateHeureLocale =>
  versLocale(new Date(versDate(s).getTime() + n * 60000));
export const joursEntre = (a: DateISO, b: DateISO): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
export const jourDe = (s: DateHeureLocale): DateISO => s.slice(0, 10);
export const dateValide = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);

/** RG-VAC-05 : une date approximative est placée au milieu de la période saisie. */
export function depuisPrecision(valeur: string, precision: PrecisionDate): DateISO | null {
  if (precision === 'jour') return dateValide(valeur) ? valeur : null;
  if (precision === 'mois') return /^\d{4}-(0[1-9]|1[0-2])$/.test(valeur) ? `${valeur}-15` : null;
  return /^\d{4}$/.test(valeur) ? `${valeur}-07-01` : null;
}
/** Bornes réelles de la période couverte par une date et sa précision. */
export function periode(date: DateISO, precision: PrecisionDate): [DateISO, DateISO] {
  if (precision === 'jour') return [date, date];
  if (precision === 'annee') return [`${date.slice(0, 4)}-01-01`, `${date.slice(0, 4)}-12-31`];
  const [a, m] = date.split('-').map(Number);
  return [`${date.slice(0, 7)}-01`, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)];
}
export const maintenantISO = (): Instant => new Date().toISOString();
