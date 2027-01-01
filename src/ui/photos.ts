// Capture, compression et affichage des photos de documents.
import { CarnetNatif } from 'carnet-natif';
import { uuid } from '../domaine/profils';
import { ecrirePhoto, lirePhoto, supprimerPhotos } from '../donnees/coffre';
import { rendre, ui } from './etat';

export const MAX_PAGES = 10;
const CIBLE = 500 * 1024, PLANCHER = 50 * 1024 * 1024;
const urls = new Map<string, string>(), enCours = new Set<string>(), demo = new Map<string, Blob>();

export function oublierPhotos(): void {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear(); enCours.clear(); demo.clear();
}
/** Adresse locale de la photo déchiffrée, ou rien tant qu'elle se charge. */
export function urlPhoto(id: string, miniature = false): string | undefined {
  const nom = miniature ? `${id}.min` : id, u = urls.get(nom);
  if (u) { urls.delete(nom); urls.set(nom, u); return u; }
  if (!enCours.has(nom)) {
    enCours.add(nom);
    void (ui.demo ? Promise.resolve(demo.get(nom)) : lirePhoto(nom).then((o) => new Blob([o], { type: 'image/jpeg' })))
      .then((b) => {
        if (!b || !enCours.has(nom)) return;
        urls.set(nom, URL.createObjectURL(b));
        while (urls.size > 80) { const [k, v] = urls.entries().next().value!; URL.revokeObjectURL(v); urls.delete(k); }
        rendre();
      }).catch(() => {}).finally(() => enCours.delete(nom));
  }
  return undefined;
}

export const chargerImage = (src: string): Promise<HTMLImageElement> => new Promise((ok, ko) => {
  const i = new Image();
  i.onload = () => ok(i); i.onerror = () => ko(new Error('image')); i.src = src;
});
function dessinerImage(i: CanvasImageSource, L: number, H: number, max: number, zone = [0, 0, L, H]): HTMLCanvasElement {
  const e = Math.min(1, max / Math.max(zone[2], zone[3]));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(zone[2] * e)); c.height = Math.max(1, Math.round(zone[3] * e));
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(i, zone[0], zone[1], zone[2], zone[3], 0, 0, c.width, c.height);
  return c;
}
const jpeg = (c: HTMLCanvasElement, q: number): Promise<Blob> => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('image'))), 'image/jpeg', q));
/** RG-DOC-02 : au plus 500 Ko par page, en gardant la définition nécessaire à la lecture. */
async function compresser(i: CanvasImageSource, L: number, H: number, zone?: number[]): Promise<Blob> {
  let b: Blob | null = null;
  for (const max of [2000, 1700, 1400]) {
    const c = dessinerImage(i, L, H, max, zone);
    for (const q of [0.85, 0.75, 0.65, 0.55]) { b = await jpeg(c, q); if (b.size <= CIBLE) return b; }
  }
  return b!;
}
export interface Page { id: string; blob: Blob; url: string }
const page = (blob: Blob): Page => ({ id: uuid(), blob, url: URL.createObjectURL(blob) });
/** L'original de la galerie n'est ni modifié ni conservé (US-24). */
export async function importer(f: Blob): Promise<Page> {
  const u = URL.createObjectURL(f);
  try { const i = await chargerImage(u); return page(await compresser(i, i.naturalWidth, i.naturalHeight)); } finally { URL.revokeObjectURL(u); }
}
export async function recadrer(p: Page, z: [number, number, number, number]): Promise<Page> {
  const i = await chargerImage(p.url);
  const r = page(await compresser(i, i.naturalWidth, i.naturalHeight, z));
  URL.revokeObjectURL(p.url);
  return r;
}
export async function pivoter(p: Page): Promise<Page> {
  const i = await chargerImage(p.url), c = document.createElement('canvas');
  c.width = i.naturalHeight; c.height = i.naturalWidth;
  const x = c.getContext('2d')!;
  x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(i, 0, 0);
  const r = page(await compresser(c, c.width, c.height));
  URL.revokeObjectURL(p.url);
  return r;
}
/** Recadrage assisté : repère la feuille claire sur un fond plus sombre. Renvoie des proportions [g, h, d, b]. */
export async function detecterFeuille(url: string): Promise<[number, number, number, number]> {
  const i = await chargerImage(url), c = dessinerImage(i, i.naturalWidth, i.naturalHeight, 160);
  const { data, width: L, height: H } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  const lum = new Float32Array(L * H);
  let min = 255, max = 0, somme = 0;
  for (let k = 0; k < L * H; k++) { const v = 0.3 * data[k * 4] + 0.59 * data[k * 4 + 1] + 0.11 * data[k * 4 + 2]; lum[k] = v; min = Math.min(min, v); max = Math.max(max, v); somme += v; }
  const tout: [number, number, number, number] = [0, 0, 1, 1];
  if (max - min < 60) return tout;
  const seuil = (somme / (L * H) + max) / 2 - 10;
  const part = (n: number, f: (k: number) => number) => { let s = 0; for (let k = 0; k < n; k++) if (lum[f(k)] > seuil) s++; return s / n; };
  const colonnes = Array.from({ length: L }, (_, x) => part(H, (y) => y * L + x) > 0.25);
  const lignes = Array.from({ length: H }, (_, y) => part(L, (x) => y * L + x) > 0.25);
  const g = colonnes.indexOf(true), d = colonnes.lastIndexOf(true), h = lignes.indexOf(true), b = lignes.lastIndexOf(true);
  if (g < 0 || h < 0 || (d - g) / L < 0.3 || (b - h) / H < 0.3) return tout;
  return [Math.max(0, (g - 1) / L), Math.max(0, (h - 1) / H), Math.min(1, (d + 2) / L), Math.min(1, (b + 2) / H)];
}

/** RG-DOC-05 : refus avant toute écriture si l'espace manque. Renvoie le nombre de Mo à libérer, 0 si tout va bien. */
export async function espaceManquant(pages: Page[]): Promise<number> {
  if (ui.demo) return 0;
  const besoin = PLANCHER + pages.reduce((s, p) => s + p.blob.size * 1.4, 0), { octets } = await CarnetNatif.espaceLibre();
  return octets >= besoin ? 0 : Math.ceil((besoin - octets) / 1048576);
}
export async function enregistrerPages(pages: Page[]): Promise<string[]> {
  const ids: string[] = [];
  try {
    for (const p of pages) {
      const i = await chargerImage(p.url), mini = await jpeg(dessinerImage(i, i.naturalWidth, i.naturalHeight, 360), 0.7);
      ids.push(p.id);
      for (const [nom, b] of [[p.id, p.blob], [`${p.id}.min`, mini]] as const)
        if (ui.demo) demo.set(nom, b); else await ecrirePhoto(nom, new Uint8Array(await b.arrayBuffer()));
    }
  } catch (e) { if (!ui.demo) await supprimerPhotos(ids); throw e; }
  pages.forEach((p) => URL.revokeObjectURL(p.url));
  return ids;
}
export const supprimerPages = (ids: string[]) => (ui.demo ? Promise.resolve() : supprimerPhotos(ids));
/** Avatar : petite image carrée gardée dans le profil chiffré. */
export async function avatarDepuis(f: Blob): Promise<string> {
  const u = URL.createObjectURL(f);
  try {
    const i = await chargerImage(u), c = Math.min(i.naturalWidth, i.naturalHeight);
    return dessinerImage(i, 0, 0, 160, [(i.naturalWidth - c) / 2, (i.naturalHeight - c) / 2, c, c]).toDataURL('image/jpeg', 0.8);
  } finally { URL.revokeObjectURL(u); }
}
