import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import { VERSION_SCHEMA, type Sauvegarde } from '../../domaine/types';
import { derniereSauvegarde, uuid } from '../../domaine/profils';
import { maintenantISO } from '../../domaine/dates';
import { aPhrase, attente as tempsAttente, enregistrerPhrase, noterEchec, oublierEchecs, ouvrirParPhrase } from '../../donnees/coffre';
import { viderCache } from '../../donnees/fichiers';
import { ErreurSauvegarde, genererPhrase, MIME, normaliserPhrase, preparerSauvegarde, restaurer, verifierFichier, type EnTete } from '../../donnees/sauvegarde';
import { langue, t } from '../../i18n';
import { accord, attente, badge, btn, fmtInstant, form, I, info, input, intro, notice, Refus, row, section, select, tailleFichier, tile } from '../composants';
import { aller, C, compte, enregistrer, estTitulaire, fermerFeuille, feuille, ouvrirCarnet, rendre, toast, ui } from '../etat';
import { oublierPhotos } from '../photos';
import { champsPin, verifierPins } from './foyer';

const pourcent = (n: number) => `${Math.round(n * 100)} %`;
export function backup() {
  if (!estTitulaire()) return nothing;
  const s = derniereSauvegarde(C());
  return html`<div class="hero"><span class="kicker">${t('Carnet familial')}</span><h2>${t('Gardez vos souvenirs santé')}</h2><p>${t('Préservez le carnet en cas de changement de téléphone.')}</p><div class="sculpture">${I('cloud')}</div></div><div class="card"><div class="line">${tile('shield')}<div class="grow"><h3>${t('Dernière sauvegarde')}</h3><p>${s ? `${fmtInstant(s.le)} · ${tailleFichier(s.taille)}` : t('Aucune sauvegarde pour le moment')}</p></div>${badge(s ? t('Vérifiée') : t('À faire'), s ? '' : 'warn')}</div>${btn(t('Créer une sauvegarde'), () => backupFlow(), 'btn full', 'cloud')}</div>${
    row('download', t('Fichier local'), t('Choisir un dossier sur cet appareil'), () => backupFlow('FichierLocal'))}${row('cloud', t('Google Drive'), t('Votre cloud personnel'), () => backupFlow('CloudPersonnel'), 'blue')}${
    section(t('Nouvel appareil'))}${row('history', t('Restaurer une sauvegarde'), t('Importer un fichier avec la phrase de récupération'), () => aller('restore'))}${
    C().sauvegardes.length ? html`${section(t('Historique'))}${[...C().sauvegardes].reverse().slice(0, 5).map((x) => html`<div class="line card"><div class="grow"><h3>${fmtInstant(x.le)}</h3><p>${x.destination === 'FichierLocal' ? t('Fichier local') : t('Google Drive')} · ${tailleFichier(x.taille)}</p></div>${badge(t(x.statut), x.statut === 'Réussie' ? '' : 'red')}</div>`)}` : nothing}${
    info(t('Chiffré avant de quitter le téléphone'), t('Sans votre phrase de récupération, personne ne peut lire ce fichier : ni Google, ni l’éditeur de l’application.'))}`;
}

