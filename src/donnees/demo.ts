// Foyer fictif de la maquette, gardé uniquement en mémoire : aucune écriture, aucun rappel.
import type { Compte, DocumentSante, Langue, Profil } from '../domaine/types';
import { VERSION_SCHEMA } from '../domaine/types';
import { ajouterJours, maintenantISO, versDateISO, versLocale } from '../domaine/dates';
import { creerProfil, uuid } from '../domaine/profils';
import { ECHEANCES } from '../domaine/referentiels';
import { synchroniser } from '../domaine/traitements';
import { t } from '../i18n';

export const PIN_DEMO = '1234';
export function creerDemo(langue: Langue): Compte {
  const maintenant = new Date(), j = versDateISO(maintenant), le = maintenantISO(), silence = { de: '22:00', a: '07:00' };
  const doc = (titre: string, type: DocumentSante['type'], il: number, structure: string): DocumentSante => ({ id: uuid(), titre: t(titre), type, date: ajouterJours(j, -il), structure: t(structure), pages: [], creeLe: le });
  const aicha: Profil = {
    ...creerProfil({ prenom: 'Aïcha', nom: 'Mbarga', lien: 'Moi', dateNaissance: '1994-08-05', sexe: 'F', pays: 'CM', titulaire: true }),
    groupe: 'O+', poids: 64, taille: 165, allergies: [{ id: uuid(), type: 'Médicament', libelle: t('Pénicilline'), severite: 'Sévère', exposer: true }],
    contacts: [{ id: uuid(), nom: 'Samuel Mbarga', relation: 'Conjoint(e)', telephone: '+237 600 00 00 00' }],
    documents: [doc('Ordonnance (exemple)', 'Ordonnance', 3, 'Centre médical'), doc('Bilan de santé', 'Examen', 10, 'Laboratoire')],
    traitements: [{ id: uuid(), libelle: t('Traitement prescrit'), dosage: t('Selon ordonnance'), medicamentCode: 'demo', horaires: ['08:00', '18:00'], dureeJours: 7, dateDebut: ajouterJours(j, -3), creeLe: `${ajouterJours(j, -3)}T00:00`, genereJusqua: `${ajouterJours(j, -3)}T00:00`, statut: 'Actif' }],
  };
  synchroniser(aicha, silence, maintenant);
  const ici = versLocale(maintenant);
  for (const p of aicha.prises) if (p.prevue < ici && !(p.prevue.startsWith(j) && p.prevue.endsWith('18:00'))) Object.assign(p, { statut: 'Prise', confirmeeLe: le });
  const naissance = ajouterJours(j, -245);
  const noah: Profil = {
    ...creerProfil({ prenom: 'Noah', nom: 'Mbarga', lien: 'Mon fils', dateNaissance: naissance, sexe: 'M', pays: 'CM' }),
    doses: ECHEANCES.filter((e) => e.pays === 'CM' && e.ageJours <= 98).map((e) => ({ id: uuid(), vaccin: e.vaccin, numero: e.dose, date: ajouterJours(naissance, e.ageJours), precision: 'jour', lieu: t('Centre de santé'), source: 'RepriseCarnetPapier' })),
    documents: [doc('Carnet de vaccination PEV', 'Carnet vaccinal', 147, 'Centre de santé')],
  };
  const maya: Profil = { ...creerProfil({ prenom: 'Maya', nom: 'Mbarga', lien: 'Ma fille', dateNaissance: ajouterJours(j, -1543), sexe: 'F', pays: 'CM' }), groupe: 'A+' };
  return {
    id: uuid(), dateCreation: le, pays: 'CM', langue, theme: 'light', versionSchema: VERSION_SCHEMA, rappelsActifs: true, silence, verrouMinutes: 2, biometrie: false,
    premiersPasMasques: true, modifieLe: le, sauvegardes: [], bandeaux: {}, profils: [aicha, noah, maya],
  };
}
