import { html, nothing } from 'lit-html';
import type { Dose, PrecisionDate } from '../../domaine/types';
import { depuisPrecision } from '../../domaine/dates';
import { uuid } from '../../domaine/profils';
import { calendrierDisponible, nomVaccin, PAYS, VACCINS, VERSION_REFERENTIEL } from '../../domaine/referentiels';
import { dateDoseValide, doseAttendue, doublon, horsCalendrier, suivre, type EcheanceSuivie, type StatutVaccin } from '../../domaine/vaccins';
import { t } from '../../i18n';
import { badge, btn, empty, fmt, form, I, input, intro, notice, profilesBar, Refus, row, select, type Valeurs } from '../composants';
import { aller, aujourdhui, enregistrer, fermerFeuille, feuille, P, rendre, toast, ui } from '../etat';
import { captureForm, openDoc } from './documents';

const FILTRES = ['Tous', 'Reçu', 'À venir', 'En retard', 'Plus tard'];
const couleur = (s: StatutVaccin) => (s === 'En retard' ? 'red' : s === 'À venir' ? 'warn' : s === 'Plus tard' ? 'neutral' : '');
const approx = (d: Dose) => (d.precision === 'jour' ? '' : ` (${t('approx.')})`);

export function vaccines() {
  const p = P(), tout = suivre(p, aujourdhui()), [recues, aVenir, retard] = (['Reçu', 'À venir', 'En retard'] as const).map((x) => tout.filter((v) => v.statut === x).length);
  const liste = tout.filter((v) => ui.filtre === 'Tous' || v.statut === ui.filtre), hors = horsCalendrier(p), pays = PAYS.find(([c]) => c === p.pays)?.[1] ?? '';
  const dispo = calendrierDisponible(p.pays);
  return html`${profilesBar()}<div class="hero"><span class="kicker">${t('Carnet de vaccination')}</span><h2>${t('Suivre les doses')}</h2><p>${dispo ? t('Calendrier du PEV · {pays}', { pays: t(pays) }) : t('Sans calendrier automatique')}</p>${btn(t('Ajouter une dose'), () => doseForm(), 'mini-btn', 'plus')}<div class="sculpture">${I('syringe')}</div></div>
  ${notice(dispo ? t('Référentiel {v}. Les échéances sont à valider avec un professionnel de santé.', { v: VERSION_REFERENTIEL }) : t('Aucun calendrier vaccinal n’est encore disponible pour ce pays : enregistrez les doses librement. Le pays se modifie dans le profil.'))}
  <div class="stat-grid"><div class="stat"><b>${dispo ? recues : p.doses.length}</b><small>${t('Reçues')}</small></div><div class="stat warn"><b>${aVenir}</b><small>${t('À venir')}</small></div><div class="stat red"><b>${retard}</b><small>${t('En retard')}</small></div></div>
  ${row('camera', t('Reprendre le carnet papier'), t('Photo et historique de doses'), () => reprise(), 'blue')}
  ${dispo ? html`<div class="pillbar">${FILTRES.map((x) => html`<button class=${x === ui.filtre ? 'selected' : ''} @click=${() => { ui.filtre = x; rendre(); }}>${t(x)}</button>`)}</div>
  ${liste.length ? liste.map((v) => row('syringe', `${t(nomVaccin(v.vaccin))} · ${v.dose}`, v.recue ? fmt(v.recue.date, v.recue.precision) + approx(v.recue) : `${t(v.ageLibelle)} · ${fmt(v.date)}`, () => doseForm(v.vaccin, v.dose, v.recue), 'blue', badge(t(v.statut), couleur(v.statut)))) : empty('syringe', t('Aucune dose dans cette catégorie.'))}` : nothing}
  ${hors.length ? html`<div class="list-heading">${t('Hors calendrier')}</div>${hors.map((d) => row('syringe', `${t(nomVaccin(d.vaccin, d.libelle))} · ${d.numero}`, fmt(d.date, d.precision) + approx(d), () => doseForm(d.vaccin, d.numero, d), 'blue', badge(t('Reçu'))))}` : !dispo ? empty('syringe', t('Aucune dose enregistrée.')) : nothing}`;
}

