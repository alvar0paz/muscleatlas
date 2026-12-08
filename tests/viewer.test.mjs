// The 3D stage module loads in Node (so its module graph has no syntax or import errors), and its
// pure exports behave as the player controls expect.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA_YAWS, SPEEDS, createViewer, framing, nextSpeed } from '../dist/viewer.js';

describe('viewer module', () => {
  it('exports the stage factory and framing', () => {
    assert.equal(typeof createViewer, 'function');
    assert.equal(typeof framing, 'function');
  });

  it('has the three camera views', () => {
    assert.deepEqual(Object.keys(CAMERA_YAWS).sort(), ['angle', 'front', 'side']);
  });
});

describe('playback speed', () => {
  it('steps 1×, 0.5×, 0.25×', () => {
    assert.deepEqual(SPEEDS, [1, 0.5, 0.25]);
  });

  it('nextSpeed cycles through SPEEDS and wraps around', () => {
    assert.equal(nextSpeed(1), 0.5);
    assert.equal(nextSpeed(0.5), 0.25);
    assert.equal(nextSpeed(0.25), 1);
  });

  it('nextSpeed starts over from any other value', () => {
    assert.equal(nextSpeed(2), 1);
    assert.equal(nextSpeed(undefined), 1);
  });
});
