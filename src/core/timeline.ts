import { isControl, isPicture, membersOf, nextName } from './layers';
import { Asset, Clip, Project, defaultTransform, newId, still } from './model';
import { SHAPE_FILL, shapeName } from './shapes';

/** Pure edit operations. Each returns a new project, or the same object if nothing changed. */

export const IMAGE_DEFAULT_SECONDS = 3;
export const IMAGE_MAX_SECONDS = 600;

export interface PlacedClip extends Clip {
  startFrame: number;
}

/** In layer order, bottom first. */
export function placedClips(p: Project): PlacedClip[] {
  return p.clips.map((c) => ({ ...c, startFrame: c.start }));
}

const endOf = (clips: Clip[]) => clips.reduce((end, c) => Math.max(end, c.start + c.durationFrames), 0);

/** Where the video ends. Nulls and groups show nothing, so they do not make it longer. */
export function totalFrames(p: Project): number {
  return endOf(p.clips.filter((c) => !isControl(c)));
}

/** How far the timeline has anything on it, nulls and groups included. */
export function extentFrames(p: Project): number {
  return endOf(p.clips);
}

export function clampFrame(p: Project, frame: number): number {
  return Math.max(0, Math.min(Math.round(frame), totalFrames(p)));
}

/** Pictures on screen at a frame, bottom first. The very end of the timeline shows the last frame. */
export function clipsAt(p: Project, frame: number): PlacedClip[] {
  const total = totalFrames(p);
  const at = frame >= total ? total - 1 : frame;
  return placedClips(p).filter((c) => isPicture(c) && at >= c.startFrame && at < c.startFrame + c.durationFrames);
}

export function sourceFrames(p: Project, asset: Asset): number {
  const seconds = asset.kind === 'image' ? IMAGE_MAX_SECONDS : asset.durationSec;
  return Math.max(1, Math.floor(seconds * p.fps + 1e-6));
}

/** The most frames a layer can be given. */
function longest(p: Project, c: Clip): number {
  const asset = p.assets[c.assetId];
  return asset ? sourceFrames(p, asset) : IMAGE_MAX_SECONDS * p.fps;
}

/**
 * Puts each file on its own layer above the others, one after another in time starting at `at`
 * (the end of the timeline unless given). `scale` shrinks them, for overlays.
 */
export function addAssets(p: Project, assets: Asset[], at = totalFrames(p), scale = 100): Project {
  if (assets.length === 0) return p;
  const map = { ...p.assets };
  const clips = [...p.clips];
  let start = Math.max(0, Math.round(at));
  for (const a of assets) {
    map[a.id] = a;
    const durationFrames = a.kind === 'image' ? IMAGE_DEFAULT_SECONDS * p.fps : sourceFrames(p, a);
    const transform = defaultTransform();
    transform.scaleX = still(scale);
    transform.scaleY = still(scale);
    clips.push({ id: newId('clip'), assetId: a.id, start, inFrame: 0, durationFrames, transform, effects: [] });
    start += durationFrames;
  }
  return { ...p, assets: map, clips };
}

/** Puts a shape on a new layer above the others, at half the screen's width. */
export function addShape(p: Project, shape: string, at: number): { project: Project; id: string } {
  const transform = defaultTransform();
  transform.scaleX = still(50);
  transform.scaleY = still(50);
  const added: Clip = {
    id: newId('clip'),
    assetId: '',
    shape,
    fill: SHAPE_FILL,
    name: shapeName(shape),
    start: Math.max(0, Math.round(at)),
    inFrame: 0,
    durationFrames: IMAGE_DEFAULT_SECONDS * p.fps,
    transform,
    effects: [],
  };
  return { project: { ...p, clips: [...p.clips, added] }, id: added.id };
}

/**
 * A shape that cuts only one layer. It goes just above that layer, lasts as long as it does,
 * and starts in the middle of it.
 */
export function addMaskShape(p: Project, targetId: string, shape: string): { project: Project; id: string | null } {
  const i = indexOf(p, targetId);
  const target = p.clips[i];
  if (!target || !isPicture(target) || target.mask) return { project: p, id: null };
  const { x, y, scaleX } = target.transform;
  const transform = defaultTransform();
  transform.x = still(x.value);
  transform.y = still(y.value);
  transform.scaleX = still(Math.round(scaleX.value * 0.7));
  transform.scaleY = still(Math.round(scaleX.value * 0.7));
  const added: Clip = {
    id: newId('clip'),
    assetId: '',
    shape,
    fill: '#FFFFFF',
    name: `${shapeName(shape)} mask`,
    mask: 'include',
    maskFor: targetId,
    parentId: target.parentId,
    groupId: target.groupId,
    start: target.start,
    inFrame: 0,
    durationFrames: target.durationFrames,
    transform,
    effects: [],
  };
  const clips = [...p.clips];
  clips.splice(i + 1, 0, added);
  return { project: { ...p, clips }, id: added.id };
}

