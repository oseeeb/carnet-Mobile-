import { html, nothing } from 'lit-html';
import { keyed } from 'lit-html/directives/keyed.js';
import type { Prise, Profil, StatutPrise, Traitement } from '../../domaine/types';
import { ajouterJours, jourDe, versDate, versLocale } from '../../domaine/dates';
import { uuid } from '../../domaine/profils';
import { chercherMedicaments, type Medicament } from '../../domaine/referentiels';
import { arreter, changerHoraires, changerStatut, corrigeable, dernierJour, horairesParDefaut, joursRestants, prisesDuJour, prisesPrevues, progression, reporter, REPORTS, reportPossible, synchroniser, validerTraitement, type ErreurTraitement } from '../../domaine/traitements';
import { locale, t } from '../../i18n';
import { badge, btn, empty, fmt, fmtInstant, form, info, input, intro, notice, profilesBar, Refus, row, section, select, tile, type Valeurs } from '../composants';
import { aller, aujourdhui, C, enregistrer, fermerFeuille, feuille, P, prisesAConfirmer, rendre, toast, ui } from '../etat';
import { urlPhoto } from '../photos';
import { openDoc } from './documents';

const traitementDe = (p: Profil, x: Prise) => p.traitements.find((y) => y.id === x.traitementId);
export const libellePrise = (p: Profil, x: Prise) => { const tr = traitementDe(p, x); return { nom: tr?.libelle ?? t('Traitement'), dosage: [tr?.dosage, tr?.consigne].filter(Boolean).join(' · ') }; };
export const heurePrise = (x: Prise) => (x.statut === 'Reportée' && x.reporteeA ? x.reporteeA : x.prevue).slice(11);
const libelleStatut = (s: StatutPrise) => t(s === 'Prise' ? 'Pris' : s === 'Sautée' ? 'Sauté' : s === 'NonConfirmée' ? 'Non confirmé' : s);
const couleurStatut = (s: StatutPrise) => (s === 'Prise' ? '' : s === 'Reportée' ? 'warn' : 'neutral');
const ouverte = (x: Prise) => x.statut === 'Planifiée' || x.statut === 'Reportée' || x.statut === 'NonConfirmée';
const passee = (x: Prise) => x.prevue.slice(0, 10) <= aujourdhui();

export const boutonsPrise = (p: Profil, x: Prise) => html`${btn(t('Pris'), () => confirmer(p, x, 'Prise'), 'mini-btn primary', 'check')}${btn(t('Plus tard'), () => delay(x), 'mini-btn secondary', 'clock')}${btn(t('Sauté'), () => confirmer(p, x, 'Sautée'), 'mini-btn ghost')}`;

