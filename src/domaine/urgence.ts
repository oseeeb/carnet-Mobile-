// Fiche urgence : liste blanche de champs (RG-URG-02), jamais un parcours du dossier complet.
import type { ChampUrgence, Profil } from './types';
import { nomComplet } from './profils';

export const CHAMPS: [ChampUrgence, string][] = [
  ['blood', 'Groupe sanguin'], ['allergies', 'Allergies'], ['conditions', 'Pathologies critiques'],
  ['treatments', 'Traitements au long cours'], ['contact', 'Contact à prévenir'], ['language', 'Langues parlées'],
  ['directives', 'Directives personnelles'],
];
export const MAX_QR = 1500;

export interface VueTiers {
  id: string; nom: string; prenom: string; naissance: string; dateMaj: string; teinte: string;
  champs: { champ: ChampUrgence; valeurs: string[] }[];
  contacts: { nom: string; relation: string; telephone: string }[];
}

const valeurs = (p: Profil, c: ChampUrgence): string[] => {
  switch (c) {
    case 'blood': return p.groupe ? [p.groupe] : [];
    case 'allergies': return p.allergies.filter((a) => a.exposer)
      .sort((a, b) => Number(b.severite === 'Sévère') - Number(a.severite === 'Sévère')).map((a) => a.libelle);
    case 'conditions': return p.pathologies.filter((x) => x.exposer)
      .sort((a, b) => Number(b.critique) - Number(a.critique)).map((x) => x.libelle);
    case 'treatments': return p.traitements.filter((t) => t.statut === 'Actif' && !t.dureeJours)
      .map((t) => [t.libelle, t.dosage].filter(Boolean).join(' '));
    case 'contact': return p.contacts.map((x) => [x.nom, x.telephone].filter(Boolean).join(' · '));
    case 'language': return p.urgence.langues ? [p.urgence.langues] : [];
    case 'directives': return p.urgence.directives ? [p.urgence.directives] : [];
  }
};

/** Projette les seuls champs autorisés (construireVueTiers, diagramme D-03). */
export function construireVueTiers(p: Profil, teinte: string, champs: ChampUrgence[] = p.urgence.champs): VueTiers {
  return {
    id: p.id, nom: nomComplet(p), prenom: p.prenom, naissance: p.dateNaissance, teinte,
    dateMaj: p.urgence.dateMaj ?? p.dateMaj,
    champs: CHAMPS.filter(([c]) => champs.includes(c)).map(([champ]) => ({ champ, valeurs: valeurs(p, champ) })),
    contacts: champs.includes('contact') ? p.contacts.map(({ nom, relation, telephone }) => ({ nom, relation, telephone })) : [],
  };
}
/** Empreinte du contenu exposé, pour savoir si un QR imprimé est périmé (RG-URG-08). */
export const contenuExpose = (p: Profil): string => {
  const v = construireVueTiers(p, '');
  return JSON.stringify([v.nom, v.naissance, v.champs, v.contacts]);
};
/** RG-URG-03 : pré-sélection à l'activation. */
export function preselection(p: Profil): ChampUrgence[] {
  const c: ChampUrgence[] = [];
  if (p.allergies.some((a) => a.severite === 'Sévère' && a.exposer)) c.push('allergies');
  if (p.pathologies.some((x) => x.critique && x.exposer)) c.push('conditions');
  return c;
}

const octets = (s: string) => new TextEncoder().encode(s).length;
const ETIQUETTES: Record<ChampUrgence, string> = {
  blood: 'GROUPE/BLOOD', allergies: 'ALLERGIES', conditions: 'MALADIES/CONDITIONS', treatments: 'TRAITEMENTS/MEDICATION',
  contact: 'CONTACT', language: 'LANGUES/LANGUAGES', directives: 'DIRECTIVES/NOTES',
};
/** RG-URG-07 : ordre de priorité en cas de dépassement. */
const PRIORITE: ChampUrgence[] = ['blood', 'allergies', 'conditions', 'contact', 'treatments', 'language', 'directives'];

/** Texte bilingue encodé dans le QR, lisible par tout lecteur, sans serveur. */
export function contenuQR(v: VueTiers, date: string, max = MAX_QR): { texte: string; tronque: boolean } {
  const fixe = ['URGENCE / EMERGENCY', v.nom, `NE(E)/BORN: ${v.naissance}`];
  const pied = `MAJ/UPDATED: ${date}`, marque = '(...)';
  const retenus = new Map<ChampUrgence, string[]>();
  let tronque = false;
  const assembler = (fin: boolean) => [...fixe,
    ...PRIORITE.filter((c) => retenus.get(c)?.length).map((c) => `${ETIQUETTES[c]}: ${retenus.get(c)!.join(', ')}`),
    ...(fin ? [marque] : []), pied].join('\n');
  for (const c of PRIORITE) {
    for (const x of v.champs.find((y) => y.champ === c)?.valeurs ?? []) {
      const avant = retenus.get(c) ?? [];
      retenus.set(c, [...avant, x]);
      if (octets(assembler(true)) > max) { retenus.set(c, avant); tronque = true; }
    }
  }
  return { texte: assembler(tronque), tronque };
}
