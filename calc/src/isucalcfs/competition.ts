import { join } from 'node:path';
import { readDbf } from './dbf.ts';
import type { Discipline } from '../season.ts';
import type { SegmentInput } from '../scoring.ts';

/**
 * Чтение соревнования ISUCalcFS (папка с DBF) в формат нового калка.
 *
 * Кодировка оценок GOE в PRF.DBF: 1..7 = −3..+3, 11 = −5, 12 = −4, 13 = +4, 14 = +5, 9 — нет оценки.
 * Оценки компонентов и баллы хранятся ×100. Судьи панели — SCP_JID01..14; J15 и дальше — рефери/техбригада.
 */
const GOE_CODE: Record<string, number> = { '1': -3, '2': -2, '3': -1, '4': 0, '5': 1, '6': 2, '7': 3, '11': -5, '12': -4, '13': 4, '14': 5 };
const CAT_DISCIPLINE: Record<string, Discipline> = { S: 'singles_pairs', P: 'singles_pairs', D: 'ice_dance', T: 'synchro' };
const pad = (n: number) => String(n).padStart(2, '0');
const num = (s: string | undefined) => (s ? Number(s) : 0);

export interface StoredResult {
  elements: { code: string; base: number; goe: number; score: number }[];
  tes: number;
  pcs: number;
  deductions: number;
  total: number;
}

export interface Performance {
  prfId: string;
  category: string;
  segment: string;
  verificationGroupId: string;
  input: SegmentInput;
  stored: StoredResult;
}

export function readCompetition(dir: string): Performance[] {
  const cats = new Map(readDbf(join(dir, 'CAT.DBF')).map((c) => [c.CAT_ID, c]));
  const scps = new Map(readDbf(join(dir, 'SCP.DBF')).map((s) => [s.SCP_ID, s]));
  const out: Performance[] = [];
  for (const p of readDbf(join(dir, 'PRF.DBF'))) {
    const scp = scps.get(p.SCP_ID);
    if (!scp || !p.PRF_POINTS || num(p.PRF_POINTS) === 0) continue;
    const cat = cats.get(scp.CAT_ID);
    const panel = Array.from({ length: 14 }, (_, i) => i + 1).filter((j) => num(scp[`SCP_JID${pad(j)}`]) > 0);
    const discipline = CAT_DISCIPLINE[cat?.CAT_TYPE ?? 'S'] ?? 'singles_pairs';

    const elements: SegmentInput['elements'] = [];
    const storedEl: StoredResult['elements'] = [];
    for (let e = 1; e <= 20; e++) {
      const E = pad(e);
      const code = p[`PRF_XNAE${E}`];
      if (!code) continue;
      const judges = panel.map((j) => {
        const v = p[`PRF_E${E}J${pad(j)}`];
        return v in GOE_CODE ? GOE_CODE[v] : null;
      });
      elements.push({ code, judges, secondHalf: p[`PRF_E${E}HLF`] === '2', info: p[`PRF_E${E}INF`] });
      storedEl.push({
        code, base: num(p[`PRF_XBVE${E}`]) / 100, goe: num(p[`PRF_E${E}PNL`]) / 100, score: num(p[`PRF_E${E}RES`]) / 100,
      });
    }

    const components: SegmentInput['components'] = [];
    for (let c = 1; c <= 10; c++) {
      const C = pad(c);
      const name = scp[`SCP_CRIT${C}`];
      if (!name) continue;
      components.push({
        name, factor: num(scp[`SCP_CRFR${C}`]) / 100,
        marks: panel.map((j) => { const v = num(p[`PRF_C${C}J${pad(j)}`]); return v > 0 ? v / 100 : null; }),
      });
    }

    const deductions: { name: string; points: number }[] = [];
    for (let d = 1; d <= 17; d++) {
      const D = pad(d);
      const n = num(p[`PRF_DED${D}`]);
      if (n) deductions.push({ name: scp[`SCP_DEDU${D}`] || `Снижение ${d}`, points: (n / 100) * (num(scp[`SCP_DEFR${D}`] || '100') / 100) });
    }

    const tes = num(p.PRF_M1RES) / 100;
    const pcs = num(p.PRF_M2RES) / 100;
    const total = num(p.PRF_POINTS) / 100;
    out.push({
      prfId: p.PRF_ID,
      category: cat?.CAT_NAME ?? '',
      segment: scp.SCP_NAME,
      verificationGroupId: scp.SCP_WBG_ID,
      input: { discipline, segmentFactor: num(scp.SCP_FACTOR) / 100 || 1, segmentType: ({ S: 'SP', F: 'FS' } as Record<string, string>)[scp.SCP_TYPE], secondHalfFactor: num(scp.SCP_ELFRH2) / 10 || 1, elements, components, deductions },
      stored: { elements: storedEl, tes, pcs, deductions: Math.round((tes + pcs - total) * 100) / 100, total },
    });
  }
  return out;
}
