import { FrameDescription, Placement } from './render';

/**
 * Nulls and groups turning in 3D. Space is measured in canvas pixels from the middle of the
 * screen: x to the right, y down, and z away from the viewer (the Z setting of a null runs
 * the other way, towards the viewer).
 */

export interface Size {
  width: number;
  height: number;
}

export type Vec3 = [number, number, number];
/** Three by three, row by row. */
export type Mat3 = number[];

export function multiply(a: Mat3, b: Mat3): Mat3 {
  return [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!));
}

export function move(m: Mat3, v: Vec3): Vec3 {
  return [0, 1, 2].map((r) => m[r * 3]! * v[0] + m[r * 3 + 1]! * v[1] + m[r * 3 + 2]! * v[2]) as Vec3;
}

/** Degrees. Tilted about x first, then turned about y, then spun about z. */
export function rotation(z: number, y: number, x: number): Mat3 {
  const [cz, sz, cy, sy, cx, sx] = [z, y, x].flatMap((d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]) as number[];
  const Z = [cz!, -sz!, 0, sz!, cz!, 0, 0, 0, 1];
  const Y = [cy!, 0, sy!, 0, 1, 0, -sy!, 0, cy!];
  const X = [1, 0, 0, 0, cx!, -sx!, 0, sx!, cx!];
  return multiply(Z, multiply(Y, X));
}

/** How far the viewer is from the screen, in pixels. */
export const viewDistance = (canvas: Size): number => 1.2 * Math.max(canvas.width, canvas.height);

export interface Pose {
  /** Where the middle of the layer is. */
  origin: Vec3;
  /** Takes a point of the layer, measured from its middle, to space. */
  linear: Mat3;
  /** The turning alone, without any scaling. */
  basis: Mat3;
  scaleX: number;
  scaleY: number;
}

export const isTurned = (parents: Placement[]): boolean => parents.some((t) => t.rotationX !== 0 || t.rotationY !== 0);

/** Where a layer ends up once it and everything carrying it (outermost first) have moved it. */
export function pose(own: Placement, parents: Placement[], canvas: Size): Pose {
  const { width: W, height: H } = canvas;
  const D = viewDistance(canvas);
  const anchor = (t: Placement): Vec3 => [(t.anchorX / 100) * W, (t.anchorY / 100) * H, 0];
  const offset = (t: Placement): Vec3 => [(t.x / 100) * W, (t.y / 100) * H, (-t.z / 100) * D];
  const sized = (t: Placement): Mat3 => [t.scaleX / 100, 0, 0, 0, t.scaleY / 100, 0, 0, 0, Math.sqrt(Math.abs(t.scaleX * t.scaleY)) / 100];

  let basis = rotation(own.rotation, own.rotationY, own.rotationX);
  let linear = multiply(basis, sized(own));
  const back = move(linear, anchor(own));
  let origin = [0, 1, 2].map((i) => anchor(own)[i]! + offset(own)[i]! - back[i]!) as Vec3;
  let scaleX = own.scaleX / 100;
  let scaleY = own.scaleY / 100;

  for (const parent of [...parents].reverse()) {
    const turn = rotation(parent.rotation, parent.rotationY, parent.rotationX);
    const m = multiply(turn, sized(parent));
    const pivot = anchor(parent);
    const from = move(m, [origin[0] - pivot[0], origin[1] - pivot[1], origin[2]]);
    origin = [0, 1, 2].map((i) => pivot[i]! + offset(parent)[i]! + from[i]!) as Vec3;
    linear = multiply(m, linear);
    basis = multiply(turn, basis);
    scaleX *= parent.scaleX / 100;
    scaleY *= parent.scaleY / 100;
  }
  return { origin, linear, basis, scaleX, scaleY };
}

/** Where the middle of the layer shows on the canvas, and how much distance grows it. */
export function onScreen(p: Pose, canvas: Size): { x: number; y: number; scale: number } | null {
  const D = viewDistance(canvas);
  const w = D + p.origin[2];
  if (w < D * 0.05) return null;
  const scale = D / w;
  return { x: canvas.width / 2 + p.origin[0] * scale, y: canvas.height / 2 + p.origin[1] * scale, scale };
}

/**
 * The perspective matrix (4x4, row by row) that lays a flat layer of the given size, measured
 * from its middle, onto the canvas. Null when there is nothing to see: the layer is edge on,
 * or reaches behind the viewer.
 */
export function flatten(p: Pose, canvas: Size, width: number, height: number): number[] | null {
  const D = viewDistance(canvas);
  const L = p.linear;
  const [ox, oy, oz] = p.origin;
  const w0 = D + oz;
  for (const [u, v] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    if (w0 + L[6]! * ((u! * width) / 2) + L[7]! * ((v! * height) / 2) < D * 0.05) return null;
  }
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;
  const h = [
    D * L[0]! + cx * L[6]!,
    D * L[1]! + cx * L[7]!,
    D * ox + cx * w0,
    D * L[3]! + cy * L[6]!,
    D * L[4]! + cy * L[7]!,
    D * oy + cy * w0,
    L[6]!,
    L[7]!,
    w0,
  ].map((n) => n / w0);
  const det = h[0]! * (h[4]! * h[8]! - h[5]! * h[7]!) - h[1]! * (h[3]! * h[8]! - h[5]! * h[6]!) + h[2]! * (h[3]! * h[7]! - h[4]! * h[6]!);
  if (Math.abs(det) < 1e-4) return null;
  return [h[0]!, h[1]!, 0, h[2]!, h[3]!, h[4]!, 0, h[5]!, 0, 0, 1, 0, h[6]!, h[7]!, 0, h[8]!];
}

/**
 * Layers turned in 3D pass in front of and behind one another: among the places they hold in
 * the stack, the farther ones are drawn first. Everything else keeps its place.
 */
export function inDepthOrder<T extends { frame: FrameDescription }>(layers: T[], canvas: Size): T[] {
  const far = (layer: T) => pose(layer.frame.transform, layer.frame.parents ?? [], canvas).origin[2];
  // Rounded, so that layers level with each other keep their order in spite of tiny errors.
  const turned = layers.filter((l) => l.frame.turned).map((l) => ({ l, z: Math.round(far(l)) }));
  turned.sort((a, b) => b.z - a.z);
  let next = 0;
  return layers.map((l) => (l.frame.turned ? turned[next++]!.l : l));
}
