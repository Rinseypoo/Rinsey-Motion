import { Animated, Curve, Keyframe } from './model';

export const CURVES: { name: string; curve: Curve }[] = [
  { name: 'Linear', curve: [0, 0, 1, 1] },
  { name: 'Ease in', curve: [0.42, 0, 1, 1] },
  { name: 'Ease out', curve: [0, 0, 0.58, 1] },
  { name: 'Ease both', curve: [0.42, 0, 0.58, 1] },
  { name: 'Snap', curve: [0.9, 0, 0.1, 1] },
  { name: 'Overshoot', curve: [0.34, 1.56, 0.64, 1] },
];

const axis = (a: number, b: number, t: number) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;

/** Height of a CSS-style cubic bezier at horizontal position x (0 to 1). */
export function bezier([x1, y1, x2, y2]: Curve, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (axis(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return axis(y1, y2, (lo + hi) / 2);
}

export function valueAt(a: Animated, frame: number): number {
  const keys = a.keys;
  if (keys.length === 0) return a.value;
  if (frame <= keys[0]!.f) return keys[0]!.v;
  const next = keys.findIndex((k) => k.f > frame);
  if (next < 0) return keys[keys.length - 1]!.v;
  const from = keys[next - 1]!;
  const to = keys[next]!;
  return from.v + (to.v - from.v) * bezier(from.curve, (frame - from.f) / (to.f - from.f));
}

export const keyAt = (a: Animated, frame: number): Keyframe | undefined => a.keys.find((k) => k.f === frame);

const insert = (keys: Keyframe[], key: Keyframe) => [...keys.filter((k) => k.f !== key.f), key].sort((a, b) => a.f - b.f);

/**
 * The keyframe that begins the segment containing a frame. On or past the last keyframe
 * that is the segment leading up to it, so its curve can be edited right after adding it.
 */
export function segmentKey(a: Animated, frame: number): Keyframe | undefined {
  let i = 0;
  while (i + 2 < a.keys.length && a.keys[i + 1]!.f <= frame) i++;
  return a.keys[i];
}

/** Sets the value at a frame. An animated property gets or updates a keyframe there. */
export function setValue(a: Animated, frame: number, v: number): Animated {
  if (a.keys.length === 0) return { value: v, keys: [] };
  const curve = keyAt(a, frame)?.curve ?? segmentKey(a, frame)!.curve;
  return { value: a.value, keys: insert(a.keys, { f: frame, v, curve }) };
}

export function toggleKey(a: Animated, frame: number): Animated {
  if (keyAt(a, frame)) {
    const keys = a.keys.filter((k) => k.f !== frame);
    // Removing the last keyframe keeps the value that was showing.
    return { value: keys.length ? a.value : valueAt(a, frame), keys };
  }
  const curve = segmentKey(a, frame)?.curve ?? CURVES[0]!.curve;
  return { value: a.value, keys: insert(a.keys, { f: frame, v: valueAt(a, frame), curve }) };
}

export function setCurve(a: Animated, frame: number, curve: Curve): Animated {
  const key = segmentKey(a, frame);
  return key ? { value: a.value, keys: insert(a.keys, { ...key, curve }) } : a;
}

/** A number typed by hand, kept within its limits. Null if it is not a number. */
export function typedNumber(text: string, min: number, max: number): number | null {
  // Some keyboards write the decimal point as a comma.
  const written = text.trim().replace(',', '.');
  const n = Number(written);
  return written === '' || !Number.isFinite(n) ? null : Math.max(min, Math.min(max, n));
}
