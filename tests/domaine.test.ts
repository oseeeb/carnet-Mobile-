import { describe, expect, it } from 'vitest';
import type { Compte, Lien, Profil, Traitement } from '../src/domaine/types';
import * as D from '../src/domaine/dates';
import * as Pr from '../src/domaine/profils';
import * as R from '../src/domaine/referentiels';
import * as T from '../src/domaine/traitements';
import * as U from '../src/domaine/urgence';
import * as V from '../src/domaine/vaccins';
import { planifier } from '../src/domaine/rappels';
import { t } from '../src/i18n';

const silence = { de: '22:00', a: '07:00' };
const profil = (naissance: string, lien: Lien = 'Moi'): Profil => Pr.creerProfil({ prenom: 'Aïcha', nom: 'Mbarga', lien, dateNaissance: naissance, sexe: 'F', pays: 'CM', titulaire: lien === 'Moi' });
const compte = (...profils: Profil[]): Compte => ({ id: 'c', dateCreation: '2026-01-01T00:00:00Z', pays: 'CM', langue: 'fr', theme: 'light', versionSchema: 1, rappelsActifs: true, silence, verrouMinutes: 2, biometrie: false, premiersPasMasques: false, modifieLe: '2026-01-01T00:00:00Z', sauvegardes: [], bandeaux: {}, profils });
const trait = (v: Partial<Traitement> = {}): Traitement => ({ id: 't1', libelle: 'Amoxicilline', dosage: '500 mg', horaires: ['08:00', '20:00'], dureeJours: 3, dateDebut: '2026-03-10', creeLe: '2026-03-10T07:00', genereJusqua: '2026-03-10T07:00', statut: 'Actif', ...v });
const a = (s: string) => D.versDate(s);

describe('profils', () => {
  it('limite le foyer à 10 profils actifs, archivés exclus', () => {
    const c = compte(...Array.from({ length: 10 }, () => profil('2000-01-01', 'Autre')));
    expect(Pr.peutAjouter(c)).toBe(false);
    Pr.archiver(c.profils[3]);
    expect(Pr.peutAjouter(c)).toBe(true);
    expect(() => Pr.archiver(profil('1990-01-01'))).toThrow();
  });
  it('contrôle la naissance et calcule l’âge', () => {
    expect(Pr.naissanceValide('2026-03-11', '2026-03-10')).toBe(false);
    expect(Pr.naissanceValide('1906-03-09', '2026-03-10')).toBe(false);
    expect(Pr.naissanceValide('2025-02-30', '2026-03-10')).toBe(false);
    expect(Pr.age({ dateNaissance: '2024-03-11' }, '2026-03-10')).toEqual({ n: 23, unite: 'mois' });
    expect(Pr.age({ dateNaissance: '2024-03-10' }, '2026-03-10')).toEqual({ n: 2, unite: 'ans' });
  });
  it('bloque les mesures impossibles et avertit sur les improbables', () => {
    expect(Pr.controleMesure('poids', 0.2, 10)).toBe('bloquer');
    expect(Pr.controleMesure('taille', 251, 9000)).toBe('bloquer');
    expect(Pr.controleMesure('poids', 250, 9000)).toBe('avertir');
    expect(Pr.controleMesure('poids', 64, 9000)).toBe('ok');
  });
  it('temporise progressivement', () => {
    expect([4, 5, 6, 7, 8, 20].map((n) => Pr.temporisation(n, 5))).toEqual([0, 30, 60, 300, 900, 900]);
  });
  it('rappelle la sauvegarde après 30 jours, une fois par semaine', () => {
    const c = compte(profil('1990-01-01'));
    c.modifieLe = '2026-01-15T00:00:00Z';
    expect(Pr.rappelSauvegarde(c, new Date('2026-01-20T00:00:00Z'))).toBe(false);
    expect(Pr.rappelSauvegarde(c, new Date('2026-02-10T00:00:00Z'))).toBe(true);
    c.bandeaux.sauvegarde = '2026-02-09T00:00:00Z';
    expect(Pr.rappelSauvegarde(c, new Date('2026-02-10T00:00:00Z'))).toBe(false);
  });
});

