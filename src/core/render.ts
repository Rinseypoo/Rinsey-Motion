import { valueAt } from './anim';
import { effectDef, uniformName } from './effects';
import { carriers } from './layers';
import { isTurned } from './space';
import { Clip, TRANSFORM_DEFAULTS, TransformProp } from './model';

export type Placement = Record<TransformProp, number>;

export interface ShaderPass {
  type: string;
  uniforms: Record<string, number | number[]>;
}

/** Everything needed to draw one clip at one frame. Preview now, export later. */
export interface FrameDescription {
  /** x, y and anchors are percentages of the canvas; scales and opacity are percentages. */
  transform: Placement;
  passes: ShaderPass[];
  /** Gaussian radius as a percentage of canvas width. Applied after the shader passes. */
  blur: number;
  /** Seconds since the clip started. */
  time: number;
  /** How the nulls and groups carrying this layer are placed, outermost first. */
  parents?: Placement[];
  /** How much bigger depth makes the layer, about the middle of the screen. Absent for 1. */
  depth?: number;
  /** Something carrying the layer is tilted or turned, so it is drawn in 3D. */
  turned?: boolean;
}

/** How far the viewer is from the screen, in the units of Z. */
const EYE = 100;

/** Perspective: a layer at Z looks this much bigger. Zero once it has passed the viewer. */
export function depthScale(z: number): number {
  return z >= EYE - 1 ? 0 : EYE / (EYE - z);
}

const TAU = Math.PI * 2;

export function waveValue(shape: number, radians: number): number {
  const turn = ((radians / TAU) % 1 + 1) % 1;
  if (shape === 1) return turn < 0.5 ? 1 : -1;
  if (shape === 2) return turn < 0.25 ? turn * 4 : turn < 0.75 ? 2 - turn * 4 : turn * 4 - 4;
  if (shape === 3) return turn * 2 - 1;
  return Math.sin(radians);
}

/** Smooth, repeatable noise in -1..1, so preview and export shake identically. */
export function noise(t: number, seed: number): number {
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const i = Math.floor(t);
  const f = t - i;
  const k = f * f * (3 - 2 * f);
  return hash(i) * (1 - k) + hash(i + 1) * k;
}

/** Ease that runs from 0 to 1, fast at first. */
const settle = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);

/** Which way Slide In and Slide Out go, in canvas percentages: left, right, top, bottom. */
const SIDES = [[-110, 0], [110, 0], [0, -110], [0, 110]] as const;

/** `t` is seconds since the layer started, and `length` is how long it lasts in seconds. */
function applyMotion(type: string, v: Record<string, number>, t: number, out: Placement, length: number): void {
  const scaleBy = (factor: number) => {
    out.scaleX *= factor;
    out.scaleY *= factor;
  };
  const fade = (damping: number) => Math.exp(-damping * t);
  switch (type) {
    case 'oscillate': {
      if (t < v.start! || (v.end! < 60 && t > v.end!)) return;
      const radians = TAU * v.frequency! * v.speed! * (t - v.start!) + (v.phase! * Math.PI) / 180;
      const wave = waveValue(Math.round(v.wave!), radians);
      const amount = (v.offset! + v.amplitude! * wave) * Math.exp(-v.damping! * (t - v.start!));
      const target = Math.round(v.target!);
      if (target === 0) {
        out.x += amount * Math.cos((v.direction! * Math.PI) / 180);
        out.y += amount * Math.sin((v.direction! * Math.PI) / 180);
      } else if (target === 1) out.rotation += amount;
      else if (target === 2) scaleBy(Math.max(0, 1 + amount / 100));
      else out.opacity *= Math.max(0, Math.min(1, 1 - Math.abs(amount) / 100));
      return;
    }
    case 'shake':
    case 'wiggle': {
      const k = type === 'shake' ? fade(v.decay!) : 1;
      out.x += noise(t * v.speed!, 1) * v.amount! * k;
      out.y += noise(t * v.speed!, 2) * v.amount! * k;
      out.rotation += noise(t * v.speed!, 3) * v.rotation! * k;
      return;
    }
    case 'bounce':
      out.y -= Math.abs(Math.sin(Math.PI * v.frequency! * t)) * v.height! * fade(v.damping!);
      return;
    case 'swing':
      out.rotation += Math.sin(TAU * v.frequency! * t) * v.angle! * fade(v.damping!);
      return;
    case 'spin':
      out.rotation += v.speed! * t;
      return;
    case 'zoom': {
      const x = Math.min(1, t / v.time!);
      const eased = 1 - Math.pow(1 - x, 3);
      scaleBy((v.from! + (v.to! - v.from!) * eased) / 100);
      return;
    }
    case 'slidein':
    case 'slideout': {
      const away = type === 'slidein' ? 1 - settle(t / v.time!) : Math.pow(Math.max(0, Math.min(1, (t - (length - v.time!)) / v.time!)), 3);
      const [x, y] = SIDES[Math.round(v.from!)] ?? SIDES[0];
      out.x += x * away;
      out.y += y * away;
      return;
    }
    case 'popin': {
      // Grows from nothing, goes a little past full size and settles back.
      const x = Math.max(0, Math.min(1, t / v.time!));
      const k = 1.70158 * (v.bounce! / 55);
      const eased = 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2);
      scaleBy(Math.max(0, eased));
      return;
    }
    case 'spinin': {
      const eased = settle(t / v.time!);
      out.rotation += (1 - eased) * v.turns! * 360;
      scaleBy(eased);
      return;
    }
    case 'dropin': {
      const x = Math.max(0, Math.min(1, t / v.time!));
      // Falls, then bounces twice.
      const n = 7.5625;
      const at = x < 1 / 2.75 ? n * x * x : x < 2 / 2.75 ? n * (x - 1.5 / 2.75) ** 2 + 0.75 : x < 2.5 / 2.75 ? n * (x - 2.25 / 2.75) ** 2 + 0.9375 : n * (x - 2.625 / 2.75) ** 2 + 0.984375;
      out.y -= (1 - at) * v.height!;
      return;
    }
    case 'pulse':
      scaleBy(1 + (v.amount! / 100) * (0.5 - 0.5 * Math.cos(TAU * v.rate! * t)));
      return;
    case 'heartbeat': {
      const beat = (t * v.rate!) % 1;
      const thump = (from: number) => (beat >= from && beat < from + 0.18 ? Math.sin((Math.PI * (beat - from)) / 0.18) : 0);
      scaleBy(1 + (v.amount! / 100) * (thump(0) + 0.6 * thump(0.24)));
      return;
    }
    case 'floaty':
      out.y += Math.sin(TAU * v.rate! * t) * v.height!;
      out.rotation += Math.sin(TAU * v.rate! * t * 0.5) * v.sway!;
      return;
    case 'drift':
      out.x += v.speedX! * t;
      out.y += v.speedY! * t;
      return;
    case 'orbit':
      out.x += Math.cos(TAU * v.rate! * t) * v.radius!;
      out.y += Math.sin(TAU * v.rate! * t) * v.radius!;
      return;
    case 'squash': {
      const k = (v.amount! / 100) * Math.sin(TAU * v.rate! * t);
      out.scaleX *= 1 + k;
      out.scaleY *= 1 - k;
      return;
    }
    case 'jitter': {
      const step = Math.floor(t * v.rate!);
      out.x += noise(step + 0.5, 4) * v.amount!;
      out.y += noise(step + 0.5, 5) * v.amount!;
      return;
    }
    case 'fade': {
      const rising = v.fadeIn! > 0 ? Math.min(1, t / v.fadeIn!) : 1;
      const falling = v.fadeOut! > 0 ? Math.min(1, Math.max(0, length - t) / v.fadeOut!) : 1;
      out.opacity *= Math.min(rising, falling);
      return;
    }
    case 'flicker':
      out.opacity *= 1 - (v.amount! / 100) * Math.abs(noise(t * v.speed!, 6));
      return;
    case 'blink':
      if ((t * v.rate!) % 1 >= v.shown! / 100) out.opacity = 0;
      return;
  }
}

