/**
 * Перенос соревнования из ISUCalcFS (папка с DBF) в формат нового калка:
 * турнир, категории, сегменты с коэффициентами и снижениями, участники, судейские бригады,
 * порядок выступлений и группы разминки, баллы и места. Плюс люди и клубы для справочников.
 */
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { readDbf } from '../isucalcfs/dbf.ts';
import type { Discipline } from '../disciplines.ts';
import type { Category, Competition, Entry, Gender, Official, Segment, SegmentType } from './model.ts';
import { fixLookalikes as fx, newId } from './model.ts';
import type { Club, Person } from './store.ts';
import type { Rules } from './rules.ts';
import { warmupFor, DED_RU } from './rules.ts';
import { splitGroups } from './draw.ts';

const DISC: Record<string, Discipline> = { S: 'singles', P: 'pairs', D: 'ice_dance', T: 'synchro' };
const num = (s?: string) => (s ? Number(s) : 0);
const pad = (n: number) => String(n).padStart(2, '0');
const date = (s?: string) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : '');
const cap = (s = '') => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '';
const ROLE: Record<string, string> = { 'Рефери': 'Главный судья (рефери)', 'Тех. контролёр': 'Технический контролёр', 'Тех. специалист': 'Технический специалист', 'Опер. ввода': 'Оператор ввода данных' };
const role = (t: string) => ROLE[t] ?? (/^Judge No\.(\d+)/.exec(t) ? `Судья ${/^Judge No\.(\d+)/.exec(t)![1]}` : t);

function segType(disc: Discipline, t: string): SegmentType {
  if (t === 'Q') return 'EL';
  if (t === 'D' || t === 'C') return 'PD';
  if (disc === 'ice_dance') return t === 'S' ? 'RD' : 'FD';
  return t === 'S' ? 'SP' : 'FS';
}

export interface ImportResult { competition: Competition; persons: Person[]; clubs: Club[]; stats: { categories: number; segments: number; entries: number; officials: number } }

