import { html, nothing } from 'lit-html';
import { CarnetNatif } from 'carnet-natif';
import type { DocumentSante, TypeDocument } from '../../domaine/types';
import { dateValide, maintenantISO } from '../../domaine/dates';
import { uuid } from '../../domaine/profils';
import { nomVaccin, normaliser } from '../../domaine/referentiels';
import { t } from '../../i18n';
import { area, attente, badge, btn, empty, fmt, form, I, info, input, intro, notice, profilesBar, Refus, row, section, select } from '../composants';
import { aller, aujourdhui, enregistrer, fermerFeuille, feuille, P, rendre, toast, ui } from '../etat';
import { detecterFeuille, enregistrerPages, espaceManquant, importer, MAX_PAGES, pivoter, recadrer, supprimerPages, urlPhoto, type Page } from '../photos';
import { openTreatment, treatmentForm } from './traitements';
import { doseForm, reprise } from './vaccins';

const TYPES: TypeDocument[] = ['Ordonnance', 'Examen', 'Carnet vaccinal', 'Autre'];
const papier = (d: DocumentSante, style = '') => html`<div class="paper" style=${style}><strong>${t(d.type)}</strong><div class="lines"></div></div>`;
const apercu = (d: DocumentSante) => { const u = d.pages.length ? urlPhoto(d.pages[0], true) : undefined; return u ? html`<img alt="" src=${u}>` : papier(d); };
const nbPages = (n: number) => (n > 1 ? t('{n} pages', { n }) : t('{n} page', { n }));

