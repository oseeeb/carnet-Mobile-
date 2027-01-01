// Parcours complet dans Chromium sur la version construite : npm run build && npm run test:e2e
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

const serveur = await preview({ preview: { port: 4199 } });
const nav = await chromium.launch();
const options = { viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Douala', acceptDownloads: true };
const erreurs = [], externes = [];
const ouvrir = async () => {
  const p = await (await nav.newContext(options)).newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && erreurs.push(m.text()));
  p.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith('http://localhost:4199') && externes.push(r.url()));
  await p.goto('http://localhost:4199'); await p.waitForSelector('html[data-pret]');
  return p;
};
let p = await ouvrir();
const f = (nom) => p.locator(`.sheet [name="${nom}"]`), feuille = () => p.locator('.sheet');
const b = (texte, racine = p.locator('#device')) => racine.locator('button', { hasText: texte }).first().click();
const envoyer = () => p.locator('#device button[type=submit]').last().click();
const toast = (texte) => p.locator('.toast.show', { hasText: texte }).waitFor();
const onglet = (texte) => p.locator('.tabbar button', { hasText: texte }).click();
const voir = (texte, racine = p.locator('#screen')) => racine.getByText(texte).first().waitFor();
const egal = (a, c, quoi) => { if (a !== c) throw new Error(`${quoi} : ${a} au lieu de ${c}`); };
const saisirPin = async (pin) => { for (const c of pin) await p.locator('.keypad button', { hasText: c }).first().click(); };
const jour = (n) => { const d = new Date(Date.now() + 3600e3 + n * 86400e3); return d.toISOString().slice(0, 10); };
const etape = async (nom, faire) => {
  const t0 = Date.now();
  try { await faire(); console.log(`✓ ${nom} (${Date.now() - t0} ms)`); }
  catch (e) { await p.screenshot({ path: 'captures-echec.png' }).catch(() => {}); console.error(`✗ ${nom}\n${e.message}\n${erreurs.join('\n')}`); await nav.close(); process.exit(1); }
};
let phrase = '', fichier = '';

