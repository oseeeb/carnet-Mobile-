import type { PluginListenerHandle } from '@capacitor/core';

export interface RappelNatif {
  id: string; groupe: string; a: number; titre: string; texte: string;
  actions: 'complet' | 'sansReport' | 'aucune'; cible: string;
}
export interface ActionNative { groupe: string; action: 'Prise' | 'Sautée' | 'Reportée'; minutes?: number; le: number }
export interface CarnetNatifPlugin {
  secretLire(o: { cle: string }): Promise<{ valeur: string | null }>;
  secretEcrire(o: { cle: string; valeur: string }): Promise<void>;
  secretsEffacer(): Promise<void>;
  biometrieDisponible(): Promise<{ disponible: boolean }>;
  /** Protège un secret par la biométrie de l'appareil (clé matérielle liée à l'authentification). */
  biometrieEnregistrer(o: { valeur: string; titre: string; annuler: string }): Promise<void>;
  biometrieLire(o: { titre: string; annuler: string }): Promise<{ valeur: string }>;
  biometrieRetirer(): Promise<void>;
  /** Copie un fichier de l'application vers l'emplacement choisi par l'utilisateur, puis relit la copie. */
  enregistrerFichier(o: { chemin: string; nom: string; mime: string }): Promise<{ annule: boolean; empreinte?: string; taille?: number }>;
  /** Efface les photos en clair que l'appareil photo laisse derrière lui une fois importées. */
  viderCaptures(): Promise<void>;
  espaceLibre(): Promise<{ octets: number }>;
  notificationsEtat(): Promise<{ permission: 'granted' | 'denied' | 'prompt'; exactes: boolean }>;
  notificationsDemander(): Promise<{ permission: 'granted' | 'denied' | 'prompt' }>;
  reglagesNotifications(): Promise<void>;
  reglagesAlarmes(): Promise<void>;
  /** Remplace tout le plan. `vivants` : prises encore ouvertes ; la notification affichée des autres est retirée. */
  planifier(o: { rappels: RappelNatif[]; vivants: string[]; textes: Record<string, string> }): Promise<void>;
  /** Réponses données depuis les notifications. Elles restent en file jusqu'à acquittement. */
  actionsEnAttente(): Promise<{ actions: ActionNative[] }>;
  actionsAcquitter(o: { nombre: number }): Promise<void>;
  addListener(e: 'ouverture', f: (d: { cible: string }) => void): Promise<PluginListenerHandle>;
  addListener(e: 'action', f: () => void): Promise<PluginListenerHandle>;
}
export declare const CarnetNatif: CarnetNatifPlugin;
