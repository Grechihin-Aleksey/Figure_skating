/** Дисциплины и разделение общей таблицы ISU «одиночное и парное катание» на две. */
export const DISCIPLINES = ['singles', 'pairs', 'ice_dance', 'synchro'] as const;
export type Discipline = (typeof DISCIPLINES)[number];

export const DISCIPLINE_NAMES: Record<Discipline, string> = {
  singles: 'Одиночное катание',
  pairs: 'Парное катание',
  ice_dance: 'Танцы на льду',
  synchro: 'Синхронное катание',
};

/** Категории, которые бывают только у пар */
export const PAIRS_ONLY_CATEGORIES = ['twist', 'throw', 'lift', 'death_spiral', 'pair_spin', 'pivot'];

/**
 * В какие дисциплины попадает элемент из общей таблицы ISU (singles_pairs).
 * Прыжки, вращения, дорожки и хореопоследовательность нужны обеим дисциплинам,
 * подкрутки, выбросы, поддержки, тодесы, парные вращения и хореоэлементы пар — только парам.
 */
export function splitSinglesPairs(category: string, code: string): Discipline[] {
  if (PAIRS_ONLY_CATEGORIES.includes(category) || /^ChP/.test(code)) return ['pairs'];
  if (/^ChSp\d/.test(code)) return ['singles'];
  return ['singles', 'pairs'];
}

/** Категория элемента по коду, если в таблице её нет (элементы из старой базы ISUCalcFS). */
export function guessCategory(code: string): string | undefined {
  if (/^ChP/.test(code) || /^Ch/.test(code)) return 'choreo';
  if (/Ds/.test(code)) return 'death_spiral';
  if (/Tw/.test(code)) return 'twist';
  if (/Th$|Th[^a-z]/.test(code)) return 'throw';
  if (/^P(Co)?Sp/.test(code)) return 'pair_spin';
  if (/Li/.test(code)) return 'lift';
  if (/^PiF/.test(code)) return 'pivot';
  return undefined;
}
