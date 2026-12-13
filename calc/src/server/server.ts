/**
 * Сервер интерфейса калка: отдаёт страницы из ui/ и JSON API для работы с сезонами.
 * Без внешних зависимостей (кроме pdfjs-dist для чтения PDF). Используется и в Electron, и в браузере.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, cpSync, unlinkSync } from 'node:fs';
import { join, extname, normalize, basename } from 'node:path';
import { loadSeason, type Season } from '../season.ts';
import { parseCsv } from '../csv.ts';
import { scoreSegment, type SegmentInput } from '../scoring.ts';
import { verify } from '../verify.ts';
import { recalcCompetition } from '../isucalcfs/recalc.ts';
import { readDbf } from '../isucalcfs/dbf.ts';
import { DISCIPLINES, DISCIPLINE_NAMES, type Discipline } from '../disciplines.ts';
import { Store, mergeMaster } from '../competition/store.ts';
import { listRules, loadRules, saveRules, deleteRules, createRulesVersion, rulesVersionFor } from '../competition/rules.ts';
import { importIsuCalcFs } from '../competition/import-isucalcfs.ts';
import * as svc from '../competition/service.ts';
import { recalcSegment, scorePerformance, categoryResults, judgeCount, startNumbers } from '../competition/results.ts';
import { entryName, type Performance } from '../competition/model.ts';
import { appVersion, localChanges, checkUpdate } from './updates.ts';
import { pdfLines, parseSov, guessTable, byDiscipline, toCsv, SOV_COLUMNS, type SovTable } from '../import/sov.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const UI = join(ROOT, 'ui');
export const SEASONS = join(ROOT, 'season');
const CUSTOM_COLUMNS = ['discipline', 'category', 'code', 'name', 'base', 'goe_percent',
  'goe-5', 'goe-4', 'goe-3', 'goe-2', 'goe-1', 'goe+1', 'goe+2', 'goe+3', 'goe+4', 'goe+5', 'comment'];
const SEASON_ID = /^\d{4}-\d{2}$/;

class HttpError extends Error { status: number; constructor(status: number, msg: string) { super(msg); this.status = status; } }

function seasonPath(id: string): string {
  if (!SEASON_ID.test(id)) throw new HttpError(400, `Неверное имя сезона: ${id} (нужно, например, 2027-28)`);
  const p = join(SEASONS, id);
  if (!existsSync(join(p, 'season.json'))) throw new HttpError(404, `Нет сезона ${id}`);
  return p;
}
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p: string, v: unknown) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

export function listSeasons() {
  return readdirSync(SEASONS).filter((d) => SEASON_ID.test(d) && existsSync(join(SEASONS, d, 'season.json'))).sort().reverse()
    .map((id) => { const c = readJson(join(SEASONS, id, 'season.json')); return { id, title: c.title, valid_from: c.valid_from }; });
}

/** Файл таблицы элементов дисциплины в сезоне */
function elementsFile(dir: string, d: Discipline): string {
  const cfg = readJson(join(dir, 'season.json'));
  const f = (cfg.elements as string[]).find((x) => basename(x, '.csv') === d);
  if (!f) throw new HttpError(400, `В сезоне нет таблицы ${d}`);
  return join(dir, f);
}

function seasonInfo(id: string) {
  const dir = seasonPath(id);
  const cfg = readJson(join(dir, 'season.json'));
  const s = loadSeason(dir);
  const elements: Record<string, Record<string, string>[]> = {};
  for (const d of DISCIPLINES) {
    try { elements[d] = parseCsv(readFileSync(elementsFile(dir, d), 'utf8')); } catch { elements[d] = []; }
  }
  const customPath = join(dir, cfg.custom_elements ?? 'custom-elements.csv');
  const custom = existsSync(customPath) ? parseCsv(readFileSync(customPath, 'utf8')) : [];
  const vdir = join(dir, cfg.verification_dir ?? 'verification');
  const verification = existsSync(vdir) ? readdirSync(vdir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => ({ file: f, ...readJson(join(vdir, f)) })) : [];
  return { id, config: cfg, elements, custom, verification, warnings: s.warnings, disciplines: DISCIPLINE_NAMES };
}

const seasonCache = new Map<string, { at: number; s: Season }>();
function season(id: string): Season {
  const dir = seasonPath(id);
  const c = seasonCache.get(id);
  if (c && Date.now() - c.at < 2000) return c.s;
  const s = loadSeason(dir);
  seasonCache.set(id, { at: Date.now(), s });
  return s;
}
const invalidate = (id: string) => seasonCache.delete(id);

