import { html, nothing } from 'lit-html';
import type { Severite, TypeAllergie } from '../../domaine/types';
import { ageJours, controleMesure, telephonePlausible, uuid } from '../../domaine/profils';
import { MEDICAMENTS, PATHOLOGIES, PATHOLOGIES_CRITIQUES } from '../../domaine/referentiels';
import { maintenantISO } from '../../domaine/dates';
import { joursRestants } from '../../domaine/traitements';
import { suivre } from '../../domaine/vaccins';
import { t } from '../../i18n';
import { age, area, avatar, avertir, badge, btn, empty, fmt, fmtInstant, form, I, iconBtn, input, interrupteur, profilesBar, Refus, row, section, select, type Valeurs } from '../composants';
import { aller, aujourdhui, enregistrer, fermerFeuille, feuille, P, toast } from '../etat';
import { profilForm } from './foyer';
import { nbDoses, nbDocuments } from './accueil';
import { openDoc } from './documents';

const GROUPES: [string, string][] = [['', 'Non renseigné'], ...['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'].map((g) => [g, g] as [string, string])];
const RELATIONS = ['Conjoint(e)', 'Parent', 'Enfant', 'Frère/Sœur', 'Ami(e)', 'Médecin', 'Autre'];

export function health() {
  const p = P(), ech = suivre(p, aujourdhui()), retard = ech.filter((e) => e.statut === 'En retard').length, aVenir = ech.filter((e) => e.statut === 'À venir').length;
  const actifs = p.traitements.filter((x) => x.statut === 'Actif');
  const noms = (l: { libelle: string }[]) => l.map((x) => x.libelle).join(', ');
  return html`${profilesBar()}<div class="identity-block">${avatar(p, true)}<div style="flex:1"><h2>${p.prenom} ${p.nom}</h2><p>${age(p)} · ${fmt(p.dateNaissance)}</p></div>${iconBtn('edit', () => profilForm(p), t('Modifier le profil'))}</div>
  <div class="data-grid"><div class="data-box"><small>${t('Groupe sanguin')}</small><b>${p.groupe || '—'}</b></div><div class="data-box"><small>${t('Poids / taille')}</small><b style="font-size:16px">${p.poids ? `${p.poids} kg` : '—'} / ${p.taille ? `${p.taille} cm` : '—'}</b></div></div>
  ${btn(t('Modifier la fiche santé'), () => healthForm(), 'btn full secondary', 'edit')}${p.notes ? html`<p class="intro" style="margin-top:12px;white-space:pre-wrap">${p.notes}</p>` : nothing}
  ${section(t('Informations médicales'))}${row('emergency', t('Allergies'), noms(p.allergies) || t('Non renseignées'), allergies, 'peach')}${row('heart', t('Pathologies'), noms(p.pathologies) || t('Non renseignées'), pathologies)}${row('history', t('Antécédents'), noms(p.antecedents) || t('Non renseignés'), antecedents, 'blue')}
  ${section(t('Personne à prévenir'))}${row('phone', p.contacts[0]?.nom ?? t('Ajouter un contact'), p.contacts[0]?.telephone ?? t('Téléphone non renseigné'), contacts, '', p.contacts.length > 1 ? badge(`+${p.contacts.length - 1}`) : undefined)}
  ${section(t('Synthèse'))}${row('syringe', t('Vaccinations'), [nbDoses(p), retard ? t('{n} en retard', { n: retard }) : '', aVenir ? t('{n} à venir', { n: aVenir }) : ''].filter(Boolean).join(' · '), () => aller('vaccines'), 'blue')}${
    row('pill', t('Traitements'), actifs.map((x) => { const r = joursRestants(x, aujourdhui()); return r === null ? x.libelle : `${x.libelle} (${t('{n} j', { n: r })})`; }).join(', ') || t('Aucun traitement en cours'), () => aller('treatments'), 'peach')}${
    row('file', t('Derniers documents'), nbDocuments(p), () => aller('docs'), 'lilac')}${[...p.documents].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((d) => row('image', d.titre, `${fmt(d.date)} · ${t(d.type)}`, () => openDoc(d.id), 'lilac'))}
  <p class="intro" style="text-align:center">${t('Fiche mise à jour le {d}', { d: fmtInstant(p.dateMaj) })}</p>`;
}

