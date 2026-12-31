import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setShape } from '../src/core/edit';
import { audioParts, frameLayers } from '../src/core/exportPlan';
import { createProject, parseProject } from '../src/core/model';
import { SHAPES, SHAPE_PAGES, ringArea, shapePath, typedColor } from '../src/core/shapes';
import * as T from '../src/core/timeline';

const empty = () => createProject('Shapes', { width: 1080, height: 1920, fps: 30 });

/** How many times the outlines go round a point, measured from the middle of the box. */
function winding(id: string, x: number, y: number): number {
  return SHAPES.find((s) => s.id === id)!
    .rings()
    .reduce((total, ring) => {
      let turns = 0;
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length]!;
        const left = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
        if (ay <= y && by > y && left > 0) turns++;
        else if (ay > y && by <= y && left < 0) turns--;
      });
      return total + turns;
    }, 0);
}

test('there are four pages of shapes, each with its own name', () => {
  assert.deepEqual(SHAPE_PAGES.map((p) => p.length), [18, 18, 18, 13]);
  assert.equal(new Set(SHAPES.map((s) => s.id)).size, SHAPES.length);
  assert.equal(new Set(SHAPES.map((s) => s.name)).size, SHAPES.length);
});

test('every shape stays inside its box and has something to fill', () => {
  for (const shape of SHAPES) {
    const rings = shape.rings();
    assert.ok(rings.length > 0, shape.id);
    for (const ring of rings) {
      assert.ok(Math.abs(ringArea(ring)) > 0.5, `${shape.id} has an empty outline`);
      for (const [x, y] of ring) assert.ok(Math.abs(x) <= 50 && Math.abs(y) <= 50, `${shape.id} leaves the box at ${x}, ${y}`);
    }
    assert.match(shapePath(shape.id), /^M[\d. LMZ]+Z$/, shape.id);
  }
});

test('holes are empty and overlapping pieces are not', () => {
  const holes: [string, number, number][] = [['ring', 0, 0], ['hexring', 0, 0], ['starline', 0, 3], ['pin', 0, -15], ['phone', 0, 0], ['window', 0, 10], ['key', -28, 0]];
  for (const [id, x, y] of holes) assert.equal(winding(id, x, y), 0, `${id} should be open at ${x}, ${y}`);
  const filled: [string, number, number][] = [['record', 0, 0], ['eye', 0, 0], ['cloud', 0, 5], ['petals6', 0, 0], ['cross', 0, 0], ['note', -4, 27], ['key', -8, 0]];
  for (const [id, x, y] of filled) assert.notEqual(winding(id, x, y), 0, `${id} should be filled at ${x}, ${y}`);
});

test('a shape is a layer of its own that survives saving', () => {
  const made = T.addShape(empty(), 'star', 15);
  const clip = made.project.clips[0]!;
  assert.deepEqual([clip.name, clip.start, clip.durationFrames, clip.transform.scaleX.value], ['Star', 15, 90, 50]);
  const back = parseProject(JSON.stringify(made.project));
  assert.deepEqual(back.clips, made.project.clips);
  assert.equal(T.totalFrames(back), 105);
  assert.deepEqual(T.clipsAt(back, 20).map((c) => c.shape), ['star']);
  assert.equal(frameLayers(back, 20, 30).length, 1);
  assert.equal(audioParts(back).length, 0);
  // Stretched like a picture, not limited by a file.
  assert.equal(T.trimEnd(back, clip.id, 600).clips[0]!.durationFrames, 690);
  assert.equal(T.splitClip(back, clip.id, 60).clips.length, 2);
});

test('changing a shape renames it unless it was given another name', () => {
  const made = T.addShape(empty(), 'star', 0);
  const red = setShape(made.project, made.id, { fill: '#EF4444' });
  assert.equal(red.clips[0]!.fill, '#EF4444');
  assert.equal(setShape(red, made.id, { fill: '#EF4444' }), red);
  assert.equal(setShape(red, made.id, { shape: 'heart' }).clips[0]!.name, 'Heart');
  const named = { ...red, clips: [{ ...red.clips[0]!, name: 'Logo' }] };
  assert.equal(setShape(named, made.id, { shape: 'heart' }).clips[0]!.name, 'Logo');
});

test('projects from before shapes still open', () => {
  const old = { ...empty(), schemaVersion: 7 };
  assert.equal(parseProject(JSON.stringify(old)).schemaVersion, 8);
  const lost = { ...empty(), clips: [{ ...T.addShape(empty(), 'star', 0).project.clips[0]!, shape: undefined }] };
  assert.throws(() => parseProject(JSON.stringify(lost)), /damaged/);
});

test('a typed color code is tidied, and nonsense is refused', () => {
  assert.equal(typedColor('#8b5cf6'), '#8B5CF6');
  assert.equal(typedColor(' abc '), '#AABBCC');
  assert.equal(typedColor('#12345'), null);
  assert.equal(typedColor('purple'), null);
});