function score(id: string, input: SegmentInput & { verification?: string }) {
  const s = season(id);
  let violations: unknown[] = [];
  const codes = input.elements.map((e) => e.code);
  if (input.verification) {
    const g = s.verification.get(input.verification);
    if (!g) throw new HttpError(400, `Нет группы верификации «${input.verification}»`);
    const v = verify(s, input.discipline, g, codes);
    violations = v.violations;
    input = { ...input, elements: input.elements.map((e, i) => ({ ...e, code: v.elements[i] })) };
  }
  return { violations, result: scoreSegment(s, input), codes: input.elements.map((e) => e.code) };
}

async function importPdf(data: Uint8Array, forced?: SovTable) {
  const lines = await pdfLines(data);
  const table = forced ?? guessTable(lines);
  if (!table) throw new HttpError(400, 'Не удалось понять, какая это таблица. Выберите дисциплину вручную.');
  const rows = parseSov(lines, table);
  if (!rows.length) throw new HttpError(400, 'В PDF не найдено строк со стоимостями элементов');
  return { table, byDiscipline: Object.fromEntries(byDiscipline(rows)) };
}

/** Новый сезон: копия исходного (верификация, свои элементы, коэффициенты) + новые таблицы стоимостей */
function createSeason(b: { id: string; title: string; valid_from: string; from: string; tables: Record<string, Record<string, string>[]> }) {
  if (!SEASON_ID.test(b.id)) throw new HttpError(400, 'Имя сезона должно быть вида 2027-28');
  const dst = join(SEASONS, b.id);
  if (existsSync(dst)) throw new HttpError(409, `Сезон ${b.id} уже есть`);
  const src = seasonPath(b.from);
  cpSync(src, dst, { recursive: true });
  const cfg = readJson(join(dst, 'season.json'));
  Object.assign(cfg, { season: b.id, title: b.title || `Сезон ${b.id.replace('-', '/')}`, valid_from: b.valid_from || cfg.valid_from });
  for (const [d, rows] of Object.entries(b.tables ?? {})) {
    if (!DISCIPLINES.includes(d as Discipline)) continue;
    const f = `elements/${d}.csv`;
    writeFileSync(join(dst, f), toCsv(rows, SOV_COLUMNS));
    if (!cfg.elements.includes(f)) cfg.elements.push(f);
  }
  writeJson(join(dst, 'season.json'), cfg);
  return { id: b.id };
}

function saveVerification(id: string, file: string, group: Record<string, unknown> | null) {
  const dir = seasonPath(id);
  const cfg = readJson(join(dir, 'season.json'));
  const vdir = join(dir, cfg.verification_dir ?? 'verification');
  if (!/^[\w\-. ]+\.json$/u.test(file) || file.includes('..')) throw new HttpError(400, 'Неверное имя файла');
  const p = join(vdir, file);
  if (group === null) { if (existsSync(p)) unlinkSync(p); }
  else { mkdirSync(vdir, { recursive: true }); const { file: _f, ...g } = group; writeJson(p, g); }
  invalidate(id);
}

const store = new Store();

