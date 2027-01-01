// Vérifie l'application réelle sur un appareil ou un émulateur Android (version de débogage déjà installée) :
// création du carnet, chiffrement natif, rappel application fermée, réponse depuis la notification.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright';

const ID = 'com.carnetsante.mobile', SORTIE = 'captures-android';
mkdirSync(SORTIE, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 30000 });
const sh = (c) => adb('shell', c);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const jusqua = async (quoi, f, s = 60) => {
  let erreur = '';
  for (let i = 0; i < s; i++) {
    try { const r = await f(); if (r) return r; } catch (e) { erreur = ` (${e.message})`; }
    await attendre(1000);
  }
  throw new Error(`délai dépassé : ${quoi}${erreur}`);
};
const capture = (nom) => writeFileSync(`${SORTIE}/${nom}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26, timeout: 30000 }));
const etape = (t) => console.log(`✓ ${t}`);

let page, appareil;
const brancher = async () => {
  const pid = Number(await jusqua('processus', () => sh(`pidof ${ID} || true`).trim().split(' ')[0]));
  appareil ??= (await _android.devices())[0];
  const vue = await jusqua('WebView', () => appareil.webViews().find((v) => v.pid() === pid));
  page = await vue.page();
  page.setDefaultTimeout(20000);
  await page.waitForSelector('html[data-pret]');
};
const f = (n) => page.locator(`.sheet [name="${n}"]`), envoyer = () => page.locator('#device button[type=submit]').last().click();
const b = (x) => page.locator('#device button', { hasText: x }).first().click();
const saisirPin = async () => { for (const c of '2580') await page.locator('.keypad button', { hasText: c }).first().click(); };
/** Touche un élément de l'interface du système d'après son texte. */
const toucher = (texte) => jusqua(`« ${texte} » à l'écran`, () => {
  sh('uiautomator dump /sdcard/u.xml >/dev/null 2>&1');
  const m = adb('exec-out', 'cat', '/sdcard/u.xml').match(new RegExp(`(?:text|content-desc)="${texte}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
  if (!m) return false;
  const [x1, y1, x2, y2] = m.slice(1).map(Number);
  sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`);
  return true;
}, 20);

try {
  // Heure locale de milieu de journée, hors plage de silence.
  const decalage = 12 - new Date().getUTCHours();
  adb('root'); await attendre(3000); adb('wait-for-device');
  sh(`setprop persist.sys.timezone Etc/GMT${decalage > 0 ? '-' : '+'}${Math.abs(decalage)}`);
  sh(`pm clear ${ID}`);
  sh(`pm grant ${ID} android.permission.POST_NOTIFICATIONS`);
  sh(`appops set ${ID} SCHEDULE_EXACT_ALARM allow`);
  sh(`am start -W -n ${ID}/.MainActivity`);
  await brancher(); capture('1-accueil'); etape('démarrage');

  await b(/Créer mon carnet|Create my record/); await f('langue').selectOption('fr'); await envoyer();
  await f('pin').fill('2580'); await f('confirmation').fill('2580'); await f('accord').check(); await envoyer();
  await f('prenom').fill('Awa'); await f('nom').fill('Essai'); await f('naissance').fill('1990-05-02'); await f('sexe').selectOption('F'); await f('accord').check(); await envoyer();
  await page.getByText('Bonjour, Awa').waitFor(); capture('2-carnet'); etape('création du carnet chiffré');

  await page.locator('.tabbar button', { hasText: 'Prises' }).click(); await b('Ajouter un traitement');
  const heure = await page.evaluate(() => { const d = new Date(Date.now() + 120000 - (new Date().getSeconds() < 30 ? 30000 : 0)); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
  await f('nom').fill('Medicament essai'); await f('dosage').fill('1 comprimé'); await f('h0').fill(heure); await envoyer();
  await page.getByText('Traitement enregistré').waitFor(); await b('Terminer'); await attendre(1500);
  const alarmes = sh('dumpsys alarm');
  if (!alarmes.includes(`${ID}/com.carnetsante.natif.RecepteurAlarme`)) throw new Error('aucune alarme posée');
  etape(`rappel programmé à ${heure}`);

  sh('input keyevent KEYCODE_HOME'); await attendre(3000); sh(`am kill ${ID}`); await attendre(1000);
  if (sh(`pidof ${ID} || true`).trim()) console.log('  (le système a gardé le processus en mémoire)');
  await jusqua('notification', () => sh('dumpsys notification --noredact').includes('heure de la prise de ' + heure), 180);
  sh('cmd statusbar expand-notifications'); await attendre(2500); capture('3-notification'); etape('notification reçue, application fermée');
  await toucher('Plus tard').catch(async () => { await toucher('Expand|Développer'); await toucher('Plus tard'); });
  await toucher('30 min'); await attendre(1500); capture('4-reporte');
  if (sh('cmd notification list').includes(ID)) throw new Error('notification encore affichée');
  sh('cmd statusbar collapse'); etape('report de 30 minutes depuis la notification');

  sh(`am start -W -n ${ID}/.MainActivity`); await brancher();
  await page.locator('.keypad').or(page.getByText('Bonjour, Awa')).first().waitFor();
  capture('4b-reouverture'); etape('réouverture');
  if (await page.locator('.keypad').count()) { await saisirPin(); etape('PIN saisi'); }
  await page.getByText('Bonjour, Awa').waitFor();
  await page.locator('.tabbar button', { hasText: 'Prises' }).click();
  await page.locator('#screen .badge', { hasText: 'Reportée' }).waitFor(); capture('5-prise-reportee'); etape('réponse retrouvée dans le carnet');

  const fichiers = sh(`run-as ${ID} ls files/carnet`);
  const contenu = sh(`run-as ${ID} sh -c 'cat files/carnet/* shared_prefs/*'`);
  if (!/etat\.[01]/.test(fichiers) || /Medicament essai|Awa|Essai/.test(contenu)) throw new Error('données en clair sur le disque');
  etape('aucune donnée lisible sur le disque');

  sh(`am force-stop ${ID}`); sh(`am start -W -n ${ID}/.MainActivity`); await brancher();
  await page.locator('.keypad').waitFor(); capture('6-verrouille'); await saisirPin(); await page.getByText('Bonjour, Awa').waitFor(); etape('redémarrage et déverrouillage par PIN');
  console.log('Vérification Android réussie.');
  process.exit(0);
} catch (e) {
  console.error(`✗ ${e.message}`);
  try { capture('echec'); } catch {}
  let log = '';
  try { log = adb('logcat', '-d', '-t', '20000').split('\n').filter((l) => /AndroidRuntime|Capacitor|chromium|carnetsante\.natif/.test(l)).slice(-60).join('\n'); } catch {}
  console.error(log);
  process.exit(1);
}
