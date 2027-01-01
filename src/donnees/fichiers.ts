// Accès au stockage interne de l'application (jamais un dossier partagé, exclu des sauvegardes du système).
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { deBase64, empreinte, enBase64 } from './chiffrement';

const PRIVE = Capacitor.getPlatform() === 'ios' ? Directory.LibraryNoCloud : Directory.Data;
const RACINE = 'carnet';
const versions = new Map<string, number>();

async function lireTexte(chemin: string): Promise<string | null> {
  try { return (await Filesystem.readFile({ path: `${RACINE}/${chemin}`, directory: PRIVE, encoding: Encoding.UTF8 })).data as string; }
  catch { return null; }
}
async function lireVolet(nom: string, i: 0 | 1): Promise<{ n: number; contenu: string } | null> {
  const s = await lireTexte(`${nom}.${i}`);
  const m = s?.match(/^(\d+)\.([0-9a-f]{64})\./);
  if (!s || !m) return null;
  const contenu = s.slice(m[0].length);
  return empreinte(contenu) === m[2] ? { n: Number(m[1]), contenu } : null;
}
/** Lecture du volet valide le plus récent : une écriture interrompue ne fait jamais perdre la version précédente. */
export async function lireVolets(nom: string): Promise<string[]> {
  const v = (await Promise.all([lireVolet(nom, 0), lireVolet(nom, 1)])).filter((x) => x !== null).sort((a, b) => b.n - a.n);
  versions.set(nom, v[0]?.n ?? 0);
  return v.map((x) => x.contenu);
}
export const lireDouble = async (nom: string): Promise<string | null> => (await lireVolets(nom))[0] ?? null;
export async function ecrireDouble(nom: string, contenu: string): Promise<void> {
  if (!versions.has(nom)) await lireDouble(nom);
  const n = versions.get(nom)! + 1;
  await Filesystem.writeFile({ path: `${RACINE}/${nom}.${n % 2}`, directory: PRIVE, encoding: Encoding.UTF8, recursive: true, data: `${n}.${empreinte(contenu)}.${contenu}` });
  versions.set(nom, n);
}

export const ecrireOctets = (chemin: string, o: Uint8Array) =>
  Filesystem.writeFile({ path: `${RACINE}/${chemin}`, directory: PRIVE, recursive: true, data: enBase64(o) });
export const lireOctets = async (chemin: string): Promise<Uint8Array<ArrayBuffer>> =>
  deBase64((await Filesystem.readFile({ path: `${RACINE}/${chemin}`, directory: PRIVE })).data as string);
export const supprimer = (chemin: string) => Filesystem.deleteFile({ path: `${RACINE}/${chemin}`, directory: PRIVE }).catch(() => {});
export async function lister(dossier: string): Promise<string[]> {
  try { return (await Filesystem.readdir({ path: `${RACINE}/${dossier}`, directory: PRIVE })).files.map((f) => f.name); } catch { return []; }
}
export async function toutEffacer(): Promise<void> {
  versions.clear();
  for (const d of ['photos', '']) for (const f of await lister(d)) await supprimer(d ? `${d}/${f}` : f);
  await Filesystem.rmdir({ path: RACINE, directory: PRIVE, recursive: true }).catch(() => {});
  await viderCache();
}

const CACHE = 'echange';
export async function viderCache(): Promise<void> {
  await Filesystem.rmdir({ path: CACHE, directory: Directory.Cache, recursive: true }).catch(() => {});
}
/** Écriture par blocs d'un fichier temporaire, pour ne jamais garder une archive entière en mémoire. */
export function fichierTemporaire(nom: string) {
  const path = `${CACHE}/${nom}`, directory = Directory.Cache, BLOC = 3 * 256 * 1024;
  let tampon: Uint8Array[] = [], n = 0, cree = false;
  const vider = async () => {
    if (!n && cree) return;
    const o = new Uint8Array(n);
    let i = 0;
    for (const x of tampon) { o.set(x, i); i += x.length; }
    tampon = []; n = 0;
    if (cree) await Filesystem.appendFile({ path, directory, data: enBase64(o) });
    else { await Filesystem.writeFile({ path, directory, recursive: true, data: enBase64(o) }); cree = true; }
  };
  return {
    chemin: path,
    async ajouter(o: Uint8Array) { tampon.push(o); n += o.length; if (n >= BLOC) await vider(); },
    terminer: vider,
  };
}