const indexOf = (p: Project, id: string) => p.clips.findIndex((c) => c.id === id);

function replaceAt(p: Project, index: number, ...next: Clip[]): Project {
  const clips = [...p.clips];
  clips.splice(index, 1, ...next);
  return { ...p, clips };
}

/** Splits at a timeline frame strictly inside the clip. The second part goes one layer up. */
export function splitClip(p: Project, clipId: string, frame: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0 || isControl(p.clips[i]!)) return p;
  const c = placedClips(p)[i]!;
  const offset = Math.round(frame) - c.startFrame;
  if (offset <= 0 || offset >= c.durationFrames) return p;
  const base = p.clips[i]!;
  const second: Clip = {
    ...base,
    id: newId('clip'),
    start: base.start + offset,
    inFrame: base.inFrame + offset,
    durationFrames: base.durationFrames - offset,
  };
  const split = replaceAt(p, i, { ...base, durationFrames: offset }, second);
  // Masks made for this layer are cut at the same moment, so both parts keep theirs.
  const at = base.start + offset;
  const clips = split.clips.flatMap((m): Clip[] => {
    if (m.maskFor !== clipId || m.start + m.durationFrames <= at) return [m];
    if (m.start >= at) return [{ ...m, maskFor: second.id }];
    const first = at - m.start;
    return [
      { ...m, durationFrames: first },
      { ...m, id: newId('clip'), maskFor: second.id, start: at, inFrame: m.inFrame + first, durationFrames: m.durationFrames - first },
    ];
  });
  return { ...split, clips };
}

/** Positive delta removes frames from the clip's start; negative brings them back. */
export function trimStart(p: Project, clipId: string, delta: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  // A group spans what was put in it, so it has no length of its own to change.
  if (c.kind === 'group') return p;
  // A still or a null can be stretched at either end; its position only anchors keyframes.
  const inSource = p.assets[c.assetId]?.kind === 'video' ? -c.inFrame : c.durationFrames - longest(p, c);
  // The end stays put, so the start cannot go back past the beginning of the timeline.
  const min = Math.max(inSource, -c.start);
  const d = Math.max(min, Math.min(Math.round(delta), c.durationFrames - 1));
  if (d === 0) return p;
  return replaceAt(p, i, {
    ...c,
    start: c.start + d,
    inFrame: Math.max(0, c.inFrame + d),
    durationFrames: c.durationFrames - d,
  });
}

/** Positive delta lengthens the clip's end, limited by the source length. */
export function trimEnd(p: Project, clipId: string, delta: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  if (c.kind === 'group') return p;
  const max = longest(p, c) - c.inFrame;
  const next = Math.max(1, Math.min(c.durationFrames + Math.round(delta), max));
  return next === c.durationFrames ? p : replaceAt(p, i, { ...c, durationFrames: next });
}

/** The copy follows the original in time. A group is copied with everything in it. */
export function duplicateClip(p: Project, clipId: string): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const original = p.clips[i]!;
  const own = [original, ...membersOf(p.clips, clipId)];
  // The masks made for a copied layer are copied with it.
  const all = [...own, ...p.clips.filter((c) => c.maskFor && !own.includes(c) && own.some((o) => o.id === c.maskFor))];
  const ids = new Map(all.map((c) => [c.id, newId('clip')]));
  const taken = [...p.clips];
  const copies = p.clips
    .filter((c) => ids.has(c.id))
    .map((c) => {
      const copy: Clip = { ...c, id: ids.get(c.id)!, start: c.start + original.durationFrames };
      // Links inside the copy point at the copies; links to anything outside stay as they were.
      if (c.parentId && ids.has(c.parentId)) copy.parentId = ids.get(c.parentId);
      if (c.groupId && ids.has(c.groupId)) copy.groupId = ids.get(c.groupId);
      if (c.maskFor && ids.has(c.maskFor)) copy.maskFor = ids.get(c.maskFor);
      if (c.kind) copy.name = nextName(taken, c.kind);
      taken.push(copy);
      return copy;
    });
  const top = Math.max(...all.map((c) => p.clips.indexOf(c)));
  return { ...p, clips: [...p.clips.slice(0, top + 1), ...copies, ...p.clips.slice(top + 1)] };
}

/**
 * Deleting a group deletes what is in it. Layers that followed a deleted null are handed to
 * whatever the null followed.
 */
