import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typedNumber } from '../src/core/anim';
import { setParam } from '../src/core/edit';
import { addNull, linkTo } from '../src/core/layers';
import { applyMasks } from '../src/core/mask';
import { Asset, createProject, parseProject } from '../src/core/model';
import { describeLayer } from '../src/core/render';
import { flatten, inDepthOrder, onScreen, pose } from '../src/core/space';
import * as T from '../src/core/timeline';

const canvas = { width: 1000, height: 2000 };
const picture = (id: string): Asset => ({ id, kind: 'image', name: `${id}.png`, file: `media/${id}.png`, width: 540, height: 960, durationSec: 0, addedAt: 0 });
const near = (a: number, b: number, what = '') => assert.ok(Math.abs(a - b) < 0.01, `${what} ${a} is not ${b}`);

/** Two layers either side of a null in the middle. */
function pair() {
  let p = T.addAssets(createProject('3D', { width: 1000, height: 2000, fps: 30 }), [picture('left')]);
  p = T.addAssets(p, [picture('right')], 0);
  const [a, b] = p.clips;
  p = setParam(p, a!.id, { prop: 'x' }, 0, -25);
  p = setParam(p, b!.id, { prop: 'x' }, 0, 25);
  const added = addNull(p);
  return { p: linkTo(added.project, [a!.id, b!.id], added.id), nullId: added.id };
}

const posed = (p: ReturnType<typeof pair>['p'], i: number) => {
  const frame = describeLayer(p.clips, p.clips[i]!, 0, 30);
  return { frame, at: pose(frame.transform, frame.parents ?? [], canvas) };
};

test('turning a null a quarter turn swings its layers to front and back', () => {
  const start = pair();
  const flat = posed(start.p, 0);
  assert.equal(flat.frame.turned, undefined);
  near(flat.at.origin[0], -250, 'left x');
  const turned = setParam(start.p, start.nullId, { prop: 'rotationY' }, 0, 90);
  const left = posed(turned, 0);
  const right = posed(turned, 1);
  assert.ok(left.frame.turned && right.frame.turned);
  near(left.at.origin[0], 0, 'left x');
  near(right.at.origin[0], 0, 'right x');
  near(Math.abs(left.at.origin[2]), 250, 'left depth');
  near(left.at.origin[2], -right.at.origin[2], 'mirrored depth');
  // Both have turned edge on, so there is nothing of a flat picture to see.
  assert.equal(flatten(left.at, canvas, 1000, 1777), null);
});

test('the nearer layer is drawn over the farther one, whatever the stack says', () => {
  const start = pair();
  for (const angle of [60, -60]) {
    const q = setParam(start.p, start.nullId, { prop: 'rotationY' }, 0, angle);
    const layers = [0, 1].map((i) => ({ i, frame: posed(q, i).frame }));
    const order = inDepthOrder(layers, canvas);
    const depths = order.map((l) => posed(q, l.i).at.origin[2]);
    assert.ok(depths[0]! > depths[1]!, `${angle}: ${depths}`);
    const front = onScreen(posed(q, order[1]!.i).at, canvas)!;
    const back = onScreen(posed(q, order[0]!.i).at, canvas)!;
    assert.ok(front.scale > 1 && back.scale < 1);
  }
});

test('the perspective matrix puts a layer where it belongs', () => {
  const start = pair();
  const q = setParam(start.p, start.nullId, { prop: 'rotationY' }, 0, 40);
  const { at } = posed(q, 0);
  const m = flatten(at, canvas, 1000, 1777)!;
  const map = (u: number, v: number) => {
    const w = m[12]! * u + m[13]! * v + m[15]!;
    return [(m[0]! * u + m[1]! * v + m[3]!) / w, (m[4]! * u + m[5]! * v + m[7]!) / w];
  };
  const middle = onScreen(at, canvas)!;
  near(map(0, 0)[0]!, middle.x, 'x');
  near(map(0, 0)[1]!, middle.y, 'y');
  // Turned, one side of the picture is taller on screen than the other.
  const tall = (u: number) => map(u, 888)[1]! - map(u, -888)[1]!;
  assert.ok(Math.abs(tall(-500) - tall(500)) > 50);
});

test('3D shapes are told which way they were turned', () => {
  const start = pair();
  const p = { ...start.p, clips: start.p.clips.map((c, i) => (i ? c : { ...c, effects: [{ id: 'e', type: 'cube3d', enabled: true, params: {} }] })) };
  const uniforms = describeLayer(p.clips, p.clips[0]!, 0, 30).passes[0]!.uniforms;
  assert.deepEqual([uniforms.basisX, uniforms.basisY, uniforms.basisZ], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
});

test('masks cut the layers under them, inside their own group', () => {
  const clips = [{ id: 'g', kind: 'group' }] as never[];
  const layer = (id: string, mask?: 'include' | 'exclude', groupId?: string) => ({ clip: { id, mask, groupId }, node: id });
  const run = (layers: ReturnType<typeof layer>[]) => applyMasks(layers, clips, (below, m, mode) => `${mode}(${below.join('+')} by ${m})`);
  assert.deepEqual(run([layer('a'), layer('b'), layer('m', 'include'), layer('c')]), ['include(a+b by m)', 'c']);
  assert.deepEqual(run([layer('a'), layer('b', undefined, 'g'), layer('m', 'exclude', 'g')]), ['a', 'exclude(b by m)']);
  // Nothing under it: the mask is simply not seen.
  assert.deepEqual(run([layer('m', 'include'), layer('a')]), ['a']);
  assert.deepEqual(run([layer('a'), layer('m', 'include'), layer('n', 'exclude')]), ['exclude(include(a by m) by n)']);
});

test('projects from before 3D turning still open', () => {
  const { p } = pair();
  const old = { ...p, schemaVersion: 6, clips: p.clips.map((c) => ({ ...c, transform: { ...c.transform, rotationX: undefined, rotationY: undefined } })) };
  assert.deepEqual(parseProject(JSON.stringify(old)).clips[0]!.transform.rotationY, { value: 0, keys: [] });
});

test('a typed number is kept within its limits', () => {
  assert.equal(typedNumber(' 12.34 ', -300, 300), 12.34);
  assert.equal(typedNumber('-25,5', -300, 300), -25.5);
  assert.equal(typedNumber('5000', 0, 100), 100);
  for (const bad of ['', '-', 'abc', '1.2.3']) assert.equal(typedNumber(bad, 0, 100), null, bad);
});