/** US-25 : filtre par type et recherche sur titre, structure et note, combinés ; du plus récent au plus ancien. */
function trouver(): DocumentSante[] {
  const q = normaliser(ui.recherche);
  return P().documents.filter((d) => (ui.filtreDoc === 'Tous' || d.type === ui.filtreDoc) && (!q || normaliser(`${d.titre} ${d.structure ?? ''} ${d.note ?? ''}`).includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.creeLe.localeCompare(a.creeLe));
}
export function docs() {
  const l = trouver();
  return html`${profilesBar()}${btn(t('Photographier un document'), () => captureForm(), 'btn full', 'camera')}<div class="searchbox">${I('search')}<input aria-label=${t('Rechercher un document')} placeholder=${t('Rechercher un document')} .value=${ui.recherche} @input=${(e: Event) => { ui.recherche = (e.target as HTMLInputElement).value; ui.docsAffiches = 40; rendre(); }}></div><div class="pillbar">${['Tous', ...TYPES].map((x) => html`<button class=${ui.filtreDoc === x ? 'selected' : ''} @click=${() => { ui.filtreDoc = x; ui.docsAffiches = 40; rendre(); }}>${t(x)}</button>`)}</div><div id="docGrid">${
    l.length ? html`<div class="doc-grid">${l.slice(0, ui.docsAffiches).map((d) => html`<button class="card" @click=${() => openDoc(d.id)}><div class="doc-preview">${apercu(d)}</div>${badge(t(d.type), 'neutral')}<h3>${d.titre}</h3><p>${fmt(d.date)}${d.pages.length ? ` · ${d.pages.length} p.` : ''}</p></button>`)}</div>` : empty('file', P().documents.length ? t('Aucun document trouvé.') : t('Aucun document pour le moment. Photographiez votre première ordonnance.'))}</div>${
    info(t('La photo reste la référence'), t('Vous pouvez joindre jusqu’à 10 pages par document.'))}`;
}
export function openDoc(id: string): void { ui.documentId = id; aller('docDetail'); }

export function docDetail() {
  const p = P(), d = p.documents.find((x) => x.id === ui.documentId);
  if (!d) return empty('file', t('Document introuvable.'));
  const u = d.pages.length ? urlPhoto(d.pages[0]) : undefined, traitements = p.traitements.filter((x) => x.documentId === d.id), doses = p.doses.filter((x) => x.documentId === d.id);
  return html`<div class="card"><div class="doc-preview" style="height:260px" @click=${() => viewDoc(d)}>${u ? html`<img alt=${t('Page du document')} src=${u}>` : papier(d, 'width:160px;height:220px;font-size:13px')}</div>${badge(t(d.type), 'neutral')}<h2 style="font-size:21px">${d.titre}</h2><p class="intro">${fmt(d.date)} · ${d.structure || t('Structure non renseignée')}${d.pages.length ? ` · ${nbPages(d.pages.length)}` : ''}</p>${d.note ? html`<p class="intro" style="white-space:pre-wrap">${d.note}</p>` : nothing}${btn(t('Voir les pages'), () => viewDoc(d), 'btn full secondary', 'image')}</div>${
    d.type === 'Ordonnance' ? btn(t('Créer un traitement lié'), () => treatmentForm(d.id), 'btn full', 'pill') : d.type === 'Carnet vaccinal' ? btn(t('Enregistrer les doses du carnet'), () => reprise(), 'btn full', 'syringe') : nothing}${
    btn(t('Modifier les informations'), () => editDoc(d), 'btn full ghost', 'edit')}${btn(t('Supprimer ce document'), () => deleteDoc(d), 'btn full danger', 'trash')}${
    traitements.length || doses.length ? html`${section(t('Éléments liés'))}${traitements.map((x) => row('pill', x.libelle, t(x.statut), () => openTreatment(x.id), 'peach'))}${doses.map((x) => row('syringe', `${t(nomVaccin(x.vaccin, x.libelle))} · ${x.numero}`, fmt(x.date, x.precision), () => doseForm(x.vaccin, x.numero, x), 'blue'))}` : nothing}`;
}
function viewDoc(d: DocumentSante): void {
  feuille(t('Pages du document'), () => html`${d.pages.length ? d.pages.map((id, i) => html`<p class="intro">${t('Page {n}', { n: i + 1 })}</p>${urlPhoto(id) ? html`<img style="width:100%;border-radius:12px" src=${urlPhoto(id)!} alt=${t('Page {n}', { n: i + 1 })} @click=${() => agrandir(urlPhoto(id)!)}>` : attente(t('Ouverture…'))}`) : papier(d)}${d.pages.length ? intro(t('Touchez une page pour l’agrandir.')) : nothing}`);
}
/** Plein écran : pincer pour zoomer, glisser pour se déplacer, double appui pour basculer. */
function agrandir(src: string): void {
  const v = document.createElement('div'), img = new Image(), b = document.createElement('button'), pts = new Map<number, PointerEvent>();
  v.className = 'visionneuse'; img.src = src; img.draggable = false; b.textContent = '✕'; b.setAttribute('aria-label', t('Fermer'));
  let e = 1, x = 0, y = 0, dist = 0, dernier = 0;
  const poser = () => { img.style.transform = `translate(${x}px,${y}px) scale(${e})`; };
  const ecart = () => { const [p, q] = [...pts.values()]; return Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY); };
  const fermer = () => { v.remove(); document.removeEventListener('visibilitychange', fermer); };
  v.onpointerdown = (p) => {
    if (p.target === b) return;
    v.setPointerCapture(p.pointerId); pts.set(p.pointerId, p);
    if (pts.size === 2) dist = ecart();
    else if (Date.now() - dernier < 300) { e = e > 1 ? 1 : 2.5; x = y = 0; poser(); dernier = 0; } else dernier = Date.now();
  };
  v.onpointermove = (p) => {
    const a = pts.get(p.pointerId);
    if (!a) return;
    if (pts.size === 1 && e > 1) { x += p.clientX - a.clientX; y += p.clientY - a.clientY; }
    pts.set(p.pointerId, p);
    if (pts.size === 2) { const n = ecart(); e = Math.min(6, Math.max(1, (e * n) / dist)); dist = n; if (e === 1) x = y = 0; }
    poser();
  };
  v.onpointerup = v.onpointercancel = (p) => { pts.delete(p.pointerId); };
  b.onclick = fermer; document.addEventListener('visibilitychange', fermer);
  v.append(img, b); document.body.append(v);
}