async function confirmer(_p: Profil, x: Prise, vers: StatutPrise): Promise<void> {
  const ok = changerStatut(x, vers, new Date());
  if (ui.feuille) fermerFeuille();
  if (!ok) { toast(t('Cette prise date de plus de 48 heures : elle n’est plus modifiable.')); return; }
  await enregistrer();
  toast(vers === 'Prise' ? t('Prise confirmée.') : vers === 'Sautée' ? t('Prise notée comme sautée.') : t('Statut mis à jour.'));
}
function delay(x: Prise): void {
  if (x.reporteeA) { toast(t('Cette prise a déjà été reportée.')); return; }
  if (!reportPossible(x, new Date())) { toast(t('Le rappel a déjà été renouvelé : indiquez « Pris » ou « Sauté ».')); return; }
  feuille(t('Reporter la prise'), () => html`${intro(t('Choisissez quand recevoir le prochain rappel. Un seul report est possible.'))}${REPORTS.map((n) => row('clock', n === 30 ? t('Dans 30 minutes') : n === 60 ? t('Dans 1 heure') : t('Dans 2 heures'), '', async () => {
    reporter(x, n, new Date()); fermerFeuille(); await enregistrer(); toast(t('Rappel reporté à {h}.', { h: heurePrise(x) }));
  }))}`);
}
function correction(p: Profil, x: Prise): void {
  const l = libellePrise(p, x), histo = x.corrections ?? [];
  feuille(t('Corriger la confirmation'), () => html`${intro(`${l.nom} · ${fmt(jourDe(x.prevue))}, ${x.prevue.slice(11)}`)}${x.notifiee !== x.prevue ? intro(t('Notifiée à {h} (plage de silence).', { h: x.notifiee.slice(11) })) : nothing}${x.reporteeA ? intro(t('Reportée à {h}.', { h: x.reporteeA.slice(11) })) : nothing}${x.confirmeeLe ? intro(t('Réponse donnée le {d}.', { d: fmtInstant(x.confirmeeLe) })) : nothing}${
    histo.map((c) => intro(t('Corrigée le {d} : {de} → {vers}.', { d: fmtInstant(c.le), de: libelleStatut(c.de), vers: libelleStatut(c.vers) })))}${
    corrigeable(x, new Date()) ? html`${intro(t('Une confirmation peut être corrigée dans les 48 heures.'))}${row('check', t('Pris'), '', () => confirmer(p, x, 'Prise'))}${row('close', t('Sauté'), '', () => confirmer(p, x, 'Sautée'))}${x.statut === 'Planifiée' || x.statut === 'Reportée' ? nothing : row('clock', t('Non confirmé'), '', () => confirmer(p, x, 'NonConfirmée'))}`
      : notice(t('Cette prise date de plus de 48 heures : elle n’est plus modifiable, pour que l’historique montré au médecin reste fiable.'))}`);
}
/** US-36 : confirmation groupée des prises du jour restées sans réponse. */
export function rattrapage(): void {
  const l = prisesAConfirmer();
  if (!l.length || ui.feuille || ui.demo) return;
  l.forEach((x) => { x.prise.proposee = true; });
  feuille(t('Prises à confirmer'), () => html`${intro(t('Ces prises d’aujourd’hui sont restées sans réponse. Vous pouvez les compléter maintenant.'))}${l.map(({ p, prise: x }) => html`<div class="card"><div class="line">${tile('pill', 'peach')}<div class="grow"><h3>${libellePrise(p, x).nom}</h3><p>${p.prenom} · ${x.prevue.slice(11)}</p></div>${badge(libelleStatut(x.statut), couleurStatut(x.statut))}</div><div class="actions">${
    (['Prise', 'Sautée'] as const).map((s) => btn(libelleStatut(s), async () => { changerStatut(x, s, new Date()); await enregistrer(); if (l.every((y) => y.prise.statut !== 'NonConfirmée')) fermerFeuille(); }, `mini-btn ${s === 'Prise' ? 'primary' : 'ghost'}`))}</div></div>`)}${btn(t('Terminer'), fermerFeuille, 'btn full secondary')}`);
  void enregistrer(false);
}

function semaine() {
  const auj = aujourdhui(), decalage = (versDate(auj).getDay() + 6) % 7, lundi = ajouterJours(auj, -decalage), p = P();
  return html`<div class="calendar-week">${Array.from({ length: 7 }, (_, i) => {
    const j = ajouterJours(lundi, i), nom = versDate(j).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '').slice(0, 3);
    const prevues = prisesDuJour(p, j).length || p.traitements.some((x) => x.statut === 'Actif' && j > auj && prisesPrevues(x, x.genereJusqua, `${j}T23:59`).some((q) => jourDe(q) === j));
    return html`<button class="day ${j === ui.jour ? 'current' : ''} ${j === auj ? 'today' : ''}" @click=${() => { ui.jour = j; rendre(); }}>${nom[0].toUpperCase() + nom.slice(1)}<b>${Number(j.slice(8))}</b><i class=${prevues ? '' : 'none'}></i></button>`;
  })}</div>`;
}
const dureeTexte = (tr: Traitement) => {
  const r = joursRestants(tr, aujourdhui());
  return r === null ? t('Long cours') : r > 1 ? t('{n} jours restants', { n: r }) : t('Dernier jour');
};

