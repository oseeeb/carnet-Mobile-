import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import { VERSION_SCHEMA, type Compte, type Langue, type Sexe } from '../../domaine/types';
import { maintenantISO } from '../../domaine/dates';
import { creerProfil, pinValide, uuid } from '../../domaine/profils';
import { calendrierDisponible, PAYS } from '../../domaine/referentiels';
import { attente as tempsAttente, creer, effacerTout, lireEtat, lireTrousseau, longueursPin, noterEchec, ouvrirParBiometrie, ouvrirParPin } from '../../donnees/coffre';
import { creerDemo, PIN_DEMO } from '../../donnees/demo';
import { changerLangue, langue, t } from '../../i18n';
import { accord, btn, form, I, info, intro, notice, select } from '../composants';
import { aller, feuille, ouvrirCarnet, rendre, toast, ui } from '../etat';
import { champNaissance, champsIdentite, champsPin, verifierIdentite, verifierPins } from './foyer';
import { oublierRestauration } from './sauvegarde';
import { ouvrirUrgence } from './urgence';

export function nouveauCompte(l: Langue, pays: string): Compte {
  const le = maintenantISO();
  return {
    id: uuid(), dateCreation: le, pays, langue: l, theme: 'light', versionSchema: VERSION_SCHEMA, rappelsActifs: true, silence: { de: '22:00', a: '07:00' },
    verrouMinutes: 2, biometrie: false, premiersPasMasques: false, modifieLe: le, sauvegardes: [], bandeaux: {}, profils: [],
  };
}

export function welcome() {
  return html`<div class="welcome"><div class="welcome-visual"><div class="mark">${I('heart', 'ic-lg')}</div></div><h1>${t('Un carnet pour')}<br>${t('toute votre famille.')}</h1><p>${t('Gardez vos vaccins, ordonnances et informations vitales à portée de main, même sans internet.')}</p>${
    ui.illisible ? notice(t('Le carnet présent sur ce téléphone ne peut plus être ouvert : la clé de sécurité de l’appareil a disparu. Restaurez votre dernière sauvegarde, ou créez un nouveau carnet.')) : nothing}${
    ui.revoir ? btn(t('Revenir à mon carnet'), () => { ui.revoir = false; aller('settings'); }, 'btn full', 'arrow')
      : html`${btn(t('Créer mon carnet'), onboardStart, 'btn full', 'arrow')}${btn(t('Restaurer une sauvegarde'), () => { oublierRestauration(); aller('restore'); }, 'btn full secondary', 'history')}${btn(t('Explorer la démo'), () => void ouvrirCarnet(creerDemo(langue()), null, true), 'btn full ghost')}`}${
    info(t('Sans compte en ligne'), t('Aucun email ni numéro de téléphone obligatoire.'), 'offline')}</div>`;
}

/** UC-01 : rien n'est écrit avant la dernière étape (E-2). */
function onboardStart(): void {
  let pays = 'CM';
  feuille(t('Votre langue et votre pays'), () => form((v) => { changerLangue(v.langue as Langue); etapePin(v.pays); },
    html`${select(t('Langue'), 'langue', [['fr', 'Français'], ['en', 'English']], langue(), (e) => { changerLangue((e.target as HTMLSelectElement).value as Langue); rendre(); })}${select(t('Pays principal'), 'pays', PAYS, pays, (e) => { pays = (e.target as HTMLSelectElement).value; rendre(); })}${
      calendrierDisponible(pays) ? nothing : notice(pays === 'OTHER' ? t('Sans pays couvert, il n’y aura pas d’échéance vaccinale automatique.') : t('Le calendrier vaccinal de ce pays n’est pas encore disponible : il n’y aura pas d’échéance automatique.'))}`, t('Continuer')));
}
function etapePin(pays: string): void {
  feuille(t('Protégez votre carnet'), () => html`${intro(t('Choisissez un PIN de 4 à 6 chiffres.'))}${form((v) => { verifierPins(v); etapeProfil(pays, v.pin); },
    html`${champsPin()}${notice(t('Ce PIN est irremplaçable : en cas d’oubli, et sans sauvegarde, vos données sont définitivement perdues.'))}${accord(t('J’ai compris que mon PIN ne peut pas être récupéré.'))}`, t('Continuer'))}`, true);
}
function etapeProfil(pays: string, pin: string): void {
  feuille(t('Votre premier profil'), () => form(async (v) => {
    verifierIdentite(v);
    const c = nouveauCompte(langue(), pays);
    c.profils.push(creerProfil({ prenom: v.prenom, nom: v.nom, lien: 'Moi', dateNaissance: v.naissance, sexe: v.sexe as Sexe, pays, titulaire: true }));
    if (ui.illisible) { await effacerTout(); ui.illisible = false; }
    await creer(c, pin);
    await ouvrirCarnet(c, null);
    toast(t('Bienvenue dans votre carnet !'));
    void CarnetNatif.notificationsDemander().then(() => CarnetNatif.notificationsEtat()).then((n) => { ui.notifBloquees = n.permission !== 'granted'; rendre(); });
  }, html`${champsIdentite()}${champNaissance()}${accord(t('J’accepte que ces données de santé soient enregistrées, chiffrées, sur ce téléphone uniquement.'))}`, t('Ouvrir mon carnet')), true);
}

