/** Writes the sample projects the emulator test opens. Run: tsx tools/make-fixtures.ts */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Asset, Project, createProject } from '../src/core/model';
import { addAssets, setStart, trimEnd, trimStart } from '../src/core/timeline';
import { addEffect, setParam, toggleKeyframe } from '../src/core/edit';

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
  p = { ...p, id: 'smoke0', updatedAt: 20_000, revision: 1 };
  fs.mkdirSync(path.join(root, 'projects', p.id), { recursive: true });
  fs.writeFileSync(path.join(root, 'projects', p.id, 'project.json'), JSON.stringify(p));
}