export function treatments() {
  const p = P(), auj = aujourdhui(), futur = ui.jour > auj;
  const prises = futur ? [] : prisesDuJour(p, ui.jour), faites = prises.filter((x) => x.statut === 'Prise').length, part = prises.length ? Math.round((faites / prises.length) * 100) : 0;
  const aVenir = futur ? p.traitements.filter((x) => x.statut === 'Actif').flatMap((tr) => prisesPrevues(tr, tr.genereJusqua, `${ui.jour}T23:59`).filter((q) => jourDe(q) === ui.jour).map((q) => ({ tr, q }))).sort((a, b) => a.q.localeCompare(b.q)) : [];
  const actifs = p.traitements.filter((x) => x.statut === 'Actif'), passes = p.traitements.filter((x) => x.statut !== 'Actif').reverse();
  return html`${profilesBar()}<div class="card" style="background:linear-gradient(145deg,var(--hero2),var(--hero));border-color:transparent"><div class="line">${tile('pill')}<div class="grow"><h3>${ui.jour === auj ? t('Mes prises du jour') : t('Prises du {d}', { d: fmt(ui.jour) })}</h3><p>${futur ? t('{n} prévues', { n: aVenir.length }) : t('{n} / {total} confirmées', { n: faites, total: prises.length })}</p></div><b style="font-size:24px;color:var(--accent)">${part}%</b></div><div class="progress"><span style="width:${part}%"></span></div>${semaine()}</div>
  ${section(ui.jour === auj ? t('Programme du jour') : t('Programme'), t('Ajouter'), () => treatmentForm())}
  ${prises.map((x) => { const l = libellePrise(p, x); return html`<div class="card"><div class="line">${tile('pill', 'peach')}<div class="grow"><h3>${l.nom}</h3><p>${heurePrise(x)}${x.reporteeA ? ` (${t('prévue {h}', { h: x.prevue.slice(11) })})` : ''}${l.dosage ? ` · ${l.dosage}` : ''}</p></div>${badge(libelleStatut(x.statut), couleurStatut(x.statut))}</div><div class="actions">${
    ouverte(x) && corrigeable(x, new Date()) ? boutonsPrise(p, x) : btn(t('Corriger'), () => correction(p, x), 'mini-btn secondary', 'edit')}${btn(t('Détails'), () => openTreatment(x.traitementId), 'mini-btn ghost')}</div></div>`; })}
  ${aVenir.map(({ tr, q }) => html`<div class="card"><div class="line">${tile('pill', 'peach')}<div class="grow"><h3>${tr.libelle}</h3><p>${q.slice(11)}${tr.dosage ? ` · ${tr.dosage}` : ''}</p></div>${badge(t('Planifiée'), 'neutral')}</div></div>`)}
  ${!prises.length && !aVenir.length ? empty('pill', actifs.length ? t('Aucune prise prévue ce jour.') : t('Aucun traitement actif. Ajoutez un traitement prescrit.')) : nothing}
  ${btn(t('Ajouter un traitement'), () => treatmentForm(), 'btn full', 'plus')}
  ${actifs.length ? html`${section(t('Traitements en cours'))}${actifs.map((tr) => html`<button class="rowbtn" style="display:block" @click=${() => openTreatment(tr.id)}><div class="line">${tile(tr.dureeJours ? 'pill' : 'history', tr.dureeJours ? 'peach' : 'lilac')}<div class="rowtext grow"><h3>${tr.libelle}</h3><p>${tr.horaires.join(' · ')}</p></div>${badge(dureeTexte(tr), tr.dureeJours ? '' : 'neutral')}</div>${tr.dureeJours ? html`<div class="progress" style="margin-bottom:0"><span style="width:${progression(tr, auj)}%"></span></div>` : nothing}${tr.medicamentCode ? nothing : html`<div style="margin-top:8px">${badge(t('Saisie libre'), 'free')}</div>`}</button>`)}` : nothing}
  ${passes.length ? html`<details><summary class="section-head" style="cursor:pointer"><h2>${t('Historique')} (${passes.length})</h2></summary>${passes.map((tr) => row('history', tr.libelle, tr.statut === 'Arrêté' ? t('Arrêté · historique conservé') : t('Terminé · historique conservé'), () => openTreatment(tr.id)))}</details>` : nothing}
  ${info(t('Suivez uniquement votre ordonnance'), t('Les horaires et confirmations de ce carnet ne constituent pas un conseil médical.'))}`;
}

const ERREURS: Record<ErreurTraitement, string> = {
  nom: 'Indiquez le médicament.', prises: 'Le nombre de prises par jour va de 1 à 6.', horaires: 'Vérifiez les horaires : chacun doit être différent.',
  duree: 'La durée va de 1 à 365 jours.', debut: 'Indiquez la date de début.',
};
const lireHoraires = (v: Valeurs) => Object.keys(v).filter((k) => /^h\d$/.test(k)).map((k) => v[k]).sort();
const champsHoraires = (h: string[]) => html`<div class="field" style="margin-bottom:-8px"><span>${h.length > 1 ? t('Horaires des prises') : t('Horaire de prise')}</span></div>${keyed(h.join(), html`<div class="grid2">${h.map((x, i) => html`<div class="field"><input aria-label=${t('Horaire {n}', { n: i + 1 })} name="h${i}" type="time" value=${x} required></div>`)}</div>`)}`;

