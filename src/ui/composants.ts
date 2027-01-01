// Briques d'affichage : mêmes balises et mêmes classes que la maquette.
import { html, nothing, type TemplateResult } from 'lit-html';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import type { Lien, PrecisionDate, Profil } from '../domaine/types';
import { versDate } from '../domaine/dates';
import { age as calculerAge, initiales, peutAjouter, teinte } from '../domaine/profils';
import { locale, t } from '../i18n';
import { traces, type Icone } from './icones';
import { aller, aujourdhui, C, choisirProfil, estTitulaire, P, toast, ui, visibles } from './etat';
import { profilForm } from './ecrans/foyer';

type Contenu = TemplateResult | string | number | typeof nothing | undefined;
export type Agir = (e: Event) => void;

const cache = new Map<string, TemplateResult>();
export const I = (nom: Icone, cls = ''): TemplateResult => {
  const k = nom + cls;
  if (!cache.has(k)) cache.set(k, html`${unsafeHTML(`<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${traces[nom]}</svg>`)}`);
  return cache.get(k)!;
};
export const btn = (label: Contenu, agir: Agir, cls = 'btn', ico?: Icone) =>
  html`<button type="button" class=${cls} @click=${agir}>${ico ? I(ico, 'ic-sm') : nothing}${label}</button>`;
export const iconBtn = (ico: Icone, agir: Agir, label: string) =>
  html`<button type="button" class="icon-btn" @click=${agir} aria-label=${label}>${I(ico)}</button>`;
export const section = (titre: string, lien = '', agir?: Agir) =>
  html`<div class="section-head"><h2>${titre}</h2>${lien ? html`<button @click=${agir}>${lien}${I('chevron', 'ic-sm')}</button>` : nothing}</div>`;
export const badge = (label: string, type = '') => html`<span class="badge ${type}">${label}</span>`;
export const tile = (ico: Icone, couleur = '') => html`<div class="tile-icon ${couleur}">${I(ico)}</div>`;
export const row = (ico: Icone, titre: string, sous: string, agir: Agir, couleur = '', droite?: Contenu) =>
  html`<button type="button" class="rowbtn" @click=${agir}>${tile(ico, couleur)}<div class="rowtext"><h3>${titre}</h3>${sous ? html`<p>${sous}</p>` : nothing}</div>${droite ?? I('chevron', 'chev')}</button>`;
export const module = (ico: Icone, titre: string, sous: string, agir: Agir, couleur = '') =>
  html`<button class="module" @click=${agir}>${tile(ico, couleur)}${I('chevron', 'arrow')}<div><h3>${titre}</h3><p>${sous}</p></div></button>`;
export const empty = (ico: Icone, txt: string) => html`<div class="empty">${tile(ico)}${txt}</div>`;
export const avatar = (p: Pick<Profil, 'prenom' | 'nom' | 'lien' | 'photo'>, grand = false) =>
  html`<span class="avatar ${teinte(p.lien)} ${grand ? 'big' : ''}">${p.photo ? html`<img src=${p.photo} alt="">` : initiales(p)}</span>`;
export const profilesBar = () => html`<div class="profilebar" aria-label=${t('Sélection du profil')}>${visibles().map((p) =>
  html`<button class="profilechip ${p.id === P().id ? 'selected' : ''}" @click=${() => choisirProfil(p.id)}>${avatar(p)}${p.estTitulaire ? t('Moi') : p.prenom}</button>`)}${
  estTitulaire() ? html`<button class="profilechip plus" @click=${ajouterMembre} aria-label=${t('Ajouter un profil')}>${I('plus', 'ic-sm')}</button>` : nothing}</div>`;
/** RG-PRF-02 */
export function ajouterMembre(): void {
  if (peutAjouter(C())) profilForm();
  else { aller('family'); toast(t('Vous avez atteint 10 profils actifs. Archivez un profil inutilisé pour en ajouter un.')); }
}
export const info = (titre: string, texte: string, ico: Icone = 'shield') =>
  html`<div class="banner">${I(ico)}<p><strong>${titre}</strong><br>${texte}</p></div>`;
export const bandeau = (ico: Icone, titre: string, texte: string, action: string, agir: Agir, masquer: Agir) =>
  html`<div class="banner">${I(ico)}<div class="grow"><p><strong>${titre}</strong><br>${texte}</p>${btn(action, agir, 'mini-btn secondary')}</div><button @click=${masquer} aria-label=${t('Masquer')}>${I('close', 'ic-sm')}</button></div>`;
export const notice = (c: Contenu) => html`<div class="notice">${c}</div>`;
export const intro = (c: Contenu) => html`<p class="intro">${c}</p>`;