/** API соревнований, справочников и редакций правил. undefined — запрос не отсюда. */
async function competitionApi(m: string, p: string[], json: () => Promise<any>, url: URL): Promise<unknown> {
  if (m === 'GET' && p[1] === 'version') return { version: appVersion(), changes: localChanges() };
  if (m === 'GET' && p[1] === 'update-check') return checkUpdate();
  if (p[1] === 'rules') {
    if (m === 'GET' && !p[2]) return { versions: listRules(), current: listRules().length ? rulesVersionFor(new Date().toISOString().slice(0, 10)) : null };
    if (m === 'GET') return loadRules(p[2]);
    if (m === 'POST' && !p[2]) { const b = await json(); return createRulesVersion(b.from, b.valid_from, b.title); }
    if (m === 'DELETE' && p[2]) { deleteRules(p[2]); return { ok: true }; }
    if (m === 'PUT') { const b = await json(); if (b.valid_from !== p[2]) throw new HttpError(400, 'Дату редакции менять нельзя: создайте новую редакцию'); saveRules(b); return { ok: true }; }
  }
  if (p[1] === 'master') {
    if (m === 'GET') return store.master();
    if (m === 'PUT') { store.saveMaster(await json()); return { ok: true }; }
  }
  if (p[1] === 'competitions') {
    if (m === 'GET') return store.list();
    if (m === 'POST') return store.save(svc.newCompetition(await json(), listSeasons()[0]?.id ?? ''));
  }
  if (m === 'POST' && p[1] === 'import-isucalcfs') {
    const b = await json();
    if (!b.dir || !existsSync(join(b.dir, 'EVT.DBF'))) throw new HttpError(400, 'В папке нет EVT.DBF. Укажите папку соревнования ISUCalcFS (например, NO122026).');
    const evt = readDbfFirst(b.dir);
    const rules = loadRules(rulesVersionFor(evt));
    const r = importIsuCalcFs(b.dir, rules, listSeasons()[0]?.id ?? '');
    const master = store.master();
    const added = mergeMaster(master, r.persons, r.clubs);
    for (const k of r.competition.categories) for (const e of k.entries) for (const a of e.athletes) if (a.personId) a.personId = added.ids.get(a.personId) ?? a.personId;
    store.saveMaster(master);
    store.save(r.competition);
    return { id: r.competition.id, stats: r.stats, master: { persons: added.persons, clubs: added.clubs } };
  }
  if (p[1] === 'competition' && p[2]) {
    const c = store.get(p[2]);
    const done = (extra: object = {}) => ({ competition: store.save(c), ...extra });
    if (m === 'GET' && !p[3]) return c;
    if (m === 'GET' && p[3] === 'schedule') return svc.schedule(c);
    if (m === 'DELETE' && !p[3]) { store.remove(c.id); return { ok: true }; }
    if (m === 'PUT' && !p[3]) {
      const b = await json();
      if (b.id !== c.id) throw new HttpError(400, 'Не то соревнование');
      if (b.updated && c.updated && b.updated < c.updated) throw new HttpError(409, 'Соревнование изменено в другом окне. Обновите страницу.');
      svc.syncFlights(b);
      return { competition: store.save(b) };
    }
    if (m === 'POST' && p[3] === 'category') { const k = svc.addCategory(c, await json()); return done({ categoryId: k.id }); }
    if (m === 'POST' && p[3] === 'segment') { const b = await json(); const s = svc.addSegment(c, b.categoryId, b.type); return done({ segmentId: s.id }); }
    if (m === 'POST' && p[3] === 'entry') { const b = await json(); const e = svc.addEntry(c, b.categoryId, b.entry); return done({ entryId: e.id }); }
    if (m === 'POST' && p[3] === 'draw') { const b = await json(); const r = svc.drawSegment(c, b.categoryId, b.segmentId, b); return done({ warnings: r.warnings }); }
    if (m === 'POST' && p[3] === 'reset-draw') { const b = await json(); svc.resetDraw(c, b.categoryId, b.segmentId); return done(); }
    if (m === 'POST' && p[3] === 'score') {
      const b = await json() as { categoryId: string; segmentId: string; entryId: string; performance: Performance | null };
      const k = svc.findCat(c, b.categoryId); const s = svc.findSeg(k, b.segmentId);
      if (!k.entries.some((e) => e.id === b.entryId)) throw new HttpError(400, 'Участник не найден');
      if (s.status === 'done') throw new HttpError(409, 'Сегмент завершён (официально). Чтобы исправить оценки, смените его статус.');
      s.scores ??= {};
      if (b.performance) { s.scores[b.entryId] = { ...b.performance, enteredAt: new Date().toISOString() }; if (s.status === 'planned' || s.status === 'drawn') s.status = 'running'; }
      else delete s.scores[b.entryId];
      const sn = season(c.season);
      const r = recalcSegment(sn, k, s);
      const scored = b.performance && b.performance.status === 'ok' ? scorePerformance(sn, k, s, b.performance) : null;
      return done({ scored, warnings: r.warnings });
    }
    if (m === 'POST' && p[3] === 'recalc') { const b = await json(); const k = svc.findCat(c, b.categoryId); const s = svc.findSeg(k, b.segmentId); const r = recalcSegment(season(c.season), k, s); return done({ warnings: r.warnings }); }
    if (m === 'GET' && p[3] === 'protocol' && p[4] && p[5]) {
      const k = svc.findCat(c, p[4]); const s = svc.findSeg(k, p[5]); const sn = season(c.season);
      const start = startNumbers(s);
      const rows = k.entries.filter((e) => s.scores?.[e.id] || s.results?.[e.id]).map((e) => {
        const perf = s.scores?.[e.id];
        return { entryId: e.id, name: entryName(e), club: e.club, region: e.region, start: start.get(e.id) ?? null, status: perf?.status ?? 'ok',
          result: s.results?.[e.id] ?? null, perf: perf ?? null, scored: perf?.status === 'ok' ? scorePerformance(sn, k, s, perf) : null };
      }).sort((a, b) => (a.result?.place ?? 1e9) - (b.result?.place ?? 1e9) || (a.start ?? 0) - (b.start ?? 0));
      return { judges: judgeCount(s), rows };
    }
    if (m === 'GET' && p[3] === 'results' && p[4]) { const k = svc.findCat(c, p[4]); const r = categoryResults(k); return { segments: r.segments.map((s) => ({ id: s.id, name: s.name, short: s.short })), rows: r.rows }; }
    if (m === 'POST' && p[3] === 'arrange') { const b = await json(); svc.arrangeDay(c, b.date, b.first || '09:00', Number(b.gap ?? 900)); return done(); }
  }
  void url;
  return undefined;
}

