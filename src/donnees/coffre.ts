// Coffre du carnet : état chiffré, photos chiffrées, trousseau de clés.
//
// Une clé de données aléatoire chiffre l'état et les photos. Elle n'existe sur le disque qu'enveloppée :
//  - par chaque PIN (titulaire, membres), étiré puis lié au secret matériel de l'appareil ;
//  - par la phrase de récupération, pour les sauvegardes ;
//  - par la biométrie, dans la zone sécurisée du système.
import { CarnetNatif } from 'carnet-natif';
import type { Compte, Langue, Profil, Theme } from '../domaine/types';
import type { VueTiers } from '../domaine/urgence';
import { VERSION_SCHEMA } from '../domaine/types';
import { temporisation } from '../domaine/profils';
import { aleatoire, chiffrer, dechiffrer, deBase64, deriver, enBase64, ITERATIONS_PHRASE, ITERATIONS_PIN, sousCle } from './chiffrement';
import * as F from './fichiers';

type Cle = Uint8Array<ArrayBuffer>;
export interface Enveloppe { sel: string; iterations: number; cle: string }
export interface Trousseau {
  version: 1; compteId: string; sel: string; iterations: number;
  /** profilId nul : titulaire. */
  entrees: { profilId: string | null; longueur: number; cle: string }[];
  recuperation?: Enveloppe;
  /** Préférences lisibles avant déverrouillage, sans donnée personnelle. */
  affichage: { langue: Langue; theme: Theme; biometrie: boolean };
}
export type Ouverture = { profilId: string | null };

const te = new TextEncoder(), td = new TextDecoder();
let trousseau: Trousseau | null = null;
let cle: Cle | null = null;
let file: Promise<void> = Promise.resolve();

export const lireTrousseau = (): Trousseau | null => trousseau;
export const estOuvert = (): boolean => cle !== null;
export const fermer = (): void => { cle = null; };
export const longueursPin = (): number[] => [...new Set(trousseau?.entrees.map((e) => e.longueur) ?? [4])].sort((a, b) => a - b);

async function secretMateriel(creer = false): Promise<Cle> {
  const { valeur } = await CarnetNatif.secretLire({ cle: 'appareil' });
  if (valeur) return deBase64(valeur);
  if (!creer) throw new Error('secret-absent');
  const s = aleatoire(32);
  await CarnetNatif.secretEcrire({ cle: 'appareil', valeur: enBase64(s) });
  return s;
}
const enregistrerTrousseau = () => F.ecrireDouble('trousseau', JSON.stringify(trousseau));

/** Vrai si un carnet existe. Sans trousseau, tout reliquat d'une création interrompue est effacé (UC-01 E-2). */
export async function demarrer(): Promise<'vide' | 'verrouille' | 'illisible'> {
  const s = await F.lireDouble('trousseau');
  trousseau = s ? JSON.parse(s) : null;
  // Un trousseau présent mais illisible ne doit jamais entraîner l'effacement du carnet.
  if (!trousseau && (await F.lister('')).some((f) => f.startsWith('trousseau.'))) return 'illisible';
  if (!trousseau) { await F.toutEffacer(); await CarnetNatif.secretsEffacer(); return 'vide'; }
  return secretMateriel().then(() => 'verrouille' as const, () => 'illisible' as const);
}

const deriverPin = async (pin: string) => deriver(pin, deBase64(trousseau!.sel), trousseau!.iterations, await secretMateriel());
const contextePin = (profilId: string | null) => `pin:${profilId ?? 'titulaire'}`;

async function initialiser(compte: Compte, pin: string, cleDonnees: Cle, recuperation?: Enveloppe): Promise<void> {
  const materiel = await secretMateriel(true);
  const sel = aleatoire(16);
  const kek = await deriver(pin, sel, ITERATIONS_PIN, materiel);
  const nouveau: Trousseau = {
    version: 1, compteId: compte.id, sel: enBase64(sel), iterations: ITERATIONS_PIN, recuperation,
    entrees: [{ profilId: null, longueur: pin.length, cle: enBase64(await chiffrer(kek, cleDonnees, contextePin(null))) }],
    affichage: { langue: compte.langue, theme: compte.theme, biometrie: false },
  };
  cle = cleDonnees;
  await ecrireEtat(compte);
  trousseau = nouveau; // écrit en dernier : sans lui, aucun compte n'existe
  await enregistrerTrousseau();
  await CarnetNatif.secretEcrire({ cle: 'echecs', valeur: '' });
}
export const creer = (compte: Compte, pin: string) => initialiser(compte, pin, aleatoire(32));
/** Après restauration : nouvel appareil, nouveau PIN, même clé de données. */
export const adopter = (compte: Compte, pin: string, cleDonnees: Cle, recuperation: Enveloppe) => initialiser(compte, pin, cleDonnees, recuperation);

