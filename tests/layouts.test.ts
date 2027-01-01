import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, layoutOf } from '../src/core/layouts';
import { applyMasks } from '../src/core/mask';
import { Asset, createProject, parseProject } from '../src/core/model';
import { addAssets, addMaskShape, deleteClip, duplicateClip, setStart, splitClip } from '../src/core/timeline';
import { addEffect } from '../src/core/edit';
import { EFFECTS, effectDef } from '../src/core/effects';
import { describeFrame } from '../src/core/render';

const video: Asset = { id: 'a1', kind: 'video', name: 'v', file: 'media/a1.mp4', width: 1920, height: 1080, durationSec: 4, addedAt: 0 };
const fresh = () => addAssets(createProject('M', { width: 1080, height: 1920, fps: 30 }), [video]);

test('there are four layouts, and anything unknown opens as Rinse', () => {
  assert.deepEqual(LAYOUTS.map((l) => l.name), ['Rinse Layout', 'Blurrr', 'CapCut', 'Node Video']);
  assert.equal(layoutOf('capcut'), 'capcut');
  assert.equal(layoutOf('maki'), 'rinse');
  assert.equal(layoutOf(undefined), 'rinse');
});

test('a shape mask cuts only the layer it was made for', () => {
  let p = fresh();
  const target = p.clips[0]!.id;
  const made = addMaskShape(p, target, 'heart');
  p = made.project;
  const mask = p.clips[1]!;
  assert.equal(mask.mask, 'include');
  assert.equal(mask.maskFor, target);
  assert.equal(mask.durationFrames, p.clips[0]!.durationFrames);
  assert.equal(parseProject(JSON.stringify(p)).clips[1]!.maskFor, target);
  // A mask cannot be given a mask of its own.
  assert.equal(addMaskShape(p, mask.id, 'star').id, null);

  const layer = (id: string, extra: object = {}) => ({ clip: { id, ...extra }, node: id });
  const cut = (below: string[], m: string, mode: string) => `${mode}(${below.join('+')},${m})`;
  const masked = layer('m', { mask: 'include', maskFor: 'b' });
  assert.deepEqual(applyMasks([layer('a'), layer('b'), masked], p.clips, cut), ['a', 'include(b,m)']);
  // Where the two sit in the stack does not matter, and a mask with nothing to cut is not drawn.
  assert.deepEqual(applyMasks([masked, layer('a'), layer('b')], p.clips, cut), ['a', 'include(b,m)']);
  assert.deepEqual(applyMasks([layer('a'), masked], p.clips, cut), ['a']);
  // An ordinary mask above still cuts everything under it.
  const all = layer('n', { mask: 'exclude' });
  assert.deepEqual(applyMasks([layer('a'), layer('b'), masked, all], p.clips, cut), ['exclude(a+include(b,m),n)']);
});

test('a shape mask stays with its layer', () => {
  const start = fresh();
  const target = start.clips[0]!.id;
  const p = addMaskShape(start, target, 'circle').project;

  const split = splitClip(p, target, 30);
  const [first, second] = split.clips.filter((c) => !c.mask);
  const masks = split.clips.filter((c) => c.mask);
  assert.deepEqual(masks.map((m) => [m.maskFor, m.start, m.durationFrames]), [
    [first!.id, 0, 30],
    [second!.id, 30, p.clips[0]!.durationFrames - 30],
  ]);

  const copied = duplicateClip(p, target);
  const copies = copied.clips.filter((c) => c.mask);
  assert.equal(copies.length, 2);
  assert.ok(copied.clips.some((c) => !c.mask && c.id !== target && c.id === copies[1]!.maskFor));

  assert.equal(setStart(p, target, 15).clips[1]!.start, 15);
  assert.equal(deleteClip(p, target).clips.length, 0);
});

test('there are many more effects, and every one has a place in the library', () => {
  assert.ok(EFFECTS.length >= 130, `only ${EFFECTS.length}`);
  assert.equal(new Set(EFFECTS.map((e) => e.name)).size, EFFECTS.length);
  for (const category of ['Color', 'Drawing', 'Blur', 'Distort', 'Procedural', '3D', 'Motion', 'Repeat', 'Mask', 'Opacity'])
    assert.ok(EFFECTS.filter((e) => e.category === category).length >= 4, category);
});

test('the new movements move, scale and fade a layer', () => {
  const at = (type: string, frame: number) => {
    const p = fresh();
    const added = addEffect(p, p.clips[0]!.id, type);
    return describeFrame(added.clips[0]!, frame, 30).transform;
  };
  assert.equal(at('slidein', 0).x, -110);
  assert.equal(at('slidein', 60).x, 0);
  assert.equal(at('fade', 0).opacity, 0);
  assert.equal(at('fade', 60).opacity, 100);
  assert.ok(at('popin', 0).scaleX < 1e-9);
  assert.ok(Math.abs(at('popin', 60).scaleX - 100) < 1e-9);
  assert.equal(at('blink', 6).opacity, 0);
  assert.ok(Math.abs(at('drift', 30).x - 6) < 1e-9);
  assert.ok(Math.abs(at('dropin', 60).y) < 1e-9);
  // Each one that needs no shader has to do something, or it would be a button that does nothing.
  for (const def of EFFECTS.filter((e) => !e.sksl && e.type !== 'gaussian')) {
    const still = JSON.stringify(describeFrame(fresh().clips[0]!, 0, 30).transform);
    const moved = Array.from({ length: 120 }, (_, f) => JSON.stringify(at(def.type, f))).some((t) => t !== still);
    assert.ok(moved, `${effectDef(def.type)!.name} never changes anything`);
  }
});
