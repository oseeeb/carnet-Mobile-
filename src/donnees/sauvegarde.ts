// Sauvegarde et restauration (F-07). Le fichier .csm contient les données déjà chiffrées :
//   "CSM1" | longueur de l'en-tête (4 octets) | en-tête JSON | état chiffré | photos chiffrées | SHA-256 du tout (32 octets)
// L'en-tête ne contient aucune donnée de santé : date, tailles, version et clé enveloppée par la phrase.
import { wordlist as francais } from '@scure/bip39/wordlists/french.js';
import { wordlist as anglais } from '@scure/bip39/wordlists/english.js';
import { CarnetNatif } from 'carnet-natif';
import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import type { Compte, Langue } from '../domaine/types';
import { VERSION_SCHEMA } from '../domaine/types';
import { normaliser } from '../domaine/referentiels';
import { adopter, chiffrerEtat, lirePhoto, lireTrousseau, migrer, nettoyerPhotos, type Enveloppe } from './coffre';
import { aleatoire, dechiffrer, enHexa, hacheur } from './chiffrement';
import * as F from './fichiers';

const MAGIE = 'CSM1', te = new TextEncoder(), td = new TextDecoder();
export const MIME = 'application/octet-stream';
export const NB_MOTS = 6;

export interface EnTete {
  format: 1; versionSchema: number; compteId: string; le: string; recuperation: Enveloppe;
  etat: number; photos: { nom: string; taille: number }[];
}
export class ErreurSauvegarde extends Error {
  constructor(readonly motif: 'corrompu' | 'version' | 'annule' | 'espace') { super(motif); }
}

/** Six mots tirés d'une liste de 2 048 (66 bits), étirés par 600 000 itérations. */
export function genererPhrase(l: Langue): string[] {
  const liste = l === 'en' ? anglais : francais;
  return [...new Uint16Array(aleatoire(NB_MOTS * 2).buffer)].map((n) => liste[n % 2048].normalize('NFC'));
}
export const normaliserPhrase = (s: string): string => normaliser(s).split(/[^a-z]+/).filter(Boolean).join(' ');

export interface Archive { chemin: string; nom: string; taille: number; empreinte: string }
export async function preparerSauvegarde(c: Compte, progres: (r: number) => void): Promise<Archive> {
  await F.viderCache();
  const photos: EnTete['photos'] = [];
  for (const id of c.profils.flatMap((p) => p.documents.flatMap((d) => d.pages)))
    for (const nom of [id, `${id}.min`]) {
      const o = await F.lireOctets(`photos/${nom}`).catch(() => null);
      if (o) photos.push({ nom, taille: o.length });
    }
  const etat = await chiffrerEtat(te.encode(JSON.stringify(c)));
  const taillePrevue = etat.length + photos.reduce((s, p) => s + p.taille, 0) + 65536;
  const { octets } = await CarnetNatif.espaceLibre();
  if (octets < taillePrevue * 2) throw new ErreurSauvegarde('espace');
  const le = new Date().toISOString();
  const enTete: EnTete = { format: 1, versionSchema: VERSION_SCHEMA, compteId: c.id, le, recuperation: lireTrousseau()!.recuperation!, etat: etat.length, photos };
  const nom = `carnet-sante-${le.slice(0, 16).replace('T', '-').replace(':', 'h')}.csm`;
  const sortie = F.fichierTemporaire(nom), h = hacheur();
  let taille = 0;
  const ecrire = async (o: Uint8Array) => { h.update(o); taille += o.length; await sortie.ajouter(o); };
  const j = te.encode(JSON.stringify(enTete)), l = new Uint8Array(4);
  new DataView(l.buffer).setUint32(0, j.length);
  await ecrire(te.encode(MAGIE)); await ecrire(l); await ecrire(j); await ecrire(etat);
  for (const [i, p] of photos.entries()) { await ecrire(await F.lireOctets(`photos/${p.nom}`)); progres((i + 1) / photos.length); }
  const sceau = h.digest();
  await sortie.ajouter(sceau); await sortie.terminer();
  // Empreinte du fichier complet, sceau compris, comparée à la relecture de la copie (RG-SAU-06).
  return { chemin: sortie.chemin, nom, taille: taille + sceau.length, empreinte: await empreinteFichier(enTete, j, l, etat, sceau) };
}
async function empreinteFichier(e: EnTete, j: Uint8Array, l: Uint8Array, etat: Uint8Array, sceau: Uint8Array): Promise<string> {
  const h = hacheur().update(te.encode(MAGIE)).update(l).update(j).update(etat);
  for (const p of e.photos) h.update(await F.lireOctets(`photos/${p.nom}`));
  return enHexa(h.update(sceau).digest());
}

