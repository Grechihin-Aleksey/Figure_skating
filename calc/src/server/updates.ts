/**
 * Версия программы и проверка обновлений на GitHub.
 * Версия — поле version в package.json; что нового — changes.json (новые записи сверху).
 * При каждом изменении программы версия поднимается, иначе «Обновить Калк» и проверка не увидят разницы.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const REPO = process.env.CALC_REPO || 'Grechihin-Aleksey/Figure_skating';
const BRANCH = process.env.CALC_BRANCH || 'main';
/** Откуда брать свежие package.json и changes.json (для проверки без сети можно указать свой адрес) */
const BASE = process.env.CALC_UPDATE_URL || `https://raw.githubusercontent.com/${REPO}/${BRANCH}/calc/`;

export interface Change { version: string; date?: string; items: string[] }

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
export const appVersion = (): string => readJson(join(ROOT, 'package.json')).version;
export const localChanges = (): Change[] => { try { return readJson(join(ROOT, 'changes.json')); } catch { return []; } };

/** 1 — a новее b, -1 — старее, 0 — та же */
export function cmpVersion(a: string, b: string): number {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

let cache: { at: number; v: unknown } | null = null;

/** Есть ли на GitHub версия новее. Без интернета — { error }, программа работает дальше. */
export async function checkUpdate(): Promise<{ current: string; latest?: string; newer: boolean; changes: Change[]; error?: string }> {
  const current = appVersion();
  if (process.env.CALC_NO_UPDATE_CHECK) return { current, newer: false, changes: [] };
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.v as never;
  const get = async (f: string) => {
    const r = await fetch(BASE + f, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (!r.ok) throw new Error(`GitHub ответил ${r.status}`);
    return r.json();
  };
  try {
    const latest: string = (await get('package.json')).version;
    const all: Change[] = await get('changes.json').catch(() => []);
    const newer = cmpVersion(latest, current) > 0;
    const v = { current, latest, newer, changes: newer ? all.filter((c) => cmpVersion(c.version, current) > 0) : [] };
    cache = { at: Date.now(), v };
    return v;
  } catch (e) {
    return { current, newer: false, changes: [], error: `Не удалось проверить обновления: ${(e as Error).message}` };
  }
}