// ——— Formulaires ———
interface Champ {
  type?: string; valeur?: string | number; requis?: boolean; min?: string | number; max?: string | number; pas?: string; motif?: string;
  aide?: string; placeholder?: string; longueur?: number; clavier?: string; change?: (e: Event) => void; liste?: string[];
}
const o = (v: unknown) => (v === undefined || v === '' ? nothing : v);
export const input = (label: string, nom: string, c: Champ = {}) => html`<label class="field"><span>${label}</span><input
  name=${nom} type=${c.type ?? 'text'} value=${c.valeur ?? ''} ?required=${c.requis} min=${o(c.min)} max=${o(c.max)} step=${o(c.pas)} pattern=${o(c.motif)}
  placeholder=${o(c.placeholder)} maxlength=${o(c.longueur)} inputmode=${o(c.clavier)} autocomplete="off" list=${c.liste ? `liste-${nom}` : nothing} @change=${c.change ?? nothing}>${
  c.liste ? html`<datalist id="liste-${nom}">${c.liste.map((x) => html`<option value=${x}></option>`)}</datalist>` : nothing}${c.aide ? html`<small>${c.aide}</small>` : nothing}</label>`;
export const select = (label: string, nom: string, options: (string | [string, string])[], valeur = '', change?: (e: Event) => void) =>
  html`<label class="field"><span>${label}</span><select name=${nom} @change=${change ?? nothing}>${options.map((v) => {
    const [k, l] = Array.isArray(v) ? v : [v, v];
    return html`<option value=${k} ?selected=${k === valeur}>${t(l)}</option>`;
  })}</select></label>`;
export const area = (label: string, nom: string, valeur = '', longueur = 2000) =>
  html`<label class="field"><span>${label}</span><textarea name=${nom} maxlength=${longueur} .defaultValue=${valeur}></textarea></label>`;
export const interrupteur = (label: string, nom: string, coche = false, change?: (e: Event) => void) =>
  html`<label class="switch"><span>${label}</span><input type="checkbox" name=${nom} ?checked=${coche} @change=${change ?? nothing}></label>`;
export const accord = (label: string, nom = 'accord') => html`<label class="check"><input type="checkbox" name=${nom} required>${label}</label>`;

export type Valeurs = Record<string, string>;
/** Message affiché sous le formulaire ; la saisie est conservée. */
export class Refus extends Error {}
/** Premier envoi : avertissement. Second envoi avec la même valeur : accepté. */
export function avertir(f: HTMLFormElement, cle: string, message: string): void {
  if (f.dataset.averti?.split('|').includes(cle)) return;
  f.dataset.averti = [f.dataset.averti, cle].filter(Boolean).join('|');
  throw new Refus(`${message} ${t('Touchez à nouveau le bouton pour confirmer.')}`);
}
export const form = (agir: (v: Valeurs, f: HTMLFormElement) => void | Promise<void>, corps: Contenu, envoi = t('Enregistrer')) => html`<form class="form" @submit=${async (e: Event) => {
  e.preventDefault();
  const f = e.currentTarget as HTMLFormElement, err = f.querySelector('.form-error')!, b = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
  if (b.disabled) return;
  err.textContent = ''; b.disabled = true;
  try { await agir(Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string')) as Valeurs, f); }
  catch (x) {
    err.textContent = x instanceof Refus ? x.message : t('L’enregistrement n’a pas abouti. Réessayez.');
    if (!(x instanceof Refus)) console.error(x instanceof Error ? x.name : 'erreur');
    err.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } finally { b.disabled = false; }
}}>${corps}<p class="form-error" aria-live="polite"></p><button class="btn full" type="submit">${envoi}</button></form>`;
export const attente = (texte: string) => html`<div class="empty"><div class="tile-icon"><span class="attente"></span></div>${texte}</div>`;

// ——— Formats ———
export const fmt = (d?: string, precision: PrecisionDate = 'jour'): string => {
  if (!d) return t('Non renseigné');
  if (precision === 'annee') return d.slice(0, 4);
  return versDate(d.slice(0, 10)).toLocaleDateString(locale(), precision === 'mois' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' });
};
export const fmtInstant = (i?: string): string => (i ? new Date(i).toLocaleString(locale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
export const jourLong = (d: Date): string => {
  const s = d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return s[0].toUpperCase() + s.slice(1);
};
export const age = (p: Pick<Profil, 'dateNaissance'>): string => {
  const a = calculerAge(p, aujourdhui());
  return a.unite === 'mois' ? t('{n} mois', { n: a.n }) : t('{n} ans', { n: a.n });
};
export const lien = (l: Lien): string => t(l);
export const tailleFichier = (n: number): string => (n < 1048576 ? t('{n} Ko', { n: Math.max(1, Math.round(n / 1024)) }) : t('{n} Mo', { n: (n / 1048576).toFixed(1) }));
export const masquer = (cle: string, enregistrer: () => unknown) => () => { C().bandeaux[cle] = new Date().toISOString(); void enregistrer(); };
export const vuRecemment = (cle: string, jours = 7): boolean => { const v = ui.demo ? '' : C().bandeaux[cle]; return !!v && Date.now() - Date.parse(v) < jours * 86400000; };
