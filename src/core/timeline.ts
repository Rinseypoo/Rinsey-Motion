import { Asset, Clip, Project, defaultTransform, newId } from './model';

/** Pure edit operations. Each returns a new project, or the same object if nothing changed. */

export const IMAGE_DEFAULT_SECONDS = 3;
export const IMAGE_MAX_SECONDS = 600;

export interface PlacedClip extends Clip {
  startFrame: number;
}

export function placedClips(p: Project): PlacedClip[] {
  let start = 0;
  return p.clips.map((c) => {
    const placed = { ...c, startFrame: start };
    start += c.durationFrames;
    return placed;
  });
}

export function totalFrames(p: Project): number {
  return p.clips.reduce((sum, c) => sum + c.durationFrames, 0);
}

export function clampFrame(p: Project, frame: number): number {
  return Math.max(0, Math.min(Math.round(frame), totalFrames(p)));
}

/** Clip shown at a frame. The very end of the timeline shows the last clip. */
export function clipAt(p: Project, frame: number): PlacedClip | undefined {
  const placed = placedClips(p);
  return (
    placed.find((c) => frame >= c.startFrame && frame < c.startFrame + c.durationFrames) ??
    (frame >= totalFrames(p) ? placed[placed.length - 1] : undefined)
  );
}

export function sourceFrames(p: Project, asset: Asset): number {
  const seconds = asset.kind === 'image' ? IMAGE_MAX_SECONDS : asset.durationSec;
  return Math.max(1, Math.floor(seconds * p.fps + 1e-6));
}

export function addAssets(p: Project, assets: Asset[]): Project {
  if (assets.length === 0) return p;
  const map = { ...p.assets };
  const clips = [...p.clips];
  for (const a of assets) {
    map[a.id] = a;
    clips.push({
      id: newId('clip'),
      assetId: a.id,
      inFrame: 0,
      durationFrames: a.kind === 'image' ? IMAGE_DEFAULT_SECONDS * p.fps : sourceFrames(p, a),
      transform: defaultTransform(),
      effects: [],
    });
  }
  return { ...p, assets: map, clips };
}

const indexOf = (p: Project, id: string) => p.clips.findIndex((c) => c.id === id);

function replaceAt(p: Project, index: number, ...next: Clip[]): Project {
  const clips = [...p.clips];
  clips.splice(index, 1, ...next);
  return { ...p, clips };
}

/** Splits at a timeline frame strictly inside the clip. */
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
    { ...base, id: newId('clip'), inFrame: base.inFrame + offset, durationFrames: base.durationFrames - offset },
  );
}

/** Positive delta removes frames from the clip's start; negative brings them back. */
export function trimStart(p: Project, clipId: string, delta: number): Project {
  const i = indexOf(p, clipId);
  if (i < 0) return p;
  const c = p.clips[i]!;
  const asset = p.assets[c.assetId]!;
  // A still can be stretched at either end; its position only anchors keyframes.
  const min = asset.kind === 'image' ? c.durationFrames - sourceFrames(p, asset) : -c.inFrame;
  const d = Math.max(min, Math.min(Math.round(delta), c.durationFrames - 1));
  if (d === 0) return p;
  return replaceAt(p, i, {
    ...c,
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
  return replaceAt(p, i, c, { ...c, id: newId('clip') });
}

export function deleteClip(p: Project, clipId: string): Project {
  const i = indexOf(p, clipId);
  return i < 0 ? p : replaceAt(p, i);
}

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

export function formatTime(frame: number, fps: number): string {
  const seconds = Math.floor(frame / fps);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}:${two(frame % fps)}`;
}
