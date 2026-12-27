import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toggleMute, addEffect, setParam, toggleKeyframe } from '../src/core/edit';
import { audioParts, exportFrameCount, exportSize, frameSource } from '../src/core/exportPlan';
import { Asset, createProject, parseProject } from '../src/core/model';
import { applyPreset, presetFromClip, readList, writeList } from '../src/core/presets';
import { addAssets, trimStart } from '../src/core/timeline';
import { tempStore } from './nodeStore';

const video: Asset = { id: 'v', kind: 'video', name: 'v.mp4', file: 'media/v.mp4', width: 1080, height: 1920, durationSec: 3, addedAt: 0 };
const still: Asset = { id: 'i', kind: 'image', name: 'i.png', file: 'media/i.png', width: 100, height: 100, durationSec: 0, addedAt: 0 };
const two = () => addAssets(createProject('e', { width: 1080, height: 1920, fps: 30 }), [video, still]);

test('export size keeps the shape and stays even', () => {
  assert.deepEqual(exportSize(two(), 720), { width: 720, height: 1280 });
  assert.deepEqual(exportSize({ ...two(), width: 1920, height: 1080 }, 2160), { width: 3840, height: 2160 });
  const odd = exportSize({ ...two(), width: 1080, height: 1350 }, 721);
  assert.equal(odd.width % 2 + odd.height % 2, 0);
});

test('output frames map onto clips and source times', () => {
  const p = two();
  assert.equal(exportFrameCount(p, 30), 180);
  assert.equal(exportFrameCount(p, 60), 360);
  assert.equal(frameSource(p, 0, 30).clip.assetId, 'v');
  assert.equal(frameSource(p, 90, 30).clip.assetId, 'i');
  assert.equal(frameSource(p, 179, 30).clip.assetId, 'i');
  // Twice the frame rate lands half way between project frames.
  assert.equal(frameSource(p, 3, 60).offset, 1.5);
  const trimmed = trimStart(p, p.clips[0]!.id, 30);
  assert.equal(frameSource(trimmed, 0, 30).sourceSec, 1);
});

test('audio comes from unmuted video clips only', () => {
  const p = two();
  assert.deepEqual(audioParts(p), [{ file: 'media/v.mp4', atSec: 0, fromSec: 0, durationSec: 3 }]);
  assert.deepEqual(audioParts(toggleMute(p, p.clips[0]!.id)), []);
});

test('a preset keeps keyframe timing relative to the clip it is put on', () => {
  let p = two();
  const [a, b] = [p.clips[0]!.id, p.clips[1]!.id];
  p = trimStart(p, a, 15);
  p = toggleKeyframe(p, a, [{ prop: 'x' }], 15);
  p = setParam(p, a, { prop: 'x' }, 45, 20);
  p = addEffect(p, a, 'shake');
  const preset = presetFromClip(p.clips[0]!, '  Punch  ');
  assert.equal(preset.name, 'Punch');
  assert.deepEqual(preset.transform.x.keys.map((k) => k.f), [0, 30]);
  const next = applyPreset(p, b, preset).clips[1]!;
  assert.deepEqual(next.transform.x.keys.map((k) => k.f), [0, 30]);
  assert.equal(next.effects[0]!.type, 'shake');
  assert.notEqual(next.effects[0]!.id, p.clips[0]!.effects[0]!.id);
});

test('lists survive a reload and a damaged file reads as empty', () => {
  const { store: fs } = tempStore();
  writeList(fs, 'presets.json', [{ id: 'x' }]);
  assert.deepEqual(readList(fs, 'presets.json'), [{ id: 'x' }]);
  fs.write('presets.json', '{broken');
  assert.deepEqual(readList(fs, 'presets.json'), []);
});

test('version 2 projects open as version 3', () => {
  const p = two();
  assert.equal(parseProject(JSON.stringify({ ...p, schemaVersion: 2 })).schemaVersion, 3);
});
