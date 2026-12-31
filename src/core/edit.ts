import { setCurve, setValue, toggleKey } from './anim';
import { effectDef } from './effects';
import { Animated, Clip, Curve, Effect, Project, TransformProp, defaultTransform, newId, still } from './model';
import { shapeName } from './shapes';

/** Clip-level edits. Frames passed here are source frames (clip.inFrame + offset). */

function updateClip(p: Project, clipId: string, change: (c: Clip) => Clip): Project {
  let changed = false;
  const clips = p.clips.map((c) => {
    if (c.id !== clipId) return c;
    const next = change(c);
    changed = changed || next !== c;
    return next;
  });
  return changed ? { ...p, clips } : p;
}

/** Changes a shape layer's color, or which shape it is. A name the app gave it follows the shape. */
export function setShape(p: Project, clipId: string, change: { shape?: string; fill?: string }): Project {
  return updateClip(p, clipId, (c) => {
    if (!c.shape) return c;
    const shape = change.shape ?? c.shape;
    const fill = change.fill ?? c.fill;
    if (shape === c.shape && fill === c.fill) return c;
    return { ...c, shape, fill, name: c.name === shapeName(c.shape) ? shapeName(shape) : c.name };
  });
}

/** Addresses one animatable number: a transform property or an effect parameter. */
export type Target = { prop: TransformProp } | { effectId: string; key: string };

export function animatedOf(clip: Clip, target: Target): Animated {
  if ('prop' in target) return clip.transform[target.prop];
  const effect = clip.effects.find((e) => e.id === target.effectId)!;
  const def = effectDef(effect.type)?.params.find((q) => q.key === target.key);
  return effect.params[target.key] ?? still(def?.def ?? 0);
}

function updateAnimated(p: Project, clipId: string, target: Target, change: (a: Animated) => Animated): Project {
  return updateClip(p, clipId, (c) => {
    const next = change(animatedOf(c, target));
    if ('prop' in target) return { ...c, transform: { ...c.transform, [target.prop]: next } };
    return {
      ...c,
      effects: c.effects.map((e) => (e.id === target.effectId ? { ...e, params: { ...e.params, [target.key]: next } } : e)),
    };
  });
}

export const setParam = (p: Project, clipId: string, target: Target, frame: number, v: number) =>
  updateAnimated(p, clipId, target, (a) => setValue(a, frame, v));

export const toggleKeyframe = (p: Project, clipId: string, targets: Target[], frame: number) =>
  targets.reduce((acc, t) => updateAnimated(acc, clipId, t, (a) => toggleKey(a, frame)), p);

export const setEase = (p: Project, clipId: string, targets: Target[], frame: number, curve: Curve) =>
  targets.reduce((acc, t) => updateAnimated(acc, clipId, t, (a) => setCurve(a, frame, curve)), p);

export const toggleMute = (p: Project, clipId: string) => updateClip(p, clipId, (c) => ({ ...c, muted: !c.muted }));

export const resetTransform = (p: Project, clipId: string) => updateClip(p, clipId, (c) => ({ ...c, transform: defaultTransform() }));

export function addEffect(p: Project, clipId: string, type: string): Project {
  const def = effectDef(type);
  if (!def) return p;
  const effect: Effect = {
    id: newId('fx'),
    type,
    enabled: true,
    params: Object.fromEntries(def.params.map((q) => [q.key, still(q.def)])),
  };
  return updateClip(p, clipId, (c) => ({ ...c, effects: [...c.effects, effect] }));
}

export const removeEffect = (p: Project, clipId: string, effectId: string) =>
  updateClip(p, clipId, (c) => ({ ...c, effects: c.effects.filter((e) => e.id !== effectId) }));

export const toggleEffect = (p: Project, clipId: string, effectId: string) =>
  updateClip(p, clipId, (c) => ({ ...c, effects: c.effects.map((e) => (e.id === effectId ? { ...e, enabled: !e.enabled } : e)) }));

export function moveEffect(p: Project, clipId: string, effectId: string, by: number): Project {
  return updateClip(p, clipId, (c) => {
    const from = c.effects.findIndex((e) => e.id === effectId);
    const to = from + by;
    if (from < 0 || to < 0 || to >= c.effects.length) return c;
    const effects = [...c.effects];
    effects.splice(to, 0, ...effects.splice(from, 1));
    return { ...c, effects };
  });
}

const everything = (clip: Clip): Animated[] => [...Object.values(clip.transform), ...clip.effects.flatMap((e) => Object.values(e.params))];

/** Source frames that have a keyframe, on the given properties or on any property of the clip. */
export function keyframeFrames(clip: Clip, targets?: Target[]): number[] {
  const all = targets ? targets.map((t) => animatedOf(clip, t)) : everything(clip);
  return [...new Set(all.flatMap((a) => a.keys.map((k) => k.f)))].sort((a, b) => a - b);
}

/**
 * Moves the keyframes at one source frame to another, on the given properties or on all of
 * them. A keyframe already at the destination is replaced.
 */
export function moveKeyframes(p: Project, clipId: string, targets: Target[] | undefined, from: number, to: number): Project {
  if (from === to) return p;
  const move = (a: Animated): Animated => {
    const moved = a.keys.find((k) => k.f === from);
    if (!moved) return a;
    const rest = a.keys.filter((k) => k.f !== from && k.f !== to);
    return { ...a, keys: [...rest, { ...moved, f: to }].sort((x, y) => x.f - y.f) };
  };
  if (targets) return targets.reduce((acc, t) => updateAnimated(acc, clipId, t, move), p);
  return updateClip(p, clipId, (c) => ({
    ...c,
    transform: Object.fromEntries(Object.entries(c.transform).map(([k, a]) => [k, move(a)])) as Clip['transform'],
    effects: c.effects.map((e) => ({ ...e, params: Object.fromEntries(Object.entries(e.params).map(([k, a]) => [k, move(a)])) })),
  }));
}
