import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyframeFrames, moveKeyframes, setParam, toggleKeyframe } from '../src/core/edit';
import { effectDef } from '../src/core/effects';
import { audioParts, frameLayers } from '../src/core/exportPlan';
import { addNull, linkTo } from '../src/core/layers';
import { Asset, createProject, parseProject } from '../src/core/model';
import { applyPreset, presetFromClip } from '../src/core/presets';
import { depthScale, describeLayer } from '../src/core/render';
import * as T from '../src/core/timeline';

const video: Asset = { id: 'a1', kind: 'video', name: 'v.mp4', file: 'media/a1.mp4', width: 1920, height: 1080, durationSec: 4, addedAt: 0 };
const fresh = () => T.addAssets(createProject('Edit', { width: 1080, height: 1920, fps: 30 }), [video]);
const x = { prop: 'x' as const };
const scale = { prop: 'scaleX' as const };

test('a null nearer the viewer makes its layers bigger, and hides them once behind', () => {
  let p = fresh();
  const [a] = p.clips;
  const added = addNull(p);
  p = linkTo(added.project, [a!.id], added.id);
  const at = (z: number) => {
    const q = setParam(p, added.id, { prop: 'z' }, 0, z);
    return describeLayer(q.clips, q.clips[0]!, 0, 30);
  };
  assert.equal(at(0).depth, undefined);
  assert.equal(at(50).depth, 2);
  assert.equal(at(-100).depth, 0.5);
  assert.equal(at(99.5).transform.opacity, 0);
  assert.equal(depthScale(150), 0);
});

test('extracting audio gives the sound its own layer and silences the video', () => {
  const start = fresh();
  const made = T.extractAudio(start, start.clips[0]!.id);
  const p = made.project;
  assert.deepEqual(p.clips.map((c) => [c.kind, c.name, !!c.muted]), [['audio', 'Audio 1', false], [undefined, undefined, true]]);
  assert.equal(frameLayers(p, 0, 30).length, 1);
  assert.equal(T.clipsAt(p, 0).length, 1);
  assert.equal(T.soundsAt(p, 0).length, 1);
  assert.equal(audioParts(p).length, 1);
  // Moved past the video, the sound still makes the export longer.
  const later = T.setStart(p, made.id!, 200);
  assert.equal(T.totalFrames(later), 320);
  assert.equal(audioParts(later)[0]!.atSec, 200 / 30);
  assert.equal(T.extractAudio(p, made.id!).id, null);
  assert.equal(parseProject(JSON.stringify(p)).clips[0]!.kind, 'audio');
  assert.equal(T.splitClip(p, made.id!, 60).clips.length, 3);
});

test('each property keeps its own keyframes, which can be moved alone', () => {
  let p = fresh();
  const id = p.clips[0]!.id;
  p = toggleKeyframe(p, id, [x], 10);
  p = toggleKeyframe(p, id, [scale], 10);
  p = toggleKeyframe(p, id, [scale], 40);
  const clip = () => p.clips[0]!;
  assert.deepEqual(keyframeFrames(clip(), [x]), [10]);
  assert.deepEqual(keyframeFrames(clip(), [scale]), [10, 40]);
  p = moveKeyframes(p, id, [scale], 10, 25);
  assert.deepEqual(keyframeFrames(clip(), [x]), [10]);
  assert.deepEqual(keyframeFrames(clip(), [scale]), [25, 40]);
  // Dropped onto another keyframe, it replaces it.
  p = moveKeyframes(p, id, [scale], 25, 40);
  assert.deepEqual(keyframeFrames(clip(), [scale]), [40]);
  p = moveKeyframes(p, id, undefined, 10, 5);
  assert.deepEqual(keyframeFrames(clip()), [5, 40]);
});

test('projects and presets from before depth still work', () => {
  const p = fresh();
  const old = { ...p, schemaVersion: 5, clips: p.clips.map((c) => ({ ...c, transform: { ...c.transform, z: undefined } })) };
  assert.equal(parseProject(JSON.stringify(old)).clips[0]!.transform.z.value, 0);
  const preset = presetFromClip(p.clips[0]!, 'Old');
  delete (preset.transform as Partial<typeof preset.transform>).z;
  assert.deepEqual(applyPreset(p, p.clips[0]!.id, preset).clips[0]!.transform.z, { value: 0, keys: [] });
});

test('wipes move with their layer', () => {
  assert.ok(effectDef('wipe')!.onLayer && effectDef('radialwipe')!.onLayer && effectDef('tiles')!.onLayer);
  assert.ok(!effectDef('aura')!.onLayer);
});
