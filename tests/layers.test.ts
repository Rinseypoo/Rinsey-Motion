import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setParam } from '../src/core/edit';
import { audioParts, frameLayers } from '../src/core/exportPlan';
import { addNull, canLink, carriers, groupClips, linkTo, membersOf, ungroup } from '../src/core/layers';
import { Asset, createProject, parseProject } from '../src/core/model';
import { describeLayer } from '../src/core/render';
import * as T from '../src/core/timeline';

const video: Asset = { id: 'a1', kind: 'video', name: 'v.mp4', file: 'media/a1.mp4', width: 1920, height: 1080, durationSec: 10, addedAt: 0 };
const image: Asset = { ...video, id: 'a2', kind: 'image', file: 'media/a2.png', durationSec: 0 };
const fresh = () => T.addAssets(createProject('Edit', { width: 1080, height: 1920, fps: 30 }), [video, image]);
const names = (list: { name?: string; assetId: string }[]) => list.map((c) => c.name ?? c.assetId);
const clip = (p: ReturnType<typeof fresh>, id: string) => p.clips.find((c) => c.id === id)!;

test('a null draws nothing and does not lengthen the video', () => {
  const p = addNull(fresh()).project;
  assert.equal(p.clips[2]!.name, 'Null 1');
  assert.equal(T.totalFrames(p), 390);
  const long = T.trimEnd(p, p.clips[2]!.id, 500);
  assert.equal(T.totalFrames(long), 390);
  assert.equal(T.extentFrames(long), 890);
  assert.deepEqual(T.clipsAt(long, 10).map((c) => c.assetId), ['a1']);
  assert.equal(frameLayers(long, 10, 30).length, 1);
  assert.equal(audioParts(long).length, 1);
});

test('nulls stack on nulls, never in a circle', () => {
  let p = fresh();
  const [a] = p.clips;
  const one = addNull(p);
  const two = addNull(one.project);
  p = linkTo(two.project, [two.id], one.id);
  p = linkTo(p, [a!.id], two.id);
  assert.deepEqual(names(carriers(p.clips, clip(p, a!.id))), ['Null 1', 'Null 2']);
  assert.equal(canLink(p.clips, one.id, two.id), false);
  assert.equal(canLink(p.clips, one.id, one.id), false);
  assert.equal(linkTo(p, [one.id], two.id), p);
  assert.equal(canLink(p.clips, two.id, a!.id), false, 'only nulls can be followed');
  assert.deepEqual(names(carriers(linkTo(p, [a!.id], null).clips, clip(linkTo(p, [a!.id], null), a!.id))), []);
});

test('a carried layer gets every transform above it, outermost first', () => {
  let p = fresh();
  const [a] = p.clips;
  const one = addNull(p);
  const two = addNull(one.project);
  p = linkTo(linkTo(two.project, [two.id], one.id), [a!.id], two.id);
  p = setParam(p, one.id, { prop: 'x' }, 0, -20);
  p = setParam(p, one.id, { prop: 'opacity' }, 0, 50);
  p = setParam(p, two.id, { prop: 'rotation' }, 0, 30);
  const d = describeLayer(p.clips, clip(p, a!.id), 0, 30);
  assert.deepEqual(d.parents!.map((t) => [t.x, t.rotation]), [[-20, 0], [0, 30]]);
  assert.equal(d.transform.opacity, 50);
  assert.equal(describeLayer(p.clips, clip(p, one.id), 0, 30).parents, undefined);
});

test('deleting a null hands its layers to the one above', () => {
  let p = fresh();
  const [a] = p.clips;
  const one = addNull(p);
  const two = addNull(one.project);
  p = linkTo(linkTo(two.project, [two.id], one.id), [a!.id], two.id);
  p = T.deleteClip(p, two.id);
  assert.equal(clip(p, a!.id).parentId, one.id);
  p = T.deleteClip(p, one.id);
  assert.equal(clip(p, a!.id).parentId, undefined);
  assert.doesNotThrow(() => parseProject(JSON.stringify(p)));
});

test('a group moves, copies and deletes what is in it, and can be undone', () => {
  const start = fresh();
  const [a, b] = start.clips;
  const made = groupClips(start, [a!.id, b!.id]);
  let p = made.project;
  const g = made.id!;
  assert.deepEqual(names(p.clips), ['a1', 'a2', 'Group 1']);
  assert.deepEqual([clip(p, g).start, clip(p, g).durationFrames], [0, 390]);
  assert.deepEqual(names(carriers(p.clips, clip(p, b!.id))), ['Group 1']);
  assert.equal(groupClips(start, [a!.id]).id, null);
  assert.equal(T.totalFrames(p), 390);

  const moved = T.setStart(p, g, 60);
  assert.deepEqual(moved.clips.map((c) => c.start), [60, 360, 60]);
  assert.deepEqual(T.setStart(moved, g, -50).clips.map((c) => c.start), [0, 300, 0]);
  assert.equal(T.trimStart(p, g, 10), p);
  assert.equal(T.splitClip(p, g, 100), p);

  const copied = T.duplicateClip(p, g);
  assert.equal(copied.clips.length, 6);
  const copy = copied.clips.find((c) => c.name === 'Group 2')!;
  assert.equal(membersOf(copied.clips, copy.id).length, 2);
  assert.equal(membersOf(copied.clips, g).length, 2);

  assert.equal(T.deleteClip(p, g).clips.length, 0);
  assert.equal(T.deleteClip(T.deleteClip(p, a!.id), b!.id).clips.length, 0, 'an emptied group goes');
  p = ungroup(p, g);
  assert.deepEqual(p.clips.map((c) => c.groupId), [undefined, undefined]);
  assert.doesNotThrow(() => parseProject(JSON.stringify(p)));
});

test('groups nest, and a grouped layer can still follow a null', () => {
  let p = T.addAssets(fresh(), [image]);
  const [a, b, c] = p.clips;
  const inner = groupClips(p, [a!.id, b!.id]);
  const outer = groupClips(inner.project, [inner.id!, c!.id, a!.id]);
  p = outer.project;
  assert.equal(clip(p, a!.id).groupId, inner.id);
  assert.equal(clip(p, inner.id!).groupId, outer.id);
  const n = addNull(p);
  p = linkTo(n.project, [a!.id], n.id);
  assert.deepEqual(names(carriers(p.clips, clip(p, a!.id))), ['Group 2', 'Group 1', 'Null 1']);
  assert.equal(canLink(p.clips, outer.id!, n.id), true);
  p = linkTo(p, [outer.id!], n.id);
  assert.deepEqual(names(carriers(p.clips, clip(p, a!.id))), ['Null 1', 'Group 2', 'Group 1']);
});
