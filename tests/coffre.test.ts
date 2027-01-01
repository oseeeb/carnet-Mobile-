import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contenuCache, fichiers, secrets } from './memoire';

vi.mock('@capacitor/filesystem', async () => (await import('./memoire')).filesystem);
vi.mock('carnet-natif', async () => (await import('./memoire')).natif);
vi.stubGlobal('document', { documentElement: {} });

const charger = async () => {
  vi.resetModules();
  return { ...(await import('../src/donnees/coffre')), S: await import('../src/donnees/sauvegarde'), F: await import('../src/donnees/fichiers') };
};
const { creerDemo } = await import('../src/donnees/demo');
const PHRASE_FAUSSE = 'abaisser abaisser abaisser abaisser abaisser abaisser';
const ID = '11111111-1111-4111-8111-111111111111';
beforeEach(() => { fichiers.clear(); secrets.clear(); });

describe('coffre', () => {
  it('chiffre tout, ouvre avec le bon PIN seulement', async () => {
    let c = await charger();
    expect(await c.demarrer()).toBe('vide');
    const k = creerDemo('fr');
    await c.creer(k, '1234');
    const disque = [...fichiers.values()].join();
    for (const x of ['Mbarga', 'Pénicilline', '1234"']) expect(disque).not.toContain(x);
    c = await charger();
    expect(await c.demarrer()).toBe('verrouille');
    expect(await c.ouvrirParPin('1235')).toBeNull();
    expect(await c.ouvrirParPin('1234')).toEqual({ profilId: null });
    expect((await c.lireEtat()).profils[0].nom).toBe('Mbarga');
  });
  it('donne à chaque membre son PIN et refuse les doublons', async () => {
    const c = await charger(), k = creerDemo('fr');
    await c.creer(k, '123456');
    expect(await c.definirPin(k.profils[1].id, '123456')).toBe(false);
    expect(await c.definirPin(k.profils[1].id, '4321')).toBe(true);
    expect(c.longueursPin()).toEqual([4, 6]);
    expect(await c.ouvrirParPin('4321')).toEqual({ profilId: k.profils[1].id });
    expect(await c.verifierPinTitulaire('4321')).toBe(false);
  });
  it('survit à une écriture interrompue et n’efface jamais un trousseau illisible', async () => {
    let c = await charger();
    const k = creerDemo('fr');
    await c.creer(k, '1234');
    k.profils[0].notes = 'v2'; await c.enregistrerEtat(k);
    k.profils[0].notes = 'v3'; await c.enregistrerEtat(k);
    const volets = [...fichiers.keys()].filter((x) => x.includes('/etat.'));
    const recent = volets.sort((a, b) => parseInt(fichiers.get(b)!) - parseInt(fichiers.get(a)!))[0];
    fichiers.set(recent, fichiers.get(recent)!.slice(0, 200));
    c = await charger(); await c.demarrer(); await c.ouvrirParPin('1234');
    expect((await c.lireEtat()).profils[0].notes).toBe('v2');
    for (const x of fichiers.keys()) if (x.includes('trousseau')) fichiers.set(x, 'abîmé');
    c = await charger();
    expect(await c.demarrer()).toBe('illisible');
    expect([...fichiers.keys()].some((x) => x.includes('/etat.'))).toBe(true);
  });
  it('compte les échecs et temporise', async () => {
    const c = await charger();
    for (let i = 0; i < 4; i++) expect(await c.noterEchec('echecs', 5)).toBe(0);
    expect(await c.noterEchec('echecs', 5)).toBe(30);
    expect(await c.attente()).toBeGreaterThan(28);
  });
  it('publie la fiche urgence et journalise sans PIN', async () => {
    let c = await charger();
    await c.creer(creerDemo('fr'), '1234');
    await c.publierUrgence([{ id: 'x', nom: 'Aïcha', prenom: 'A', naissance: '', dateMaj: '', teinte: '', champs: [], contacts: [] }]);
    c = await charger(); await c.demarrer();
    expect((await c.lireUrgence())[0].nom).toBe('Aïcha');
    await c.noterAcces({ profilId: 'x', id: '1', le: 'l' });
    expect(await c.releverAcces()).toHaveLength(1);
  });
});

describe('sauvegarde', () => {
  const preparer = async () => {
    const c = await charger(), k = creerDemo('fr');
    await c.creer(k, '1234');
    k.profils[0].documents[0].pages = [ID];
    await c.ecrirePhoto(ID, new Uint8Array(900_000).fill(7));
    await c.enregistrerEtat(k);
    const mots = c.S.genererPhrase('fr');
    expect(mots).toHaveLength(6);
    await c.enregistrerPhrase(c.S.normaliserPhrase(mots.join(' ')));
    const a = await c.S.preparerSauvegarde(k, () => {});
    return { c, mots, a, blob: contenuCache(a.chemin), nomTitulaire: k.profils[0].nom };
  };
  it('restaure sur un autre appareil, photos comprises', async () => {
    const { mots, a, blob } = await preparer();
    expect(blob.size).toBe(a.taille);
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    expect(Buffer.from(h).toString('hex')).toBe(a.empreinte);
    expect(await blob.text()).not.toContain('Mbarga');
    fichiers.clear(); secrets.clear();
    const c = await charger();
    await c.demarrer();
    const e = await c.S.verifierFichier(blob, () => {});
    expect(await c.ouvrirParPhrase(e.recuperation, PHRASE_FAUSSE)).toBeNull();
    const cle = await c.ouvrirParPhrase(e.recuperation, c.S.normaliserPhrase('  ' + mots.join(' · ').toUpperCase()));
    await c.S.restaurer(blob, e, cle!, '98765', () => {});
    const n = await charger(); await n.demarrer();
    expect(await n.ouvrirParPin('98765')).toEqual({ profilId: null });
    expect((await n.lireEtat()).profils).toHaveLength(3);
    expect((await n.lirePhoto(ID))[899_999]).toBe(7);
    expect(n.aPhrase()).toBe(true);
  });
  it('refuse un fichier abîmé, tronqué ou trop récent', async () => {
    const { c, blob } = await preparer();
    const o = new Uint8Array(await blob.arrayBuffer());
    const abime = o.slice(); abime[o.length - 5000] ^= 1;
    await expect(c.S.verifierFichier(new Blob([abime]), () => {})).rejects.toMatchObject({ motif: 'corrompu' });
    await expect(c.S.verifierFichier(new Blob([o.slice(0, -10)]), () => {})).rejects.toMatchObject({ motif: 'corrompu' });
    await expect(c.S.verifierFichier(new Blob(['bonjour']), () => {})).rejects.toMatchObject({ motif: 'corrompu' });
    const s = new TextDecoder('latin1').decode(o).replace('"versionSchema":1', '"versionSchema":9');
    await expect(c.S.verifierFichier(new Blob([Uint8Array.from(s, (x) => x.charCodeAt(0))]), () => {})).rejects.toMatchObject({ motif: 'version' });
  });
  it('exporte une archive lisible sans le journal des accès', async () => {
    const { c } = await preparer(), k = await c.lireEtat();
    k.profils[0].acces.push({ id: 'z', le: 'JOURNAL', canal: 'QRGenere' });
    const a = await c.S.preparerExport(k, '<p>ok</p>', () => {});
    const { unzipSync, strFromU8 } = await import('fflate');
    const z = unzipSync(new Uint8Array(await contenuCache(a.chemin).arrayBuffer()));
    expect(Object.keys(z)).toEqual(['carnet.html', 'donnees.json', `photos/${ID}.jpg`]);
    expect(strFromU8(z['donnees.json'])).not.toContain('JOURNAL');
  });
});