describe('vaccins', () => {
  it('classe les échéances selon l’âge et la tolérance', () => {
    const p = profil('2026-01-01', 'Mon fils'), statut = (v: string, n: number, j: string) => V.suivre(p, j).find((e) => e.vaccin === v && e.dose === n)!.statut;
    expect(statut('BCG', 1, '2026-01-31')).toBe('À venir');
    expect(statut('BCG', 1, '2026-02-01')).toBe('En retard');
    expect(statut('Penta', 1, '2026-01-21')).toBe('Plus tard');
    expect(statut('Penta', 1, '2026-01-22')).toBe('À venir');
    p.doses.push({ id: 'd', vaccin: 'BCG', numero: 1, date: '2026-01-02', precision: 'jour', source: 'SaisieTitulaire' });
    expect(statut('BCG', 1, '2026-06-01')).toBe('Reçu');
    expect(V.doublon(p, { vaccin: 'BCG', numero: 1 })?.id).toBe('d');
    expect(V.doublon(p, { vaccin: 'BCG', numero: 1 }, 'd')).toBeUndefined();
  });
  it('accepte les dates approximatives', () => {
    expect(D.depuisPrecision('2025-04', 'mois')).toBe('2025-04-15');
    expect(D.depuisPrecision('2025', 'annee')).toBe('2025-07-01');
    expect(V.dateDoseValide('2026-07-01', 'annee', '2026-01-01', '2026-03-10')).toBe(true);
    expect(V.dateDoseValide('2025-12-31', 'jour', '2026-01-01', '2026-03-10')).toBe(false);
    expect(V.dateDoseValide('2026-03-11', 'jour', '2026-01-01', '2026-03-10')).toBe(false);
  });
  it('n’invente pas de calendrier pour un pays absent du référentiel', () => {
    expect(R.calendrierDisponible('CM')).toBe(true);
    for (const [p] of R.PAYS.slice(1)) expect(R.calendrierDisponible(p)).toBe(false);
  });
});

describe('traitements', () => {
  it('propose des horaires et valide la saisie', () => {
    for (let n = 1; n <= 6; n++) expect(new Set(T.horairesParDefaut(n)).size).toBe(n);
    expect(T.validerTraitement(trait())).toBeNull();
    expect(T.validerTraitement(trait({ dureeJours: 366 }))).toBe('duree');
    expect(T.validerTraitement(trait({ horaires: ['08:00', '08:00'] }))).toBe('horaires');
    expect(T.validerTraitement(trait({ libelle: ' ' }))).toBe('nom');
  });
  it('décale hors de la plage de silence, même à cheval sur minuit', () => {
    expect(T.horsSilence('2026-03-10T23:30', silence)).toBe('2026-03-11T07:00');
    expect(T.horsSilence('2026-03-10T05:00', silence)).toBe('2026-03-10T07:00');
    expect(T.horsSilence('2026-03-10T07:00', silence)).toBe('2026-03-10T07:00');
    expect(T.horsSilence('2026-12-31T22:00', silence)).toBe('2027-01-01T07:00');
  });
  it('génère, expire puis clôture', () => {
    const p = profil('1990-01-01');
    p.traitements.push(trait());
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    expect(p.prises.map((x) => x.prevue)).toEqual(['2026-03-10T08:00', '2026-03-10T20:00']);
    T.synchroniser(p, silence, a('2026-03-10T09:00'));
    expect(p.prises[0].statut).toBe('Planifiée');
    T.synchroniser(p, silence, a('2026-03-10T09:01'));
    expect(p.prises[0].statut).toBe('NonConfirmée');
    T.synchroniser(p, silence, a('2026-03-13T00:01'));
    expect(p.prises).toHaveLength(6);
    expect(p.traitements[0].statut).toBe('Terminé');
  });
  it('corrige pendant 48 h avec trace, puis fige', () => {
    const p = profil('1990-01-01');
    p.traitements.push(trait());
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    const x = p.prises[0];
    expect(T.changerStatut(x, 'Prise', a('2026-03-10T08:05'))).toBe(true);
    expect(x.corrections).toBeUndefined();
    expect(T.changerStatut(x, 'Sautée', a('2026-03-12T08:00'))).toBe(true);
    expect(x.corrections).toHaveLength(1);
    expect(T.changerStatut(x, 'Prise', a('2026-03-12T08:01'))).toBe(false);
  });
  it('n’autorise qu’un report, avant la relance', () => {
    const p = profil('1990-01-01');
    p.traitements.push(trait());
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    const x = p.prises[0];
    expect(T.reportPossible(x, a('2026-03-10T08:31'))).toBe(false);
    expect(T.reporter(x, 60, a('2026-03-10T08:10'))).toBe(true);
    expect(x.reporteeA).toBe('2026-03-10T09:10');
    expect(T.reporter(x, 30, a('2026-03-10T08:20'))).toBe(false);
    T.synchroniser(p, silence, a('2026-03-10T09:41'));
    expect(x.statut).toBe('NonConfirmée');
  });
  it('arrête et change les horaires sans toucher à l’historique', () => {
    const p = profil('1990-01-01'), tr = trait();
    p.traitements.push(tr);
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    T.changerStatut(p.prises[0], 'Prise', a('2026-03-10T08:05'));
    T.changerHoraires(p, tr, ['09:00', '21:00'], silence, a('2026-03-10T12:00'));
    expect(p.prises.map((x) => [x.prevue.slice(11), x.statut])).toEqual([['08:00', 'Prise'], ['21:00', 'Planifiée']]);
    T.arreter(p, tr, 'Avis médical', a('2026-03-10T13:00'));
    expect(p.prises).toHaveLength(1);
  });
});