export function treatmentForm(documentId = '', modele?: Traitement): void {
  const p = P(), doc = p.documents.find((d) => d.id === documentId);
  let horaires = modele?.horaires ?? horairesParDefaut(1), resultats: Medicament[] = [], saisie = '', choisi: Medicament | undefined = modele?.medicamentCode ? chercherMedicaments(modele.libelle)[0] : undefined;
  if (choisi && choisi.code !== modele?.medicamentCode) choisi = undefined;
  const champNom = () => document.querySelector<HTMLInputElement>('.sheet [name=nom]')!;
  const choisir = (m: Medicament) => { choisi = m; champNom().value = m.dci; resultats = []; saisie = ''; rendre(); };
  const chercher = (e: Event) => { saisie = (e.target as HTMLInputElement).value; choisi = undefined; resultats = chercherMedicaments(saisie); rendre(); };
  feuille(t('Nouveau traitement'), () => html`${doc ? html`<div class="doc-preview" @click=${() => openDoc(doc.id)}>${urlPhoto(doc.pages[0]) ? html`<img src=${urlPhoto(doc.pages[0])!} alt=${t('Ordonnance')}>` : html`<span class="attente"></span>`}</div>` : nothing}${notice(t('Recopiez les instructions de votre ordonnance. La base embarquée sert uniquement à la recherche de noms.'))}${form(async (v) => {
    const libelle = (choisi?.dci ?? v.nom).trim(), h = lireHoraires(v), maintenant = new Date();
    const val = { libelle, medicamentCode: choisi?.code, horaires: h, dureeJours: v.duree ? Number(v.duree) : undefined, dateDebut: v.debut };
    const e = validerTraitement(val);
    if (e) throw new Refus(t(ERREURS[e]));
    const ici = versLocale(maintenant);
    const tr: Traitement = { id: uuid(), documentId: doc?.id, ...val, dosage: v.dosage.trim(), consigne: v.consigne.trim() || undefined, creeLe: ici, genereJusqua: ici, statut: 'Actif' };
    const fin = dernierJour(tr);
    if (fin && fin < aujourdhui()) throw new Refus(t('Ce traitement est déjà terminé : vérifiez la date de début et la durée.'));
    p.traitements.push(tr); synchroniser(p, C().silence, maintenant);
    await enregistrer(); recapitulatif(tr, doc?.id);
  }, html`<label class="field"><span>${t('Médicament (DCI ou nom commercial)')}</span><input name="nom" required maxlength="120" value=${modele?.libelle ?? ''} placeholder=${t('Tapez au moins 3 caractères')} autocomplete="off" @input=${chercher}></label><div id="medResults" class="results ${saisie.trim().length >= 3 ? '' : 'hidden'}">${
    resultats.map((m) => html`<button type="button" @click=${() => choisir(m)}>${m.dci}<small>${m.noms.join(' · ')}</small></button>`)}${saisie.trim().length >= 3 && !choisi ? html`<button type="button" @click=${() => { resultats = []; saisie = ''; rendre(); }}>${t('Saisir librement : {nom}', { nom: saisie })}<small>${t('Le médicament sera marqué « saisie libre ».')}</small></button>` : nothing}</div><div class="field" style="margin-top:-8px"><small>${t('Recherche locale dans les 80 médicaments fournis. Saisie libre possible.')}</small></div>${
    input(t('Posologie prescrite'), 'dosage', { valeur: modele?.dosage, placeholder: t('Recopier l’ordonnance'), longueur: 120, requis: true })}${choisi?.dosages.length ? html`<div class="puces" style="margin-top:-6px">${choisi.dosages.map((d) => html`<button type="button" @click=${() => { document.querySelector<HTMLInputElement>('.sheet [name=dosage]')!.value = d; }}>${d}</button>`)}</div>` : nothing}${
    input(t('Prises par jour'), 'frequence', { type: 'number', valeur: horaires.length, min: 1, max: 6, requis: true, clavier: 'numeric', change: (e) => { horaires = horairesParDefaut(Number((e.target as HTMLInputElement).value)); rendre(); } })}${champsHoraires(horaires)}${
    input(t('Date de début'), 'debut', { type: 'date', valeur: aujourdhui(), requis: true })}${input(t('Durée (jours, vide si long cours)'), 'duree', { type: 'number', valeur: modele?.dureeJours, min: 1, max: 365, clavier: 'numeric' })}${
    input(t('Consigne (facultatif)'), 'consigne', { valeur: modele?.consigne, longueur: 200, placeholder: t('Ex. pendant le repas') })}`, t('Créer le traitement'))}`, true);
}
function recapitulatif(tr: Traitement, documentId?: string): void {
  if (ui.page !== 'treatments') aller('treatments');
  ui.jour = aujourdhui();
  feuille(t('Traitement enregistré'), () => html`<div class="card"><div class="line">${tile('check')}<div class="grow"><h3>${tr.libelle}</h3><p>${tr.dosage}</p></div></div></div>${intro(t('Rappels à {h}, {duree}.', { h: tr.horaires.join(', '), duree: tr.dureeJours ? t('jusqu’au {d}', { d: fmt(dernierJour(tr)!) }) : t('sans date de fin') }))}${
    btn(documentId ? t('Ajouter un autre médicament de l’ordonnance') : t('Ajouter un autre médicament'), () => treatmentForm(documentId), 'btn full secondary', 'plus')}${btn(t('Terminer'), fermerFeuille, 'btn full', 'check')}`);
}

