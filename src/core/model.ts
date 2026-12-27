export const SCHEMA_VERSION = 1;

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

/** Times are whole frames at the project frame rate, so edits are frame exact. */
export interface Clip {
  id: string;
  assetId: string;
  inFrame: number;
  durationFrames: number;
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
  /** Main track. Clips play back to back in array order. */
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
        !!data.assets[c.assetId] &&
        isCount(c.inFrame, 0) &&
        isCount(c.durationFrames, 1),
    );
  if (!ok) throw new Error('Project data is damaged');
  return data;
}