describe('rappels', () => {
  it('au plus deux notifications par prise, aucune pendant le silence', () => {
    const p = profil('1990-01-01');
    p.traitements.push(trait({ horaires: ['06:00', '23:00'] }));
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    const r = planifier(compte(p), a('2026-03-10T07:30'), t).filter((x) => x.groupe.startsWith('t1'));
    const parPrise = new Map<string, number>();
    for (const x of r) { parPrise.set(x.groupe, (parPrise.get(x.groupe) ?? 0) + 1); const h = new Date(x.a).getHours(); expect(h >= 7 && h < 22).toBe(true); }
    expect(Math.max(...parPrise.values())).toBe(2);
  });
  it('respecte la limite du système sans couper une prise de sa relance', () => {
    const p = profil('1990-01-01');
    p.traitements.push(trait({ dureeJours: undefined, horaires: T.horairesParDefaut(6) }));
    T.synchroniser(p, silence, a('2026-03-10T07:30'));
    const r = planifier(compte(p), a('2026-03-10T07:30'), t, 60);
    expect(r.length).toBeLessThanOrEqual(60);
    expect(r.at(-1)!.id).toBe('prolonger');
    for (const x of r) if (x.id.endsWith('#1')) expect(r.some((y) => y.id === x.groupe + '#2')).toBe(true);
  });
  it('regroupe les vaccins du foyer en une notification par jour', () => {
    const c = compte(profil('1990-01-01'), profil('2026-03-01', 'Mon fils'), profil('2026-03-01', 'Ma fille'));
    const r = planifier(c, a('2026-03-10T07:30'), t).filter((x) => x.id.startsWith('vac#'));
    const jours = r.map((x) => D.versDateISO(new Date(x.a)));
    expect(new Set(jours).size).toBe(jours.length);
    expect(jours).toContain('2026-04-12'); // J0 de 6 semaines
    expect(jours).toContain('2026-04-05');
    expect(jours).toContain('2026-04-19');
  });
  it('se tait si les rappels sont désactivés', () => {
    const c = compte(profil('2026-03-01', 'Mon fils'));
    c.rappelsActifs = false;
    expect(planifier(c, a('2026-03-10T07:30'), t)).toEqual([]);
  });
});

describe('urgence', () => {
  const complet = () => {
    const p = profil('1990-01-01');
    Object.assign(p, { groupe: 'O+', notes: 'SECRET', allergies: [{ id: '1', type: 'Médicament', libelle: 'Pénicilline', severite: 'Sévère', exposer: true }, { id: '2', type: 'Autre', libelle: 'PRIVÉE', severite: 'Légère', exposer: false }], contacts: [{ id: 'c', nom: 'Samuel', relation: 'Parent', telephone: '+237 600' }] });
    return p;
  };
  it('n’expose que les champs choisis', () => {
    const p = complet(), s = JSON.stringify(U.construireVueTiers(p, '', ['blood', 'allergies']));
    expect(s).toContain('Pénicilline');
    for (const x of ['SECRET', 'PRIVÉE', 'Samuel']) expect(s).not.toContain(x);
    expect(U.preselection(p)).toEqual(['allergies']);
  });
  it('tronque le QR par priorité sous 1 500 octets', () => {
    const p = complet();
    p.urgence.directives = 'é'.repeat(900);
    const q = U.contenuQR(U.construireVueTiers(p, '', ['blood', 'allergies', 'directives']), '2026-03-10');
    expect(q.tronque).toBe(true);
    expect(new TextEncoder().encode(q.texte).length).toBeLessThanOrEqual(1500);
    expect(q.texte).toContain('Pénicilline');
  });
});

describe('référentiel des médicaments', () => {
  it('cherche dès 3 caractères sans accents', () => {
    expect(R.chercherMedicaments('am')).toEqual([]);
    expect(R.chercherMedicaments('amox')[0].dci).toMatch(/amoxicilline/i);
    expect(R.chercherMedicaments('PARACÉ').length).toBeGreaterThan(0);
    expect(R.MEDICAMENTS).toHaveLength(80);
  });
});
