import type { Langue } from '../domaine/types';
import { en } from './en';

export type Variables = Record<string, string | number>;
export type Traducteur = (fr: string, v?: Variables) => string;

let courante: Langue = 'fr';
export const langue = (): Langue => courante;
export const locale = (): string => (courante === 'en' ? 'en-GB' : 'fr-FR');
export function changerLangue(l: Langue): void { courante = l; document.documentElement.lang = l; }
/** US-02 : langue du système si fr ou en, sinon français. */
export const langueSysteme = (): Langue => ((navigator.language || 'fr').toLowerCase().startsWith('en') ? 'en' : 'fr');

/** Le texte français sert de clé ; tests/i18n.test.ts vérifie que chaque clé a sa traduction. */
export const t: Traducteur = (fr, v) => {
  const s = courante === 'en' ? en[fr] ?? fr : fr;
  return v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s;
};