export function importIsuCalcFs(dir: string, rules: Rules, season: string): ImportResult {
  for (const t of ['EVT', 'CAT', 'SCP', 'PCT', 'PAR']) if (!existsSync(join(dir, `${t}.DBF`))) throw new Error(`В папке нет ${t}.DBF — это не папка соревнования ISUCalcFS`);
  const tbl = (t: string) => (existsSync(join(dir, `${t}.DBF`)) ? readDbf(join(dir, `${t}.DBF`)) : []);
  const evt = tbl('EVT')[0] ?? {};
  const pct = new Map(tbl('PCT').map((p) => [p.PCT_ID, p]));
  const scps = tbl('SCP');
  const prf = tbl('PRF');
  const jps = tbl('JPS');
  const clubName = (id?: string) => fx(pct.get(id ?? '')?.PCT_CNAME ?? '');

  const persons: Person[] = [];
  const clubs: Club[] = [];
  for (const p of pct.values()) {
    if (p.PCT_TYPE === 'CLU') clubs.push({ id: newId('c'), name: fx(p.PCT_CNAME), region: p.PCT_NAT || undefined });
    if (p.PCT_TYPE === 'PER') persons.push({
      id: newId('p'), kind: p.PCT_AFUNCT === 'JDG' ? 'official' : 'athlete', lastName: cap(fx(p.PCT_FNAMEC || p.PCT_FNAME)), firstName: fx(p.PCT_GNAME),
      gender: p.PCT_GENDER === 'M' ? 'M' : 'F', birthDate: date(p.PCT_BDAY) || undefined, rank: fx(p.PCT_COMENT) || undefined,
      club: clubName(p.PCT_CLBID) || undefined, region: p.PCT_NAT || undefined, coach: fx(p.PCT_COANAM) || undefined,
      qualification: fx(p.PCT_SPMNAM) || undefined,
    });
  }
  // Пол спортсменов уточняем по категориям (в базах ISUCalcFS у людей часто стоит F по умолчанию)
  const genderFix = new Map<string, Gender>();

  const officials: Official[] = [];
  const offName = (id?: string) => { const p = pct.get(id ?? ''); return p ? `${fx(p.PCT_GNAME)} ${fx(p.PCT_FNAMEC)}`.trim() : ''; };
  if (num(evt.EVT_REPPID)) officials.push({ role: 'Главный судья', name: offName(evt.EVT_REPPID) });
  for (const k of ['EVT_TD1PID', 'EVT_TD2PID', 'EVT_TD3PID']) if (num(evt[k])) officials.push({ role: 'Технический представитель', name: offName(evt[k]) });

  const parsByCat = new Map<string, Record<string, string>[]>();
  for (const p of tbl('PAR')) parsByCat.set(p.CAT_ID, [...(parsByCat.get(p.CAT_ID) ?? []), p]);

  let nSeg = 0, nEnt = 0;
  const categories: Category[] = tbl('CAT').map((c) => {
    const discipline = DISC[c.CAT_TYPE] ?? 'singles';
    const gender: Gender = c.CAT_GENDER === 'M' ? 'M' : c.CAT_GENDER === 'F' ? 'F' : 'T';
    const byPar = new Map<string, Entry>();
    const entries: Entry[] = (parsByCat.get(c.CAT_ID) ?? []).sort((a, b) => num(a.PAR_ENTNUM) - num(b.PAR_ENTNUM)).map((par) => {
      const p = pct.get(par.PCT_ID) ?? {};
      const athletes = p.PCT_TYPE === 'COU'
        ? [p.PCT_PCTID, p.PCT_PPCTID].map((id) => pct.get(id) ?? {}).map((x) => ({ lastName: cap(fx(x.PCT_FNAMEC || x.PCT_FNAME || '')), firstName: fx(x.PCT_GNAME || ''), birthDate: date(x.PCT_BDAY) || undefined }))
        : [{ lastName: cap(fx(p.PCT_FNAMEC || p.PCT_FNAME || '')), firstName: fx(p.PCT_GNAME || ''), birthDate: date(p.PCT_BDAY) || undefined, rank: fx(p.PCT_COMENT || '') || undefined }];
      if (p.PCT_TYPE === 'PER' && gender !== 'T') genderFix.set(`${athletes[0].lastName}|${athletes[0].firstName}|${athletes[0].birthDate ?? ''}`, gender);
      const e: Entry = {
        id: newId('e'), num: num(par.PAR_ENTNUM), status: par.PAR_STAT === 'A' ? 'active' : 'withdrawn', athletes,
        team: p.PCT_TYPE === 'PER' || p.PCT_TYPE === 'COU' ? undefined : fx(p.PCT_CNAME || ''),
        club: clubName(par.PAR_CLBID), region: par.PAR_NAT || p.PCT_NAT || '', coach: fx(p.PCT_COANAM || ''),
      };
      byPar.set(par.PAR_ID, e);
      nEnt++;
      return e;
    });

    const segIds = [1, 2, 3, 4, 5, 6].map((i) => c[`CAT_SCPID${i}`]).filter((x) => num(x) > 0);
    const segments: Segment[] = segIds.map((sid, si) => scps.find((s) => s.SCP_ID === sid)).filter((s): s is Record<string, string> => !!s).map((s, si) => {
      nSeg++;
      const type = segType(discipline, s.SCP_TYPE);
      const w = warmupFor(rules, discipline, type, c.CAT_LEVEL);
      const components = Array.from({ length: 10 }, (_, i) => pad(i + 1)).filter((C) => s[`SCP_CRIT${C}`])
        .map((C) => ({ name: fx(s[`SCP_CRIT${C}`]), short: s[`SCP_CRSH${C}`] || '', factor: num(s[`SCP_CRFR${C}`]) / 100 }));
      const deductions = Array.from({ length: 17 }, (_, i) => pad(i + 1)).filter((D) => s[`SCP_DEDU${D}`])
        .map((D) => ({ name: DED_RU[s[`SCP_DEDU${D}`]] ?? fx(s[`SCP_DEDU${D}`]), factor: num(s[`SCP_DEFR${D}`] || '100') / 100 }));
      const perfs = prf.filter((p) => p.SCP_ID === s.SCP_ID && num(p.PRF_STNUM) > 0).sort((a, b) => num(a.PRF_STNUM) - num(b.PRF_STNUM));
      const order = perfs.map((p) => byPar.get(p.PAR_ID)?.id).filter((x): x is string => !!x);
      const groups = Array.from({ length: 25 }, (_, i) => num(s[`SCP_WUG${pad(i + 1)}`])).filter((n) => n > 0);
      const results: Record<string, { points: number; place: number }> = {};
      for (const p of perfs) { const e = byPar.get(p.PAR_ID); if (e && num(p.PRF_PLACE) > 0) results[e.id] = { points: num(p.PRF_POINTS) / 100, place: num(p.PRF_PLACE) }; }
      const first = perfs.find((p) => p.PRF_STRTIM && p.PRF_STRTIM !== '00:00:00')?.PRF_STRTIM;
      const panel: Official[] = jps.filter((j) => j.SCP_ID === s.SCP_ID && j.JPS_TYPE && num(j.PCT_ID) > 0)
        .sort((a, b) => a.JPS_SORT.localeCompare(b.JPS_SORT)).map((j) => ({ role: role(j.JPS_TYPE), name: offName(j.PCT_ID), region: j.JPS_NAT || undefined }));
      return {
        id: newId('s'), type, name: fx(s.SCP_NAME), short: type === 'PD' ? `${si + 1}ОТ` : fx(s.SCP_SNAM).replace('PT', 'РТ'), factor: num(s.SCP_FACTOR) / 100 || 1,
        time: num(s.SCP_OFPTIM), time2ndHalf: num(s.SCP_OFPT2H), factor2ndHalf: num(s.SCP_ELFRH2) / 10 || 1, verification: s.SCP_WBG_ID ? `#${s.SCP_WBG_ID}` : '',
        components, deductions, start: first ? first.slice(0, 5) : undefined,
        timing: { warmup: w.minutes, maxGroup: w.max, intro: rules.timing.intro, between: rules.timing.between, judging: rules.timing.judging, judgingLast: rules.timing.judging_last, resurface: rules.timing.resurface, resurfaceAfter: [], victory: rules.timing.victory },
        draw: order.length ? { method: 'manual', order, groups: groups.reduce((a, b) => a + b, 0) === order.length ? groups : splitGroups(order.length, w.max) } : undefined,
        panel, results: Object.keys(results).length ? results : undefined,
        status: Object.keys(results).length ? 'done' : order.length ? 'drawn' : 'planned',
      } satisfies Segment;
    });
    return { id: newId('k'), name: fx(c.CAT_NAME), discipline, level: c.CAT_LEVEL, gender, segments, entries };
  });

  for (const p of persons) { const g = genderFix.get(`${p.lastName}|${p.firstName}|${p.birthDate ?? ''}`); if (g === 'F' || g === 'M') p.gender = g; }
  // Группы верификации: номер WBG -> название
  const wbg = new Map(tbl('WBG').map((w) => [w.WBG_ID, fx(w.WBG_NAME ?? '')]));
  for (const k of categories) for (const s of k.segments) if (s.verification.startsWith('#')) s.verification = wbg.get(s.verification.slice(1)) || '';

  const now = new Date().toISOString();
  const competition: Competition = {
    id: newId('t'), name: fx(evt.EVT_NAME ?? 'Соревнование'), longName: fx(evt.EVT_LNAME ?? ''), place: fx(evt.EVT_PLACE ?? ''), rink: '',
    dateFrom: date(evt.EVT_BEGDAT), dateTo: date(evt.EVT_ENDDAT), season, rules: rules.valid_from, officials, categories,
    created: now, updated: now, source: `ISUCalcFS: ${dir}`,
  };
  // День сегмента в базе ISUCalcFS не хранится (расписание TIM обычно пустое): день указывается в «Расписании»
  if (competition.dateFrom === competition.dateTo) for (const k of categories) for (const s of k.segments) s.date = competition.dateFrom;
  return { competition, persons, clubs, stats: { categories: categories.length, segments: nSeg, entries: nEnt, officials: officials.length } };
}