export function healthForm(): void {
  const p = P();
  feuille(t('Fiche santé'), () => form(async (v, f) => {
    const mesure = (cle: 'taille' | 'poids', nom: string) => {
      if (!v[cle]) return undefined;
      const n = Number(v[cle].replace(',', '.')), r = controleMesure(cle, n, ageJours(p, aujourdhui()));
      if (r === 'bloquer') throw new Refus(cle === 'taille' ? t('La taille doit être comprise entre 20 et 250 cm.') : t('Le poids doit être compris entre 0,4 et 350 kg.'));
      if (r === 'avertir') avertir(f, `${cle}:${n}`, t('{nom} : cette valeur est inhabituelle pour cet âge.', { nom }));
      return n;
    };
    const taille = mesure('taille', t('Taille')), poids = mesure('poids', t('Poids'));
    Object.assign(p, { groupe: v.groupe, taille, poids, notes: v.notes.trim(), dateMaj: maintenantISO() });
    fermerFeuille(); await enregistrer(); toast(t('Fiche santé mise à jour.'));
  }, html`${select(t('Groupe sanguin et rhésus'), 'groupe', GROUPES, p.groupe)}${input(t('Taille (cm)'), 'taille', { type: 'number', valeur: p.taille, pas: 'any', clavier: 'decimal' })}${input(t('Poids (kg)'), 'poids', { type: 'number', valeur: p.poids, pas: 'any', clavier: 'decimal' })}${area(t('Notes'), 'notes', p.notes)}`));
}

interface Ligne { id: string; libelle: string; detail: string; exposer?: boolean }
/** Liste et formulaire d'ajout communs aux informations médicales. */
function liste<T extends { id: string }>(titre: string, lire: () => T[], ligne: (x: T) => Ligne, champs: () => unknown, ajouter: (v: Valeurs, f: HTMLFormElement) => T, basculer?: (x: T) => void): void {
  const ouvrir = () => feuille(titre, () => html`${lire().length ? lire().map((x) => { const l = ligne(x); return html`<div class="line card"><div class="grow"><h3>${l.libelle}</h3><p>${l.detail}</p></div>${
    basculer ? html`<button type="button" @click=${async () => { basculer(x); await enregistrer(); }}>${badge(l.exposer ? t('Urgence') : t('Privé'), l.exposer ? '' : 'neutral')}</button>` : nothing}${
    iconBtn('trash', async () => { const a = lire(); a.splice(a.indexOf(x), 1); P().dateMaj = maintenantISO(); await enregistrer(); toast(t('Information retirée.')); }, t('Retirer'))}</div>`; }) : empty('info', t('Aucune information renseignée.'))}${
    form(async (v, f) => { lire().push(ajouter(v, f)); P().dateMaj = maintenantISO(); ouvrir(); await enregistrer(); toast(t('Information ajoutée.')); }, champs() as never, t('Ajouter'))}`);
  ouvrir();
}
const libelle = (v: Valeurs) => { const l = v.libelle.trim(); if (!l) throw new Refus(t('Précisez le libellé.')); return l; };
const coche = (e: Event, nom: string, v: boolean) => { const i = (e.target as HTMLElement).closest('form')!.querySelector<HTMLInputElement>(`[name=${nom}]`); if (i) i.checked = v; };

