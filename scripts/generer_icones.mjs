// Icônes et écran de démarrage des applications, à partir du logo de la maquette.
// Usage : node scripts/generer_icones.mjs
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const res = 'android/app/src/main/res', ios = 'ios/App/App/Assets.xcassets';
const coeur = (t, x = 0) => `<g transform="translate(${(108 - t) / 2 + x} ${(108 - t) / 2}) scale(${t / 24})" fill="none" stroke="#fff" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/><path d="M3.8 12h4l2-3.5 3 6 2-3h5.5"/></g>`;
const defs = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#509d89"/><stop offset="1" stop-color="#1e645b"/></linearGradient></defs>';
const svg = (c, boite = '0 0 108 108') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${boite}" width="100%" height="100%">${defs}${c}</svg>`;
const images = {
  avant: svg(coeur(50)), fond: svg('<rect width="108" height="108" fill="url(#g)"/>'),
  plein: svg(`<rect width="108" height="108" fill="url(#g)"/>${coeur(62)}`),
  carre: svg(`<rect x="4" y="4" width="100" height="100" rx="28" fill="url(#g)"/>${coeur(60)}`),
  rond: svg(`<circle cx="54" cy="54" r="51" fill="url(#g)"/>${coeur(56)}`),
  demarrage: svg(`<rect x="44" y="44" width="20" height="20" rx="7" fill="url(#g)"/><g transform="translate(54 54) scale(.24) translate(-54 -54)">${coeur(50)}</g>`),
};
const nav = await chromium.launch(), page = await nav.newPage();
const ecrire = async (fichier, image, taille, fond) => {
  await page.setViewportSize({ width: taille, height: taille });
  await page.setContent(`<body style="margin:0;background:${fond ?? 'transparent'}">${images[image]}</body>`);
  writeFileSync(fichier, await page.screenshot({ omitBackground: !fond }));
};
for (const [d, e] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await ecrire(`${res}/mipmap-${d}/ic_launcher.png`, 'carre', 48 * e);
  await ecrire(`${res}/mipmap-${d}/ic_launcher_round.png`, 'rond', 48 * e);
  await ecrire(`${res}/mipmap-${d}/ic_launcher_foreground.png`, 'avant', 108 * e);
}
await ecrire(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 'plein', 1024, '#246b62');
for (const s of ['', '-1', '-2']) await ecrire(`${ios}/Splash.imageset/splash-2732x2732${s}.png`, 'demarrage', 2732, '#f4f7f5');
await nav.close();