function backupFlow(dest: Sauvegarde['destination'] = 'FichierLocal'): void {
  if (ui.demo) { toast(t('La sauvegarde n’est pas disponible dans la démo.')); return; }
  let d = dest;
  feuille(t('Sauvegarde du carnet'), () => form(async (v) => {
    const destination = v.destination as Sauvegarde['destination'];
    if (aPhrase()) await lancer(destination); else phrase(destination);
  }, html`${select(t('Destination'), 'destination', [['FichierLocal', 'Fichier local'], ['CloudPersonnel', 'Google Drive personnel']], dest, (e) => { d = (e.target as HTMLSelectElement).value as typeof d; rendre(); })}${
    d === 'FichierLocal' ? notice(t('Un fichier gardé sur ce téléphone disparaît avec lui. Copiez-le aussi sur un autre support.')) : notice(t('À l’étape suivante, choisissez « Drive » dans la liste des emplacements. L’envoi est assuré par l’application Google Drive, y compris ses réglages Wi-Fi.'))}${
    info(t('Sauvegarde familiale'), t('Tous les profils, données et photos sont inclus dans le fichier chiffré.'))}`, t('Continuer')));
}
/** RG-SAU-02 : présentée une seule fois. */
function phrase(destination: Sauvegarde['destination']): void {
  const mots = genererPhrase(langue());
  feuille(t('Phrase de récupération'), () => html`${notice(t('Notez ces mots sur papier, hors du téléphone. Ils ne seront plus jamais affichés. Sans eux, la sauvegarde est indéchiffrable, même par nous.'))}<div class="card phrase">${mots.join(' · ')}</div>${form(async () => {
    await enregistrerPhrase(normaliserPhrase(mots.join(' ')));
    await lancer(destination);
  }, accord(t('Je l’ai notée hors de ce téléphone.')), t('Continuer'))}`, true);
}
async function lancer(destination: Sauvegarde['destination']): Promise<void> {
  const c = C();
  let etape = t('Chiffrement du carnet…');
  ui.occupe = 'sauvegarde';
  feuille(t('Sauvegarde du carnet'), () => attente(etape), true);
  const s: Sauvegarde = { id: uuid(), le: maintenantISO(), destination, taille: 0, statut: 'EnCours', versionSchema: VERSION_SCHEMA, empreinte: '' };
  try {
    const a = await preparerSauvegarde(c, (r) => { etape = `${t('Chiffrement du carnet…')} ${pourcent(r)}`; rendre(); });
    Object.assign(s, { taille: a.taille, empreinte: a.empreinte });
    etape = t('Enregistrement et vérification…'); rendre();
    let r = await CarnetNatif.enregistrerFichier({ chemin: a.chemin, nom: a.nom, mime: MIME });
    if (r.annule) { fermerFeuille(); toast(t('Sauvegarde annulée.')); return; }
    if (r.empreinte !== a.empreinte) throw new ErreurSauvegarde('corrompu');
    s.statut = 'Réussie'; s.le = maintenantISO();
    c.sauvegardes.push(s);
    await enregistrer(false); fermerFeuille();
    toast(t('Sauvegarde vérifiée : {t}.', { t: tailleFichier(s.taille) }));
  } catch (e) {
    s.statut = 'Échouée'; c.sauvegardes.push(s); await enregistrer(false);
    const espace = e instanceof ErreurSauvegarde && e.motif === 'espace';
    feuille(t('Sauvegarde non terminée'), () => html`${notice(espace ? t('Il n’y a pas assez d’espace libre sur le téléphone pour préparer le fichier.') : t('La copie n’a pas pu être vérifiée (espace insuffisant ou connexion interrompue ?). Taille du fichier : {t}. Supprimez la copie incomplète et recommencez.', { t: tailleFichier(s.taille) }))}${btn(t('Recommencer'), () => void lancer(destination), 'btn full', 'cloud')}${btn(t('Fermer'), fermerFeuille, 'btn full ghost')}`);
  } finally { ui.occupe = ''; await viderCache(); }
}

