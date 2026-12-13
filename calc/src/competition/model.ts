/**
 * Модель соревнования нового калка: турнир → категории → сегменты, участники, жеребьёвка, разминки, расписание.
 * Соревнование хранится одним JSON-файлом и не зависит от справочников: имена, клубы и параметры сегментов
 * копируются в него при добавлении, поэтому смена правил или справочника не меняет прошедшие турниры.
 */
import type { Discipline } from '../disciplines.ts';

export type Gender = 'F' | 'M' | 'T';
/** SP — короткая, FS — произвольная, RD — ритм-танец, FD — произвольный танец, PD — паттерн (обязательный) танец, EL — элементы */
export type SegmentType = 'SP' | 'FS' | 'RD' | 'FD' | 'PD' | 'EL';
export const SEGMENT_TYPES: Record<SegmentType, string> = {
  SP: 'Короткая программа', FS: 'Произвольная программа', RD: 'Ритм-танец', FD: 'Произвольный танец', PD: 'Паттерн-танец', EL: 'Элементы',
};

export interface Official { role: string; name: string; region?: string; qualification?: string }

export interface Component { name: string; short: string; factor: number }
/** Кто вносит снижение: большинство судей, рефери, техническая бригада */
export type DeductionBy = 'majority' | 'referee' | 'tech' | 'auto' | '';
export const DEDUCTION_BY: Record<DeductionBy, string> = { majority: 'Большинство судей', referee: 'Рефери', tech: 'Техническая бригада', auto: 'Автоматически (верификация)', '': '—' };
export interface Deduction { name: string; factor: number; enteredBy?: DeductionBy; /** Допустимые значения, например «0 -1 -2» */ values?: string }

/** Роли судейской бригады сегмента (как в ISUCalcFS «Judges for Segment») */
export const PANEL_ROLES = ['Рефери', 'Технический контролёр', 'Технический специалист', 'Помощник технического специалиста',
  'Ассистент рефери на льду', 'Оператор ввода данных', 'Оператор видеоповтора'];
export const JUDGE_ROLE = (n: number) => `Судья ${n}`;
export const MAX_JUDGES = 12;

export interface Timing {
  /** Разминка, минуты */
  warmup: number;
  /** Максимум участников в разминке */
  maxGroup: number;
  /** Представление участников/бригады перед первой разминкой, сек */
  intro: number;
  /** Выход на старт, сек */
  between: number;
  /** Выставление оценок после участника, сек */
  judging: number;
  /** Оценки последнего участника группы, сек */
  judgingLast: number;
  /** Подготовка льда, сек */
  resurface: number;
  /** После каких групп разминки (номера с 1) подготовка льда */
  resurfaceAfter: number[];
  /** Награждение после сегмента, сек */
  victory: number;
  /** Подготовка льда после сегмента (перед следующей категорией), сек; 0 — нет */
  iceAfter?: number;
}

export type DrawMethod = 'random' | 'alpha' | 'by_results' | 'reverse' | 'manual';
export const DRAW_METHODS: Record<DrawMethod, string> = {
  random: 'Жеребьёвка (случайный порядок)',
  alpha: 'По алфавиту с вытянутой буквы (п. 12.1)',
  by_results: 'По результатам предыдущего сегмента, жеребьёвка в группах (п. 12.2)',
  reverse: 'В обратном порядке мест (п. 12.5)',
  manual: 'Вручную',
};

export interface Draw {
  method: DrawMethod;
  /** Порядок выступлений: id участников */
  order: string[];
  /** Размеры групп разминки по порядку */
  groups: number[];
  /** Буква для п. 12.1 */
  letter?: string;
  at?: string;
}

export interface SegmentResult {
  points: number;
  place: number;
  tes?: number;
  pcs?: number;
  /** Снижения, баллы (положительное число) */
  ded?: number;
  /** Стартовый номер в сегменте */
  start?: number;
  /** Перенесено из ISUCalcFS без оценок: участвует в местах, пока не введены свои оценки */
  imported?: boolean;
}

/** Выступление: dns — не вышел(а), wd — снялся (снялась) по ходу, dsq — дисквалифицирован(а) */
export type PerfStatus = 'ok' | 'dns' | 'wd' | 'dsq';
export const PERF_STATUS: Record<PerfStatus, string> = { ok: 'выступил(а)', dns: 'не вышел(а)', wd: 'снялся(лась)', dsq: 'дисквалифицирован(а)' };

/** Введённые оценки одного участника в сегменте */
export interface Performance {
  status: PerfStatus;
  /** Число судей, оценки которых введены */
  judges: number;
  elements: { code: string; judges: (number | null)[]; secondHalf?: boolean; info?: string }[];
  /** Оценки за компоненты: [номер компонента сегмента][судья] */
  components: (number | null)[][];
  /** Снижения по номерам снижений сегмента: число (падений, нарушений) или баллы до коэффициента */
  deductions: number[];
  enteredAt?: string;
}

