import { setCurve, setValue, toggleKey } from './anim';
import { effectDef } from './effects';
import { Animated, Clip, Curve, Effect, Project, TransformProp, defaultTransform, newId, still } from './model';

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

/** Source frames that have a keyframe on any property of the clip. */
export function keyframeFrames(clip: Clip): number[] {
  const all = [...Object.values(clip.transform), ...clip.effects.flatMap((e) => Object.values(e.params))];
  return [...new Set(all.flatMap((a) => a.keys.map((k) => k.f)))].sort((a, b) => a - b);
}
