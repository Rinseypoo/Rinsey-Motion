import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Asset, createProject, parseProject } from '../src/core/model';
import { addAssets, splitClip } from '../src/core/timeline';
import { bezier, setValue, toggleKey, valueAt } from '../src/core/anim';
import { addEffect, keyframeFrames, moveEffect, setParam, toggleKeyframe } from '../src/core/edit';
import { EFFECTS, shaderSource } from '../src/core/effects';
import { describeFrame, noise, waveValue } from '../src/core/render';

const video: Asset = { id: 'a1', kind: 'video', name: 'v', file: 'media/a1.mp4', width: 1920, height: 1080, durationSec: 4, addedAt: 0 };
const fresh = () => addAssets(createProject('E', { width: 1080, height: 1920, fps: 30 }), [video]);

test('bezier and keyframes', () => {
  assert.ok(Math.abs(bezier([0, 0, 1, 1], 0.25) - 0.25) < 1e-6);
  assert.ok(bezier([0.42, 0, 1, 1], 0.5) < 0.5);
  let a = toggleKey({ value: 0, keys: [] }, 0);
  a = setValue(toggleKey(a, 10), 10, 100);
  assert.ok(Math.abs(valueAt(a, 5) - 50) < 1e-5);
  assert.equal(valueAt(a, 99), 100);
  a = toggleKey(toggleKey(a, 0), 10);
  assert.deepEqual(a, { value: 100, keys: [] });
});

test('keyframes stay with their footage after a split', () => {
  let p = fresh();
  const id = p.clips[0]!.id;
  p = toggleKeyframe(p, id, [{ prop: 'x' }], 0);
  p = toggleKeyframe(p, id, [{ prop: 'x' }], 60);
  p = setParam(p, id, { prop: 'x' }, 60, 60);
  const s = splitClip(p, id, 30);
  assert.ok(Math.abs(describeFrame(s.clips[1]!, 0, 30).transform.x - 30) < 1e-5);
  assert.deepEqual(keyframeFrames(s.clips[1]!), [0, 60]);
});

test('effects animate, reorder and describe a frame', () => {
  let p = fresh();
  const id = p.clips[0]!.id;
  p = addEffect(addEffect(addEffect(p, id, 'oscillate'), id, 'tiles'), id, 'gaussian');
  const [osc, tiles] = p.clips[0]!.effects;
  p = setParam(p, id, { effectId: osc!.id, key: 'frequency' }, 0, 1);
  const quarter = describeFrame(p.clips[0]!, 7.5, 30);
  assert.ok(Math.abs(quarter.transform.x - 8) < 1e-9);
  assert.equal(quarter.blur, 1.5);
  assert.deepEqual(quarter.passes.map((q) => q.type), ['tiles']);
  assert.equal(quarter.passes[0]!.uniforms.repeat_, 1);
  assert.equal(moveEffect(p, id, tiles!.id, -1).clips[0]!.effects[0]!.type, 'tiles');
  assert.equal(moveEffect(p, id, osc!.id, -1), p);
});

test('wave shapes and noise are bounded and repeatable', () => {
  for (const shape of [0, 1, 2, 3])
    for (let r = -7; r < 7; r += 0.1) assert.ok(Math.abs(waveValue(shape, r)) <= 1.000001);
  assert.equal(noise(3.3, 1), noise(3.3, 1));
});

test('every effect has a unique name and complete shader', () => {
  assert.equal(new Set(EFFECTS.map((e) => e.type)).size, EFFECTS.length);
  for (const e of EFFECTS) {
    for (const q of e.params) assert.ok(q.def >= q.min && q.def <= q.max, `${e.type}.${q.key}`);
    if (e.sksl) assert.match(shaderSource(e), /half4 main/);
  }
});

test('a version 1 project from the first build still opens', () => {
  const p = fresh();
  const old = { ...p, schemaVersion: 1, clips: p.clips.map(({ transform: _t, effects: _e, ...c }) => c) };
  const back = parseProject(JSON.stringify(old));
  assert.equal(back.schemaVersion, 4);
  assert.equal(back.clips[0]!.transform.scaleX.value, 100);
  assert.deepEqual(back.clips[0]!.effects, []);
});