// ——— Verrouillage ———
const longueurs = () => (ui.demo ? [PIN_DEMO.length] : longueursPin());
export function lock() {
  const max = Math.max(...longueurs());
  return html`<div class="lock-view"><div class="mark">${I('lock', 'ic-lg')}</div><h2>${t('Votre carnet est protégé')}</h2><p class="intro">${ui.occupe === 'pin' ? t('Ouverture…') : t('Saisissez votre code PIN.')}</p><div class="pin-dots">${Array.from({ length: max }, (_, i) => html`<span class=${i < ui.pin.length ? 'filled' : ''}></span>`)}</div><div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((n) => (n ? html`<button @click=${() => void touche(n)} aria-label=${n === '⌫' ? t('Effacer') : n}>${n}</button>` : html`<button disabled></button>`))}</div>${
    lireTrousseau()?.affichage.biometrie ? btn(t('Biométrie'), () => void biometrie(), 'btn full secondary', 'finger') : nothing}${btn(t('Urgence'), () => void ouvrirUrgence(), 'btn full danger', 'emergency')}</div>`;
}
let saisies: Promise<void> = Promise.resolve(), essaiCompte = false;
/** Les touches sont traitées dans l'ordre, y compris pendant la vérification d'un PIN plus court. */
export const touche = (k: string): Promise<void> => (saisies = saisies.then(() => traiterTouche(k)).catch(() => {}));
async function traiterTouche(k: string): Promise<void> {
  if (ui.page !== 'lock' || ui.occupe === 'bio') return;
  if (k === '⌫') { ui.pin = ui.pin.slice(0, -1); essaiCompte = false; rendre(); return; }
  if (!ui.pin) essaiCompte = false;
  if (!essaiCompte) {
    const s = await tempsAttente();
    if (s) { ui.pin = ''; toast(t('Patientez encore {n} secondes avant de réessayer.', { n: s })); return; }
  }
  ui.pin += k; rendre();
  const l = longueurs(), pin = ui.pin, fin = pin.length >= Math.max(...l);
  if (!l.includes(pin.length)) return;
  ui.occupe = 'pin'; rendre();
  try {
    const r = pinValide(pin) ? await ouvrirParPin(pin) : null;
    if (r) { ui.occupe = ''; await ouvrirCarnet(await lireEtat(), r.profilId); return; }
    // Un seul échec compté par saisie, même si un PIN plus long est encore en cours de frappe.
    const n = essaiCompte ? await tempsAttente() : await noterEchec('echecs', 5);
    essaiCompte = true;
    if (!fin) return;
    ui.pin = '';
    toast(n ? t('Trop d’essais. Patientez {n} secondes.', { n }) : t('PIN incorrect.'));
  } finally { ui.occupe = ''; rendre(); }
}
export async function biometrie(): Promise<void> {
  if (ui.occupe || ui.page !== 'lock') return;
  ui.occupe = 'bio';
  try { const r = await ouvrirParBiometrie(t('Ouvrir mon carnet'), t('Utiliser le PIN')); ui.occupe = ''; await ouvrirCarnet(await lireEtat(), r.profilId); }
  catch { toast(t('Utilisez votre code PIN.')); } finally { ui.occupe = ''; rendre(); }
}
