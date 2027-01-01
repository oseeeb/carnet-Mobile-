import { html, nothing, render } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import { keyed } from 'lit-html/directives/keyed.js';
import { teinte } from '../domaine/profils';
import { demarrer, lireTrousseau } from '../donnees/coffre';
import { viderCache } from '../donnees/fichiers';
import { changerLangue, langueSysteme, t } from '../i18n';
import { I, iconBtn, jourLong } from './composants';
import { addMenu, home, notifications, record } from './ecrans/accueil';
import { docDetail, docs } from './ecrans/documents';
import { biometrie, lock, touche, welcome } from './ecrans/entree';
import { family } from './ecrans/foyer';
import { dataPage, settings } from './ecrans/reglages';
import { health } from './ecrans/sante';
import { backup, restore } from './ecrans/sauvegarde';
import { rattrapage, treatmentDetail, treatments } from './ecrans/traitements';
import { emergency, emergencyPreview, emergencyPublic } from './ecrans/urgence';
import { vaccines } from './ecrans/vaccins';
import type { Icone } from './icones';
import { aller, appliquerTheme, brancherRendu, compte, estTitulaire, fermerFeuille, P, prisesAConfirmer, PUBLIQUES, rendre, retour, surveiller, ui, verrouiller, type Page } from './etat';

const TITRES: Record<Page, string> = {
  home: 'Accueil', record: 'Mon carnet', vaccines: 'Vaccinations', treatments: 'Traitements', docs: 'Documents', family: 'Mon foyer', health: 'Fiche santé',
  emergency: 'Fiche urgence', backup: 'Sauvegarde', settings: 'Réglages', welcome: 'Bienvenue', lock: 'Carnet verrouillé', emergencyPublic: 'Urgence', restore: 'Restaurer',
  notifications: 'Rappels', data: 'Vos données', docDetail: 'Document', treatmentDetail: 'Traitement', emergencyPreview: 'Aperçu urgence',
};
const ECRANS: Record<Page, () => unknown> = {
  home, record, vaccines, treatments, docs, family, health, emergency, backup, settings, welcome, lock, emergencyPublic, restore, notifications, data: dataPage, docDetail, treatmentDetail, emergencyPreview,
};
const ONGLETS: [Page | 'add', string, Icone][] = [['home', 'Accueil', 'home'], ['record', 'Carnet', 'book'], ['add', 'Ajouter', 'plus'], ['treatments', 'Prises', 'pill'], ['settings', 'Réglages', 'settings']];
const SOUS_CARNET: Page[] = ['vaccines', 'docs', 'health', 'family', 'docDetail'];
const RACINES: Page[] = ['home', 'record', 'treatments', 'settings'];

const suivreDefilement = (e: Event) => {
  const s = e.currentTarget as HTMLElement;
  if (ui.page === 'docs' && s.scrollTop + s.clientHeight > s.scrollHeight - 600 && ui.docsAffiches < P().documents.length) { ui.docsAffiches += 40; rendre(); }
};
function vue() {
  const prive = !PUBLIQUES.includes(ui.page) && !!compte, page = ui.page, f = ui.feuille, actif = compte ? P().id : '';
  return html`${ui.demo ? html`<div class="demo">${t('Démo : données fictives, rien n’est enregistré.')} <button @click=${() => verrouiller()}>${t('Quitter')}</button></div>` : nothing}
  <header class="apphead ${page === 'welcome' || page === 'lock' ? 'hidden' : ''}"><div class="head-left">${RACINES.includes(page) ? nothing : iconBtn('back', () => retour(), t('Retour'))}<div><h1>${t(TITRES[page])}</h1><div class="sub">${page === 'home' ? jourLong(new Date()) : prive ? `${P().prenom} ${P().nom}` : ''}</div></div></div><div class="head-actions">${
    !prive ? nothing : page === 'home' ? html`<span class="offline">${I('offline', 'ic-sm')} ${t('Hors ligne')}</span><button class="icon-btn" @click=${() => aller('notifications')} aria-label=${t('Rappels')}>${I('bell')}${prisesAConfirmer().length || P().prises.some((x) => x.statut === 'Planifiée' || x.statut === 'Reportée') ? html`<span class="dot"></span>` : nothing}</button>`
      : estTitulaire() ? iconBtn('users', () => aller('family'), t('Mon foyer')) : nothing}</div></header>
  <div class="scroll" id="screen" tabindex="-1" @scroll=${suivreDefilement}>${keyed(`${page}/${actif}`, html`<div class="page">${ECRANS[page]()}</div>`)}</div>
  <nav class="tabbar ${prive ? '' : 'hidden'}" aria-label=${t('Navigation principale')}>${ONGLETS.map(([k, l, ico]) => (k === 'add' ? html`<button class="add-tab" @click=${addMenu} aria-label=${t('Ajouter')}><span class="add-circle">${I('plus', 'ic-lg')}</span><span>${t('Ajouter')}</span></button>`
    : html`<button class=${page === k || (k === 'record' && SOUS_CARNET.includes(page)) ? 'selected' : ''} @click=${() => aller(k)}>${I(ico)}<span>${t(l)}</span></button>`))}</nav>
  <div class="sheet-backdrop ${f ? 'open' : ''}" @click=${(e: Event) => { if (e.target === e.currentTarget && !f?.retenue) fermerFeuille(); }}>${f ? keyed(f.n, html`<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle"><div class="handle"></div><div class="sheethead"><h2 id="sheetTitle">${f.titre}</h2>${ui.occupe ? nothing : html`<button @click=${fermerFeuille} aria-label=${t('Fermer')}>${I('close')}</button>`}</div><div id="sheetBody">${f.corps()}</div></div>`) : nothing}</div>
  <div class="toast ${ui.toastVisible ? 'show' : ''}" role="status">${I('check', 'ic-sm')}${ui.toast}</div>`;
}

const racine = document.getElementById('device')!;
let prevu = false;
function dessiner(): void {
  if (prevu) return;
  prevu = true;
  queueMicrotask(() => {
    prevu = false;
    racine.dataset.profile = compte && !PUBLIQUES.includes(ui.page) ? teinte(P().lien) : 'adult';
    render(vue(), racine);
    if (ui.remonter) { ui.remonter = false; document.getElementById('screen')?.scrollTo(0, 0); }
    if (compte && !ui.feuille && ui.page === 'home') rattrapage();
  });
}

export async function lancer(): Promise<void> {
  brancherRendu(dessiner);
  changerLangue(langueSysteme());
  surveiller();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') retour();
    else if (ui.page === 'lock' && !ui.feuille && /^\d$/.test(e.key)) void touche(e.key);
    else if (ui.page === 'lock' && e.key === 'Backspace') void touche('⌫');
  });
  const etat = await demarrer();
  void viderCache();
  void CarnetNatif.viderCaptures();
  const a = lireTrousseau()?.affichage;
  if (a) changerLangue(a.langue);
  appliquerTheme();
  ui.illisible = etat === 'illisible';
  aller(etat === 'verrouille' ? 'lock' : 'welcome');
  document.documentElement.dataset.pret = '1';
  if (etat === 'verrouille' && a?.biometrie) void biometrie();
}
