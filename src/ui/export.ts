import type { Compte } from '../domaine/types';
import { CHAMPS } from '../domaine/urgence';
import { nomVaccin } from '../domaine/referentiels';
import { t } from '../i18n';
import { age, fmt, fmtInstant } from './composants';

const e = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const table = (titre: string, lignes: unknown[][]) => (lignes.length ? `<h3>${e(titre)}</h3><table>${lignes.map((l) => `<tr>${l.map((c) => `<td>${e(c)}</td>`).join('')}</tr>`).join('')}</table>` : '');
/** Version imprimable et lisible du carnet (US-51). */
export function exporterHtml(c: Compte): string {
  return `<!doctype html><html lang="${c.langue}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(t('Carnet Santé'))}</title><style>body{font:15px/1.5 sans-serif;max-width:800px;margin:24px auto;padding:0 16px;color:#162c2d}h2{border-bottom:2px solid #246b62;margin-top:40px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #e0eae5;padding:6px 8px;vertical-align:top}img{max-width:220px;margin:4px}</style><h1>${e(t('Carnet Santé'))}</h1><p>${e(fmtInstant(new Date().toISOString()))}</p>${c.profils.map((p) => `<h2>${e(p.prenom)} ${e(p.nom)}</h2>${
    table(t('Fiche santé'), [[t('Date de naissance'), `${fmt(p.dateNaissance)} (${age(p)})`], [t('Groupe sanguin'), p.groupe || '—'], [t('Taille (cm)'), p.taille ?? '—'], [t('Poids (kg)'), p.poids ?? '—'], [t('Notes'), p.notes]])}${
    table(t('Allergies'), p.allergies.map((x) => [x.libelle, t(x.type), t(x.severite)]))}${table(t('Pathologies'), p.pathologies.map((x) => [x.libelle, x.diagnostic ?? '']))}${table(t('Antécédents'), p.antecedents.map((x) => [x.libelle, t(x.type), x.annee ?? '']))}${table(t('Contacts d’urgence'), p.contacts.map((x) => [x.nom, t(x.relation), x.telephone]))}${
    table(t('Vaccinations'), [...p.doses].sort((a, b) => a.date.localeCompare(b.date)).map((d) => [fmt(d.date, d.precision), `${t(nomVaccin(d.vaccin, d.libelle))} · ${d.numero}`, d.lieu ?? '', d.lot ?? '']))}${
    table(t('Traitements'), p.traitements.map((x) => [x.libelle, x.dosage, x.horaires.join(' · '), fmt(x.dateDebut), t(x.statut)]))}${table(t('Historique des prises'), p.prises.map((x) => [x.prevue.replace('T', ' '), p.traitements.find((y) => y.id === x.traitementId)?.libelle, t(x.statut)]))}${
    p.urgence.active ? table(t('Fiche urgence'), [[p.urgence.champs.map((x) => t(CHAMPS.find(([k]) => k === x)![1])).join(', ')]]) : ''}${
    p.documents.length ? `<h3>${e(t('Documents'))}</h3>${p.documents.map((d) => `<p><b>${e(d.titre)}</b> · ${e(fmt(d.date))} · ${e(d.structure)}<br>${e(d.note)}<br>${d.pages.map((i) => `<a href="photos/${i}.jpg"><img src="photos/${i}.jpg" alt=""></a>`).join('')}</p>`).join('')}` : ''}`).join('')}</html>`;
}