/** Date exacte, mois ou année seule (RG-VAC-05). */
function champDate(p: PrecisionDate, d?: Dose, changer?: (p: PrecisionDate) => void) {
  const max = aujourdhui(), min = P().dateNaissance;
  const champ = p === 'jour' ? input(t('Date d’administration'), 'date', { type: 'date', valeur: d?.precision === 'jour' ? d.date : max, max, min, requis: true })
    : p === 'mois' ? input(t('Mois d’administration'), 'mois', { type: 'month', valeur: d?.date.slice(0, 7), max: max.slice(0, 7), min: min.slice(0, 7), requis: true, placeholder: 'AAAA-MM' })
      : input(t('Année d’administration'), 'annee', { type: 'number', clavier: 'numeric', valeur: d?.date.slice(0, 4), max: max.slice(0, 4), min: min.slice(0, 4), requis: true });
  return html`${select(t('Précision de la date'), 'precision', [['jour', 'Date exacte'], ['mois', 'Mois et année'], ['annee', 'Année seule']], p, (e) => changer?.((e.target as HTMLSelectElement).value as PrecisionDate))}${champ}`;
}
function lireDate(v: Valeurs): { date: string; precision: PrecisionDate } {
  const precision = v.precision as PrecisionDate, date = depuisPrecision(v.date ?? v.mois ?? v.annee ?? '', precision);
  if (!date || !dateDoseValide(date, precision, P().dateNaissance, aujourdhui())) throw new Refus(t('La date doit être comprise entre la naissance et aujourd’hui.'));
  return { date, precision };
}
const preuves = () => P().documents.filter((d) => d.type === 'Carnet vaccinal');

export function doseForm(vaccin = '', numero = 1, d?: Dose): void {
  const p = P();
  if (!vaccin) { const a = doseAttendue(p, aujourdhui()); vaccin = a?.vaccin ?? 'Autre'; numero = a?.dose ?? 1; }
  let precision: PrecisionDate = d?.precision ?? 'jour', choisi = vaccin;
  const options: [string, string][] = [...VACCINS.map((v) => [v.code, v.nom] as [string, string]), ['Autre', 'Autre vaccin']];
  feuille(d ? t('Modifier la dose') : t('Enregistrer une dose'), () => html`${form(async (v) => {
    const n = Number(v.numero), quand = lireDate(v), libelle = v.libelle?.trim() || undefined;
    if (v.vaccin === 'Autre' && !libelle) throw new Refus(t('Précisez le nom du vaccin.'));
    const valeurs = { vaccin: v.vaccin, numero: n, libelle: v.vaccin === 'Autre' ? libelle : undefined };
    const existe = doublon(p, valeurs, d?.id);
    if (existe) { toast(t('Cette dose existe déjà : vous pouvez la modifier.')); doseForm(existe.vaccin, existe.numero, existe); return; }
    const x: Dose = { id: d?.id ?? uuid(), ...valeurs, ...quand, lieu: v.lieu.trim() || undefined, lot: v.lot.trim() || undefined, soignant: v.soignant.trim() || undefined, documentId: v.document || undefined, source: d?.source ?? 'SaisieTitulaire' };
    if (d) p.doses[p.doses.findIndex((y) => y.id === d.id)] = x; else p.doses.push(x);
    if (ui.page === 'vaccines') fermerFeuille(); else aller('vaccines');
    await enregistrer(); toast(t('Dose enregistrée.'));
  }, html`${select(t('Vaccin'), 'vaccin', options, vaccin, (e) => { choisi = (e.target as HTMLSelectElement).value; rendre(); })}${choisi === 'Autre' ? input(t('Nom du vaccin'), 'libelle', { valeur: d?.libelle, requis: true, longueur: 120 }) : html`<p class="intro" style="margin:0">${t('Protège contre : {m}', { m: t(VACCINS.find((v) => v.code === choisi)?.maladies ?? '') })}</p>`}${
    input(t('Numéro de dose'), 'numero', { type: 'number', valeur: numero, min: 1, max: 20, requis: true, clavier: 'numeric' })}${champDate(precision, d, (x) => { precision = x; rendre(); })}${
    input(t('Centre / lieu'), 'lieu', { valeur: d?.lieu, longueur: 160 })}${input(t('Lot (facultatif)'), 'lot', { valeur: d?.lot, longueur: 40 })}${input(t('Soignant (facultatif)'), 'soignant', { valeur: d?.soignant, longueur: 120 })}${
    preuves().length ? select(t('Photo justificative'), 'document', [['', 'Aucune'], ...preuves().map((x) => [x.id, x.titre] as [string, string])], d?.documentId ?? '') : nothing}`)}${
    d?.documentId && p.documents.some((x) => x.id === d.documentId) ? btn(t('Voir la photo du carnet'), () => openDoc(d.documentId!), 'btn full secondary', 'image') : nothing}${
    d ? btn(t('Supprimer cette dose'), async () => { p.doses = p.doses.filter((x) => x.id !== d.id); fermerFeuille(); await enregistrer(); toast(t('Dose supprimée.')); }, 'btn full ghost', 'trash') : nothing}`);
}

