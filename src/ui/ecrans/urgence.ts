import { html, nothing } from 'lit-html';
import qrcode from 'qrcode-generator';
import { CarnetNatif } from 'carnet-natif';
import type { ChampUrgence } from '../../domaine/types';
import { maintenantISO } from '../../domaine/dates';
import { teinte, uuid } from '../../domaine/profils';
import { CHAMPS, construireVueTiers, contenuQR, preselection, type VueTiers } from '../../domaine/urgence';
import { lireUrgence } from '../../donnees/coffre';
import { fichierTemporaire, viderCache } from '../../donnees/fichiers';
import { changerLangue, langue, t } from '../../i18n';
import { accord, area, badge, btn, empty, fmt, fmtInstant, form, I, info, input, interrupteur, intro, notice, profilesBar, Refus, row } from '../composants';
import { aller, aujourdhui, C, compte, consulterUrgence, enregistrer, estTitulaire, fermerFeuille, feuille, P, rendre, toast, ui } from '../etat';

export function emergency() {
  const p = P(), u = p.urgence;
  return html`${profilesBar()}<div class="emergency-top">${I('emergency', 'ic-lg')}<h2>${t('Prêt en cas d’urgence')}</h2><p>${t('Choisissez les informations vitales accessibles sans votre PIN.')}</p></div><div class="card"><div class="line"><div class="grow"><h3>${t('Accès à la fiche urgence')}</h3><p>${u.active ? t('Visible depuis le verrouillage de l’application') : t('Désactivée par défaut')}</p></div>${badge(u.active ? t('Activée') : t('Inactive'), u.active ? '' : 'neutral')}</div>${btn(u.active ? t('Modifier les informations') : t('Configurer ma fiche'), emergencyForm, `btn full ${u.active ? 'secondary' : ''}`, 'shield')}</div>${
    u.qrPerime ? notice(t('Des informations ont changé depuis le dernier QR. Générez-en un nouveau et remplacez les impressions.')) : nothing}${
    row('emergency', t('Prévisualiser la fiche'), t('Voir exactement les champs autorisés'), () => aller('emergencyPreview'), 'red')}${row('qr', t('Carte QR d’urgence'), t('Carte imprimable, lisible sans internet'), qrSheet, 'blue')}${
    estTitulaire() ? row('history', t('Journal des accès'), p.acces.length > 1 ? t('{n} accès enregistrés', { n: p.acces.length }) : t('{n} accès enregistré', { n: p.acces.length }), logSheet) : nothing}${info(t('Vous gardez le contrôle'), t('Le dossier complet et les documents ne sont jamais proposés dans la vue publique.'))}${
    u.active ? btn(t('Désactiver l’accès urgence'), disableEmergency, 'btn full danger') : nothing}`;
}

const lireChamps = (v: Record<string, string>) => CHAMPS.filter(([c]) => v[c]).map(([c]) => c);
function emergencyForm(): void {
  const p = P(), u = p.urgence;
  let champs: ChampUrgence[] = u.active ? [...u.champs] : preselection(p), langues = u.langues, directives = u.directives;
  const suivre = (e: Event) => {
    const v = Object.fromEntries(new FormData((e.target as HTMLElement).closest('form')!)) as Record<string, string>;
    champs = lireChamps(v); langues = v.langues ?? langues; directives = v.directives ?? directives; rendre();
  };
  feuille(t('Informations visibles'), () => html`${notice(t('Les champs sélectionnés seront visibles sans PIN par toute personne ayant ce téléphone. Ne partagez que les informations strictement nécessaires.'))}${form(async (v) => {
    const choisis = lireChamps(v);
    if (!choisis.length) throw new Refus(t('Sélectionnez au moins un champ.'));
    Object.assign(u, { champs: choisis, langues: (v.langues ?? u.langues).trim(), directives: (v.directives ?? u.directives).trim(), active: true, consentementLe: maintenantISO(), dateMaj: maintenantISO() });
    fermerFeuille(); await enregistrer(); toast(t('Fiche urgence activée.'));
  }, html`<div @change=${suivre}>${CHAMPS.map(([c, l]) => interrupteur(t(l), c, champs.includes(c)))}</div>${champs.includes('language') ? input(t('Langues parlées'), 'langues', { valeur: u.langues, longueur: 120, change: suivre }) : nothing}${champs.includes('directives') ? html`<div @change=${suivre}>${area(t('Directives personnelles'), 'directives', u.directives, 300)}</div>` : nothing}<div class="list-heading">${t('Ce qu’un tiers verra')}</div>${
    champs.length ? vitalHtml(construireVueTiers({ ...p, urgence: { ...u, langues, directives } }, '', champs)) : intro(t('Aucun champ sélectionné.'))}${accord(t('J’autorise l’accès sans déverrouillage à ces informations.'))}`, u.active ? t('Enregistrer') : t('Activer la fiche'))}`);
}
function disableEmergency(): void {
  feuille(t('Désactiver la fiche ?'), () => html`${intro(t('Elle ne sera plus proposée depuis l’écran verrouillé. Les QR déjà imprimés restent lisibles : détruisez-les si nécessaire.'))}${btn(t('Désactiver'), async () => { P().urgence.active = false; fermerFeuille(); await enregistrer(); toast(t('Fiche désactivée.')); }, 'btn danger full')}`);
}