function readDbfFirst(dir: string): string {
  const e = readDbf(join(dir, 'EVT.DBF'))[0] ?? {};
  const d = e.EVT_BEGDAT ?? '';
  return /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : new Date().toISOString().slice(0, 10);
}

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf' };

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  const send = (status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(v)); };
  try {
    const p = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    if (p[0] === 'api') {
      const json = async () => JSON.parse((await body(req)).toString('utf8') || '{}');
      const m = req.method;
      if (m === 'GET' && p[1] === 'seasons') return send(200, listSeasons());
      if (m === 'POST' && p[1] === 'seasons') return send(200, createSeason(await json()));
      if (p[1] === 'season' && p[2]) {
        const id = p[2];
        if (m === 'GET' && !p[3]) return send(200, seasonInfo(id));
        if (m === 'PUT' && p[3] === 'elements' && DISCIPLINES.includes(p[4] as Discipline)) {
          const rows = (await json()).rows as Record<string, string>[];
          writeFileSync(elementsFile(seasonPath(id), p[4] as Discipline), toCsv(rows.map((r) => ({ ...r, discipline: p[4] })), SOV_COLUMNS));
          invalidate(id); return send(200, { ok: true });
        }
        if (m === 'PUT' && p[3] === 'custom') {
          const dir = seasonPath(id);
          const cfg = readJson(join(dir, 'season.json'));
          writeFileSync(join(dir, cfg.custom_elements ?? 'custom-elements.csv'), toCsv((await json()).rows, CUSTOM_COLUMNS));
          invalidate(id); return send(200, { ok: true, warnings: season(id).warnings });
        }
        if (m === 'PUT' && p[3] === 'verification' && p[4]) { saveVerification(id, p[4], (await json()).group); return send(200, { ok: true }); }
        if (m === 'DELETE' && p[3] === 'verification' && p[4]) { saveVerification(id, p[4], null); return send(200, { ok: true }); }
        if (m === 'PUT' && p[3] === 'config') {
          const dir = seasonPath(id);
          const cfg = { ...readJson(join(dir, 'season.json')), ...(await json()).config };
          writeJson(join(dir, 'season.json'), cfg); invalidate(id); return send(200, { ok: true });
        }
        if (m === 'POST' && p[3] === 'score') return send(200, score(id, await json()));
        if (m === 'POST' && p[3] === 'recalc') {
          const { dir } = await json();
          if (!dir || !existsSync(join(dir, 'PRF.DBF'))) throw new HttpError(400, 'В папке нет PRF.DBF. Укажите папку соревнования ISUCalcFS.');
          return send(200, recalcCompetition(season(id), dir));
        }
      }
      const r = await competitionApi(m!, p, json, url);
      if (r !== undefined) return send(200, r);
      if (m === 'POST' && p[1] === 'import-pdf') {
        const t = url.searchParams.get('table') as SovTable | null;
        return send(200, await importPdf(new Uint8Array(await body(req)), t ?? undefined));
      }
      throw new HttpError(404, 'Нет такого запроса');
    }
    // Статика: ui/ и инструкция
    if (url.pathname === '/Инструкция.pdf' || url.pathname === '/guide.pdf') {
      res.writeHead(200, { 'content-type': MIME['.pdf'] }); return res.end(readFileSync(join(ROOT, 'Инструкция.pdf')));
    }
    const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '') || 'index.html';
    const file = join(UI, rel);
    if (!file.startsWith(UI) || !existsSync(file) || statSync(file).isDirectory()) throw new HttpError(404, 'Не найдено');
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  } catch (e) {
    const err = e as Error & { status?: number };
    // непредвиденный сбой — с пояснением, чтобы оповещение в окне было понятным
    send(err.status ?? 500, { error: err.status ? err.message : `Сбой программы: ${err.message}` });
  }
}

/** Запуск сервера. port 0 — любой свободный порт. Возвращает адрес. */
export function startServer(port = 0, host = '127.0.0.1'): Promise<string> {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => { void handle(req, res); });
    srv.listen(port, host, () => {
      const a = srv.address();
      resolve(`http://${host}:${typeof a === 'object' && a ? a.port : port}/`);
    });
  });
}
