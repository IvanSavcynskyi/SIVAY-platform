/**
 * Pure view helpers for the ranking UI: which crops are shown as the top list,
 * what the main number is, and how to describe a crop's place and profitability.
 */
import { isFiniteNumber } from './normalizeAnalysis.js';

export const TOP_N = 5;

/** Splits crops (already ordered by rank) into the top-N and the rest. */
export function splitRanking(crops, topN = TOP_N) {
  const list = Array.isArray(crops) ? crops : [];
  return { top: list.slice(0, topN), rest: list.slice(topN) };
}

/** Crops the user marked for comparison, in rank order. */
export function selectedCrops(crops) {
  return (Array.isArray(crops) ? crops : []).filter((crop) => crop.isSelected);
}

/** "8-ме місце з 12" (or just "8-ме місце" when the total is unknown). */
export function placeLabel(rank, total) {
  if (!isFiniteNumber(rank)) return '';
  return isFiniteNumber(total) && total >= rank ? `${rank}-те місце з ${total}` : `${rank}-те місце`;
}

/**
 * The main number of a crop: the combined rating R for the current model,
 * and the suitability index for responses of an older model without a rating.
 */
export function mainIndex(crop, ranking) {
  if (!crop) return null;
  if (ranking?.isModern) return crop.ratingIndex;
  return crop.suitabilityIndex ?? crop.score100 ?? null;
}

/** 'profit' | 'loss' | 'unknown'. Unknown margin is not a loss. */
export function profitState(crop) {
  if (crop?.isProfitable === true) return 'profit';
  if (crop?.isProfitable === false) return 'loss';
  return 'unknown';
}

export const PROFIT_LABELS = {
  profit: 'Прибуткова',
  loss: 'Збиткова',
  unknown: 'Маржа невідома',
};

/**
 * The top card is "Основна рекомендація" only when the first crop is profitable (or when the
 * model is too old to say). Otherwise it is merely the first in the ranking.
 */
export function topBadgeLabel(ranking) {
  if (!ranking?.isModern || ranking.primaryOk) return 'Основна рекомендація';
  return 'Перша в рейтингу';
}

/** "R = 0,6·S + 0,4·M" built from the weights returned by the model, never hardcoded. */
export function formulaLabel(weights) {
  if (!weights) return null;
  const fmt = (value) => String(Math.round(value * 100) / 100).replace('.', ',');
  return `R = ${fmt(weights.suitability)}·S + ${fmt(weights.profit)}·M`;
}

/** Crops visible in the comparison table: the top-N, or everything when expanded. */
export function visibleCrops(crops, { showAll = false, topN = TOP_N } = {}) {
  const list = Array.isArray(crops) ? crops : [];
  return showAll ? list : list.slice(0, topN);
}