export function openTreatment(id: string): void { ui.traitementId = id; aller('treatmentDetail'); }
export function treatmentDetail() {
  const p = P(), tr = p.traitements.find((x) => x.id === ui.traitementId);
  if (!tr) return empty('pill', t('Traitement introuvable.'));
  const prises = p.prises.filter((x) => x.traitementId === tr.id && passee(x)).sort((a, b) => b.prevue.localeCompare(a.prevue)).slice(0, 60);
  const doc = p.documents.find((d) => d.id === tr.documentId);
  return html`<div class="identity-block">${tile('pill', 'peach')}<div><h2>${tr.libelle}</h2><p>${[tr.dosage, tr.consigne].filter(Boolean).join(' · ')}</p></div></div><div class="card"><div class="vital"><small>${tr.horaires.length > 1 ? t('Horaires des prises') : t('Horaire de prise')}</small><b>${tr.horaires.join(' · ')}</b></div><div class="vital"><small>${t('Début')}</small><b>${fmt(tr.dateDebut)}</b></div><div class="vital"><small>${t('Durée prescrite')}</small><b>${tr.dureeJours ? t('{n} jours', { n: tr.dureeJours }) : t('Long cours')}</b></div><div class="vital"><small>${t('État')}</small>${badge(tr.statut === 'Actif' ? dureeTexte(tr) : t(tr.statut), tr.statut === 'Actif' ? '' : 'neutral')}${tr.medicamentCode ? nothing : html` ${badge(t('Saisie libre'), 'free')}`}${tr.motifArret && tr.statut === 'Arrêté' ? html`<p class="intro" style="margin-bottom:0">${t('Motif : {m}', { m: t(tr.motifArret) })} · ${fmtInstant(tr.arreteLe)}</p>` : nothing}</div></div>${
    doc ? row('file', t('Ordonnance liée'), t('Photo originale'), () => openDoc(doc.id), 'lilac') : nothing}${
    prises.length ? html`${section(t('Historique des prises'))}<div class="observance">${prises.map((x) => html`<button class="p-${x.statut}" @click=${() => correction(p, x)}><b>${fmt(jourDe(x.prevue)).replace(/\s\d{4}$/, '')} ${x.prevue.slice(11)}</b>${libelleStatut(x.statut)}</button>`)}</div>` : nothing}${
    tr.statut === 'Actif' ? html`${btn(t('Modifier les horaires'), () => horairesForm(tr), 'btn secondary full', 'clock')}${btn(t('Arrêter le suivi'), () => arretForm(tr), 'btn danger full')}` : btn(t('Reprendre en nouveau traitement'), () => treatmentForm(tr.documentId, tr), 'btn secondary full', 'plus')}${
    info(t('Ne modifiez pas un traitement sans avis médical'), t('Cette action clôture uniquement le suivi dans le carnet.'))}`;
}
function horairesForm(tr: Traitement): void {
  let h = [...tr.horaires];
  feuille(t('Modifier les horaires'), () => html`${intro(t('Les nouveaux horaires s’appliquent aux prises à venir. L’historique ne change pas.'))}${form(async (v) => {
    const n = lireHoraires(v), e = validerTraitement({ ...tr, horaires: n });
    if (e) throw new Refus(t(ERREURS[e]));
    changerHoraires(P(), tr, n, C().silence, new Date());
    fermerFeuille(); await enregistrer(); toast(t('Horaires mis à jour.'));
  }, html`${input(t('Prises par jour'), 'frequence', { type: 'number', valeur: h.length, min: 1, max: 6, requis: true, clavier: 'numeric', change: (e) => { h = horairesParDefaut(Number((e.target as HTMLInputElement).value)); rendre(); } })}${champsHoraires(h)}`)}`);
}
function arretForm(tr: Traitement): void {
  feuille(t('Arrêter le suivi'), () => html`${intro(t('Les prises futures seront annulées. L’historique reste disponible.'))}${form(async (v) => {
    arreter(P(), tr, v.motif, new Date());
    aller('treatments'); await enregistrer(); toast(t('Suivi arrêté. Historique conservé.'));
  }, select(t('Motif (facultatif)'), 'motif', ['Non précisé', 'Fin anticipée', 'Effet indésirable', 'Avis médical', 'Autre']), t('Confirmer l’arrêt'))}`);
}