await etape('création du carnet', async () => {
  await b('Créer mon carnet'); await envoyer();
  await f('pin').fill('123456'); await f('confirmation').fill('123457'); await f('accord').check(); await envoyer();
  await voir('ne correspondent pas', feuille());
  await f('confirmation').fill('123456'); await envoyer();
  await f('prenom').fill('Awa'); await f('nom').fill('Test'); await f('naissance').fill('1990-05-02'); await f('sexe').selectOption('F'); await f('accord').check(); await envoyer();
  await voir('Bonjour, Awa');
  await voir('Premiers pas');
});
await etape('profil enfant et reprise du carnet papier', async () => {
  await b('Ajouter un enfant ou un proche');
  await f('prenom').fill('Noé'); await f('nom').fill('Test'); await f('naissance').fill(jour(-100)); await f('sexe').selectOption('M'); await envoyer();
  await b('Reprendre le carnet papier', feuille()); await b('Continuer sans photo', feuille());
  await b('Vaccin BCG', feuille()); await f('precision').selectOption('mois');
  await f('mois').fill(jour(-95).slice(0, 7)); await envoyer();
  await feuille().locator('.stat b', { hasText: /^1$/ }).first().waitFor();
  await b('Terminer', feuille());
  await voir('approx.');
});
await etape('dose en double refusée', async () => {
  await b('Ajouter une dose'); await f('vaccin').selectOption('BCG'); await f('numero').fill('1'); await envoyer();
  await toast('existe déjà'); await voir('Modifier la dose', feuille());
  await p.locator('.sheethead button').click();
});
await etape('ordonnance photographiée et traitement lié', async () => {
  await onglet('Accueil'); await p.locator('.profilechip', { hasText: 'Moi' }).click();
  await onglet('Ajouter'); await b('Document santé', feuille());
  const image = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 1600; const x = c.getContext('2d'); x.fillStyle = '#345'; x.fillRect(0, 0, 1200, 1600); x.fillStyle = '#fff'; x.fillRect(200, 250, 800, 1100); x.fillStyle = '#000'; x.font = '60px sans-serif'; x.fillText('Ordonnance', 300, 400); return c.toDataURL('image/jpeg').split(',')[1]; });
  await feuille().locator('.upload input').setInputFiles({ name: 'o.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image, 'base64') });
  await feuille().getByLabel('Recadrer').click(); await p.locator('.recadrage .coin').first().waitFor();
  await b('Valider', feuille()); await feuille().getByLabel('Recadrer').waitFor();
  await envoyer(); await toast('Document ajouté');
  await p.locator('#screen .doc-preview img').waitFor();
  await b('Créer un traitement lié');
  await f('nom').fill('amox'); await feuille().locator('#medResults button', { hasText: /amoxicilline/i }).first().click();
  await f('dosage').fill('500 mg'); await f('frequence').fill('3'); await f('frequence').dispatchEvent('change');
  await feuille().locator('input[name=h2]').waitFor();
  await f('debut').fill(jour(-1)); await f('duree').fill('5'); await envoyer();
  await voir('Traitement enregistré', feuille()); await b('Terminer', feuille());
  await voir('Traitements en cours');
});
await etape('plan de rappels confié au système', async () => {
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('test.plan') ?? '{"rappels":[]}').rappels.some((r) => r.texte.includes('Amoxicilline')));
});
await etape('réponse depuis une notification', async () => {
  const id = await p.evaluate(() => JSON.parse(localStorage.getItem('test.plan')).rappels.find((r) => r.id.endsWith('#1'))?.groupe);
  // La prise peut appartenir à demain si le parcours tourne tard le soir : la réponse reste alors sans effet.
  await p.evaluate((g) => localStorage.setItem('test.actions', JSON.stringify([{ groupe: g, action: 'Prise', le: Date.now() }])), id);
  await onglet('Réglages'); await b('Verrouiller le carnet'); await saisirPin('123456'); await voir('Bonjour, Awa');
  await p.waitForFunction(() => localStorage.getItem('test.actions') === '[]');
  if (!id.includes(`_${jour(0)}T`)) return;
  await onglet('Prises'); await p.locator('#screen .card', { hasText: id.slice(-5) }).locator('.badge', { hasText: 'Pris' }).waitFor();
});
await etape('fiche urgence sans PIN', async () => {
  if (await p.locator('.sheet').count()) await p.locator('.sheethead button').click();
  await onglet('Carnet'); await b('Fiche santé'); await b('Allergies');
  await f('libelle').fill('Pénicilline'); await f('severite').selectOption('Sévère'); await envoyer(); await toast('ajoutée');
  await p.locator('.sheethead button').click();
  await b('Ajouter un contact'); await f('nom').fill('Samuel'); await f('telephone').fill('+237600000000'); await envoyer(); await toast('Contact');
  await p.locator('.sheethead button').click();
  await onglet('Carnet'); await b('Fiche urgence'); await b('Configurer ma fiche');
  egal(await f('allergies').isChecked(), true, 'présélection des allergies sévères');
  await f('contact').check(); await f('accord').check(); await envoyer(); await toast('activée');
  await b('Carte QR'); await f('accord').check(); await envoyer(); await feuille().locator('.qr img').waitFor();
  await p.locator('.sheethead button').click();
  await onglet('Réglages'); await b('Verrouiller le carnet'); await b('Urgence'); await b('Awa Test');
  await voir('Pénicilline');
  egal(await p.locator('a[href="tel:+237600000000"]').count(), 1, 'appel direct');
  egal(await p.getByText('Amoxicilline').count(), 0, 'traitement court exposé');
  await b('English'); await voir('Allergies'); await b('Français'); await b('Retour au verrouillage');
});
await etape('mauvais PIN puis temporisation', async () => {
  for (let i = 0; i < 5; i++) { await saisirPin('000000'); await p.waitForFunction(() => !document.querySelector('.pin-dots .filled')); }
  await saisirPin('1'); await toast('Patientez');
  await p.evaluate(() => localStorage.setItem('secret.echecs', ''));
  await saisirPin('123456'); await voir('Bonjour, Awa');
});
await etape('PIN individuel limité au profil du membre', async () => {
  await onglet('Réglages'); await b('Mon foyer'); await b('PIN individuel');
  await f('pin').fill('4321'); await f('confirmation').fill('4321'); await envoyer(); await toast('PIN enregistré');
  await onglet('Réglages'); await b('Verrouiller le carnet'); await saisirPin('4321'); await voir('Bonjour, Noé');
  egal(await p.locator('.profilechip').count(), 1, 'profils visibles');
  await onglet('Réglages'); egal(await p.getByText('Sauvegarde et restauration').count(), 0, 'sauvegarde visible par un membre');
  await b('Verrouiller le carnet'); await saisirPin('123456'); await voir('Bonjour, Awa');
});
await etape('sauvegarde chiffrée vérifiée', async () => {
  await onglet('Réglages'); await b('Sauvegarde et restauration'); await b('Créer une sauvegarde'); await envoyer();
  phrase = await p.locator('.phrase').innerText(); await f('accord').check();
  const [d] = await Promise.all([p.waitForEvent('download'), envoyer()]);
  fichier = await d.path(); await toast('Sauvegarde vérifiée'); await voir('Vérifiée');
  if (readFileSync(fichier).includes('Amoxicilline')) throw new Error('contenu lisible dans la sauvegarde');
});
await etape('mode sombre et anglais', async () => {
  await onglet('Réglages'); await b('Apparence'); await b('Sombre', feuille()); await p.locator('[data-theme=dark]').waitFor();
  const [texte, fond] = await p.evaluate(() => [getComputedStyle(document.querySelector('.apphead h1')).color, getComputedStyle(document.querySelector('.device')).backgroundColor]);
  if (texte === fond || texte === 'rgb(22, 44, 45)') throw new Error('titres illisibles en mode sombre');
  await b('Langue et pays'); await f('langue').selectOption('en'); await envoyer(); await voir('Emergency mode');
});
await etape('restauration sur un nouvel appareil', async () => {
  p = await ouvrir();
  await b('Restaurer une sauvegarde');
  await p.locator('#screen .upload input').setInputFiles({ name: 's.csm', mimeType: 'application/octet-stream', buffer: readFileSync(fichier) });
  await voir('Intègre');
  await p.locator('[name=phrase]').fill('un deux trois quatre cinq six'); await envoyer(); await voir('Phrase incorrecte');
  await p.locator('[name=phrase]').fill(phrase.replaceAll(' · ', ' ')); await envoyer();
  await f('pin').fill('2468'); await f('confirmation').fill('2468'); await envoyer();
  await voir('Bonjour, Awa'); if (await p.locator('.sheet').count()) await p.locator('.sheethead button').click();
  await onglet('Carnet'); await b('Documents santé'); await p.locator('.doc-grid img').waitFor();
});
await etape('effacement complet', async () => {
  await onglet('Réglages'); await b('Vos données'); await b('Effacer le compte'); await f('mot').fill('effacer'); await f('accord').check(); await envoyer();
  await p.locator('.welcome').waitFor();
  egal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('secret.')).length), 0, 'secrets restants');
});
await nav.close(); await new Promise((r) => serveur.httpServer.close(r));
if (erreurs.length || externes.length) { console.error('Erreurs :', erreurs, 'Requêtes externes :', externes); process.exit(1); }
console.log('Parcours complet réussi, aucune requête réseau externe.');
process.exit(0);