// ——— Capture ———
/** Parcours capture, aperçu, recadrage et validation. `suite` reçoit l'identifiant du document créé. */
export function captureForm(type: TypeDocument = 'Ordonnance', suite?: (id: string) => void): void {
  let pages: Page[] = [], occupe = false, recadrage: { page: Page; zone: [number, number, number, number] } | null = null;
  const titreDefaut = (ty: string) => `${t(ty === 'Autre' ? 'Document' : ty)} ${t('du {d}', { d: fmt(aujourdhui()) })}`;
  const ajouter = async (e: Event) => {
    const i = e.target as HTMLInputElement, f = [...(i.files ?? [])].filter((x) => x.type.startsWith('image/') || !x.type);
    i.value = '';
    if (!f.length) return;
    if (pages.length + f.length > MAX_PAGES) { toast(t('Maximum 10 pages par document. Enregistrez celui-ci, puis créez-en un second.')); return; }
    occupe = true; rendre();
    try { for (const x of f) pages = [...pages, await importer(x)]; } catch { toast(t('Cette image ne peut pas être lue.')); }
    await CarnetNatif.viderCaptures();
    occupe = false; rendre();
  };
  const ouvrirRecadrage = async (p: Page) => { recadrage = { page: p, zone: await detecterFeuille(p.url).catch(() => [0, 0, 1, 1]) }; rendre(); };
  const remplacer = async (f: () => Promise<Page>, p: Page) => { occupe = true; rendre(); try { const n = await f(); pages = pages.map((x) => (x === p ? n : x)); if (recadrage) recadrage = { page: n, zone: [0, 0, 1, 1] }; } finally { occupe = false; rendre(); } };
  const deplacer = (i: number, n: number) => { const l = [...pages], [x] = l.splice(i, 1); l.splice(i + n, 0, x); pages = l; rendre(); };
  const source = (capture: boolean) => html`<input type="file" accept="image/*" ?multiple=${!capture} capture=${capture ? 'environment' : nothing} aria-label=${capture ? t('Appareil photo') : t('Choisir dans la galerie')} @change=${ajouter}>`;

  feuille(t('Ajouter un document'), () => html`<div class=${recadrage ? 'hidden' : ''}>${intro(t('Placez le document à plat, bien éclairé. Vérifiez que le texte est lisible avant d’enregistrer.'))}${form(async (v) => {
    if (!pages.length) throw new Refus(t('Ajoutez au moins une page.'));
    if (!v.titre.trim()) throw new Refus(t('Indiquez un titre.'));
    if (!dateValide(v.date) || v.date > aujourdhui()) throw new Refus(t('La date du document ne peut pas être future.'));
    const manque = await espaceManquant(pages);
    if (manque) throw new Refus(t('Espace insuffisant sur le téléphone : libérez environ {n} Mo puis réessayez.', { n: manque }));
    const ids = await enregistrerPages(pages);
    const d: DocumentSante = { id: uuid(), titre: v.titre.trim(), type: v.type as TypeDocument, date: v.date, structure: v.structure.trim() || undefined, note: v.note.trim() || undefined, pages: ids, creeLe: maintenantISO() };
    P().documents.push(d); await enregistrer();
    if (suite) suite(d.id); else { ui.documentId = d.id; aller(d.type === 'Ordonnance' ? 'docDetail' : 'docs'); }
    toast(t('Document ajouté au carnet.'));
  }, html`<label class="upload">${I('camera', 'ic-lg')}<strong>${pages.length ? t('Ajouter une page') : t('Appareil photo')}</strong><small>${t('1 à 10 pages · conservées sur cet appareil')}</small>${source(true)}</label><div id="capturePreview">${occupe ? attente(t('Préparation de la photo…')) : pages.length ? html`<div class="doc-preview" style="height:240px"><img src=${pages[0].url} alt=${t('Aperçu')} @click=${() => agrandir(pages[0].url)}></div>${intro(nbPages(pages.length))}<div class="pages">${pages.map((p, i) => html`<figure><img src=${p.url} alt=${t('Page {n}', { n: i + 1 })} @click=${() => ouvrirRecadrage(p)}><figcaption><button type="button" ?disabled=${!i} @click=${() => deplacer(i, -1)} aria-label=${t('Avancer')}>${I('back', 'ic-sm')}</button><button type="button" @click=${() => ouvrirRecadrage(p)} aria-label=${t('Recadrer')}>${I('edit', 'ic-sm')}</button><button type="button" @click=${() => { pages = pages.filter((x) => x !== p); rendre(); }} aria-label=${t('Retirer')}>${I('trash', 'ic-sm')}</button><button type="button" ?disabled=${i === pages.length - 1} @click=${() => deplacer(i, 1)} aria-label=${t('Reculer')}>${I('chevron', 'ic-sm')}</button></figcaption></figure>`)}</div>` : nothing}</div><label class="mini-btn secondary" style="position:relative;overflow:hidden">${I('image', 'ic-sm')}${t('Choisir dans la galerie')}<span style="position:absolute;inset:0;opacity:0">${source(false)}</span></label>${
    select(t('Type'), 'type', TYPES, type, (e) => { const i = document.querySelector<HTMLInputElement>('.sheet [name=titre]')!; if (TYPES.some((x) => titreDefaut(x) === i.value)) i.value = titreDefaut((e.target as HTMLSelectElement).value); })}${input(t('Titre'), 'titre', { valeur: titreDefaut(type), requis: true, longueur: 120 })}${
    input(t('Date du document'), 'date', { type: 'date', valeur: aujourdhui(), max: aujourdhui(), requis: true })}${input(t('Structure de santé'), 'structure', { longueur: 160 })}${area(t('Note (facultatif)'), 'note', '', 1000)}`, t('Enregistrer le document'))}</div>${
    recadrage ? html`${intro(t('Ajustez les coins autour du document.'))}${occupe ? attente(t('Préparation de la photo…')) : cadre(recadrage)}<div class="actions">${btn(t('Annuler'), () => { recadrage = null; rendre(); }, 'mini-btn ghost')}${btn(t('Pivoter'), () => remplacer(() => pivoter(recadrage!.page), recadrage!.page), 'mini-btn secondary', 'history')}${btn(t('Valider'), async () => {
      const r = recadrage!, img = document.querySelector<HTMLImageElement>('.recadrage img')!, [g, h, d, b] = r.zone, L = img.naturalWidth, H = img.naturalHeight;
      if (g > 0.005 || h > 0.005 || d < 0.995 || b < 0.995) await remplacer(() => recadrer(r.page, [g * L, h * H, (d - g) * L, (b - h) * H]), r.page);
      recadrage = null; rendre();
    }, 'mini-btn primary', 'check')}</div>` : nothing}`, true);
}
function cadre(r: { page: Page; zone: [number, number, number, number] }) {
  const [g, h, d, b] = r.zone, pc = (n: number) => `${n * 100}%`;
  const tirer = (cx: 0 | 2, cy: 1 | 3) => (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement, boite = el.parentElement!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId); e.preventDefault();
    el.onpointermove = (m) => {
      const x = Math.min(1, Math.max(0, (m.clientX - boite.left) / boite.width)), y = Math.min(1, Math.max(0, (m.clientY - boite.top) / boite.height));
      r.zone[cx] = cx ? Math.max(x, r.zone[0] + 0.1) : Math.min(x, r.zone[2] - 0.1);
      r.zone[cy] = cy === 3 ? Math.max(y, r.zone[1] + 0.1) : Math.min(y, r.zone[3] - 0.1);
      rendre();
    };
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  };
  return html`<div class="recadrage"><img src=${r.page.url} alt=${t('Aperçu')}><div class="masque"><div class="cadre" style="left:${pc(g)};top:${pc(h)};width:${pc(d - g)};height:${pc(b - h)}"></div></div>${
    ([[0, 1], [2, 1], [0, 3], [2, 3]] as const).map(([cx, cy]) => html`<div class="coin" style="left:${pc(r.zone[cx])};top:${pc(r.zone[cy])}" @pointerdown=${tirer(cx, cy)}></div>`)}</div>`;
}

