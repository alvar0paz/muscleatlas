// What the published site is made of, for the Node tools: its origin, the addresses of its pages
// and images, and the 3D figure on each page. build-pages.mjs renders the figures into HTML and
// capture-images.mjs renders them into posters and share cards, so a poster always shows the
// view its live figure starts from. Knows no HTML and no browser.
import { muscles, movements } from '../dist/data.js';
import { mainMuscle, movePath, muscleById, musclePath } from '../dist/catalog.js';

/** The canonical origin, written into canonical links, og: tags, the sitemap and robots.txt. */
export const SITE_URL = 'https://muscleatlas.tnkoo.com';

// Page addresses are in catalog.js, which the browser's search shares; re-exported for the tools.
export { movePath, musclePath };

/**
 * Root-relative address of a figure's poster. `kind` is 'home', 'plate' (key = muscle id) or
 * 'movement' (key = movement key).
 */
export function posterPath(kind, key) {
  if (kind === 'home') return '/images/home.webp';
  if (kind === 'plate') return `/images/plates/${muscleById[key].slug}.webp`;
  return `/images/movements/${movements[key].slug}.webp`;
}

/** Root-relative address of a page's share card; `kind` and `key` as for posterPath. */
export function sharePath(kind, key) {
  if (kind === 'home') return '/images/share/home.jpg';
  if (kind === 'plate') return `/images/share/${muscleById[key].slug}.jpg`;
  return `/images/share/movements-${movements[key].slug}.jpg`;
}

// The capture frame of each figure mode in CSS pixels; posters are rendered at CAPTURE_SCALE.
// site.css gives the live stages the same aspect ratios above 640px (.stage 4/5, .player .stage
// 16/9), so a poster fills its figure exactly as the live model does.
export const FRAMES = { explore: { w: 560, h: 700 }, demo: { w: 960, h: 540 } };
export const CAPTURE_SCALE = 2;
/** Share card size in pixels (og:image). */
export const SHARE = { w: 1200, h: 630 };

/**
 * @typedef {object} Figure What a page's figure shows, live and in its poster.
 * @property {'home'|'plate'|'movement'} kind
 * @property {string|null} key Muscle id (plate) or movement key (movement); null for home.
 * @property {string} page The page's path.
 * @property {'explore'|'demo'} mode Turn-and-tap model, or a movement player.
 * @property {{w: number, h: number}} frame Capture frame in CSS pixels.
 * @property {string} poster Root-relative poster address.
 * @property {string} share Root-relative share card address.
 * @property {string|null} muscle The highlighted muscle.
 * @property {string[]} supporting Muscles tinted as supporting.
 * @property {boolean} back Whether the body starts facing away.
 * @property {string|null} motion Animation played (demo only), with its guide `joint` and `camera`.
 * @property {string|null} joint
 * @property {string|null} camera
 */

/** @returns {Figure} */
function figure(kind, key, page, mode, view) {
  return {
    kind,
    key,
    page,
    mode,
    frame: FRAMES[mode],
    poster: posterPath(kind, key),
    share: sharePath(kind, key),
    muscle: null,
    supporting: [],
    back: false,
    motion: null,
    joint: null,
    camera: null,
    ...view,
  };
}

/** The home page's standing body. */
export const homeFigure = () => figure('home', null, '/', 'explore', {});

/** A plate's body: the muscle highlighted with its featured movement's other muscles. */
export function plateFigure(id) {
  const m = muscleById[id];
  return figure('plate', id, musclePath(id), 'explore', {
    muscle: id,
    supporting: movements[m.featured].works.filter((other) => other !== id),
    back: !!m.back,
  });
}

/** A movement's player: its animation, with the main muscle and the supporting ones tinted. */
export function movementFigure(key) {
  const ex = movements[key];
  return figure('movement', key, movePath(key), 'demo', {
    muscle: mainMuscle(key),
    supporting: ex.works.slice(1),
    motion: ex.motion,
    joint: ex.joint,
    camera: ex.camera,
  });
}

/** Every page figure, in page order: home, the plates, the movements. */
export const figures = () => [
  homeFigure(),
  ...muscles.map((m) => plateFigure(m.id)),
  ...Object.keys(movements).map(movementFigure),
];
