import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import type { Langue, Theme } from '../../domaine/types';
import { derniereSauvegarde, profilsActifs } from '../../domaine/profils';
import { horsSilence } from '../../domaine/traitements';
import { calendrierDisponible, PAYS } from '../../domaine/referentiels';
import { definirPin, effacerTout, reglerBiometrie, verifierPinTitulaire } from '../../donnees/coffre';
import { viderCache } from '../../donnees/fichiers';
import { preparerExport } from '../../donnees/sauvegarde';
import { exporterHtml } from '../export';
import { changerLangue, t } from '../../i18n';
import { accord, attente, badge, btn, fmtInstant, form, info, input, interrupteur, intro, notice, profilesBar, Refus, row, section, select, tile } from '../composants';
import { aller, appliquerTheme, C, enregistrer, estTitulaire, fermerFeuille, feuille, rendre, toast, ui, verrouiller } from '../etat';
import { champsPin, verifierPins } from './foyer';

const THEMES: Record<Theme, string> = { light: 'Mode clair', dark: 'Mode sombre', auto: 'Système' };
export function settings() {
  const c = C(), n = profilsActifs(c).length, s = derniereSauvegarde(c), tit = estTitulaire();
  return html`${profilesBar()}${tit ? html`${section(t('Mon application'))}${row('users', t('Mon foyer'), n > 1 ? t('{n} membres', { n }) : t('{n} membre', { n }), () => aller('family'))}${row('cloud', t('Sauvegarde et restauration'), s ? fmtInstant(s.le) : t('Sauvegarde manuelle'), () => aller('backup'), 'blue')}` : nothing}${row('emergency', t('Mode urgence'), t('Gérer les accès vitaux'), () => aller('emergency'), 'red')}${
    section(t('Préférences'))}${tit ? row('bell', t('Notifications et silence'), t('Rappels des traitements et vaccins'), notificationSettings) : nothing}${row('sun', t('Apparence'), t(THEMES[c.theme]), themeSheet, 'peach')}${row('settings', t('Langue et pays'), `${c.langue === 'fr' ? 'Français' : 'English'} · ${t(PAYS.find(([k]) => k === c.pays)![1])}`, languageSheet)}${
    section(t('Confidentialité'))}${row('lock', t('Verrouiller le carnet'), t('Automatique après {n} min d’inactivité', { n: c.verrouMinutes }), () => verrouiller())}${tit ? html`${row('finger', t('PIN et biométrie'), c.biometrie ? t('Biométrie activée') : t('Changer le PIN, activer la biométrie'), securite)}${row('shield', t('Vos données'), t('Consulter, exporter ou effacer'), () => aller('data'))}${row('history', t('Revoir l’accueil initial'), t('Parcours de premier lancement'), () => { ui.revoir = true; aller('welcome'); })}` : nothing}${
    info(t('Tout reste sur ce téléphone'), t('Carnet chiffré, sans compte en ligne ni collecte de données.'))}<p class="intro" style="text-align:center">${t('Version {v}', { v: __VERSION__ })}</p>`;
}
function themeSheet(): void {
  feuille(t('Apparence'), () => html`${(['light', 'dark', 'auto'] as Theme[]).map((x) => row(x === 'dark' ? 'moon' : 'sun', t({ light: 'Clair', dark: 'Sombre', auto: 'Système' }[x]), '', async () => { C().theme = x; appliquerTheme(); fermerFeuille(); await enregistrer(false); }, '', x === C().theme ? badge(t('Actif')) : ''))}`);
}
export function notificationSettings(): void {
  const c = C();
  feuille(t('Rappels et notifications'), () => html`${ui.notifBloquees ? html`${notice(t('Le téléphone bloque les notifications de cette application.'))}${btn(t('Ouvrir les réglages'), () => void CarnetNatif.reglagesNotifications(), 'btn full secondary', 'bell')}` : nothing}${ui.alarmesInexactes ? html`${notice(t('Pour des rappels à l’heure exacte, autorisez les alarmes. Sans cela, le téléphone peut les retarder de quelques minutes.'))}${btn(t('Autoriser les rappels à l’heure'), () => void CarnetNatif.reglagesAlarmes(), 'btn full secondary', 'clock')}` : nothing}${form(async (v) => {
    c.rappelsActifs = !!v.actifs; c.silence = { de: v.de, a: v.a };
    for (const p of c.profils) for (const x of p.prises) if (x.statut === 'Planifiée') x.notifiee = horsSilence(x.prevue, c.silence);
    fermerFeuille(); await enregistrer(false);
    if (c.rappelsActifs && !ui.demo) await CarnetNatif.notificationsDemander();
    toast(t('Préférences mises à jour.'));
  }, html`${interrupteur(t('Rappels activés'), 'actifs', c.rappelsActifs)}${input(t('Début de la plage de silence'), 'de', { type: 'time', valeur: c.silence.de, requis: true })}${input(t('Fin de la plage de silence'), 'a', { type: 'time', valeur: c.silence.a, requis: true })}${info(t('Pendant le silence'), t('Les rappels attendent la fin de la plage. Deux heures identiques désactivent le silence.'), 'bell')}`)}`);
}
function languageSheet(): void {
  const c = C();
  feuille(t('Langue et pays'), () => form(async (v) => {
    const ancien = c.pays;
    c.langue = v.langue as Langue; changerLangue(c.langue);
    if (estTitulaire() && v.pays !== ancien) {
      c.pays = v.pays;
      if (c.profils.some((p) => p.pays !== c.pays)) { await enregistrer(); majCalendriers(); return; }
    }
    fermerFeuille(); await enregistrer(); toast(t('Préférences mises à jour.'));
  }, html`${select(t('Langue'), 'langue', [['fr', 'Français'], ['en', 'English']], c.langue)}${estTitulaire() ? select(t('Pays principal'), 'pays', PAYS, c.pays) : nothing}`));
}
/** US-02 : le changement de pays propose la mise à jour du calendrier, profil par profil. */
function majCalendriers(): void {
  const c = C();
  feuille(t('Calendriers vaccinaux'), () => html`${calendrierDisponible(c.pays) ? nothing : notice(t('Aucun calendrier vaccinal n’est encore disponible pour ce pays : il n’y aura pas d’échéance automatique.'))}${intro(t('Quels profils doivent suivre le calendrier du nouveau pays ?'))}${form(async (v) => {
    for (const p of c.profils) if (v[p.id]) p.pays = c.pays;
    fermerFeuille(); await enregistrer(); toast(t('Préférences mises à jour.'));
  }, c.profils.filter((p) => p.pays !== c.pays).map((p) => interrupteur(`${p.prenom} ${p.nom}`, p.id, false)) as never)}`);
}
function securite(): void {
  const c = C();
  feuille(t('PIN et biométrie'), () => html`${row('lock', t('Changer le PIN'), t('4 à 6 chiffres'), changerPin)}${row('finger', c.biometrie ? t('Désactiver la biométrie') : t('Activer la biométrie'), t('Ouvre le carnet avec vos droits de titulaire'), async () => {
    if (ui.demo) { toast(t('Indisponible dans la démo.')); return; }
    if (!c.biometrie && !(await CarnetNatif.biometrieDisponible()).disponible) { toast(t('Aucune empreinte ni aucun visage n’est enregistré sur ce téléphone.')); return; }
    try { await reglerBiometrie(!c.biometrie, t('Activer la biométrie'), t('Annuler')); c.biometrie = !c.biometrie; await enregistrer(false); toast(c.biometrie ? t('Biométrie activée.') : t('Biométrie désactivée.')); }
    catch { toast(t('La biométrie n’a pas été activée.')); }
  }, 'blue')}${form(async (v) => { c.verrouMinutes = Number(v.minutes); fermerFeuille(); await enregistrer(false); toast(t('Préférences mises à jour.')); }, select(t('Verrouillage après inactivité'), 'minutes', [['1', '1 minute'], ['2', '2 minutes'], ['5', '5 minutes'], ['10', '10 minutes']], String(c.verrouMinutes)))}`);
}
function changerPin(): void {
  feuille(t('Changer le PIN'), () => form(async (v) => {
    if (ui.demo) { fermerFeuille(); toast(t('Indisponible dans la démo.')); return; }
    if (!(await verifierPinTitulaire(v.ancien))) throw new Refus(t('PIN incorrect.'));
    verifierPins(v);
    if (!(await definirPin(null, v.pin))) throw new Refus(t('Choisissez un autre code.'));
    fermerFeuille(); toast(t('PIN enregistré.'));
  }, html`${input(t('PIN actuel'), 'ancien', { type: 'password', clavier: 'numeric', longueur: 6, requis: true })}${champsPin()}${notice(t('En cas d’oubli du PIN, seule une sauvegarde avec sa phrase permet de retrouver le carnet.'))}`));
}