// ——— Déverrouillage ———
interface Echecs { n: number; jusqua: number }
async function lireEchecs(nom: string): Promise<Echecs> {
  const { valeur } = await CarnetNatif.secretLire({ cle: nom });
  return valeur ? JSON.parse(valeur) : { n: 0, jusqua: 0 };
}
/** Secondes restantes avant une nouvelle tentative. */
export const attente = async (nom = 'echecs'): Promise<number> => Math.max(0, Math.ceil(((await lireEchecs(nom)).jusqua - Date.now()) / 1000));
export async function noterEchec(nom: string, seuil: number): Promise<number> {
  const e = await lireEchecs(nom);
  const n = e.n + 1, s = temporisation(n, seuil);
  await CarnetNatif.secretEcrire({ cle: nom, valeur: JSON.stringify({ n, jusqua: s ? Date.now() + s * 1000 : 0 }) });
  return s;
}
export const oublierEchecs = (nom: string) => CarnetNatif.secretEcrire({ cle: nom, valeur: '' });

async function trouverEntree(pin: string): Promise<{ profilId: string | null; cle: Cle } | null> {
  const candidates = trousseau!.entrees.filter((e) => e.longueur === pin.length);
  if (!candidates.length) return null;
  const kek = await deriverPin(pin);
  for (const e of candidates) {
    const c = await dechiffrer(kek, deBase64(e.cle), contextePin(e.profilId)).catch(() => null);
    if (c) return { profilId: e.profilId, cle: c };
  }
  return null;
}
export async function ouvrirParPin(pin: string): Promise<Ouverture | null> {
  const r = await trouverEntree(pin);
  if (!r) return null;
  cle = r.cle;
  await oublierEchecs('echecs');
  return { profilId: r.profilId };
}
/** UC-03 A-1 : la biométrie ouvre avec le périmètre du titulaire. */
export async function ouvrirParBiometrie(titre: string, annuler: string): Promise<Ouverture> {
  const { valeur } = await CarnetNatif.biometrieLire({ titre, annuler });
  const c = deBase64(valeur);
  await dechiffrerEtat(c);
  cle = c;
  await oublierEchecs('echecs');
  return { profilId: null };
}
export async function reglerBiometrie(active: boolean, titre: string, annuler: string): Promise<void> {
  if (active) await CarnetNatif.biometrieEnregistrer({ valeur: enBase64(cle!), titre, annuler });
  else await CarnetNatif.biometrieRetirer();
  trousseau!.affichage.biometrie = active;
  await enregistrerTrousseau();
}
/** Définit, remplace ou retire (pin nul) le PIN d'un membre, ou remplace celui du titulaire. Faux si le PIN est déjà pris. */
export async function definirPin(profilId: string | null, pin: string | null): Promise<boolean> {
  if (pin) {
    const existante = await trouverEntree(pin);
    if (existante && existante.profilId !== profilId) return false;
  }
  const autres = trousseau!.entrees.filter((e) => e.profilId !== profilId);
  trousseau!.entrees = pin
    ? [...autres, { profilId, longueur: pin.length, cle: enBase64(await chiffrer(await deriverPin(pin), cle!, contextePin(profilId))) }]
    : autres;
  await enregistrerTrousseau();
  return true;
}
export const verifierPinTitulaire = async (pin: string): Promise<boolean> => {
  const r = await trouverEntree(pin);
  return !!r && r.profilId === null;
};
export async function enregistrerAffichage(langue: Langue, theme: Theme): Promise<void> {
  if (!trousseau || (trousseau.affichage.langue === langue && trousseau.affichage.theme === theme)) return;
  Object.assign(trousseau.affichage, { langue, theme });
  await enregistrerTrousseau();
}

