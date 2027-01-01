import { expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { ECHEANCES, PATHOLOGIES, PAYS, VACCINS } from '../src/domaine/referentiels';
import { CHAMPS } from '../src/domaine/urgence';
import { clesLitterales } from './cles';

it('chaque texte affiché a sa traduction anglaise', () => {
  const dynamiques = [...PAYS.map(([, n]) => n), ...PATHOLOGIES, ...CHAMPS.map(([, l]) => l), ...VACCINS.flatMap((v) => [v.nom, v.maladies]), ...ECHEANCES.map((e) => e.ageLibelle)];
  expect([...clesLitterales(), ...dynamiques].filter((k) => !(k in en))).toEqual([]);
});
it('les variables sont les mêmes dans les deux langues', () => {
  const v = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
  expect(Object.entries(en).filter(([f, a]) => v(f) !== v(a))).toEqual([]);
});
