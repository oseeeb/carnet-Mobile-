import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import type { Prise, Profil } from '../../domaine/types';
import { jourDe, versLocale } from '../../domaine/dates';
import { ageJours, derniereSauvegarde, profilsActifs, rappelSauvegarde } from '../../domaine/profils';
import { prisesDuJour } from '../../domaine/traitements';
import { calendrierDisponible } from '../../domaine/referentiels';
import { suivre } from '../../domaine/vaccins';
import { t } from '../../i18n';
import { age, ajouterMembre, avatar, badge, bandeau, btn, fmtInstant, I, intro, lien, masquer, module, notice, profilesBar, row, section, tile, vuRecemment } from '../composants';
import { aller, aujourdhui, C, choisirProfil, enregistrer, estTitulaire, feuille, P, ui, visibles } from '../etat';
import { captureForm } from './documents';
import { healthForm } from './sante';
import { doseForm, reprise } from './vaccins';
import { boutonsPrise, heurePrise, libellePrise, treatmentForm } from './traitements';
import { notificationSettings } from './reglages';
import { qrSheet } from './urgence';

export const nbDoses = (p: Profil) => (p.doses.length > 1 ? t('{n} doses enregistrées', { n: p.doses.length }) : t('{n} dose enregistrée', { n: p.doses.length }));
export const nbDocuments = (p: Profil) => (p.documents.length > 1 ? t('{n} documents', { n: p.documents.length }) : t('{n} document', { n: p.documents.length }));
export const nbEcheances = (n: number) => (n > 1 ? t('{n} échéances à venir', { n }) : t('{n} échéance à venir', { n }));
const ouverte = (x: Prise) => ['Planifiée', 'Reportée', 'NonConfirmée'].includes(x.statut);

/** US-08 : premiers pas, dans l'ordre du parcours P-01. */
function premiersPas() {
  const c = C();
  if (!estTitulaire() || ui.demo || c.premiersPasMasques) return nothing;
  const enfant = profilsActifs(c).find((p) => ageJours(p, aujourdhui()) < 18 * 365 && !p.doses.length && calendrierDisponible(p.pays));
  const etapes = [
    c.profils.length < 2 && row('users', t('Ajouter un enfant ou un proche'), t('Chaque membre a son propre carnet'), ajouterMembre),
    (enfant || !c.profils.some((p) => p.doses.length)) && row('camera', t('Reprendre un carnet de vaccination'), t('Photo et historique de doses'), () => { if (enfant) choisirProfil(enfant.id); aller('vaccines'); reprise(); }, 'blue'),
    !c.profils.some((p) => p.urgence.active) && row('emergency', t('Activer la fiche urgence'), t('Informations vitales accessibles sans PIN'), () => aller('emergency'), 'red'),
    !derniereSauvegarde(c) && row('cloud', t('Créer une première sauvegarde'), t('Protéger le carnet en cas de perte du téléphone'), () => aller('backup')),
  ].filter(Boolean);
  if (!etapes.length) return nothing;
  return html`${section(t('Premiers pas'), t('Masquer'), () => { c.premiersPasMasques = true; void enregistrer(false); })}${etapes}`;
}
function bandeaux() {
  const c = C();
  if (ui.demo) return nothing;
  const perime = visibles().find((p) => p.urgence.qrPerime && !vuRecemment('qr:' + p.id));
  return html`${ui.notifBloquees && !vuRecemment('notif') ? bandeau('bell', t('Les notifications sont désactivées'), t('Vous ne recevrez pas les rappels de vaccins et de médicaments.'), t('Ouvrir les réglages'),
    async () => { if ((await CarnetNatif.notificationsEtat()).permission === 'prompt') await CarnetNatif.notificationsDemander(); else await CarnetNatif.reglagesNotifications(); }, masquer('notif', () => enregistrer(false))) : nothing}${
    estTitulaire() && rappelSauvegarde(c, new Date()) ? bandeau('cloud', t('Pensez à votre sauvegarde'), t('Votre carnet a changé et la dernière sauvegarde date de plus de 30 jours.'), t('Sauvegarder'), () => aller('backup'), masquer('sauvegarde', () => enregistrer(false))) : nothing}${
    perime && estTitulaire() ? bandeau('qr', t('Le QR d’urgence de {nom} n’est plus à jour', { nom: perime.prenom }), t('Générez-en un nouveau et remplacez les impressions.'), t('Régénérer'), () => { choisirProfil(perime.id); aller('emergency'); qrSheet(); }, masquer('qr:' + perime.id, () => enregistrer(false))) : nothing}`;
}

