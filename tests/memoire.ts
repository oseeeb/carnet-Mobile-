// Doublures en mémoire du système de fichiers et des services natifs.
// Partagées entre les rechargements de modules, comme le disque entre deux lancements.
const g = globalThis as unknown as { f?: Map<string, string>; s?: Map<string, string> };
export const fichiers = (g.f ??= new Map<string, string>());
export const secrets = (g.s ??= new Map<string, string>());
const nom = (o: { directory: string; path: string }) => `${o.directory}/${o.path}`;
export const filesystem = {
  Directory: { Data: 'D', Cache: 'C', LibraryNoCloud: 'L' }, Encoding: { UTF8: 'utf8' },
  Filesystem: {
    async readFile(o: never) { const v = fichiers.get(nom(o)); if (v === undefined) throw new Error('absent'); return { data: v }; },
    async writeFile(o: { data: string } & never) { fichiers.set(nom(o), (o as { data: string }).data); return { uri: nom(o) }; },
    async appendFile(o: { data: string } & never) {
      const b = Buffer.concat([Buffer.from(fichiers.get(nom(o))!, 'base64'), Buffer.from((o as { data: string }).data, 'base64')]);
      fichiers.set(nom(o), b.toString('base64'));
    },
    async deleteFile(o: never) { fichiers.delete(nom(o)); },
    async rmdir(o: never) { for (const k of fichiers.keys()) if (k.startsWith(nom(o) + '/')) fichiers.delete(k); },
    async readdir(o: never) {
      const d = nom(o).replace(/\/$/, '') + '/';
      return { files: [...new Set([...fichiers.keys()].filter((k) => k.startsWith(d)).map((k) => k.slice(d.length).split('/')[0]))].map((name) => ({ name })) };
    },
  },
};
export const natif = {
  CarnetNatif: {
    async secretLire({ cle }: { cle: string }) { return { valeur: secrets.get(cle) ?? null }; },
    async secretEcrire({ cle, valeur }: { cle: string; valeur: string }) { secrets.set(cle, valeur); },
    async secretsEffacer() { secrets.clear(); },
    async biometrieRetirer() {}, async planifier() {}, async espaceLibre() { return { octets: 1e10 }; },
  },
};
export const contenuCache = (chemin: string) => new Blob([new Uint8Array(Buffer.from(fichiers.get('C/' + chemin)!, 'base64'))]);