/** Composant unique, partagé par l'aperçu du titulaire et la vue du tiers (US-40). */
export function vitalHtml(v: VueTiers) {
  return html`<div class="card emergency-view">${v.champs.map(({ champ, valeurs }) => html`<div class="vital"><small>${t(CHAMPS.find(([c]) => c === champ)![1])}</small><b>${valeurs.length ? valeurs.map((x, i) => html`${i ? html`<br>` : nothing}${x}`) : t('Non renseigné')}</b></div>`)}</div>`;
}
const enTete = (v: VueTiers) => html`<div class="emergency-top">${I('emergency')}<h2>${v.nom}</h2><p>${t('Né(e) le {d}', { d: fmt(v.naissance) })}<br>${t('Mis à jour le {d}', { d: fmtInstant(v.dateMaj) })}</p></div>`;

export function emergencyPreview() {
  const p = P(), v = construireVueTiers(p, teinte(p.lien));
  return html`${p.urgence.active ? nothing : notice(t('Fiche non activée. Cet aperçu n’est pas accessible sans PIN.'))}<div class="tiers">${enTete(v)}${v.champs.length ? vitalHtml(v) : empty('shield', t('Aucun champ sélectionné.'))}</div>${btn(t('Modifier les champs'), () => { aller('emergency'); emergencyForm(); }, 'btn full secondary')}`;
}

// ——— Accès d'un tiers, sans PIN ———
let fiches: VueTiers[] = [], ouverte: VueTiers | null = null;
export async function ouvrirUrgence(): Promise<void> {
  fiches = compte ? C().profils.filter((p) => p.urgence.active && !p.estArchive).map((p) => construireVueTiers(p, teinte(p.lien))) : await lireUrgence();
  ouverte = null;
  aller('emergencyPublic');
}
async function consulter(v: VueTiers): Promise<void> {
  // Journalisé avant l'affichage : même une consultation interrompue laisse une trace (D-08).
  if (!ui.demo) await consulterUrgence(v.id);
  ouverte = v; ui.remonter = true; rendre();
}
const basculeLangue = () => btn(langue() === 'fr' ? 'English' : 'Français', () => { changerLangue(langue() === 'fr' ? 'en' : 'fr'); rendre(); }, 'mini-btn secondary');
export function emergencyPublic() {
  const v = ouverte;
  if (v) return html`<div class="tiers">${enTete(v)}${v.contacts.map((c, i) => html`<a class="btn full ${i ? 'secondary' : ''}" style="text-decoration:none" href="tel:${c.telephone.replace(/[^\d+*#]/g, '')}">${I('phone', 'ic-sm')}${t('Appeler {nom}', { nom: c.nom })} (${t(c.relation)})</a>`)}<div style="height:12px"></div>${vitalHtml(v)}</div><div class="actions">${basculeLangue()}${btn(t('Autres fiches'), () => { ouverte = null; rendre(); }, 'mini-btn ghost')}</div>${btn(compte ? t('Retour') : t('Retour au verrouillage'), () => aller(compte ? 'home' : 'lock'), 'btn full ghost', 'lock')}`;
  return html`<div class="emergency-top">${I('emergency')}<h2>${t('Fiche urgence')}</h2><p>${t('Informations autorisées par le titulaire, sans accès au carnet médical.')}</p></div>${fiches.length ? fiches.map((x) => row('user', x.nom, t('Afficher les informations vitales'), () => void consulter(x), 'red')) : empty('shield', t('Aucune fiche urgence activée sur cet appareil.'))}<div class="actions">${basculeLangue()}</div>${btn(t('Retour au verrouillage'), () => aller(compte ? 'home' : 'lock'), 'btn full ghost', 'lock')}`;
}