// ——— Restauration ———
let fichier: File | null = null, entete: EnTete | null = null, erreur = '', etape = '';
export function oublierRestauration(): void { fichier = null; entete = null; erreur = ''; etape = ''; }
async function choisir(e: Event): Promise<void> {
  const i = e.target as HTMLInputElement, f = i.files?.[0];
  i.value = '';
  if (!f) return;
  oublierRestauration(); etape = t('Vérification du fichier…'); rendre();
  try { entete = await verifierFichier(f, (r) => { etape = `${t('Vérification du fichier…')} ${pourcent(r)}`; rendre(); }); fichier = f; }
  catch (x) {
    erreur = x instanceof ErreurSauvegarde && x.motif === 'version' ? t('Cette sauvegarde vient d’une version plus récente. Mettez l’application à jour, puis réessayez.')
      : t('Ce fichier est incomplet ou abîmé. Choisissez une autre sauvegarde.');
  }
  etape = ''; rendre();
}
export function restore() {
  return html`<div class="hero"><h2>${t('Retrouvez votre carnet')}</h2><p>${t('Sur un nouveau téléphone, restaurez votre sauvegarde avec votre phrase.')}</p><div class="sculpture">${I('history')}</div></div>${
    compte ? notice(t('Attention : le carnet présent sur ce téléphone sera remplacé par la sauvegarde.')) : nothing}<label class="upload">${I('download', 'ic-lg')}<strong>${entete ? t('Choisir un autre fichier') : t('Choisir la sauvegarde')}</strong><small>${t('Fichier local ou Google Drive · extension .csm')}</small><input type="file" aria-label=${t('Choisir la sauvegarde')} @change=${choisir}></label><div style="height:12px"></div>${etape ? attente(etape) : nothing}${erreur ? notice(erreur) : nothing}${
    entete ? html`<div class="card"><div class="line">${tile('shield')}<div class="grow"><h3>${t('Sauvegarde du {d}', { d: fmtInstant(entete.le) })}</h3><p>${tailleFichier(fichier!.size)}</p></div>${badge(t('Intègre'))}</div></div>${form(ouvrir, html`${input(t('Phrase de récupération'), 'phrase', { requis: true, placeholder: t('Vos six mots, dans l’ordre') })}${compte ? accord(t('Je remplace le carnet présent sur ce téléphone.')) : nothing}`, t('Restaurer'))}${btn(t('J’ai perdu ma phrase'), phrasePerdue, 'btn full ghost')}` : nothing}${btn(t('Retour'), () => { oublierRestauration(); aller(compte ? 'backup' : 'welcome'); }, 'btn full ghost')}`;
}
function phrasePerdue(): void {
  feuille(t('Phrase perdue'), () => html`${intro(t('Cette sauvegarde est indéchiffrable sans sa phrase. Personne ne peut la retrouver, pas même l’éditeur. Si l’ancien téléphone fonctionne encore, le carnet y reste accessible avec votre PIN.'))}${compte ? btn(t('Fermer'), fermerFeuille, 'btn full secondary') : btn(t('Créer un nouveau carnet'), () => { oublierRestauration(); aller('welcome'); }, 'btn full')}`);
}
async function ouvrir(v: Record<string, string>): Promise<void> {
  const s = await tempsAttente('phrase');
  if (s) throw new Refus(t('Patientez encore {n} secondes avant de réessayer.', { n: s }));
  const cle = await ouvrirParPhrase(entete!.recuperation, normaliserPhrase(v.phrase));
  if (!cle) {
    const n = await noterEchec('phrase', 3);
    throw new Refus(n ? t('Phrase incorrecte. Patientez {n} secondes avant de réessayer.', { n }) : t('Phrase incorrecte. Vérifiez les mots et leur ordre.'));
  }
  await oublierEchecs('phrase');
  let avance = '';
  feuille(t('Choisissez un nouveau PIN'), () => (avance ? attente(avance) : html`${intro(t('Votre phrase est correcte. Ce PIN protégera le carnet sur ce téléphone.'))}${form(async (w) => {
    verifierPins(w);
    ui.occupe = 'restauration'; avance = t('Restauration du carnet…'); rendre();
    try {
      const c = await restaurer(fichier!, entete!, cle, w.pin, (r) => { avance = `${t('Restauration du carnet…')} ${pourcent(r)}`; rendre(); });
      oublierRestauration(); oublierPhotos();
      await ouvrirCarnet(c, null); await CarnetNatif.notificationsDemander();
      toast(t('Carnet restauré. Vos rappels sont de nouveau programmés.'));
    } catch (e) { avance = ''; rendre(); throw e; } finally { ui.occupe = ''; }
  }, champsPin(), t('Terminer la restauration'))}`), true);
}