export function home() {
  const p = P(), ts = prisesDuJour(p, aujourdhui()), faites = ts.filter((x) => x.statut === 'Prise').length, suivante = ts.find(ouverte);
  const aVenir = suivre(p, aujourdhui()).filter((v) => v.statut === 'À venir').length;
  return html`${profilesBar()}<div class="hero photo hasphoto"><span class="kicker">${t('Votre carnet personnel')}</span><h2>${t('Bonjour, {nom} !', { nom: p.prenom })}</h2><p>${
    p.estTitulaire ? t('Prenez soin de vous et de votre famille.') : t('Tout le carnet de {nom} au même endroit.', { nom: p.prenom })}</p>${btn(t('Voir la fiche'), () => aller('health'), 'mini-btn', 'arrow')}<div class="sculpture">${I('heart')}</div></div>
  ${bandeaux()}${premiersPas()}
  ${section(t('Aujourd’hui'), t('Mes rappels'), () => aller('notifications'))}<div class="card today"><div class="line">${tile('pill')}<div class="grow"><h3>${
    ts.length ? t('{n} sur {total} prises confirmées', { n: faites, total: ts.length }) : t('Aucune prise prévue')}</h3><p>${
    suivante ? t('Prochaine prise · {h}', { h: heurePrise(suivante) }) : ts.length ? t('Toutes les prises du jour sont traitées') : t('Votre suivi est prêt')}</p></div>${badge(ts.length ? t('Ce jour') : t('Libre'), ts.length ? '' : 'neutral')}</div>${
    ts.length ? html`<div class="progress"><span style="width:${Math.round((faites / ts.length) * 100)}%"></span></div>` : nothing}${
    suivante ? html`<div class="line" style="margin-top:8px"><div class="grow"><h3>${libellePrise(p, suivante).nom}</h3><p>${libellePrise(p, suivante).dosage}</p></div></div><div class="actions">${boutonsPrise(p, suivante)}</div>`
      : btn(t('Voir les traitements'), () => aller('treatments'), 'mini-btn secondary')}</div>
  ${section(t('Mon carnet'), t('Tout voir'), () => aller('record'))}<div class="grid2">${module('syringe', t('Vaccinations'), aVenir ? nbEcheances(aVenir) : nbDoses(p), () => aller('vaccines'), 'blue')}${
    module('file', t('Documents'), nbDocuments(p), () => aller('docs'), 'lilac')}${module('heart', t('Fiche santé'), t('Informations vitales'), () => aller('health'))}${
    module('emergency', t('Urgence'), p.urgence.active ? t('Fiche activée') : t('Configurer la fiche'), () => aller('emergency'), 'peach')}</div>
  <div class="photo-card"><h3>${t('Votre carnet en consultation')}</h3><p>${t('Retrouvez les documents à montrer au soignant.')}</p>${btn(t('Ouvrir'), () => aller('docs'), 'mini-btn secondary', 'arrow')}</div>`;
}

export function record() {
  const p = P(), actifs = p.traitements.filter((x) => x.statut === 'Actif').length;
  return html`${profilesBar()}<div class="identity-block">${avatar(p, true)}<div><h2>${p.prenom} ${p.nom}</h2><p>${age(p)} · ${p.estTitulaire && !estTitulaire() ? '' : lien(p.lien)}</p></div></div>${
    section(t('Mon dossier'))}${row('heart', t('Fiche santé'), t('Groupe sanguin, allergies et antécédents'), () => aller('health'))}${row('syringe', t('Vaccinations'), nbDoses(p), () => aller('vaccines'), 'blue')}${
    row('file', t('Documents santé'), t('{n} · originaux photographiés', { n: nbDocuments(p) }), () => aller('docs'), 'lilac')}${
    row('pill', t('Traitements'), actifs > 1 ? t('{n} traitements en cours', { n: actifs }) : t('{n} traitement en cours', { n: actifs }), () => aller('treatments'), 'peach')}${
    section(t('Protection'))}${row('emergency', t('Fiche urgence'), p.urgence.active ? t('Activée') : t('Non activée'), () => aller('emergency'), 'red')}${
    estTitulaire() ? row('cloud', t('Sauvegarde'), t('Préserver le carnet familial'), () => aller('backup')) : nothing}`;
}

export function notifications() {
  const ici = versLocale(new Date()), j = aujourdhui(), s = derniereSauvegarde(C());
  return html`${intro(t('Les rappels de votre foyer, au même endroit.'))}${!C().rappelsActifs ? notice(t('Les rappels sont désactivés.')) : nothing}${visibles().map((p) => {
    const v = suivre(p, j).filter((x) => x.statut === 'À venir');
    const prises = p.prises.filter((x) => (x.statut === 'Planifiée' || x.statut === 'Reportée') && jourDe(x.prevue) === j);
    return v.length || prises.length ? html`<div class="list-heading">${p.prenom}</div>${v.length ? row('syringe', t('Vaccinations à venir'), nbEcheances(v.length), () => { choisirProfil(p.id); aller('vaccines'); ui.filtre = 'À venir'; aller('vaccines'); }, 'blue') : nothing}${
      prises.map((x) => row('pill', libellePrise(p, x).nom, `${heurePrise(x)} · ${x.prevue < ici ? t('À confirmer') : t(x.statut)}`, () => { choisirProfil(p.id); aller('treatments'); }, 'peach'))}` : nothing;
  })}${estTitulaire() ? row('cloud', t('Sauvegarder votre carnet'), s ? t('Dernière sauvegarde : {d}', { d: fmtInstant(s.le) }) : t('Créez votre première sauvegarde'), () => aller('backup')) : nothing}${
    btn(t('Réglages des notifications'), () => notificationSettings(), 'btn full secondary', 'settings')}`;
}

export function addMenu() {
  feuille(t('Ajouter au carnet'), () => html`${row('camera', t('Document santé'), t('Photographier ou importer'), () => captureForm(), 'lilac')}${row('syringe', t('Dose de vaccin'), t('Mettre à jour le carnet'), () => doseForm(), 'blue')}${
    row('pill', t('Traitement'), t('Recopier une ordonnance'), () => treatmentForm(), 'peach')}${estTitulaire() ? row('users', t('Membre du foyer'), t('Créer un profil'), ajouterMembre) : nothing}${
    row('heart', t('Information santé'), t('Compléter la fiche'), () => healthForm())}`);
}
