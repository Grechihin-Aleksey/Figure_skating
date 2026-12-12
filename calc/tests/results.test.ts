import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSeason } from '../src/season.ts';
import { newCompetition, addCategory, addEntry, drawSegment } from '../src/competition/service.ts';
import { blankPerformance, categoryResults, rank, recalcSegment, scorePerformance } from '../src/competition/results.ts';
import { seededRng } from '../src/competition/draw.ts';
import type { Performance, Segment } from '../src/competition/model.ts';

const season = loadSeason(join(import.meta.dirname, '..', 'season', '2026-27'));

function perf(seg: Segment, codes: string[], goe: number, pcs: number, falls = 0): Performance {
  const p = blankPerformance(seg, codes);
  p.elements.forEach((e) => (e.judges = e.judges.map(() => goe)));
  p.components = p.components.map((c) => c.map(() => pcs));
  const fall = seg.deductions.findIndex((d) => d.name === 'Падения');
  if (fall >= 0) p.deductions[fall] = falls;
  return p;
}

function setup() {
  const c = newCompetition({ name: 'Тест', dateFrom: '2026-12-07' }, '2026-27');
  const k = addCategory(c, { discipline: 'singles', level: '2', gender: 'F' });
  for (const n of ['Анова', 'Бенова', 'Венова', 'Генова']) addEntry(c, k.id, { athletes: [{ lastName: n, firstName: 'Анна' }] });
  return { c, k, sp: k.segments[0], fs: k.segments[1] };
}

test('места при равенстве: одно место; приоритет TES/PCS решает', () => {
  const r = rank([{ id: 'a', points: 10, tie: 5 }, { id: 'b', points: 12, tie: 1 }, { id: 'c', points: 10, tie: 6 }, { id: 'd', points: 10, tie: 6 }]);
  assert.deepEqual(r.map((x) => [x.id, x.place]), [['b', 1], ['c', 2], ['d', 2], ['a', 4]]);
});

test('выступление считается по параметрам сегмента: коэффициенты компонентов и снижения', () => {
  const { k, sp } = setup();
  const p = perf(sp, ['2A', '2Lz+2T', 'FSSp3'], 1, 5, 2);
  const s = scorePerformance(season, k, sp, p);
  assert.equal(s.detail.errors.length, 0, s.detail.errors.join('; '));
  const fall = sp.deductions.find((d) => d.name === 'Падения')!;
  assert.equal(s.detail.deductions, 2 * fall.factor);
  const pcs = sp.components.reduce((a, c) => a + Math.round(5 * c.factor * (sp.componentFactor || 1) * 100) / 100, 0);
  assert.equal(s.detail.pcs, Math.round(pcs * 100) / 100);
  assert.equal(s.detail.total, Math.round((s.detail.tes + s.detail.pcs - s.detail.deductions) * (sp.factor || 1) * 100) / 100);
});

test('сегмент → места → жеребьёвка ПП по результатам → итог категории', () => {
  const { c, k, sp, fs } = setup();
  drawSegment(c, k.id, sp.id, { method: 'random', rng: seededRng(1) });
  const [a, b, v, g] = k.entries;
  sp.scores = {
    [a.id]: perf(sp, ['2A', '2Lz+2T'], 2, 6),
    [b.id]: perf(sp, ['2A', '2Lz+2T'], 1, 6),
    [v.id]: perf(sp, ['2A', '2Lz+2T'], 0, 5),
    [g.id]: { ...perf(sp, [], 0, 0), status: 'dns' },
  };
  recalcSegment(season, k, sp);
  assert.deepEqual([a, b, v].map((e) => sp.results![e.id].place), [1, 2, 3]);
  assert.equal(sp.results![g.id], undefined);
  assert.ok(sp.results![a.id].start! >= 1);

  g.status = 'withdrawn';
  drawSegment(c, k.id, fs.id, { method: 'by_results', rng: seededRng(2) });
  assert.equal(fs.draw!.order.length, 3);
  fs.scores = {
    [a.id]: perf(fs, ['2A', '2F', '2Lo'], -2, 5, 1),
    [b.id]: perf(fs, ['2A', '2F', '2Lo'], 2, 7),
    [v.id]: perf(fs, ['2A', '2F', '2Lo'], 0, 5),
  };
  recalcSegment(season, k, fs);
  const r = categoryResults(k);
  assert.equal(r.segments.length, 2);
  const top = r.rows[0];
  assert.equal(top.entryId, b.id);
  assert.equal(top.points, Math.round((sp.results![b.id].points + fs.results![b.id].points) * 100) / 100);
  assert.deepEqual(r.rows.map((x) => x.place), [1, 2, 3, null]);
  assert.match(r.rows[3].note ?? '', /не вышел|снят/);
});

test('квалификация: в следующий сегмент проходят первые N', () => {
  const { c, k, sp, fs } = setup();
  sp.qualCrit = 'places'; sp.qualCount = 2;
  sp.scores = Object.fromEntries(k.entries.map((e, i) => [e.id, perf(sp, ['2A'], 0, 8 - i)]));
  recalcSegment(season, k, sp);
  const w = drawSegment(c, k.id, fs.id, { method: 'by_results', rng: seededRng(3) });
  assert.equal(fs.draw!.order.length, 2);
  assert.ok(w.warnings.some((x) => /квалификац/.test(x)));
  fs.scores = Object.fromEntries(fs.draw!.order.map((id) => [id, perf(fs, ['2A'], 0, 6)]));
  recalcSegment(season, k, fs);
  const r = categoryResults(k);
  assert.deepEqual(r.rows.map((x) => x.place), [1, 2, 3, 4]);
  assert.match(r.rows[2].note!, /не прошёл/);
});

test('результаты из ISUCalcFS без оценок остаются в местах при вводе новых оценок', () => {
  const { k, sp } = setup();
  const [a, b, v] = k.entries;
  sp.results = { [a.id]: { points: 30, place: 1, tes: 15, pcs: 15, imported: true }, [b.id]: { points: 20, place: 2, tes: 10, pcs: 10, imported: true } };
  sp.scores = { [v.id]: perf(sp, ['2A', '2Lz+2T'], 1, 6) };
  recalcSegment(season, k, sp);
  assert.equal(sp.results![a.id].place, 1);
  assert.ok(sp.results![b.id]);
  assert.equal(Object.keys(sp.results!).length, 3);
});