/** `offset` is the frame within the clip; `fps` is the project's. */
export function describeFrame(clip: Clip, offset: number, fps: number): FrameDescription {
  const at = clip.inFrame + offset;
  const transform = { ...TRANSFORM_DEFAULTS };
  for (const key of Object.keys(transform) as TransformProp[]) transform[key] = valueAt(clip.transform[key], at);

  const time = offset / fps;
  const passes: ShaderPass[] = [];
  let blur = 0;
  for (const effect of clip.effects) {
    const def = effectDef(effect.type);
    if (!def || !effect.enabled) continue;
    const values: Record<string, number> = {};
    for (const param of def.params) {
      const animated = effect.params[param.key];
      values[param.key] = animated ? valueAt(animated, at) : param.def;
    }
    // An effect with no shader, other than the blur, moves or fades the layer.
    if (!def.sksl && def.type !== 'gaussian') applyMotion(def.type, values, time, transform, clip.durationFrames / fps);
    else if (def.type === 'gaussian') blur += values.radius!;
    else {
      const uniforms: ShaderPass['uniforms'] = Object.fromEntries(def.params.map((param) => [uniformName(param.key), values[param.key]!]));
      // Which way the nulls have turned a 3D shape. Straight on, until drawing says otherwise.
      if (def.category === '3D') Object.assign(uniforms, { basisX: [1, 0, 0], basisY: [0, 1, 0], basisZ: [0, 0, 1] });
      passes.push({ type: def.type, uniforms });
    }
  }
  return { transform, passes, blur, time };
}

/**
 * A layer as it appears with the nulls and groups that carry it. Outside its own length a
 * null or group holds its first or last position, and their opacity fades what they carry.
 */
export function describeLayer(clips: Clip[], clip: Clip, offset: number, fps: number): FrameDescription {
  const frame = describeFrame(clip, offset, fps);
  const above = carriers(clips, clip);
  if (!above.length) {
    const depth = depthScale(frame.transform.z);
    if (depth === 1) return frame;
    return { ...frame, depth, transform: { ...frame.transform, opacity: depth ? frame.transform.opacity : 0 } };
  }
  const at = clip.start + offset;
  const parents = above.map((c) => describeFrame(c, Math.max(0, Math.min(at - c.start, c.durationFrames - 1)), fps).transform);
  const faded = parents.reduce((o, parent) => (o * parent.opacity) / 100, frame.transform.opacity);
  // Turned in 3D, depth is worked out where the layer is drawn.
  if (isTurned(parents)) return { ...frame, transform: { ...frame.transform, opacity: faded }, parents, turned: true };
  const depth = depthScale(parents.reduce((z, parent) => z + parent.z, frame.transform.z));
  // A layer that has passed the viewer is behind them, so it is not seen.
  const opacity = depth ? faded : 0;
  return { ...frame, transform: { ...frame.transform, opacity }, parents, ...(depth !== 1 ? { depth } : {}) };
}
