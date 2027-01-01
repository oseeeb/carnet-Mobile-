// État de l'interface, navigation et enregistrement des modifications.
import { App as AppNative } from '@capacitor/app';
import type { TemplateResult } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import type { Compte, Profil } from '../domaine/types';
import { jourDe, maintenantISO, versDate, versDateISO, versLocale } from '../domaine/dates';
import { profilsActifs, teinte, uuid } from '../domaine/profils';
import { construireVueTiers, contenuExpose } from '../domaine/urgence';
import { changerStatut, expirer, generer, reporter } from '../domaine/traitements';
import { planifier } from '../domaine/rappels';
import { changerLangue, langue, t } from '../i18n';
import * as coffre from '../donnees/coffre';
import { oublierPhotos } from './photos';

export type Page = 'home' | 'record' | 'vaccines' | 'treatments' | 'docs' | 'family' | 'health' | 'emergency' | 'backup' | 'settings'
  | 'welcome' | 'lock' | 'emergencyPublic' | 'restore' | 'notifications' | 'data' | 'docDetail' | 'treatmentDetail' | 'emergencyPreview';
export const PUBLIQUES: Page[] = ['welcome', 'lock', 'emergencyPublic', 'restore'];

export interface Feuille { n: number; titre: string; corps: () => TemplateResult; retenue: boolean }
export const ui = {
  page: 'welcome' as Page, pile: [] as Page[], remonter: false,
  feuille: null as Feuille | null, toast: '', toastVisible: false,
  filtre: 'Tous', filtreDoc: 'Tous', recherche: '', docsAffiches: 40,
  jour: versDateISO(new Date()), traitementId: '', documentId: '',
  /** nul : titulaire ; sinon identifiant du membre connecté avec son propre PIN. */
  membre: null as string | null,
  demo: false, revoir: false, illisible: false, pin: '', occupe: '', notifBloquees: false, alarmesInexactes: false,
};
export let compte: Compte | null = null;
let profilId = '';
let expose = new Map<string, string>();
let dessiner = () => {};
export const brancherRendu = (f: () => void) => { dessiner = f; };
export const rendre = () => dessiner();

export const C = (): Compte => compte!;
export const P = (): Profil => coffre.profilDe(C(), profilId);
export const estTitulaire = (): boolean => ui.membre === null;
export const visibles = (): Profil[] => (estTitulaire() ? profilsActifs(C()) : C().profils.filter((p) => p.id === ui.membre));
export const aujourdhui = (): string => versDateISO(new Date());

// ——— Navigation ———
let compteur = 0;
/** `retenue` : la feuille ne se ferme pas en touchant l'arrière-plan. */
export function feuille(titre: string, corps: () => TemplateResult, retenue = false): void {
  ui.feuille = { n: ++compteur, titre, corps, retenue };
  rendre();
  document.querySelector<HTMLElement>('.sheet')?.scrollTo(0, 0);
}
export function fermerFeuille(): void { ui.feuille = null; rendre(); }
let minuteurToast = 0;
export function toast(msg: string): void {
  ui.toast = msg; ui.toastVisible = true; rendre();
  clearTimeout(minuteurToast);
  minuteurToast = window.setTimeout(() => { ui.toastVisible = false; rendre(); }, 2900);
}
export function aller(page: Page, options: { remplacer?: boolean } = {}): void {
  if (!compte && !PUBLIQUES.includes(page)) return;
  if (page !== ui.page) {
    const racine = ['home', 'record', 'treatments', 'settings'].includes(page);
    if (racine || PUBLIQUES.includes(page)) ui.pile = page === 'home' ? [] : ['home'];
    else if (!options.remplacer) ui.pile.push(ui.page);
    ui.page = page; ui.filtre = 'Tous'; ui.filtreDoc = 'Tous'; ui.recherche = ''; ui.docsAffiches = 40;
  }
  ui.feuille = null; ui.remonter = true;
  rendre();
}
/** Retour ; faux s'il n'y a plus rien derrière. */
export function retour(): boolean {
  if (ui.feuille) { fermerFeuille(); return true; }
  if (ui.page === 'emergencyPublic') { aller(compte ? 'home' : 'lock'); return true; }
  if (ui.page === 'restore') { aller(compte ? 'backup' : 'welcome'); return true; }
  const p = ui.pile.pop();
  if (!p || !compte || ui.page === 'home') return false;
  const pile = [...ui.pile];
  aller(p, { remplacer: true });
  ui.pile = pile;
  return true;
}
export function choisirProfil(id: string): void {
  if (!visibles().some((p) => p.id === id)) return;
  profilId = id; ui.filtre = 'Tous'; ui.filtreDoc = 'Tous'; ui.recherche = ''; ui.docsAffiches = 40;
  rendre();
}

