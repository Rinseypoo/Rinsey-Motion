import { Asset, Clip, Project, defaultTransform, newId, still } from './model';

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

export function totalFrames(p: Project): number {
  return p.clips.reduce((end, c) => Math.max(end, c.start + c.durationFrames), 0);
}

export function clampFrame(p: Project, frame: number): number {
  return Math.max(0, Math.min(Math.round(frame), totalFrames(p)));
}

/** Clips on screen at a frame, bottom first. The very end of the timeline shows the last frame. */
export function clipsAt(p: Project, frame: number): PlacedClip[] {
  const total = totalFrames(p);
  const at = frame >= total ? total - 1 : frame;
  return placedClips(p).filter((c) => at >= c.startFrame && at < c.startFrame + c.durationFrames);
}

export function sourceFrames(p: Project, asset: Asset): number {
  const seconds = asset.kind === 'image' ? IMAGE_MAX_SECONDS : asset.durationSec;
  return Math.max(1, Math.floor(seconds * p.fps + 1e-6));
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

const indexOf = (p: Project, id: string) => p.clips.findIndex((c) => c.id === id);

function replaceAt(p: Project, index: number, ...next: Clip[]): Project {
  const clips = [...p.clips];
  clips.splice(index, 1, ...next);
  return { ...p, clips };
}

/** Splits at a timeline frame strictly inside the clip. The second part goes one layer up. */
export function splitClip(p: Project, clipId: string, frame: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = placedClips(p)[i]!;
  const offset = Math.round(frame) - c.startFrame;
  if (offset <= 0 || offset >= c.durationFrames) return p;
  const base = p.clips[i]!;
  return replaceAt(
    p,
    i,
    { ...base, durationFrames: offset },
    {
      ...base,
      id: newId('clip'),
      start: base.start + offset,
      inFrame: base.inFrame + offset,
      durationFrames: base.durationFrames - offset,
    },
  );
}

/** Positive delta removes frames from the clip's start; negative brings them back. */
export function trimStart(p: Project, clipId: string, delta: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  const asset = p.assets[c.assetId]!;
  // A still can be stretched at either end; its position only anchors keyframes.
  const inSource = asset.kind === 'image' ? c.durationFrames - sourceFrames(p, asset) : -c.inFrame;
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
  const max = sourceFrames(p, p.assets[c.assetId]!) - c.inFrame;
  const next = Math.max(1, Math.min(c.durationFrames + Math.round(delta), max));
  return next === c.durationFrames ? p : replaceAt(p, i, { ...c, durationFrames: next });
}

export function duplicateClip(p: Project, clipId: string): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  return replaceAt(p, i, c, { ...c, id: newId('clip'), start: c.start + c.durationFrames });
}

export function deleteClip(p: Project, clipId: string): Project {
  const i = indexOf(p, clipId);
  return i < 0 ? p : replaceAt(p, i);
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

/** Slides a clip along the timeline. */
export function setStart(p: Project, clipId: string, start: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const next = Math.max(0, Math.round(start));
  return next === p.clips[i]!.start ? p : replaceAt(p, i, { ...p.clips[i]!, start: next });
}

/**
 * Pulls a dragged clip onto a nearby edge: either of its ends can meet the playhead,
 * the start of the timeline, or the start or end of another clip.
 */
export function snapStart(p: Project, clipId: string, start: number, within: number, playhead: number): number {
  const clip = p.clips.find((c) => c.id === clipId);
  if (!clip) return start;
  const marks = [0, playhead, ...p.clips.filter((c) => c !== clip).flatMap((c) => [c.start, c.start + c.durationFrames])];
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