// ——— État ———
const ecrireEtat = async (c: Compte) => F.ecrireDouble('etat', enBase64(await chiffrer(cle!, te.encode(JSON.stringify(c)), 'etat')));
async function dechiffrerEtat(c: Cle): Promise<Compte> {
  // Le second volet sert si une restauration a été interrompue avant l'écriture du trousseau.
  for (const s of await F.lireVolets('etat')) {
    const o = await dechiffrer(c, deBase64(s), 'etat').catch(() => null);
    if (o) return migrer(JSON.parse(td.decode(o)));
  }
  throw new Error('etat-absent');
}
export const chiffrerEtat = (o: Uint8Array) => chiffrer(cle!, o, 'etat');
export const lireEtat = () => dechiffrerEtat(cle!);
/** Les écritures se suivent dans l'ordre ; une nouvelle demande attend la précédente. */
export function enregistrerEtat(c: Compte): Promise<void> {
  const instantane = JSON.stringify(c), k = cle!;
  file = file.catch(() => {}).then(async () => F.ecrireDouble('etat', enBase64(await chiffrer(k, te.encode(instantane), 'etat'))));
  return file;
}
/** RG-SAU-04 : migrations ascendantes. Chaque version ajoute ici son étape. */
export function migrer(c: Compte): Compte {
  if (c.versionSchema > VERSION_SCHEMA) throw new Error('version');
  c.versionSchema = VERSION_SCHEMA;
  return c;
}

// ——— Photos ———
export const ecrirePhoto = async (id: string, o: Uint8Array) => F.ecrireOctets(`photos/${id}`, await chiffrer(cle!, o, `photo:${id}`));
export const lirePhoto = async (id: string) => dechiffrer(cle!, await F.lireOctets(`photos/${id}`), `photo:${id}`);
export const supprimerPhotos = async (ids: string[]) => { for (const id of ids) { await F.supprimer(`photos/${id}`); await F.supprimer(`photos/${id}.min`); } };
/** Retire les photos orphelines (capture interrompue, document supprimé, restauration). */
export async function nettoyerPhotos(c: Compte): Promise<void> {
  const utiles = new Set(c.profils.flatMap((p) => p.documents.flatMap((d) => d.pages)));
  for (const f of await F.lister('photos')) if (!utiles.has(f.replace(/\.min$/, ''))) await F.supprimer(`photos/${f}`);
}

// ——— Accès sans PIN, limité aux champs autorisés (RG-URG-05) ———
const cleUrgence = async () => sousCle(await secretMateriel(), 'carnet.urgence');
async function lireAppareil<T>(nom: string, defaut: T): Promise<T> {
  const s = await F.lireDouble(nom);
  if (!s) return defaut;
  return dechiffrer(await cleUrgence(), deBase64(s), nom).then((o) => JSON.parse(td.decode(o)) as T, () => defaut);
}
const ecrireAppareil = async (nom: string, v: unknown) => F.ecrireDouble(nom, enBase64(await chiffrer(await cleUrgence(), te.encode(JSON.stringify(v)), nom)));
export const publierUrgence = (vues: VueTiers[]) => ecrireAppareil('urgence', vues);
export const lireUrgence = () => lireAppareil<VueTiers[]>('urgence', []);
export type AccesEnAttente = { profilId: string; id: string; le: string };
export const noterAcces = async (a: AccesEnAttente) => ecrireAppareil('acces', [...(await lireAppareil<AccesEnAttente[]>('acces', [])), a]);
export const releverAcces = () => lireAppareil<AccesEnAttente[]>('acces', []);
export const viderAcces = () => ecrireAppareil('acces', []);

// ——— Récupération ———
export const aPhrase = (): boolean => !!trousseau?.recuperation;
/** RG-SAU-02 : la phrase sert à envelopper la clé, puis disparaît. Elle n'est stockée sous aucune forme. */
export async function enregistrerPhrase(phrase: string): Promise<void> {
  const sel = aleatoire(16);
  const k = await deriver(phrase, sel, ITERATIONS_PHRASE);
  trousseau!.recuperation = { sel: enBase64(sel), iterations: ITERATIONS_PHRASE, cle: enBase64(await chiffrer(k, cle!, 'recuperation')) };
  await enregistrerTrousseau();
}
export async function ouvrirParPhrase(e: Enveloppe, phrase: string): Promise<Cle | null> {
  return dechiffrer(await deriver(phrase, deBase64(e.sel), e.iterations), deBase64(e.cle), 'recuperation').catch(() => null);
}

/** RG-SEC-06 : effacement complet du compte sur l'appareil. */
export async function effacerTout(): Promise<void> {
  await file.catch(() => {});
  cle = null; trousseau = null;
  await CarnetNatif.biometrieRetirer().catch(() => {});
  await CarnetNatif.planifier({ rappels: [], vivants: [], textes: {} }).catch(() => {});
  await F.toutEffacer();
  await CarnetNatif.secretsEffacer();
}
export const profilDe = (c: Compte, id: string | null): Profil => c.profils.find((p) => p.id === id) ?? c.profils.find((p) => p.estTitulaire)!;
