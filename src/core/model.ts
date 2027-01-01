export const SCHEMA_VERSION = 8;

export type AssetKind = 'video' | 'image';
export type Fps = 24 | 30 | 60;

export interface Asset {
  id: string;
  kind: AssetKind;
  name: string;
  /** Path relative to the app's storage root. Never absolute: iOS moves the root on updates. */
  file: string;
  width: number;
  height: number;
  /** Source length in seconds. 0 for still images. */
  durationSec: number;
  addedAt: number;
}

/** Cubic bezier x1, y1, x2, y2 for the segment that starts at a keyframe. */
export type Curve = [number, number, number, number];

export interface Keyframe {
  /** Source frame of the clip, so animation stays put through trims and splits. */
  f: number;
  v: number;
  curve: Curve;
}

/** A number that is constant, or animated once it has keyframes (kept sorted by frame). */
export interface Animated {
  value: number;
  keys: Keyframe[];
}

export const TRANSFORM_DEFAULTS = {
  x: 0,
  y: 0,
  /** Depth, used by nulls and groups. Positive is nearer the viewer. */
  z: 0,
  scaleX: 100,
  scaleY: 100,
  rotation: 0,
  /** Tilting and turning in 3D, used by nulls and groups. */
  rotationX: 0,
  rotationY: 0,
  opacity: 100,
  anchorX: 0,
  anchorY: 0,
};
export type TransformProp = keyof typeof TRANSFORM_DEFAULTS;
export type Transform = Record<TransformProp, Animated>;

export const still = (value: number): Animated => ({ value, keys: [] });

export function defaultTransform(): Transform {
  const entries = Object.entries(TRANSFORM_DEFAULTS).map(([k, v]) => [k, still(v)]);
  return Object.fromEntries(entries) as Transform;
}

export interface Effect {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, Animated>;
}

/** Times are whole frames at the project frame rate, so edits are frame exact. */
export interface Clip {
  id: string;
  /** Empty for shapes, nulls and groups, which have no file of their own. */
  assetId: string;
  /** Which built-in shape this layer draws, instead of a file. */
  shape?: string;
  /** The shape's color, as "#RRGGBB". */
  fill?: string;
  /**
   * A null or a group only moves other layers. An audio layer is the sound alone of its video
   * file. Absent for video and pictures.
   */
  kind?: 'null' | 'group' | 'audio';
  /** What a shape, null, group or audio layer is called. */
  name?: string;
  /** The null this layer follows. */
  parentId?: string;
  /** The group this layer is in. */
  groupId?: string;
  /** Timeline frame it begins at. */
  start: number;
  inFrame: number;
  durationFrames: number;
  transform: Transform;
  effects: Effect[];
  /** Makes this layer a mask for the layers under it, instead of being drawn. */
  mask?: 'include' | 'exclude';
  /** For a mask: the one layer it cuts. Absent for a mask that cuts everything under it. */
  maskFor?: string;
  /** Silences the clip's own sound, in the preview and in exports. */
  muted?: boolean;
}

export interface ViewState {
  playheadFrame: number;
  pxPerSecond: number;
}

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  revision: number;
  width: number;
  height: number;
  fps: Fps;
  /** One clip per layer, bottom first. Later clips are drawn over earlier ones. */
  clips: Clip[];
  /** Copies of the asset records used, so a project does not depend on the library index. */
  assets: Record<string, Asset>;
  view: ViewState;
}

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

export interface Canvas {
  width: number;
  height: number;
  fps: Fps;
}

export function createProject(name: string, canvas: Canvas, now = Date.now()): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('prj'),
    name: cleanName(name),
    createdAt: now,
    updatedAt: now,
    revision: 0,
    width: canvas.width,
    height: canvas.height,
    fps: canvas.fps,
    clips: [],
    assets: {},
    view: { playheadFrame: 0, pxPerSecond: 60 },
  };
}

export function cleanName(name: string): string {
  const n = name.trim().slice(0, 80);
  return n.length > 0 ? n : 'Untitled';
}

export class UnsupportedVersionError extends Error {}

const isCount = (n: unknown, min: number): boolean =>
  typeof n === 'number' && Number.isInteger(n) && n >= min;

/** Validates stored JSON. Future schema migrations go here, one step per version. */
export function parseProject(text: string): Project {
  const data = JSON.parse(text) as Project;
  if (typeof data !== 'object' || data === null) throw new Error('Not a project');
  if (data.schemaVersion > SCHEMA_VERSION) {
    throw new UnsupportedVersionError('Project was saved by a newer version of the app');
  }
  // Version 1 had no transforms or effects.
  if (data.schemaVersion === 1 && Array.isArray(data.clips)) {
    data.clips = data.clips.map((c) => ({ ...c, transform: defaultTransform(), effects: [] }));
    data.schemaVersion = 2;
  }
  // Version 3 added per-clip mute, which is off unless stored.
  if (data.schemaVersion === 2) data.schemaVersion = 3;
  // Version 4 added layers. Before it, clips played back to back.
  if (data.schemaVersion === 3 && Array.isArray(data.clips)) {
    let start = 0;
    data.clips = data.clips.map((c) => {
      const placed = { ...c, start };
      start += c.durationFrames;
      return placed;
    });
    data.schemaVersion = 4;
  }
  // Version 5 added nulls, groups and links, none of which older projects have.
  if (data.schemaVersion === 4) data.schemaVersion = 5;
  // Version 6 added depth and audio layers.
  if (data.schemaVersion === 5 && Array.isArray(data.clips)) {
    data.clips = data.clips.map((c) => ({ ...c, transform: { ...c.transform, z: c.transform?.z ?? still(0) } }));
    data.schemaVersion = 6;
  }
  // Version 7 added turning in 3D, and masks.
  if (data.schemaVersion === 6 && Array.isArray(data.clips)) {
    data.clips = data.clips.map((c) => ({ ...c, transform: { ...c.transform, rotationX: still(0), rotationY: still(0) } }));
    data.schemaVersion = 7;
  }
  // Version 8 added shapes, which older projects have none of.
  if (data.schemaVersion === 7) data.schemaVersion = 8;
  const ok =
    data.schemaVersion === SCHEMA_VERSION &&
    typeof data.id === 'string' &&
    typeof data.name === 'string' &&
    typeof data.width === 'number' &&
    typeof data.height === 'number' &&
    [24, 30, 60].includes(data.fps) &&
    isCount(data.revision, 0) &&
    typeof data.assets === 'object' &&
    data.assets !== null &&
    typeof data.view === 'object' &&
    data.view !== null &&
    Array.isArray(data.clips) &&
    data.clips.every(
      (c) =>
        typeof c.id === 'string' &&
        (c.kind === 'null' ||
          c.kind === 'group' ||
          (c.kind === undefined && typeof c.shape === 'string') ||
          ((c.kind === undefined || c.kind === 'audio') && !!data.assets[c.assetId])) &&
        isCount(c.start, 0) &&
        isCount(c.inFrame, 0) &&
        isCount(c.durationFrames, 1) &&
        typeof c.transform === 'object' &&
        Array.isArray(c.effects),
    );
  if (!ok) throw new Error('Project data is damaged');
  return data;
}