export interface Segment {
  id: string;
  type: SegmentType;
  name: string;
  short: string;
  factor: number;
  /** Длительность программы, сек */
  time: number;
  time2ndHalf: number;
  factor2ndHalf: number;
  verification: string;
  /** Название паттерн-танца */
  dance?: string;
  /** Паттерн-танец: имя танца в таблице стоимостей (Fourteenstep, European Waltz…) */
  danceGroup?: string;
  /** Паттерн-танец с ключевыми точками (1 и 2 сп. разряд) или без (3 сп.); не задано — с ключевыми точками */
  keypoints?: boolean;
  components: Component[];
  deductions: Deduction[];
  date?: string;
  /** Начало, HH:MM */
  start?: string;
  timing: Timing;
  draw?: Draw;
  panel: Official[];
  results?: Record<string, SegmentResult>;
  /** Оценки по id участника */
  scores?: Record<string, Performance>;
  status: SegmentStatus;
  /** Название для ТВ/табло */
  tvName?: string;
  /** Группа (квалификационные соревнования), должна совпадать с группой участника */
  group?: string;
  /** При равенстве баллов в сегменте выше тот, у кого больше: tes — техника, pcs — компоненты */
  priority?: 'tes' | 'pcs';
  /** Квалификация в следующий сегмент */
  qualCrit?: 'none' | 'places' | 'points';
  qualCount?: number;
  /** Допуск по времени программы, ± сек */
  timeTolerance?: number;
  /** Общий коэффициент компонентов (умножается на коэффициент каждого компонента) */
  componentFactor?: number;
  /** Коэффициент базовой стоимости комбинированных поддержек в танцах */
  danceLiftFactor?: number;
  /** Номера (с 1) снижений, которые выставляются большинством судей и показываются под элементами */
  majority?: number[];
  /** Плановое число судей */
  panelSize?: number;
  externalRef?: string;
  regNo?: string;
  comment?: string;
}

export type SegmentStatus = 'planned' | 'drawn' | 'running' | 'done';
export const SEGMENT_STATUS: Record<SegmentStatus, string> = { planned: 'Запланирован', drawn: 'Стартовый порядок готов', running: 'Идёт', done: 'Завершён (официально)' };

export type EntryStatus = 'active' | 'withdrawn' | 'dns' | 'dsq';
export const ENTRY_STATUS: Record<EntryStatus, string> = { active: 'участвует', withdrawn: 'снят(а)', dns: 'не вышел(а)', dsq: 'дисквалифицирован(а)' };

export interface Athlete { lastName: string; firstName: string; birthDate?: string; rank?: string; personId?: string; middleName?: string }

export interface Entry {
  id: string;
  num: number;
  status: EntryStatus;
  /** Один спортсмен, пара/дуэт — два, команда — список */
  athletes: Athlete[];
  /** Название команды синхронного катания */
  team?: string;
  club: string;
  region: string;
  coach: string;
}

export interface Category {
  id: string;
  name: string;
  discipline: Discipline;
  /** Код разряда (как в ISUCalcFS): S, J, 1..6, u, m, s */
  level: string;
  gender: Gender;
  ageGroup?: string;
  birthYears?: string;
  segments: Segment[];
  entries: Entry[];
}

export interface Competition {
  id: string;
  name: string;
  longName: string;
  place: string;
  rink: string;
  dateFrom: string;
  dateTo: string;
  /** Сезон стоимостей элементов, например 2026-27 */
  season: string;
  /** Редакция правил/ЕВСК (valid_from) */
  rules: string;
  officials: Official[];
  categories: Category[];
  /** Объединённые разминки: сегменты разных категорий (обычно одного разряда, разного возраста) выступают одним потоком */
  flights?: Flight[];
  created: string;
  updated: string;
  source?: string;
}

/**
 * Объединённая разминка (поток): участники нескольких сегментов выходят подряд, категория за категорией,
 * а группы разминки делятся по общему списку. Жеребьёвка, номера и результаты остаются в своих категориях.
 */
export interface Flight {
  id: string;
  /** Как печатать в расписании и стартовом протоколе, например «2 юношеский разряд» */
  name: string;
  /** Сегменты по порядку выхода */
  parts: { categoryId: string; segmentId: string }[];
  /** Размеры групп разминки по общему списку; пусто — по правилам */
  groups?: number[];
}

let seq = 0;
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}`;

export function entryName(e: Entry): string {
  if (e.team) return e.team;
  return e.athletes.map((a) => `${a.firstName} ${a.lastName.toUpperCase()}`.trim()).join(' / ');
}
/** Фамилия для сортировки по алфавиту */
export const sortName = (e: Entry) => (e.team ?? e.athletes[0]?.lastName ?? '').toUpperCase();

export const activeEntries = (c: Category) => c.entries.filter((e) => e.status === 'active');

/** Латинские буквы-двойники в русских словах (в базах ISUCalcFS встречается «ФИГУРИCТ» с латинской C) */
const LOOKALIKE: Record<string, string> = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У', a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у' };
export function fixLookalikes(s: string): string {
  return s.replace(/[\p{L}]+/gu, (w) => (/[а-яё]/i.test(w) || /^[ABCEHKMOPTXYaceopxy]+$/.test(w) && w.length <= 3 && /[А-ЯЁ]/i.test(s)
    ? [...w].map((ch) => LOOKALIKE[ch] ?? ch).join('') : w));
}
