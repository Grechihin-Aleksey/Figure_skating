/**
 * Хранение соревнований и справочников: папка data/ рядом с программой (не попадает в git —
 * там персональные данные спортсменов). Путь можно сменить переменной CALC_DATA.
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, renameSync, unlinkSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Competition } from './model.ts';

export const DATA_DIR = process.env.CALC_DATA || join(import.meta.dirname, '..', '..', 'data');
const ID = /^[\w-]+$/;

export interface Person {
  id: string;
  kind: 'athlete' | 'official';
  lastName: string;
  firstName: string;
  middleName?: string;
  gender: 'F' | 'M';
  birthDate?: string;
  rank?: string;
  club?: string;
  region?: string;
  coach?: string;
  /** Судейская категория / должность для официальных лиц */
  qualification?: string;
  status?: 'active' | 'inactive';
  /** Имена для протоколов (как в ISUCalcFS: полное, длинное для печати, короткое) */
  completeName?: string;
  printLongName?: string;
  printShortName?: string;
  height?: string;
  musicSP?: string;
  musicFS?: string;
  /** Планируемые элементы (коды через запятую или по строкам) */
  plannedSP?: string[];
  plannedFS?: string[];
  /** Личные рекорды */
  personalBest?: { segment: string; points: number; competition?: string; date?: string }[];
  comment?: string;
  externalRef?: string;
  regNo?: string;
}

/** Имена для печати как в ISUCalcFS «Calc. Names» */
export function calcNames(p: Person): Pick<Person, 'completeName' | 'printLongName' | 'printShortName'> {
  const L = (p.lastName || '').toUpperCase();
  return {
    completeName: `${p.firstName} ${L}`.trim(),
    printLongName: [p.firstName, p.middleName, L].filter(Boolean).join(' '),
    printShortName: `${p.firstName} ${L}`.trim(),
  };
}
export interface Club { id: string; name: string; region?: string }
export interface Master { persons: Person[]; clubs: Club[]; regions: { code: string; name: string }[] }

function writeAtomic(p: string, v: unknown) {
  mkdirSync(join(p, '..'), { recursive: true });
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(v, null, 1) + '\n');
  if (existsSync(p)) copyFileSync(p, p + '.bak');
  renameSync(tmp, p);
}

export class Store {
  dir: string;
  constructor(dir = DATA_DIR) { this.dir = dir; }
  private compDir() { return join(this.dir, 'competitions'); }
  private compPath(id: string) { if (!ID.test(id)) throw new Error('Неверный номер соревнования'); return join(this.compDir(), id + '.json'); }

  list(): (Pick<Competition, 'id' | 'name' | 'place' | 'dateFrom' | 'dateTo' | 'updated'> & { categories: number; entries: number })[] {
    if (!existsSync(this.compDir())) return [];
    return readdirSync(this.compDir()).filter((f) => f.endsWith('.json')).map((f) => {
      const c = JSON.parse(readFileSync(join(this.compDir(), f), 'utf8')) as Competition;
      return { id: c.id, name: c.name, place: c.place, dateFrom: c.dateFrom, dateTo: c.dateTo, updated: c.updated, categories: c.categories.length, entries: c.categories.reduce((a, k) => a + k.entries.length, 0) };
    }).sort((a, b) => (b.dateFrom || '').localeCompare(a.dateFrom || ''));
  }
  get(id: string): Competition {
    const p = this.compPath(id);
    if (!existsSync(p)) throw Object.assign(new Error(`Нет соревнования ${id}`), { status: 404 });
    return JSON.parse(readFileSync(p, 'utf8'));
  }
  save(c: Competition): Competition {
    c.updated = new Date().toISOString();
    writeAtomic(this.compPath(c.id), c);
    return c;
  }
  remove(id: string) {
    const p = this.compPath(id);
    if (existsSync(p)) { mkdirSync(join(this.dir, 'deleted'), { recursive: true }); renameSync(p, join(this.dir, 'deleted', `${id}-${Date.now()}.json`)); }
    if (existsSync(p + '.bak')) unlinkSync(p + '.bak');
  }

  master(): Master {
    const p = join(this.dir, 'master.json');
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { persons: [], clubs: [], regions: [] };
  }
  saveMaster(m: Master) { writeAtomic(join(this.dir, 'master.json'), m); }
}

const norm = (s = '') => s.toUpperCase().replace(/Ё/g, 'Е').replace(/\s+/g, ' ').trim();
export const personKey = (p: Pick<Person, 'lastName' | 'firstName' | 'birthDate'>) => `${norm(p.lastName)}|${norm(p.firstName)}|${p.birthDate ?? ''}`;

/** Добавить в справочник людей и клубы, которых там нет (по фамилии, имени и дате рождения / названию) */
export function mergeMaster(m: Master, persons: Person[], clubs: Club[]): { persons: number; clubs: number; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const pk = new Map(m.persons.map((p) => [personKey(p) + p.kind, p]));
  let np = 0, nc = 0;
  for (const p of persons) {
    const k = personKey(p) + p.kind;
    const old = pk.get(k);
    if (old) {
      for (const [f, v] of Object.entries(p)) if (f !== 'id' && f !== 'kind' && v !== undefined && v !== '') (old as any)[f] = v;
      ids.set(p.id, old.id);
    }
    else { m.persons.push(p); pk.set(k, p); np++; }
  }
  const ck = new Set(m.clubs.map((c) => norm(c.name)));
  for (const c of clubs) if (!ck.has(norm(c.name))) { m.clubs.push(c); ck.add(norm(c.name)); nc++; }
  m.persons.sort((a, b) => a.lastName.localeCompare(b.lastName, 'ru') || a.firstName.localeCompare(b.firstName, 'ru'));
  m.clubs.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return { persons: np, clubs: nc, ids };
}
