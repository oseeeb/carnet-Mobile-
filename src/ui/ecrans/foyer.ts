import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import type { Lien, Profil, Sexe } from '../../domaine/types';
import { maintenantISO } from '../../domaine/dates';
import { ageJours, archiver, creerProfil, MAX_PROFILS, naissanceMin, naissanceValide, peutAjouter, pinValide, profilsActifs } from '../../domaine/profils';
import { calendrierDisponible, PAYS } from '../../domaine/referentiels';
import { definirPin } from '../../donnees/coffre';
import { t } from '../../i18n';
import { age, ajouterMembre, avatar, badge, btn, form, input, intro, lien, Refus, row, section, select } from '../composants';
import { aller, aujourdhui, C, choisirProfil, enregistrer, estTitulaire, fermerFeuille, feuille, P, rendre, toast, ui } from '../etat';
import { avatarDepuis } from '../photos';
import { reprise } from './vaccins';

const LIENS: Lien[] = ['Mon fils', 'Ma fille', 'Conjoint(e)', 'Parent', 'Autre'];
export const SEXES: [string, string][] = [['', 'Choisir'], ['F', 'Féminin'], ['M', 'Masculin'], ['X', 'Autre / ne souhaite pas préciser']];

export function family() {
  const c = C(), archives = c.profils.filter((p) => p.estArchive);
  return html`${intro(t('Chaque membre dispose de son propre carnet. Vous pouvez gérer jusqu’à 10 profils actifs.'))}${profilsActifs(c).map((p) => html`<div class="card"><div class="line">${avatar(p, true)}<div class="grow"><h3>${p.prenom} ${p.nom}</h3><p>${lien(p.lien)} · ${age(p)}</p></div>${
    p.id === P().id ? badge(t('Actif')) : btn(t('Choisir'), () => { choisirProfil(p.id); aller('home'); }, 'mini-btn secondary')}</div><div class="actions">${btn(t('Modifier'), () => profilForm(p), 'mini-btn secondary', 'edit')}${
    p.estTitulaire ? nothing : html`${btn(p.pinPropre ? t('PIN défini') : t('PIN individuel'), () => pinMembre(p), 'mini-btn ghost', 'lock')}${btn(t('Archiver'), () => demanderArchivage(p), 'mini-btn ghost', 'archive')}`}</div></div>`)}${
    btn(t('Ajouter un membre'), ajouterMembre, 'btn full', 'plus')}${archives.length ? html`${section(t('Profils archivés'))}${archives.map((p) => row('archive', `${p.prenom} ${p.nom}`, t('Restaurer le profil'), () => desarchiver(p)))}` : nothing}`;
}

/** Contrôles communs à la création et à la modification (RG-PRF-03). */
export function verifierIdentite(v: Record<string, string>): void {
  if (!v.prenom.trim() || !v.nom.trim()) throw new Refus(t('Indiquez le prénom et le nom.'));
  if (!naissanceValide(v.naissance, aujourdhui())) throw new Refus(t('Vérifiez la date de naissance.'));
  if (!v.sexe) throw new Refus(t('Indiquez le sexe.'));
}
export const champsIdentite = (p?: Profil) => html`${input(t('Prénom'), 'prenom', { valeur: p?.prenom, requis: true, longueur: 80 })}${input(t('Nom'), 'nom', { valeur: p?.nom, requis: true, longueur: 80 })}`;
export const champNaissance = (p?: Profil) => html`${input(t('Date de naissance'), 'naissance', { type: 'date', valeur: p?.dateNaissance, requis: true, max: aujourdhui(), min: naissanceMin(aujourdhui()) })}${select(t('Sexe'), 'sexe', SEXES, p?.sexe ?? '')}`;