// ——— Ouverture et fermeture du carnet ———
let cibleEnAttente: { page: Page; profilId?: string } | null = null;
export function suivreCible(c: string): void {
  try { cibleEnAttente = JSON.parse(c); } catch { return; }
  if (compte && !ui.demo) ouvrirCible();
}
function ouvrirCible(): void {
  const c = cibleEnAttente;
  cibleEnAttente = null;
  if (!c) return;
  if (c.profilId) choisirProfil(c.profilId);
  aller(c.page);
}
export async function ouvrirCarnet(c: Compte, membre: string | null, demo = false): Promise<void> {
  compte = c; ui.membre = membre; ui.demo = demo; ui.pin = ''; ui.occupe = ''; ui.jour = aujourdhui();
  profilId = membre ?? c.profils.find((p) => p.estTitulaire)!.id;
  changerLangue(c.langue); appliquerTheme();
  expose = new Map(c.profils.map((p) => [p.id, contenuExpose(p)]));
  aller('home');
  if (!demo) {
    for (const a of await coffre.releverAcces()) c.profils.find((p) => p.id === a.profilId)?.acces.push({ id: a.id, le: a.le, canal: 'EcranVerrouille' });
    await actualiser(true);
    await coffre.viderAcces();
    void coffre.nettoyerPhotos(c);
  }
  ouvrirCible();
}
export function verrouiller(page: Page = 'lock'): void {
  const demo = ui.demo;
  if (compte && !demo) void coffre.enregistrerEtat(compte);
  compte = null; ui.membre = null; ui.pin = ''; ui.demo = false; ui.revoir = false; expose.clear(); oublierPhotos();
  coffre.fermer();
  changerLangue(coffre.lireTrousseau()?.affichage.langue ?? langue()); appliquerTheme();
  aller(demo && !coffre.lireTrousseau() ? 'welcome' : page);
}
export function appliquerTheme(): void {
  const th = compte?.theme ?? coffre.lireTrousseau()?.affichage.theme ?? 'light';
  const sombre = th === 'dark' || (th === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches);
  const d = document.getElementById('device');
  if (d) d.dataset.theme = sombre ? 'dark' : 'light';
  document.body.style.background = sombre ? '#152726' : '';
  if (Capacitor.isNativePlatform())
    void SystemBars.setStyle({ style: sombre ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}

// ——— Enregistrement ———
/** Point de passage unique après toute modification : urgence, état chiffré, rappels, affichage. */
export async function enregistrer(modifie = true): Promise<void> {
  const c = C();
  if (modifie) c.modifieLe = maintenantISO();
  for (const p of c.profils) {
    const avant = expose.get(p.id), apres = contenuExpose(p);
    if (avant !== apres) {
      p.urgence.dateMaj = maintenantISO();
      if (avant !== undefined && p.urgence.qrGenereLe) p.urgence.qrPerime = true;
      expose.set(p.id, apres);
    }
  }
  rendre();
  if (ui.demo) return;
  await coffre.enregistrerEtat(c);
  await coffre.enregistrerAffichage(c.langue, c.theme);
  await coffre.publierUrgence(profilsActifs(c).filter((p) => p.urgence.active).map((p) => construireVueTiers(p, teinte(p.lien))));
  planifierBientot();
}
let minuteurPlan = 0;
function planifierBientot(): void {
  clearTimeout(minuteurPlan);
  minuteurPlan = window.setTimeout(() => void replanifier(), 250);
}
export async function replanifier(): Promise<void> {
  if (!compte || ui.demo) return;
  const ios = Capacitor.getPlatform() === 'ios';
  const rappels = planifier(compte, new Date(), t, ios ? 60 : 400).map((r) => ({ ...r, cible: JSON.stringify(r.cible) }));
  const recent = Date.now() - 48 * 3600000;
  const vivants = profilsActifs(compte).flatMap((p) => p.prises).filter((x) => x.statut !== 'Prise' && x.statut !== 'Sautée' && versDate(x.prevue).getTime() > recent).map((x) => x.id);
  await CarnetNatif.planifier({
    rappels, vivants, textes: {
      pris: t('Pris'), plusTard: t('Plus tard'), saute: t('Sauté'), m30: t('30 min'), h1: t('1 heure'), h2: t('2 heures'),
      reporte: t('Votre rappel reporté'), canalPrises: t('Prises de médicaments'), canalInfos: t('Vaccins et informations'),
    },
  });
}
/** Applique les réponses données depuis les notifications, puis fait vivre les traitements. */
export async function actualiser(force = false): Promise<void> {
  if (!compte || ui.demo) { rendre(); return; }
  const c = compte, maintenant = new Date();
  let change = false;
  for (const p of c.profils) change = generer(p, c.silence, maintenant) || change;
  const { actions } = await CarnetNatif.actionsEnAttente();
  for (const a of actions) {
    const p = c.profils.find((x) => x.prises.some((y) => y.id === a.groupe));
    const prise = p?.prises.find((y) => y.id === a.groupe);
    if (!prise) continue;
    const le = new Date(a.le);
    change = (a.action === 'Reportée' ? reporter(prise, a.minutes ?? 30, maintenant, le) : changerStatut(prise, a.action, le, le.toISOString())) || change;
  }
  for (const p of c.profils) change = expirer(p, maintenant) || change;
  if (compte !== c) return;
  if (change || force) await enregistrer(change); else rendre();
  // Acquittement après l'écriture : une réponse n'est jamais perdue.
  if (actions.length) await CarnetNatif.actionsAcquitter({ nombre: actions.length });
  const n = await CarnetNatif.notificationsEtat();
  ui.notifBloquees = n.permission !== 'granted' && c.rappelsActifs; ui.alarmesInexactes = !n.exactes;
  rendre();
}
export const prisesAConfirmer = () => visibles().flatMap((p) => p.prises
  .filter((x) => x.statut === 'NonConfirmée' && jourDe(x.prevue) === aujourdhui() && !x.proposee).map((prise) => ({ p, prise })));

export async function consulterUrgence(id: string): Promise<void> {
  const a = { id: uuid(), le: maintenantISO() };
  if (compte) { C().profils.find((p) => p.id === id)?.acces.push({ ...a, canal: 'EcranVerrouille' }); await enregistrer(false); }
  else await coffre.noterAcces({ ...a, profilId: id });
}

// ——— Cycle de vie ———
let derniereActivite = Date.now(), enPause = false;
export function surveiller(): void {
  for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, () => { derniereActivite = Date.now(); }, { passive: true });
  const inactif = () => {
    if (compte && !ui.demo && !ui.occupe && Date.now() - derniereActivite > C().verrouMinutes * 60000) { verrouiller(); return true; }
    return false;
  };
  let minute = versLocale(new Date());
  setInterval(() => {
    if (enPause || inactif() || !compte || ui.feuille) return;
    const m = versLocale(new Date());
    if (m !== minute) { minute = m; void actualiser(); }
  }, 5000);
  void AppNative.addListener('appStateChange', ({ isActive }) => {
    enPause = !isActive;
    if (isActive) { if (!inactif()) void actualiser(); }
    else if (compte && !ui.demo) void coffre.enregistrerEtat(compte);
  });
  void AppNative.addListener('backButton', () => { if (!retour()) void AppNative.minimizeApp(); });
  void CarnetNatif.addListener('ouverture', ({ cible }) => suivreCible(cible));
  void CarnetNatif.addListener('action', () => void actualiser());
  matchMedia('(prefers-color-scheme:dark)').addEventListener?.('change', appliquerTheme);
}