const lire = async (f: Blob, a: number, b: number) => new Uint8Array(await f.slice(a, b).arrayBuffer());
/** Première barrière : structure, version puis intégrité, avant tout déchiffrement (D-10). */
export async function verifierFichier(f: Blob, progres: (r: number) => void): Promise<EnTete> {
  let e: EnTete, debut: number;
  try {
    if (f.size < 44 || td.decode(await lire(f, 0, 4)) !== MAGIE) throw 0;
    const n = new DataView((await lire(f, 4, 8)).buffer).getUint32(0);
    if (n > f.size) throw 0;
    e = JSON.parse(td.decode(await lire(f, 8, 8 + n)));
    debut = 8 + n;
  } catch { throw new ErreurSauvegarde('corrompu'); }
  if (e.format > 1 || e.versionSchema > VERSION_SCHEMA) throw new ErreurSauvegarde('version');
  const attendu = debut + e.etat + e.photos.reduce((s, p) => s + p.taille, 0) + 32;
  if (attendu !== f.size || e.photos.some((p) => !/^[0-9a-f-]{36}(\.min)?$/.test(p.nom))) throw new ErreurSauvegarde('corrompu');
  const h = hacheur(), fin = f.size - 32, PAS = 1 << 20;
  for (let i = 0; i < fin; i += PAS) { h.update(await lire(f, i, Math.min(fin, i + PAS))); progres(Math.min(1, (i + PAS) / fin)); }
  if (enHexa(h.digest()) !== enHexa(await lire(f, fin, f.size))) throw new ErreurSauvegarde('corrompu');
  return e;
}
/** Dernière étape : écrit les photos, puis l'état, puis le trousseau. Rien n'est remplacé avant ce dernier. */
export async function restaurer(f: Blob, e: EnTete, cle: Uint8Array<ArrayBuffer>, pin: string, progres: (r: number) => void): Promise<Compte> {
  let i = 8 + new DataView((await lire(f, 4, 8)).buffer).getUint32(0);
  const compte = migrer(JSON.parse(td.decode(await dechiffrer(cle, await lire(f, i, i + e.etat), 'etat'))) as Compte);
  i += e.etat;
  for (const [n, p] of e.photos.entries()) {
    await F.ecrireOctets(`photos/${p.nom}`, await lire(f, i, i + p.taille));
    i += p.taille; progres((n + 1) / e.photos.length);
  }
  // Les PIN des membres appartenaient à l'ancien appareil.
  for (const p of compte.profils) p.pinPropre = false;
  compte.biometrie = false;
  await adopter(compte, pin, cle, e.recuperation);
  await nettoyerPhotos(compte);
  return compte;
}

/** US-51 : archive lisible (HTML, JSON et photos en clair), produite sur l'appareil. */
export async function preparerExport(c: Compte, html: string, progres: (r: number) => void): Promise<{ chemin: string; nom: string }> {
  await F.viderCache();
  const nom = `carnet-sante-export-${new Date().toISOString().slice(0, 10)}.zip`;
  const sortie = F.fichierTemporaire(nom);
  let ecriture: Promise<void> = Promise.resolve();
  const zip = new Zip((err, o) => { if (err) throw err; ecriture = ecriture.then(() => sortie.ajouter(o)); });
  const ajouter = (n: string, o: Uint8Array) => { const z = new ZipPassThrough(n); zip.add(z); z.push(o, true); };
  ajouter('carnet.html', strToU8(html));
  // Le journal des accès d'urgence n'est jamais exporté (RG-URG-06).
  ajouter('donnees.json', strToU8(JSON.stringify({ ...c, profils: c.profils.map(({ acces: _, ...p }) => p) }, null, 2)));
  const pages = c.profils.flatMap((p) => p.documents.flatMap((d) => d.pages));
  for (const [i, id] of pages.entries()) { ajouter(`photos/${id}.jpg`, await lirePhoto(id)); await ecriture; progres((i + 1) / pages.length); }
  zip.end();
  await ecriture; await sortie.terminer();
  return { chemin: sortie.chemin, nom };
}
