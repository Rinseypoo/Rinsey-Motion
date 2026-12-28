import { Animated, Clip, Effect, Project, Transform, TransformProp, defaultTransform, newId } from './model';
import { FileStore } from './storage';

/** A saved look: transform and effects, with keyframe times counted from the clip's start. */
export interface Preset {
  id: string;
  name: string;
  transform: Transform;
  effects: Effect[];
}

const shift = (a: Animated, by: number): Animated => ({
  value: a.value,
  keys: a.keys.map((k) => ({ ...k, f: k.f + by, curve: [...k.curve] })),
});

const shiftAll = (transform: Transform, effects: Effect[], by: number) => ({
  transform: Object.fromEntries(
    (Object.keys(transform) as TransformProp[]).map((k) => [k, shift(transform[k], by)]),
  ) as Transform,
  effects: effects.map((e) => ({ ...e, params: Object.fromEntries(Object.entries(e.params).map(([k, a]) => [k, shift(a, by)])) })),
});

export function presetFromClip(clip: Clip, name: string): Preset {
  return { id: newId('pre'), name: name.trim().slice(0, 60) || 'Preset', ...shiftAll(clip.transform, clip.effects, -clip.inFrame) };
}

/** Replaces the clip's transform and effects with editable copies of the preset's. */
export function applyPreset(p: Project, clipId: string, preset: Preset): Project {
  const clips = p.clips.map((c) => {
    if (c.id !== clipId) return c;
    // A preset saved by an earlier version lacks the newer properties.
    const look = shiftAll({ ...defaultTransform(), ...preset.transform }, preset.effects, c.inFrame);
    return { ...c, transform: look.transform, effects: look.effects.map((e) => ({ ...e, id: newId('fx') })) };
  });
  return { ...p, clips };
}

/** Small JSON lists (presets, recent effects) kept beside the projects. */
export function readList<T>(fs: FileStore, path: string): T[] {
  for (const candidate of [path, `${path}.tmp`]) {
    try {
      const data = JSON.parse(fs.read(candidate) ?? '') as unknown;
      if (Array.isArray(data)) return data as T[];
    } catch {
      // Try the other copy.
    }
  }
  return [];
}

export function writeList<T>(fs: FileStore, path: string, list: T[]): void {
  fs.write(`${path}.tmp`, JSON.stringify(list));
  fs.move(`${path}.tmp`, path);
}
