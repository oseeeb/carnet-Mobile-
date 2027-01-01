// Modèle de données — entités E-01 à E-18 des spécifications fonctionnelles.
export const VERSION_SCHEMA = 1;

export type Langue = 'fr' | 'en';
export type Theme = 'light' | 'dark' | 'auto';
export type Sexe = 'F' | 'M' | 'X';
export type Lien = 'Moi' | 'Mon fils' | 'Ma fille' | 'Conjoint(e)' | 'Parent' | 'Autre';
export type Severite = 'Légère' | 'Modérée' | 'Sévère';
export type TypeAllergie = 'Médicament' | 'Aliment' | 'Autre';
export type TypeDocument = 'Ordonnance' | 'Examen' | 'Carnet vaccinal' | 'Autre';
export type PrecisionDate = 'jour' | 'mois' | 'annee';
export type StatutPrise = 'Planifiée' | 'Prise' | 'Sautée' | 'Reportée' | 'NonConfirmée';
export type StatutTraitement = 'Actif' | 'Terminé' | 'Arrêté';
export type ChampUrgence = 'blood' | 'allergies' | 'conditions' | 'treatments' | 'contact' | 'language' | 'directives';

/** Date locale AAAA-MM-JJ. */
export type DateISO = string;
/** Date et heure locales AAAA-MM-JJTHH:MM (heure murale, suit le fuseau de l'appareil). */
export type DateHeureLocale = string;
/** Instant UTC ISO 8601. */
export type Instant = string;

export interface Allergie { id: string; type: TypeAllergie; libelle: string; severite: Severite; exposer: boolean }
export interface Pathologie { id: string; libelle: string; critique: boolean; exposer: boolean; diagnostic?: string }
export interface Antecedent { id: string; type: 'Personnel' | 'Familial'; libelle: string; annee?: number }
export interface Contact { id: string; nom: string; relation: string; telephone: string }

export interface Dose {
  id: string; vaccin: string; libelle?: string; numero: number; date: DateISO; precision: PrecisionDate;
  lieu?: string; lot?: string; soignant?: string; documentId?: string;
  source: 'SaisieTitulaire' | 'RepriseCarnetPapier';
}

export interface DocumentSante {
  id: string; type: TypeDocument; titre: string; date: DateISO; structure?: string; note?: string;
  pages: string[]; creeLe: Instant;
}

export interface Traitement {
  id: string; documentId?: string; medicamentCode?: string; libelle: string; dosage: string; consigne?: string;
  horaires: string[]; dureeJours?: number; dateDebut: DateISO; creeLe: DateHeureLocale;
  /** Jusqu'où les prises ont été générées (heure murale). */
  genereJusqua: DateHeureLocale;
  statut: StatutTraitement; motifArret?: string; arreteLe?: Instant;
}

export interface Prise {
  /** Identifiant stable : traitement + horaire prévu. Partagé avec les notifications natives. */
  id: string; traitementId: string; prevue: DateHeureLocale; notifiee: DateHeureLocale; statut: StatutPrise;
  confirmeeLe?: Instant; reporteeA?: DateHeureLocale; proposee?: boolean;
  corrections?: { de: StatutPrise; vers: StatutPrise; le: Instant }[];
}

export interface FicheUrgence {
  active: boolean; champs: ChampUrgence[]; directives: string; langues: string;
  consentementLe?: Instant; dateMaj?: Instant; qrGenereLe?: Instant; qrPerime?: boolean;
}
export interface AccesUrgence { id: string; le: Instant; canal: 'EcranVerrouille' | 'QRGenere' }

export interface Profil {
  id: string; prenom: string; nom: string; lien: Lien; dateNaissance: DateISO; sexe: Sexe; photo?: string;
  pinPropre: boolean; estTitulaire: boolean; estArchive: boolean; pays: string; dateCreation: Instant; dateMaj: Instant;
  groupe: string; taille?: number; poids?: number; notes: string;
  allergies: Allergie[]; pathologies: Pathologie[]; antecedents: Antecedent[]; contacts: Contact[];
  doses: Dose[]; documents: DocumentSante[]; traitements: Traitement[]; prises: Prise[];
  urgence: FicheUrgence; acces: AccesUrgence[];
}

export interface Sauvegarde {
  id: string; le: Instant; destination: 'FichierLocal' | 'CloudPersonnel'; taille: number;
  statut: 'EnCours' | 'Réussie' | 'Échouée'; versionSchema: number; empreinte: string;
}

export interface Compte {
  id: string; dateCreation: Instant; pays: string; langue: Langue; theme: Theme; versionSchema: number;
  rappelsActifs: boolean; silence: { de: string; a: string }; verrouMinutes: number; biometrie: boolean;
  premiersPasMasques: boolean; modifieLe: Instant; sauvegardes: Sauvegarde[];
  bandeaux: Record<string, Instant>; profils: Profil[];
}
