// Service de chiffrement transverse (RG-SEC-04, RG-SAU-01). AES-256-GCM, PBKDF2-SHA-256 et HKDF via WebCrypto.
import { sha256 } from '@noble/hashes/sha2.js';

type Octets = Uint8Array<ArrayBuffer>;
const te = new TextEncoder();
export const ITERATIONS_PIN = 210_000;
export const ITERATIONS_PHRASE = 600_000;

export const aleatoire = (n: number): Octets => crypto.getRandomValues(new Uint8Array(n));
export function enBase64(o: Uint8Array): string {
  let s = '';
  for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768));
  return btoa(s);
}
export function deBase64(s: string): Octets {
  const b = atob(s), r = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) r[i] = b.charCodeAt(i);
  return r;
}
export const enHexa = (o: Uint8Array): string => [...o].map((x) => x.toString(16).padStart(2, '0')).join('');
export const empreinte = (s: string): string => enHexa(sha256(te.encode(s)));
export const hacheur = () => sha256.create();

const importer = (cle: Octets) => crypto.subtle.importKey('raw', cle, 'AES-GCM', false, ['encrypt', 'decrypt']);

/** Résultat : vecteur d'initialisation (12 octets) suivi du texte chiffré et de son sceau. Le contexte empêche les permutations de fichiers. */
export async function chiffrer(cle: Octets, clair: Uint8Array, contexte: string): Promise<Octets> {
  const iv = aleatoire(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(contexte) }, await importer(cle), clair as Octets);
  const r = new Uint8Array(12 + c.byteLength);
  r.set(iv); r.set(new Uint8Array(c), 12);
  return r;
}
/** Rejette si la clé est mauvaise ou si le contenu a été altéré. */
export async function dechiffrer(cle: Octets, paquet: Uint8Array, contexte: string): Promise<Octets> {
  const p = paquet as Octets;
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: p.subarray(0, 12), additionalData: te.encode(contexte) }, await importer(cle), p.subarray(12)));
}

/** Étire un secret humain, puis le lie (HKDF) au secret matériel de l'appareil lorsqu'il est fourni. */
export async function deriver(secret: string, sel: Octets, iterations: number, materiel?: Octets): Promise<Octets> {
  const base = await crypto.subtle.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations }, base, 256));
  return materiel ? sousCle(bits, 'carnet.pin', materiel) : bits;
}
export async function sousCle(ikm: Octets, usage: string, sel: Octets = new Uint8Array(32)): Promise<Octets> {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info: te.encode(usage) }, k, 256));
}
