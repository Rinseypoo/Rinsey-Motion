import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Asset, createProject, parseProject } from '../src/core/model';
import * as T from '../src/core/timeline';
import { commit, redo, startHistory, undo } from '../src/core/history';
import { FileStore, MediaLibrary, ProjectRepository, SettingsStore } from '../src/core/storage';
import { Autosaver } from '../src/core/autosave';
import { canvasFor } from '../src/core/canvas';
import { tempStore } from './nodeStore';

const video: Asset = { id: 'a1', kind: 'video', name: 'v.mp4', file: 'media/a1.mp4', width: 1920, height: 1080, durationSec: 10, addedAt: 0 };
const image: Asset = { ...video, id: 'a2', kind: 'image', file: 'media/a2.png', durationSec: 0 };
const canvas = { width: 1080, height: 1920, fps: 30 as const };
const fresh = () => T.addAssets(createProject('Edit', canvas), [video, image]);

test('import places clips back to back', () => {
  const p = fresh();
  assert.deepEqual(T.placedClips(p).map((c) => [c.startFrame, c.durationFrames]), [[0, 300], [300, 90]]);
  assert.equal(T.totalFrames(p), 390);
  const shown = (frame: number) => T.clipsAt(p, frame).map((c) => c.assetId);
  assert.deepEqual(shown(299), ['a1']);
  assert.deepEqual(shown(300), ['a2']);
  assert.deepEqual(shown(390), ['a2']);
});

test('split keeps source continuity and ignores edges', () => {
  const p = fresh();
  const id = p.clips[0]!.id;
  const s = T.splitClip(p, id, 100);
  assert.deepEqual(s.clips.slice(0, 2).map((c) => [c.inFrame, c.durationFrames]), [[0, 100], [100, 200]]);
  assert.equal(T.splitClip(p, id, 0), p);
  assert.equal(T.splitClip(p, id, 300), p);
});

test('trim stays inside the source', () => {
  const p = fresh();
  const [v, i] = p.clips;
  assert.equal(T.trimEnd(p, v!.id, 500), p);
  assert.equal(T.trimStart(p, v!.id, -5), p);
  const t = T.trimStart(p, v!.id, 30);
  assert.deepEqual([t.clips[0]!.inFrame, t.clips[0]!.durationFrames], [30, 270]);
  assert.equal(T.trimStart(t, v!.id, -999).clips[0]!.durationFrames, 300);
  assert.equal(T.trimEnd(p, v!.id, -999).clips[0]!.durationFrames, 1);
  assert.equal(T.trimEnd(p, i!.id, 60).clips[1]!.durationFrames, 150);
  assert.equal(T.trimStart(p, i!.id, -30).clips[1]!.durationFrames, 120);
});

test('duplicate, move, delete', () => {
  const p = fresh();
  const id = p.clips[1]!.id;
  assert.equal(T.duplicateClip(p, id).clips.length, 3);
  assert.equal(T.moveClip(p, id, 0).clips[0]!.id, id);
  assert.equal(T.moveClip(p, id, 9), p);
  assert.equal(T.deleteClip(p, id).clips.length, 1);
});

test('layers overlap, and the bottom one is listed first', () => {
  const p = fresh();
  const [a, b] = [p.clips[0]!.id, p.clips[1]!.id];
  const over = T.setStart(p, b, 100);
  assert.deepEqual(T.clipsAt(over, 120).map((c) => c.id), [a, b]);
  assert.equal(T.totalFrames(over), 300);
  assert.deepEqual(T.clipsAt(T.moveClip(over, b, 0), 120).map((c) => c.id), [b, a]);
  assert.equal(T.setStart(p, b, -50).clips[1]!.start, 0);
  // A gap between layers shows nothing.
  assert.deepEqual(T.clipsAt(T.setStart(p, b, 400), 350), []);
});

test('split, duplicate and overlay step up a layer like a staircase', () => {
  const p = fresh();
  const id = p.clips[0]!.id;
  assert.deepEqual(T.splitClip(p, id, 100).clips.map((c) => c.start), [0, 100, 300]);
  assert.deepEqual(T.duplicateClip(p, id).clips.map((c) => c.start), [0, 300, 300]);
  const overlay = T.addAssets(p, [image, image], 45, 50).clips.slice(2);
  assert.deepEqual(overlay.map((c) => [c.start, c.transform.scaleX.value]), [[45, 50], [135, 50]]);
});

test('trimming the start keeps the end where it was', () => {
  const p = fresh();
  const [v, i] = p.clips;
  assert.equal(T.trimStart(p, v!.id, 30).clips[0]!.start, 30);
  // It cannot be pulled back past the start of the timeline.
  assert.equal(T.trimStart(p, i!.id, -999).clips[1]!.start, 0);
  assert.equal(T.trimStart(p, i!.id, -999).clips[1]!.durationFrames, 390);
});

test('a dragged layer snaps to edges and the playhead', () => {
  const p = fresh();
  const b = p.clips[1]!.id;
  assert.equal(T.snapStart(p, b, 296, 8, 50), 300);
  assert.equal(T.snapStart(p, b, 53, 8, 50), 50);
  assert.equal(T.snapStart(p, b, 213, 8, 50), 210); // its end meets the end of the first clip
  assert.equal(T.snapStart(p, b, 130, 8, 50), 130);
});

