// Lookups derived from data.js, shared by the pages' scripts (browser) and the build tools (Node).
// Pure functions of the content: no DOM and no Node APIs. Page addresses live here because the
// header search links to them; image paths and the origin are tools/site-model.mjs. Plate numbers
// and listing orders come from the order of data.js.
import { REGIONS, muscles, movements } from './data.js?v=atlas-refactor-1';

export const muscleById = Object.fromEntries(muscles.map((m) => [m.id, m]));

/** A muscle's plate address, e.g. '/chest/'. */
export const musclePath = (id) => `/${muscleById[id].slug}/`;
/** A movement's page address, e.g. '/movements/knee-push-up/'. */
export const movePath = (key) => `/movements/${movements[key].slug}/`;

/** A muscle's plate number, two digits: '01' for the first muscle in data.js. */
export const plateNo = (id) => String(muscles.findIndex((m) => m.id === id) + 1).padStart(2, '0');

/** '1 movement', '2 movements'. */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The muscles of a region, in plate order. */
export const regionMuscles = (region) => muscles.filter((m) => m.region === region);

/**
 * The plates a region spans, e.g. '01–07': its first and last muscle in plate order. Regions are
 * contiguous in data.js (tests/data.test.mjs checks it), so the range lists exactly its plates.
 */
export function plateRange(region) {
  const ids = regionMuscles(region).map((m) => m.id);
  return `${plateNo(ids[0])}–${plateNo(ids[ids.length - 1])}`;
}

/** Region names by id, in column order. */
export const regionNames = Object.fromEntries(REGIONS.map((r) => [r.id, r.name]));

/** Keys of the movements that train a muscle, in listing order with its featured movement first. */
export function movesFor(id) {
  const { featured } = muscleById[id];
  return Object.keys(movements)
    .filter((key) => movements[key].works.includes(id))
    .sort((a, b) => (b === featured) - (a === featured));
}

/**
 * The muscle records most often trained alongside a muscle by its movements, most frequent
 * first, ties in plate order.
 */
export function worksWith(id, limit = 3) {
  const counts = new Map();
  for (const key of movesFor(id)) {
    for (const other of movements[key].works) {
      if (other !== id) counts.set(other, (counts.get(other) || 0) + 1);
    }
  }
  const plate = (other) => muscles.indexOf(muscleById[other]);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || plate(a[0]) - plate(b[0]))
    .slice(0, limit)
    .map(([other]) => muscleById[other]);
}

/** A movement's main muscle id: the first muscle it works. */
export const mainMuscle = (key) => movements[key].works[0];

// The most results searchAtlas returns.
const SEARCH_LIMIT = 8;

/**
 * The header search, case-insensitive on the trimmed query: the muscles whose name, Latin
 * name or region id contains it, then the movements whose name does, each in data.js order, at
 * most SEARCH_LIMIT in all. An empty query matches nothing.
 * @param {string} query
 * @returns {{muscleId: string, movementKey: string | null}[]} The muscle each result selects and,
 *   for a movement, the movement (shown with its main muscle); null for a muscle.
 */
export function searchAtlas(query) {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  return [
    ...muscles
      .filter((m) => `${m.name} ${m.latin} ${m.region}`.toLowerCase().includes(q))
      .map((m) => ({ muscleId: m.id, movementKey: null })),
    ...Object.keys(movements)
      .filter((key) => movements[key].name.toLowerCase().includes(q))
      .map((key) => ({ muscleId: mainMuscle(key), movementKey: key })),
  ].slice(0, SEARCH_LIMIT);
}
