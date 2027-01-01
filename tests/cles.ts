import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(join(d, f.name)) : f.name.endsWith('.ts') ? [join(d, f.name)] : []));
/** Toutes les chaînes françaises passées littéralement à t('…'). */
export function clesLitterales(): string[] {
  const s = new Set<string>();
  for (const f of fichiers('src')) {
    if (f.includes('i18n')) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) s.add(m[1].replace(/\\'/g, "'"));
  }
  return [...s];
}
