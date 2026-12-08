// The lookups in catalog.js that the pages and the explorer derive from data.js: plate numbers,
// each muscle's movements and partners, a movement's main muscle, region plate ranges and the
// explorer's search. The expected tables are what the site shows today.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../dist/catalog.js';
import { muscles, movements } from '../dist/data.js';

const { mainMuscle, movesFor, plateNo, plateRange, plural, worksWith } = catalog;

describe('plates', () => {
  it('numbers plates in data.js order, two digits', () => {
    assert.equal(plateNo('chest'), '01');
    assert.equal(plateNo('lowerback'), '10');
    assert.equal(plateNo('shins'), '16');
    muscles.forEach((m, i) => assert.equal(Number(plateNo(m.id)), i + 1, m.id));
  });

  it("gives each region's plate range", () => {
    assert.equal(plateRange('upper'), '01–07');
    assert.equal(plateRange('core'), '08–10');
    assert.equal(plateRange('lower'), '11–16');
  });

  it('pluralises counts', () => {
    assert.equal(plural(1, 'movement'), '1 movement');
    assert.equal(plural(2, 'movement'), '2 movements');
  });
});

describe('movesFor', () => {
  const expected = {
    chest: ['pushup', 'fullpushup'],
    shoulders: ['pushup', 'sideplank', 'pulldown', 'fullpushup', 'plank'],
    biceps: ['curl', 'leghold'],
    triceps: ['pushup', 'fullpushup'],
    forearms: ['wrist', 'curl', 'leghold'],
    upperback: ['pulldown'],
    lats: ['pulldown'],
    abs: [
      'deadbug',
      'pushup',
      'sideplank',
      'birddog',
      'bridge',
      'squat',
      'fullpushup',
      'plank',
      'crunch',
      'legraise',
      'twist',
      'pistol',
    ],
    obliques: ['sideplank', 'deadbug', 'plank', 'legraise', 'twist'],
    lowerback: ['birddog'],
    glutes: [
      'bridge',
      'birddog',
      'squat',
      'lateral',
      'plank',
      'reverse',
      'pistol',
      'split',
      'lunge',
    ],
    quads: ['squat', 'lateral', 'reverse', 'pistol', 'split', 'lunge'],
    hamstrings: ['bridge', 'reverse', 'pistol', 'split', 'lunge'],
    adductors: ['lateral', 'squat', 'reverse', 'split', 'lunge'],
    calves: ['calf'],
    shins: ['toeraise'],
  };

  it('covers all 16 muscles', () => {
    assert.deepEqual(Object.keys(expected).sort(), muscles.map((m) => m.id).sort());
  });

  for (const [id, keys] of Object.entries(expected)) {
    it(`${id}: featured movement first, then listing order`, () => {
      assert.deepEqual(movesFor(id), keys);
    });
  }
});

describe('worksWith', () => {
  it('lists up to three partners, most shared movements first, ties in plate order', () => {
    const expected = {
      chest: ['shoulders', 'triceps', 'abs'],
      shoulders: ['abs', 'chest', 'triceps'],
      biceps: ['forearms'],
      triceps: ['chest', 'shoulders', 'abs'],
      forearms: ['biceps'],
      upperback: ['shoulders', 'lats'],
      lats: ['shoulders', 'upperback'],
      abs: ['obliques', 'glutes', 'shoulders'],
      obliques: ['abs', 'shoulders', 'glutes'],
      lowerback: ['abs', 'glutes'],
      glutes: ['quads', 'abs', 'hamstrings'],
      quads: ['glutes', 'adductors', 'hamstrings'],
      hamstrings: ['glutes', 'quads', 'adductors'],
      adductors: ['glutes', 'quads', 'hamstrings'],
      calves: [],
      shins: [],
    };
    for (const m of muscles) {
      assert.deepEqual(
        worksWith(m.id).map((partner) => partner.id),
        expected[m.id],
        m.id,
      );
    }
  });
});

describe('mainMuscle', () => {
  it('is the first muscle a movement works', () => {
    assert.equal(mainMuscle('curl'), 'biceps');
    assert.equal(mainMuscle('lateral'), 'adductors');
    assert.equal(mainMuscle('pulldown'), 'upperback');
    for (const key of Object.keys(movements)) {
      assert.equal(mainMuscle(key), movements[key].works[0]);
    }
  });
});

// searchAtlas belongs to the explorer; skipped if the module no longer exports it.
describe('searchAtlas', { skip: !catalog.searchAtlas && 'catalog.js has no searchAtlas' }, () => {
  const search = (query) =>
    catalog.searchAtlas(query).map((hit) => [hit.muscleId, hit.movementKey]);

  it('matches nothing for an empty query', () => {
    assert.deepEqual(search(''), []);
    assert.deepEqual(search('   '), []);
  });

  it('finds the squat movements, each with its main muscle', () => {
    assert.deepEqual(search('squat'), [
      ['quads', 'squat'],
      ['quads', 'pistol'],
      ['quads', 'split'],
    ]);
  });

  it('ignores case and surrounding spaces', () => {
    assert.deepEqual(search('ABS'), [['abs', null]]);
    assert.deepEqual(search('  Lunge '), [
      ['adductors', 'lateral'],
      ['quads', 'reverse'],
      ['quads', 'lunge'],
    ]);
  });

  it('lists muscles first, then movements, each in data.js order, at most 8', () => {
    assert.deepEqual(search('an'), [
      ['hamstrings', null],
      ['shins', null],
      ['obliques', 'sideplank'],
      ['calves', 'calf'],
      ['chest', 'fullpushup'],
      ['abs', 'plank'],
      ['shins', 'toeraise'],
      ['obliques', 'twist'],
    ]);
    assert.equal(search('e').length, 8);
    assert.ok(
      search('e').every(([, key]) => key === null),
      "'e' fills the 8 with muscles",
    );
  });
});