function allergies(): void {
  const p = P(), noms = [...new Set(MEDICAMENTS.flatMap((m) => [m.dci, ...m.noms]))];
  /** L'assistance au référentiel ne concerne que les médicaments (US-10). */
  const typer = (e: Event) => { const i = (e.target as HTMLElement).closest('form')!.querySelector('[name=libelle]')!; if ((e.target as HTMLSelectElement).value === 'Médicament') i.setAttribute('list', 'liste-libelle'); else i.removeAttribute('list'); };
  liste(t('Allergies'), () => p.allergies, (a) => ({ id: a.id, libelle: a.libelle, detail: `${t(a.type)} · ${t(a.severite)}`, exposer: a.exposer }),
    () => html`${select(t('Type'), 'type', ['Médicament', 'Aliment', 'Autre'], 'Médicament', typer)}${input(t('Libellé'), 'libelle', { requis: true, longueur: 120, liste: ['Pénicilline', ...noms] })}${
      select(t('Sévérité'), 'severite', [['', 'Choisir'], 'Légère', 'Modérée', 'Sévère'], '', (e) => coche(e, 'exposer', (e.target as HTMLSelectElement).value === 'Sévère'))}${interrupteur(t('Autoriser sur la fiche urgence'), 'exposer')}`,
    (v) => {
      if (!v.severite) throw new Refus(t('Indiquez la sévérité.'));
      return { id: uuid(), type: v.type as TypeAllergie, libelle: libelle(v), severite: v.severite as Severite, exposer: !!v.exposer };
    }, (a) => { a.exposer = !a.exposer; });
}
function pathologies(): void {
  const p = P();
  liste(t('Pathologies'), () => p.pathologies, (x) => ({ id: x.id, libelle: x.libelle, detail: [x.critique ? t('Critique') : '', x.diagnostic ? t('depuis {a}', { a: x.diagnostic }) : ''].filter(Boolean).join(' · '), exposer: x.exposer }),
    () => html`${input(t('Libellé'), 'libelle', { requis: true, longueur: 120, liste: PATHOLOGIES.map((x) => t(x)), change: (e) => { const c = [...PATHOLOGIES_CRITIQUES].some((x) => t(x) === (e.target as HTMLInputElement).value); coche(e, 'critique', c); coche(e, 'exposer', c); } })}${
      input(t('Année du diagnostic (facultatif)'), 'annee', { type: 'number', clavier: 'numeric', min: p.dateNaissance.slice(0, 4), max: aujourdhui().slice(0, 4) })}${
      interrupteur(t('À connaître en urgence (critique)'), 'critique', false, (e) => coche(e, 'exposer', (e.target as HTMLInputElement).checked))}${interrupteur(t('Autoriser sur la fiche urgence'), 'exposer')}`,
    (v) => ({ id: uuid(), libelle: libelle(v), critique: !!v.critique, exposer: !!v.exposer, diagnostic: v.annee || undefined }), (x) => { x.exposer = !x.exposer; });
}
function antecedents(): void {
  const p = P(), min = p.dateNaissance.slice(0, 4), max = aujourdhui().slice(0, 4);
  liste(t('Antécédents'), () => p.antecedents, (x) => ({ id: x.id, libelle: x.libelle, detail: [t(x.type), x.annee].filter(Boolean).join(' · ') }),
    () => html`${select(t('Type'), 'type', ['Personnel', 'Familial'])}${input(t('Libellé'), 'libelle', { requis: true, longueur: 200 })}${input(t('Année (facultatif)'), 'annee', { type: 'number', clavier: 'numeric', min, max })}`,
    (v) => {
      if (v.annee && (v.annee < min || v.annee > max)) throw new Refus(t('L’année doit être comprise entre {min} et {max}.', { min, max }));
      return { id: uuid(), type: v.type as 'Personnel' | 'Familial', libelle: libelle(v), annee: v.annee ? Number(v.annee) : undefined };
    });
}

/** US-13 : contacts ordonnés par priorité, le premier est appelé en premier. */
function contacts(): void {
  const p = P();
  const monter = async (i: number) => { const [x] = p.contacts.splice(i, 1); p.contacts.splice(i - 1, 0, x); await enregistrer(); };
  feuille(t('Contacts d’urgence'), () => html`${p.contacts.length ? p.contacts.map((c, i) => html`<div class="line card"><div class="grow"><h3>${i + 1}. ${c.nom}</h3><p>${t(c.relation)} · ${c.telephone}</p></div>${
    i ? html`<button class="icon-btn" style="transform:rotate(-90deg)" @click=${() => monter(i)} aria-label=${t('Monter')}>${I('chevron')}</button>` : nothing}${
    iconBtn('trash', async () => { p.contacts.splice(i, 1); await enregistrer(); toast(t('Contact retiré.')); }, t('Retirer'))}</div>`) : empty('phone', t('Aucun contact enregistré.'))}${form(async (v, f) => {
    if (!v.nom.trim() || !v.telephone.trim()) throw new Refus(t('Indiquez le nom et le téléphone.'));
    if (!telephonePlausible(v.telephone)) avertir(f, v.telephone, t('Ce numéro semble incomplet.'));
    p.contacts.push({ id: uuid(), nom: v.nom.trim(), relation: v.relation, telephone: v.telephone.trim() });
    contacts(); await enregistrer(); toast(t('Contact enregistré.'));
  }, html`${input(t('Nom du contact'), 'nom', { requis: true, longueur: 120 })}${select(t('Relation'), 'relation', RELATIONS)}${input(t('Numéro de téléphone'), 'telephone', { type: 'tel', requis: true, longueur: 20, placeholder: '+237 …' })}`, t('Ajouter'))}`);
}
