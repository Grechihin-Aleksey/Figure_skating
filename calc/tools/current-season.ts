/**
 * Папка сезона для инструментов: явно указанная или самая новая в season/
 * (папки называются по годам, 2026-27, 2027-28 ..., поэтому новая идёт последней).
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function seasonDir(explicit?: string): string {
  if (explicit) return explicit;
  const root = join(import.meta.dirname, '..', 'season');
  const dirs = readdirSync(root).filter((d) => /^\d{4}-\d{2}$/.test(d) && statSync(join(root, d)).isDirectory()).sort();
  if (!dirs.length) throw new Error(`В ${root} нет папок сезона`);
  return join(root, dirs[dirs.length - 1]);
}
