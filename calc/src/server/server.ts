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
import { DISCIPLINES, DISCIPLINE_NAMES, type Discipline } from '../disciplines.ts';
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
    send(err.status ?? 500, { error: err.message });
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
