/** Writes the sample projects the emulator test opens. Run: tsx tools/make-fixtures.ts */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Asset, Project, createProject } from '../src/core/model';
import { addAssets, setStart, trimEnd, trimStart } from '../src/core/timeline';
import { addEffect, setParam, toggleKeyframe } from '../src/core/edit';
import { addNull, linkTo } from '../src/core/layers';

const root = 'tests/fixtures/device';
const asset = (id: string, file: string, kind: Asset['kind'], width: number, height: number): Asset => ({
  id,
  kind,
  name: path.basename(file),
  file,
  width,
  height,
  durationSec: kind === 'video' ? 3 : 0,
  addedAt: 0,
});

function write(order: number, name: string, a: Asset, playhead: number, edit: (p: Project, clip: string) => Project = (p) => p) {
  let p = addAssets(createProject(name, { width: 1080, height: 1920, fps: 30 }, 1000), [a]);
  p = edit({ ...p, id: `smoke${order}`, updatedAt: 10_000 - order, revision: 1, view: { playheadFrame: playhead, pxPerSecond: 60 } }, p.clips[0]!.id);
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

const param = (p: Project, clip: string, type: string, key: string, v: number) => {
  const effect = p.clips[0]!.effects.find((e) => e.type === type)!;
  return setParam(p, clip, { effectId: effect.id, key }, 0, v);
};

write(1, 'Smoke still', asset('a1', 'media/still.png', 'image', 540, 960), 0, (p, c) => {
  p = setParam(p, c, { prop: 'scaleX' }, 0, 55);
  p = setParam(p, c, { prop: 'scaleY' }, 0, 55);
  p = addEffect(addEffect(p, c, 'tiles'), c, 'rgbsplit');
  return param(p, c, 'rgbsplit', 'amount', 3);
});
write(2, 'Smoke video', asset('a2', 'media/clip.mp4', 'video', 360, 640), 50);
write(3, 'Smoke turned', asset('a3', 'media/turned.mp4', 'video', 640, 360), 20);
write(4, 'Smoke effects', asset('a2', 'media/clip.mp4', 'video', 360, 640), 60, (p, c) => {
  p = addEffect(addEffect(addEffect(p, c, 'shake'), c, 'wave'), c, 'color');
  return param(p, c, 'color', 'saturation', -100);
});

// Three overlapping layers with sound, keyframes and effects, to be exported.
{
  const video = asset('a2', 'media/clip.mp4', 'video', 360, 640);
  const image = asset('a1', 'media/still.png', 'image', 540, 960);
  let p = addAssets(createProject('Smoke export', { width: 1080, height: 1920, fps: 30 }, 1000), [video, image]);
  // A small copy of the video in the top corner, over the first one.
  p = addAssets(p, [video], 10, 40);
  const [a, b, c] = [p.clips[0]!.id, p.clips[1]!.id, p.clips[2]!.id];
  p = setStart(trimEnd(trimStart(p, a, 15), a, -30), a, 0);
  p = setStart(trimEnd(p, b, -45), b, 30);
  p = trimEnd(p, c, -60);
  p = setParam(p, c, { prop: 'x' }, 0, -25);
  p = setParam(p, c, { prop: 'y' }, 0, -30);
  p = toggleKeyframe(p, a, [{ prop: 'x' }], 15);
  p = setParam(p, a, { prop: 'x' }, 59, 25);
  p = addEffect(p, a, 'rgbsplit');
  p = setParam(p, b, { prop: 'scaleX' }, 0, 60);
  p = setParam(p, b, { prop: 'scaleY' }, 0, 60);
  p = addEffect(addEffect(p, b, 'border'), b, 'shadow');
  const mover = addNull(p);
  p = linkTo(mover.project, [b], mover.id);
  p = setParam(p, mover.id, { prop: 'rotation' }, 0, 20);
  p = { ...p, id: 'smoke0', updatedAt: 20_000, revision: 1 };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

// Still pictures only, so the test phone stays quick enough to hold and drag. The middle one
// follows Null 2, which follows Null 1: it should appear turned and shifted left.
{
  const still = (id: string, name: string) => ({ ...asset(id, 'media/still.png', 'image', 540, 960), name });
  let p = addAssets(createProject('Smoke nulls', { width: 1080, height: 1920, fps: 30 }, 1000), [still('n1', 'back.png')]);
  p = addAssets(p, [still('n2', 'front.png')], 0, 45);
  p = addAssets(p, [still('n3', 'small.png')], 15, 30);
  const [back, front, small] = [p.clips[0]!.id, p.clips[1]!.id, p.clips[2]!.id];
  p = setParam(p, back, { prop: 'opacity' }, 0, 35);
  p = setParam(p, small, { prop: 'y' }, 0, 30);
  const one = addNull(p);
  const two = addNull(one.project);
  p = linkTo(linkTo(two.project, [two.id], one.id), [front], two.id);
  p = setParam(p, one.id, { prop: 'x' }, 0, -20);
  p = setParam(p, two.id, { prop: 'rotation' }, 0, 30);
  p = { ...p, id: 'smoke5', updatedAt: 9000, revision: 1, view: { playheadFrame: 30, pxPerSecond: 60 } };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

// The aura on a cut-out, and the two wipes on small pictures. The clover's size and position
// have keyframes of their own, which the test shows apart and drags.
{
  const still = (id: string, name: string, file = 'media/still.png') => ({ ...asset(id, file, 'image', 540, 960), name });
  let p = addAssets(createProject('Smoke aura', { width: 1080, height: 1920, fps: 30 }, 1000), [still('c1', 'clover.png', 'media/clover.png')]);
  p = addAssets(p, [still('c2', 'wiped.png')], 0, 28);
  p = addAssets(p, [still('c3', 'radial.png')], 0, 28);
  const [clover, wiped, radial] = [p.clips[0]!.id, p.clips[1]!.id, p.clips[2]!.id];
  p = addEffect(p, clover, 'aura');
  p = toggleKeyframe(p, clover, [{ prop: 'scaleX' }, { prop: 'scaleY' }], 0);
  p = setParam(setParam(p, clover, { prop: 'scaleX' }, 30, 90), clover, { prop: 'scaleY' }, 30, 90);
  p = toggleKeyframe(p, clover, [{ prop: 'x' }, { prop: 'y' }], 60);
  p = setParam(setParam(p, wiped, { prop: 'x' }, 0, -30), wiped, { prop: 'y' }, 0, -34);
  p = setParam(setParam(p, radial, { prop: 'x' }, 0, 30), radial, { prop: 'y' }, 0, -34);
  p = addEffect(addEffect(p, wiped, 'wipe'), radial, 'radialwipe');
  p = { ...p, id: 'smoke6', updatedAt: 19_000, revision: 1, view: { playheadFrame: 30, pxPerSecond: 60 } };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

// One small picture for every 3D effect, set out three by three.
{
  const shapes = ['flip3d', 'rot3d', 'swing3d', 'cube3d', 'box3d', 'sphere3d', 'cylinder3d', 'pyramid3d', 'extrude3d'];
  const still = (i: number, type: string) => {
    const file = type === 'extrude3d' ? 'media/clover.png' : 'media/still.png';
    return { ...asset(`d${i}`, file, 'image', 540, 960), name: `${type}.png` };
  };
  let p = createProject('Smoke 3d', { width: 1080, height: 1920, fps: 30 }, 1000);
  shapes.forEach((type, i) => {
    p = addAssets(p, [still(i, type)], 0, i === 0 ? undefined : 0);
    const clip = p.clips[p.clips.length - 1]!.id;
    p = setParam(setParam(p, clip, { prop: 'scaleX' }, 0, 32), clip, { prop: 'scaleY' }, 0, 32);
    p = setParam(setParam(p, clip, { prop: 'x' }, 0, ((i % 3) - 1) * 33), clip, { prop: 'y' }, 0, (Math.floor(i / 3) - 1) * 31);
    p = addEffect(p, clip, type);
    // A half turn would hide the flip, so it is stopped part of the way.
    if (type === 'flip3d') p = setParam(p, clip, { effectId: p.clips[p.clips.length - 1]!.effects[0]!.id, key: 'angle' }, 0, 50);
  });
  p = { ...p, id: 'smoke7', updatedAt: 18_000, revision: 1, view: { playheadFrame: 15, pxPerSecond: 60 } };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

// A cube, a sphere and two flat pictures following one null, which turns a quarter turn in 3D.
// The mask project has a clover cut out of its background, a heart shaped picture, and a
// turned one, and is exported to show that masks and 3D come out in the video.
{
  const still = (id: string, name: string, file = 'media/still.png') => ({ ...asset(id, file, 'image', 540, 960), name });
  const save = (p: Project, order: number) => {
    fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
    fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify({ ...p, updatedAt: 25_000 - order * 1000, revision: 1 }));
  };
  const top = (p: Project) => p.clips[p.clips.length - 1]!.id;
  const set = (p: Project, clip: string, values: Partial<Record<'x' | 'y' | 'scale', number>>) => {
    if (values.x !== undefined) p = setParam(p, clip, { prop: 'x' }, 0, values.x);
    if (values.y !== undefined) p = setParam(p, clip, { prop: 'y' }, 0, values.y);
    if (values.scale !== undefined) p = setParam(setParam(p, clip, { prop: 'scaleX' }, 0, values.scale), clip, { prop: 'scaleY' }, 0, values.scale);
    return p;
  };

  let p = createProject('Smoke turn', { width: 1080, height: 1920, fps: 30 }, 1000);
  const places: [string, number, number, number, string?][] = [
    ['cube.png', -24, -20, 48, 'cube3d'],
    ['ball.png', 24, -20, 48, 'sphere3d'],
    ['cardleft.png', -24, 20, 34],
    ['cardright.png', 24, 20, 34],
  ];
  places.forEach(([name, x, y, scale, effect], i) => {
    p = addAssets(p, [still(`t${i}`, name)], 0, i === 0 ? undefined : 0);
    p = set(p, top(p), { x, y, scale });
    if (effect) p = addEffect(p, top(p), effect);
  });
  const ids = p.clips.map((c) => c.id);
  const turner = addNull(p);
  p = linkTo(turner.project, ids, turner.id);
  p = toggleKeyframe(p, turner.id, [{ prop: 'rotationY' }], 0);
  p = setParam(p, turner.id, { prop: 'rotationY' }, 60, 90);
  save({ ...p, id: 'smoke8', view: { playheadFrame: 30, pxPerSecond: 60 } }, 7);

  p = addAssets(createProject('Smoke mask', { width: 1080, height: 1920, fps: 30 }, 1000), [still('m1', 'under.png')]);
  p = addAssets(p, [still('m2', 'clover.png', 'media/clover.png')], 0, 90);
  const cutter = top(p);
  p = { ...p, clips: p.clips.map((c) => (c.id === cutter ? { ...c, mask: 'exclude' as const } : c)) };
  p = addAssets(p, [still('m3', 'heart.png', 'media/still.png')], 0, 45);
  p = set(p, top(p), { x: -18, y: 30 });
  p = addEffect(p, top(p), 'shapemask');
  const heart = p.clips[p.clips.length - 1]!.effects[0]!.id;
  p = setParam(p, top(p), { effectId: heart, key: 'shape' }, 0, 2);
  p = addAssets(p, [still('m4', 'tilted.png')], 0, 34);
  p = set(p, top(p), { x: 24, y: -30 });
  const tilted = top(p);
  const holder = addNull(p);
  p = linkTo(holder.project, [tilted], holder.id);
  p = setParam(p, holder.id, { prop: 'rotationY' }, 0, 45);
  save({ ...p, id: 'smoke9', view: { playheadFrame: 15, pxPerSecond: 60 } }, 8);
}

// Eighteen seconds of layers with effects, long enough to time playing, dragging and swiping.
{
  const video = asset('a2', 'media/clip.mp4', 'video', 360, 640);
  const image = (id: string) => asset(id, 'media/still.png', 'image', 540, 960);
  let p = addAssets(createProject('Smoke long', { width: 1080, height: 1920, fps: 30 }, 1000), [video]);
  for (let i = 1; i < 6; i++) p = addAssets(p, [video]);
  const parts = p.clips.map((c) => c.id);
  p = addEffect(p, parts[0]!, 'rgbsplit');
  p = addEffect(p, parts[1]!, 'wave');
  for (let i = 0; i < 6; i++) {
    p = addAssets(p, [{ ...image(`s${i}`), name: `sticker${i}.png` }], i * 30, 22);
    const top = p.clips[p.clips.length - 1]!.id;
    p = setParam(setParam(p, top, { prop: 'x' }, 0, ((i % 3) - 1) * 30), top, { prop: 'y' }, 0, i < 3 ? -30 : 30);
    p = toggleKeyframe(p, top, [{ prop: 'rotation' }], 0);
    p = setParam(p, top, { prop: 'rotation' }, 89, 90);
  }
  p = { ...p, id: 'smoke12', updatedAt: 1, revision: 1, view: { playheadFrame: 0, pxPerSecond: 60 } };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}

// A video the size a phone records, with a key frame only every two seconds, which is what makes
// looking up a moment in it slow. Used to time swiping the timeline.
{
  const video = { ...asset('h1', 'media/heavy.mp4', 'video', 1080, 1920), durationSec: 8 };
  let p = addAssets(createProject('Smoke heavy', { width: 1080, height: 1920, fps: 30 }, 1000), [video]);
  p = { ...p, id: 'smoke13', updatedAt: 2, revision: 1, view: { playheadFrame: 0, pxPerSecond: 60 } };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}