test('projects from before layers open with clips back to back', () => {
  const p = fresh();
  const old = { ...p, schemaVersion: 3, clips: p.clips.map(({ start: _start, ...c }) => c) };
  assert.deepEqual(parseProject(JSON.stringify(old)).clips.map((c) => c.start), [0, 300]);
});

test('undo and redo keep the current view', () => {
  const p = fresh();
  let h = commit(startHistory(p), T.deleteClip(p, p.clips[0]!.id));
  h = { ...h, present: { ...h.present, view: { playheadFrame: 7, pxPerSecond: 90 } } };
  h = undo(h);
  assert.equal(h.present.clips.length, 2);
  assert.equal(h.present.view.playheadFrame, 7);
  assert.equal(redo(h).present.clips.length, 1);
});

test('project reopens exactly as left', () => {
  const { store } = tempStore();
  const p = { ...fresh(), view: { playheadFrame: 42, pxPerSecond: 120 } };
  const saved = new ProjectRepository(store).save(p);
  assert.deepEqual(new ProjectRepository(store).load(p.id), saved);
});

test('rename, duplicate, delete', () => {
  const { store } = tempStore();
  const repo = new ProjectRepository(store);
  const p = repo.save(fresh());
  repo.rename(p.id, '  AMV  ');
  const copy = repo.duplicate(p.id);
  assert.equal(copy.name, 'AMV copy');
  assert.notEqual(copy.id, p.id);
  assert.equal(repo.list().length, 2);
  repo.delete(p.id);
  assert.deepEqual(repo.list().map((e) => e.id), [copy.id]);
});

test('a crash at any save step loses at most the change being written', () => {
  for (const failing of ['write', 'copy', 'move'] as const) {
    const { store } = tempStore();
    const good = new ProjectRepository(store).save(fresh());
    const crashing: FileStore = {
      ...store,
      [failing]: (a: string, b: string) => {
        if (failing === 'write') store.write(a, b.slice(0, 20)); // truncated file
        throw new Error('crash');
      },
    };
    assert.throws(() => new ProjectRepository(crashing).save({ ...good, name: 'New' }));
    const back = new ProjectRepository(store).load(good.id);
    // After a completed temp write the new version is recovered; before it, the old one.
    assert.equal(back.name, failing === 'write' ? 'Edit' : 'New', failing);
  }
});

test('damaged main file falls back to the backup and is not copied over it', () => {
  const { store, root } = tempStore();
  const repo = new ProjectRepository(store);
  const a = repo.save(fresh());
  repo.save({ ...a, name: 'Second' });
  const file = path.join(root, 'projects', a.id, 'project.json');
  fs.writeFileSync(file, '{broken');
  const recovered = repo.load(a.id);
  assert.equal(recovered.name, 'Edit');
  repo.save(recovered);
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).name, 'Edit');
});

test('unreadable and newer projects are reported, not hidden', () => {
  const { store } = tempStore();
  const repo = new ProjectRepository(store);
  const p = repo.save(fresh());
  store.write(`projects/${p.id}/project.json`, JSON.stringify({ ...p, schemaVersion: 99 }));
  assert.match(repo.list()[0]!.problem!, /newer version/);
  assert.throws(() => parseProject('{}'));
});

test('media in use cannot be removed from the library', () => {
  const { store, root } = tempStore();
  const repo = new ProjectRepository(store);
  const lib = new MediaLibrary(store);
  store.write(video.file, 'x');
  lib.add([video]);
  const p = repo.save(fresh());
  assert.deepEqual(lib.remove(video.id, repo), ['Edit']);
  repo.delete(p.id);
  assert.deepEqual(lib.remove(video.id, repo), []);
  assert.equal(fs.existsSync(path.join(root, video.file)), false);
  assert.equal(lib.list().length, 0);
});

test('autosave writes on flush and survives undo to an older snapshot', () => {
  const { store } = tempStore();
  const repo = new ProjectRepository(store);
  const first = repo.save(createProject('Edit', canvas));
  const saver = new Autosaver(repo, first, () => {});
  saver.schedule(T.addAssets(first, [video]));
  saver.flush();
  saver.schedule(first); // undo
  saver.flush();
  assert.equal(repo.load(first.id).clips.length, 0);
  assert.equal(repo.load(first.id).revision, 3);
});

test('settings persist', () => {
  const { store } = tempStore();
  new SettingsStore(store).save({ defaultCanvas: { width: 1920, height: 1080, fps: 60 } });
  assert.equal(new SettingsStore(store).load().defaultCanvas.fps, 60);
});

test('canvas sizes', () => {
  assert.deepEqual(canvasFor('9:16', 1080, 30), { width: 1080, height: 1920, fps: 30 });
  assert.deepEqual(canvasFor('16:9', 2160, 24), { width: 3840, height: 2160, fps: 24 });
  assert.deepEqual(canvasFor('4:5', 720, 60), { width: 720, height: 900, fps: 60 });
});