// ——— Vos données (US-51) ———
export function dataPage() {
  if (!estTitulaire()) return nothing;
  const c = C(), somme = (f: (p: (typeof c.profils)[0]) => number) => c.profils.reduce((a, p) => a + f(p), 0);
  const ligne = (ico: 'heart' | 'syringe' | 'pill' | 'emergency', titre: string, sous: string, coul = '') => html`<div class="rowbtn">${tile(ico, coul)}<div class="rowtext"><h3>${titre}</h3><p>${sous}</p></div></div>`;
  return html`<div class="card"><div class="line">${tile('shield')}<div class="grow"><h3>${t('Vos informations vous appartiennent')}</h3><p>${t('Tout est chiffré et conservé uniquement sur ce téléphone.')}</p></div></div></div>${row('users', t('Profils'), t('{n} profils : identité, date de naissance, photo', { n: c.profils.length }), () => aller('family'))}${
    ligne('heart', t('Informations de santé'), t('{n} allergies, pathologies, antécédents et contacts', { n: somme((p) => p.allergies.length + p.pathologies.length + p.antecedents.length + p.contacts.length) }))}${ligne('syringe', t('Vaccinations'), t('{n} doses enregistrées', { n: somme((p) => p.doses.length) }), 'blue')}${ligne('pill', t('Traitements'), t('Traitements : {n} · prises : {m}', { n: somme((p) => p.traitements.length), m: somme((p) => p.prises.length) }), 'peach')}${
    row('file', t('Documents'), t('{n} documents photographiés', { n: somme((p) => p.documents.length) }), () => aller('docs'), 'lilac')}${ligne('emergency', t('Journal des accès d’urgence'), t('{n} accès enregistrés', { n: somme((p) => p.acces.length) }), 'red')}${
    row('download', t('Exporter mes données'), t('Archive lisible : données et photos'), exporter)}${row('cloud', t('Sauvegarde chiffrée'), t('Pour changer de téléphone'), () => aller('backup'), 'blue')}${btn(t('Effacer le compte'), effacer, 'btn full danger', 'trash')}${
    info(t('Rien chez l’éditeur'), t('Nous ne détenons aucune de vos données : il n’y a rien à nous demander, tout se gère ici.'))}`;
}
function exporter(): void {
  if (ui.demo) { toast(t('Indisponible dans la démo.')); return; }
  feuille(t('Exporter mes données'), () => html`${notice(t('Ce fichier n’est pas chiffré : toute personne qui l’ouvre peut lire votre carnet. Conservez-le en lieu sûr.'))}${form(async () => {
    let etape = t('Préparation de l’archive…');
    ui.occupe = 'export';
    feuille(t('Exporter mes données'), () => attente(etape), true);
    try {
      const a = await preparerExport(C(), exporterHtml(C()), (r) => { etape = `${t('Préparation de l’archive…')} ${Math.round(r * 100)} %`; rendre(); });
      const r = await CarnetNatif.enregistrerFichier({ chemin: a.chemin, nom: a.nom, mime: 'application/zip' });
      fermerFeuille(); toast(r.annule ? t('Export annulé.') : t('Export enregistré.'));
    } catch { fermerFeuille(); toast(t('L’export n’a pas abouti. Réessayez.')); } finally { ui.occupe = ''; await viderCache(); }
  }, accord(t('J’ai compris que l’archive est lisible sans code.')), t('Créer l’archive'))}`);
}
function effacer(): void {
  if (ui.demo) { toast(t('Indisponible dans la démo.')); return; }
  feuille(t('Effacement définitif'), () => html`${notice(t('Cette action efface définitivement tous les profils, documents et photos de ce téléphone. Elle est irréversible.'))}${intro(t('Vos sauvegardes externes ne sont pas effacées : supprimez vous-même les fichiers « carnet-sante-….csm » dans Google Drive ou dans vos dossiers.'))}${form(async (v) => {
    if (v.mot.trim().toUpperCase() !== t('EFFACER')) throw new Refus(t('Saisissez EFFACER.'));
    await effacerTout();
    location.reload();
  }, html`${input(t('Tapez EFFACER'), 'mot', { requis: true })}${accord(t('Je comprends que mes données seront perdues.'))}`, t('Effacer définitivement'))}`);
}