export function profilForm(p?: Profil): void {
  let photo = p?.photo;
  const choisirPhoto = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try { photo = await avatarDepuis(f); rendre(); } catch { toast(t('Cette image ne peut pas être lue.')); }
    await CarnetNatif.viderCaptures();
  };
  feuille(p ? t('Modifier le profil') : t('Ajouter un membre'), () => form(async (v) => {
    verifierIdentite(v);
    if (p) {
      const changePays = p.pays !== v.pays;
      Object.assign(p, { prenom: v.prenom.trim(), nom: v.nom.trim(), dateNaissance: v.naissance, sexe: v.sexe as Sexe, photo, dateMaj: maintenantISO() });
      if (estTitulaire()) Object.assign(p, { lien: p.estTitulaire ? 'Moi' : v.lien, pays: v.pays });
      fermerFeuille(); await enregistrer();
      toast(changePays && estTitulaire() && !calendrierDisponible(p.pays) ? t('Profil enregistré. Aucun calendrier vaccinal n’est disponible pour ce pays.') : t('Profil enregistré.'));
      return;
    }
    if (!peutAjouter(C())) throw new Refus(t('Archivez un profil avant de créer un nouveau membre.'));
    const n = creerProfil({ prenom: v.prenom, nom: v.nom, lien: v.lien as Lien, dateNaissance: v.naissance, sexe: v.sexe as Sexe, pays: v.pays, photo });
    C().profils.push(n);
    choisirProfil(n.id); aller('family'); await enregistrer();
    toast(t('Profil enregistré.'));
    // US-04 : la reprise du carnet est proposée tout de suite pour un enfant.
    if (ageJours(n, aujourdhui()) < 10 * 365 && calendrierDisponible(n.pays)) proposerReprise(n);
  }, html`<label class="field"><span>${t('Photo (facultatif)')}</span><div class="line">${avatar({ prenom: p?.prenom ?? '', nom: p?.nom ?? '', lien: p?.lien ?? 'Autre', photo }, true)}<input type="file" accept="image/*" @change=${choisirPhoto}></div></label>${champsIdentite(p)}${
    estTitulaire() && !p?.estTitulaire ? select(t('Lien avec vous'), 'lien', LIENS, p?.lien ?? 'Mon fils') : nothing}${champNaissance(p)}${
    estTitulaire() ? select(t('Pays du calendrier'), 'pays', PAYS, p?.pays ?? C().pays) : nothing}`));
}
function proposerReprise(p: Profil): void {
  feuille(t('Reprendre le carnet de {nom} ?', { nom: p.prenom }), () => html`${intro(t('Photographiez le carnet papier, puis cochez les doses déjà reçues. Vous pouvez arrêter et reprendre à tout moment.'))}${
    btn(t('Reprendre le carnet papier'), () => { aller('vaccines'); reprise(); }, 'btn full', 'camera')}${btn(t('Plus tard'), fermerFeuille, 'btn full ghost')}`);
}

function demanderArchivage(p: Profil): void {
  feuille(t('Archiver ce profil ?'), () => html`${intro(t('Son carnet reste conservé. Vous pourrez le réactiver depuis Mon foyer.'))}${btn(t('Archiver'), async () => {
    archiver(p);
    if (!ui.demo) await definirPin(p.id, null);
    p.pinPropre = false;
    if (P().id === p.id) choisirProfil(C().profils.find((x) => x.estTitulaire)!.id);
    fermerFeuille(); await enregistrer(); toast(t('Profil archivé.'));
  }, 'btn danger full', 'archive')}${btn(t('Annuler'), fermerFeuille, 'btn full ghost')}`);
}
async function desarchiver(p: Profil): Promise<void> {
  if (!peutAjouter(C())) { toast(t('Maximum de {n} profils actifs.', { n: MAX_PROFILS })); return; }
  p.estArchive = false; await enregistrer(); toast(t('Profil réactivé.'));
}

export const champsPin = () => html`${input(t('Code PIN'), 'pin', { type: 'password', clavier: 'numeric', motif: '[0-9]{4,6}', longueur: 6, requis: true })}${input(t('Confirmer le PIN'), 'confirmation', { type: 'password', clavier: 'numeric', motif: '[0-9]{4,6}', longueur: 6, requis: true })}`;
export function verifierPins(v: Record<string, string>): void {
  if (!pinValide(v.pin)) throw new Refus(t('Le PIN doit contenir de 4 à 6 chiffres.'));
  if (v.pin !== v.confirmation) throw new Refus(t('Les deux saisies ne correspondent pas.'));
}
/** US-07 */
function pinMembre(p: Profil): void {
  feuille(t('PIN de {nom}', { nom: p.prenom }), () => html`${intro(t('Avec ce code, {nom} ouvre uniquement son propre carnet. Sans code, seul votre PIN donne accès à ce profil.', { nom: p.prenom }))}${form(async (v) => {
    verifierPins(v);
    if (!ui.demo && !(await definirPin(p.id, v.pin))) throw new Refus(t('Choisissez un autre code.'));
    p.pinPropre = true; fermerFeuille(); await enregistrer(); toast(t('PIN enregistré.'));
  }, champsPin())}${p.pinPropre ? btn(t('Retirer ce PIN'), async () => {
    if (!ui.demo) await definirPin(p.id, null);
    p.pinPropre = false; fermerFeuille(); await enregistrer(); toast(t('PIN retiré.'));
  }, 'btn full danger') : nothing}`);
}