export function deleteClip(p: Project, clipId: string): Project {
  const target = p.clips[indexOf(p, clipId)];
  if (!target) return p;
  const gone = new Set([clipId, ...(target.kind === 'group' ? membersOf(p.clips, clipId).map((c) => c.id) : [])]);
  // A group with nothing left in it goes too.
  for (let id = target.groupId; id; ) {
    const group = p.clips.find((c) => c.id === id);
    if (!group || p.clips.some((c) => c.groupId === id && !gone.has(c.id))) break;
    gone.add(id);
    id = group.groupId;
  }
  // A mask made for a layer goes with it.
  for (const c of p.clips) if (c.maskFor && gone.has(c.maskFor)) gone.add(c.id);
  const survivor = (id: string | undefined, key: 'parentId' | 'groupId') => {
    while (id && gone.has(id)) id = p.clips.find((c) => c.id === id)?.[key];
    return id;
  };
  const clips = p.clips
    .filter((c) => !gone.has(c.id))
    .map((c) => {
      const parentId = survivor(c.parentId, 'parentId');
      const groupId = survivor(c.groupId, 'groupId');
      return parentId === c.parentId && groupId === c.groupId ? c : { ...c, parentId, groupId };
    });
  return { ...p, clips };
}

/** Audio layers playing at a frame. */
export function soundsAt(p: Project, frame: number): PlacedClip[] {
  return placedClips(p).filter((c) => c.kind === 'audio' && frame >= c.startFrame && frame < c.startFrame + c.durationFrames);
}

/**
 * Takes a video's sound out onto its own layer, just below it and lined up with it, and
 * silences the video so it is not heard twice.
 */
export function extractAudio(p: Project, clipId: string): { project: Project; id: string | null } {
  const i = indexOf(p, clipId);
  const c = p.clips[i];
  if (!c || !isPicture(c) || p.assets[c.assetId]?.kind !== 'video') return { project: p, id: null };
  const sound: Clip = {
    id: newId('clip'),
    assetId: c.assetId,
    kind: 'audio',
    name: nextName(p.clips, 'audio'),
    start: c.start,
    inFrame: c.inFrame,
    durationFrames: c.durationFrames,
    transform: defaultTransform(),
    effects: [],
  };
  if (c.groupId) sound.groupId = c.groupId;
  const clips = [...p.clips];
  clips.splice(i, 1, sound, { ...c, muted: true });
  return { project: { ...p, clips }, id: sound.id };
}

/** Changes which layer a clip is on. 0 is the bottom. */
export function moveClip(p: Project, clipId: string, toIndex: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const to = Math.max(0, Math.min(toIndex, p.clips.length - 1));
  if (to === i) return p;
  const clips = [...p.clips];
  const [c] = clips.splice(i, 1);
  clips.splice(to, 0, c!);
  return { ...p, clips };
}

/** Slides a clip along the timeline. A group takes what is in it along. */
export function setStart(p: Project, clipId: string, start: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  const moving = new Set([clipId, ...(c.kind === 'group' ? membersOf(p.clips, clipId).map((m) => m.id) : [])]);
  // A mask made for a layer keeps its place against it.
  for (const o of p.clips) if (o.maskFor && moving.has(o.maskFor)) moving.add(o.id);
  const earliest = Math.min(...p.clips.filter((o) => moving.has(o.id)).map((o) => o.start));
  const by = Math.max(-earliest, Math.round(start) - c.start);
  if (by === 0) return p;
  return { ...p, clips: p.clips.map((o) => (moving.has(o.id) ? { ...o, start: o.start + by } : o)) };
}

/**
 * Pulls a dragged clip onto a nearby edge: either of its ends can meet the playhead,
 * the start of the timeline, or the start or end of another clip.
 */
export function snapStart(p: Project, clipId: string, start: number, within: number, playhead: number): number {
  const clip = p.clips.find((c) => c.id === clipId);
  if (!clip) return start;
  const own = new Set([clipId, ...membersOf(p.clips, clipId).map((c) => c.id)]);
  const marks = [0, playhead, ...p.clips.filter((c) => !own.has(c.id)).flatMap((c) => [c.start, c.start + c.durationFrames])];
  let best = start;
  let distance = within;
  for (const mark of marks) {
    for (const candidate of [mark, mark - clip.durationFrames]) {
      const d = Math.abs(candidate - start);
      if (candidate >= 0 && d <= distance) {
        best = candidate;
        distance = d;
      }
    }
  }
  return Math.max(0, Math.round(best));
}

export function formatTime(frame: number, fps: number): string {
  const seconds = Math.floor(frame / fps);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}:${two(frame % fps)}`;
}