function editDoc(d: DocumentSante): void {
  feuille(t('Modifier le document'), () => form(async (v) => {
    if (!v.titre.trim()) throw new Refus(t('Indiquez un titre.'));
    if (!dateValide(v.date) || v.date > aujourdhui()) throw new Refus(t('La date du document ne peut pas être future.'));
    Object.assign(d, { titre: v.titre.trim(), type: v.type, date: v.date, structure: v.structure.trim() || undefined, note: v.note.trim() || undefined });
    fermerFeuille(); await enregistrer(); toast(t('Document mis à jour.'));
  }, html`${input(t('Titre'), 'titre', { valeur: d.titre, requis: true, longueur: 120 })}${select(t('Type'), 'type', TYPES, d.type)}${input(t('Date du document'), 'date', { type: 'date', valeur: d.date, max: aujourdhui(), requis: true })}${input(t('Structure de santé'), 'structure', { valeur: d.structure, longueur: 160 })}${area(t('Note'), 'note', d.note, 1000)}`));
}
/** RG-DOC-06 : les traitements et doses liés restent, sans leur lien. */
function deleteDoc(d: DocumentSante): void {
  const p = P(), lies = [...p.traitements.filter((x) => x.documentId === d.id).map((x) => x.libelle), ...p.doses.filter((x) => x.documentId === d.id).map((x) => `${t(nomVaccin(x.vaccin, x.libelle))} · ${x.numero}`)];
  feuille(t('Supprimer le document ?'), () => html`${intro(t('Les photos seront supprimées définitivement.'))}${lies.length ? notice(t('Ces éléments liés seront conservés, sans la photo : {l}.', { l: lies.join(', ') })) : nothing}${btn(t('Supprimer'), async () => {
    p.documents = p.documents.filter((x) => x.id !== d.id);
    for (const x of [...p.traitements, ...p.doses]) if (x.documentId === d.id) x.documentId = undefined;
    ui.pile = ui.pile.filter((x) => x !== 'docDetail');
    aller('docs', { remplacer: true }); await enregistrer(); await supprimerPages(d.pages); toast(t('Document supprimé.'));
  }, 'btn danger full', 'trash')}${btn(t('Annuler'), fermerFeuille, 'btn full ghost')}`);
}
