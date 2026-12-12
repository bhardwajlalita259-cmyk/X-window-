import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROFILE,
  DEFAULT_TILES,
  clampProfile,
  cycleTileSize,
  getAnimDuration,
  parseBackupConfig,
  reorderTiles,
  serializeBackupConfig,
} from './optimizer';

test('clampProfile bounds dimensions, columns, UI scale, and cursor speed', () => {
  const p = clampProfile({
    w: 50,
    h: 9999,
    cols: 12,
    ui: 10,
    cursorSpeed: 9,
    tileGap: -5,
    tileRadius: 99,
  });
  assert.equal(p.w, 240);
  assert.equal(p.h, 2400);
  assert.equal(p.cols, 5);
  assert.equal(p.ui, 70);
  assert.equal(p.cursorSpeed, 3.0);
  assert.equal(p.tileGap, 2);
  assert.equal(p.tileRadius, 20);
});

test('getAnimDuration respects battery saver and animation speed', () => {
  assert.equal(getAnimDuration('smooth', false), '0.25s');
  assert.equal(getAnimDuration('fast', false), '0.1s');
  assert.equal(getAnimDuration('off', false), '0s');
  assert.equal(getAnimDuration('smooth', true), '0s');
});

test('cycleTileSize and reorderTiles update tile grid configuration', () => {
  assert.equal(cycleTileSize('1x1'), '2x1');
  assert.equal(cycleTileSize('2x1'), '2x2');
  assert.equal(cycleTileSize('2x2'), '1x1');

  const reordered = reorderTiles(DEFAULT_TILES, 'settings', 'clockapp');
  assert.equal(reordered[0].id, 'settings');
  assert.equal(reordered[1].id, 'clockapp');
});

test('backup config serialization and parsing validates structure', () => {
  const raw = serializeBackupConfig({
    version: 2,
    accent: '#107C10',
    profile: { ...DEFAULT_PROFILE, cols: 4, animSpeed: 'fast' },
    tiles: DEFAULT_TILES,
    mouseOn: false,
  });
  const parsed = parseBackupConfig(raw);
  assert.ok(parsed.config);
  assert.equal(parsed.config!.accent, '#107C10');
  assert.equal(parsed.config!.profile.cols, 4);
  assert.equal(parsed.config!.mouseOn, false);

  const bad = parseBackupConfig('{"hello": "world"}');
  assert.ok(bad.error);
});
