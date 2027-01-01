import { WebPlugin } from '@capacitor/core';
// Repli navigateur, pour le développement et les tests uniquement : aucun secret matériel, aucune notification.
export class CarnetNatifWeb extends WebPlugin {
  async secretLire({ cle }) { return { valeur: localStorage.getItem('secret.' + cle) }; }
  async secretEcrire({ cle, valeur }) { localStorage.setItem('secret.' + cle, valeur); }
  async secretsEffacer() { for (const k of Object.keys(localStorage)) if (k.startsWith('secret.')) localStorage.removeItem(k); }
  async biometrieDisponible() { return { disponible: false }; }
  async biometrieEnregistrer() { throw this.unavailable('Biométrie indisponible'); }
  async biometrieLire() { throw this.unavailable('Biométrie indisponible'); }
  async biometrieRetirer() {}
  async enregistrerFichier({ chemin, nom, mime }) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { data } = await Filesystem.readFile({ path: chemin, directory: Directory.Cache });
    const octets = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([octets], { type: mime })); a.download = nom; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', octets));
    return { annule: false, taille: octets.length, empreinte: [...h].map((o) => o.toString(16).padStart(2, '0')).join('') };
  }
  async viderCaptures() {}
  async espaceLibre() { const e = await navigator.storage?.estimate?.(); return { octets: e ? e.quota - e.usage : 1e9 }; }
  async notificationsEtat() { return { permission: localStorage.getItem('test.notif') ?? 'granted', exactes: true }; }
  async notificationsDemander() { return { permission: 'granted' }; }
  async reglagesNotifications() {}
  async reglagesAlarmes() {}
  async planifier(o) { localStorage.setItem('test.plan', JSON.stringify(o)); }
  async actionsEnAttente() { return { actions: JSON.parse(localStorage.getItem('test.actions') ?? '[]') }; }
  async actionsAcquitter({ nombre }) { localStorage.setItem('test.actions', JSON.stringify(JSON.parse(localStorage.getItem('test.actions') ?? '[]').slice(nombre))); }
}