// ——— QR autonome ———
export function creerQR(texte: string) {
  qrcode.stringToBytes = (s: string) => [...new TextEncoder().encode(s)];
  const q = qrcode(0, 'M');
  q.addData(texte, 'Byte'); q.make();
  return q;
}
function dessinerQR(texte: string, nom: string, date: string): HTMLCanvasElement {
  const q = creerQR(texte), n = q.getModuleCount(), m = Math.max(4, Math.floor(960 / (n + 8))), L = (n + 8) * m, c = document.createElement('canvas');
  c.width = L; c.height = L + 190;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * m, (i + 4) * m, m, m);
  x.textAlign = 'center'; x.fillStyle = '#ad4949'; x.font = 'bold 44px sans-serif'; x.fillText('URGENCE / EMERGENCY', L / 2, L + 32, L - 40);
  x.fillStyle = '#162c2d'; x.font = 'bold 40px sans-serif'; x.fillText(nom, L / 2, L + 90, L - 40);
  x.font = '30px sans-serif'; x.fillText(date, L / 2, L + 140, L - 40);
  return c;
}
/** RG-URG-04 : l'avertissement précède toujours la génération et l'export. */
export function qrSheet(): void {
  const p = P();
  if (!p.urgence.active) { toast(t('Activez d’abord la fiche urgence.')); return; }
  feuille(t('Carte d’urgence QR'), () => html`${notice(t('Toute personne en possession de la carte peut lire les données autorisées, sans code et sans internet.'))}${form(async () => {
    p.acces.push({ id: uuid(), le: maintenantISO(), canal: 'QRGenere' });
    Object.assign(p.urgence, { qrGenereLe: maintenantISO(), qrPerime: false, consentementLe: maintenantISO() });
    await enregistrer(); montrerQR();
  }, accord(t('J’ai compris et je souhaite générer la carte.')), t('Générer le QR'))}`);
}
function montrerQR(): void {
  const p = P(), { texte, tronque } = contenuQR(construireVueTiers(p, ''), aujourdhui()), date = t('Généré le {d}', { d: fmt(aujourdhui()) }), image = dessinerQR(texte, `${p.prenom} ${p.nom}`, date).toDataURL('image/png');
  feuille(t('Carte d’urgence QR'), () => html`${tronque ? notice(t('Le contenu dépasse la capacité du QR : seules les informations prioritaires ci-dessous sont retenues.')) : nothing}<div class="qr"><img src=${image} alt=${t('QR d’urgence')}></div><div class="list-heading">${t('Contenu exact du QR')}</div><div class="card" style="white-space:pre-wrap;font-size:13px;line-height:1.6;overflow-wrap:anywhere">${texte}</div>${btn(t('Enregistrer en image'), async () => {
    const nom = `urgence-${p.prenom.normalize('NFD').replace(/[^a-zA-Z]/g, '') || 'carte'}-${aujourdhui()}.png`, f = fichierTemporaire(nom);
    try {
      await f.ajouter(Uint8Array.from(atob(image.split(',')[1]), (x) => x.charCodeAt(0))); await f.terminer();
      const r = await CarnetNatif.enregistrerFichier({ chemin: f.chemin, nom, mime: 'image/png' });
      if (!r.annule) toast(t('Image enregistrée.'));
    } catch { toast(t('L’image n’a pas pu être enregistrée. Réessayez.')); } finally { await viderCache(); }
  }, 'btn full', 'download')}${info(t('Imprimer ou mettre en fond d’écran'), t('Enregistrez l’image, puis imprimez-la pour le portefeuille, ou choisissez-la comme fond d’écran de verrouillage dans les réglages du téléphone.'), 'image')}`);
}
function logSheet(): void {
  feuille(t('Journal des accès'), () => html`${P().acces.length ? [...P().acces].reverse().slice(0, 200).map((a) => html`<div class="line card">${I(a.canal === 'QRGenere' ? 'qr' : 'history')}<div class="grow"><h3>${a.canal === 'QRGenere' ? t('QR généré') : t('Consultation de la fiche')}</h3><p>${fmtInstant(a.le)}</p></div></div>`) : empty('history', t('Aucun accès enregistré.'))}`);
}