/** US-15 : assistant de reprise. Chaque dose est conservée aussitôt ; on peut s'arrêter et revenir. */
export function reprise(): void {
  feuille(t('Reprendre le carnet papier'), () => html`${intro(t('Étape 1 : photographiez les pages du carnet. La photo fait foi en cas de doute.'))}${btn(t('Photographier le carnet'), () => captureForm('Carnet vaccinal', (id) => cocherDoses(id)), 'btn full', 'camera')}${
    preuves().length ? btn(t('Utiliser la photo déjà enregistrée'), () => cocherDoses(preuves()[0].id), 'btn full secondary', 'image') : nothing}${btn(t('Continuer sans photo'), () => cocherDoses(), 'btn full ghost')}`);
}
function cocherDoses(documentId?: string): void {
  const p = P();
  if (ui.page !== 'vaccines') aller('vaccines');
  feuille(t('Doses déjà reçues'), () => {
    const s = suivre(p, aujourdhui()).filter((e) => e.statut !== 'Plus tard' || e.recue), ages = [...new Set(s.map((e) => e.ageLibelle))];
    const compte = (x: StatutVaccin) => s.filter((e) => e.statut === x).length;
    return html`${intro(t('Étape 2 : touchez chaque dose inscrite sur le carnet, puis indiquez sa date.'))}<div class="stat-grid"><div class="stat"><b>${compte('Reçu')}</b><small>${t('Reçues')}</small></div><div class="stat warn"><b>${compte('À venir')}</b><small>${t('À venir')}</small></div><div class="stat red"><b>${compte('En retard')}</b><small>${t('En retard')}</small></div></div>${
      ages.map((a) => html`<div class="list-heading">${t(a)}</div>${s.filter((e) => e.ageLibelle === a).map((e) => row('syringe', `${t(nomVaccin(e.vaccin))} · ${e.dose}`, e.recue ? fmt(e.recue.date, e.recue.precision) + approx(e.recue) : t('Toucher pour indiquer la date'), () => dater(e, documentId), 'blue', e.recue ? badge(t('Reçu')) : badge(t('À cocher'), 'neutral')))}`)}${
      btn(t('Autre vaccin'), () => dater(null, documentId), 'btn full secondary', 'plus')}${btn(t('Terminer'), () => { fermerFeuille(); toast(t('Carnet repris : {n} doses enregistrées.', { n: p.doses.length })); }, 'btn full', 'check')}`;
  });
}
function dater(e: EcheanceSuivie | null, documentId?: string): void {
  const p = P();
  let precision: PrecisionDate = e?.recue?.precision ?? 'jour';
  feuille(e ? `${t(nomVaccin(e.vaccin))} · ${e.dose}` : t('Autre vaccin'), () => {
    const defaut = { precision, date: e?.recue?.date ?? (e && e.date <= aujourdhui() ? e.date : aujourdhui()) } as Dose;
    return html`${form(async (v) => {
      const quand = lireDate(v), x = { vaccin: e?.vaccin ?? 'Autre', numero: e?.dose ?? 1, libelle: e ? undefined : v.libelle.trim() };
      if (!e && !x.libelle) throw new Refus(t('Précisez le nom du vaccin.'));
      const existe = doublon(p, x);
      if (existe) Object.assign(existe, quand); else p.doses.push({ id: uuid(), ...x, ...quand, documentId, source: 'RepriseCarnetPapier' });
      await enregistrer(); cocherDoses(documentId);
    }, html`${e ? nothing : input(t('Nom du vaccin'), 'libelle', { requis: true, longueur: 120 })}${champDate(precision, defaut, (x) => { precision = x; rendre(); })}`, t('Valider cette dose'))}${
      e?.recue ? btn(t('Retirer cette dose'), async () => { p.doses = p.doses.filter((d) => d.id !== e.recue!.id); await enregistrer(); cocherDoses(documentId); }, 'btn full danger') : nothing}${btn(t('Retour à la liste'), () => cocherDoses(documentId), 'btn full ghost')}`;
  });
}
