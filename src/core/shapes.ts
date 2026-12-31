/**
 * The built-in shapes. Each is made of closed outlines in a box 100 across, built here from
 * points so that the picker, the preview and exports all draw exactly the same thing.
 *
 * Outlines are filled by the non-zero rule: solid ones run clockwise on screen and add up
 * where they overlap, and holes run the other way.
 */

type Point = [number, number];
type Ring = Point[];

const RAD = Math.PI / 180;
/** Angles are in degrees from three o'clock, turning clockwise as seen on screen. */
const polar = (cx: number, cy: number, r: number, degrees: number): Point => [cx + r * Math.cos(degrees * RAD), cy + r * Math.sin(degrees * RAD)];

function arc(cx: number, cy: number, r: number, from: number, to: number, steps = Math.max(2, Math.ceil(Math.abs(to - from) / 4))): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => polar(cx, cy, r, from + ((to - from) * i) / steps));
}

function bezier(a: Point, b: Point, c: Point, d: Point, steps = 24): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [at(0), at(1)] as Point;
  });
}

/** Positive for a ring that runs clockwise on screen. */
export function ringArea(ring: Ring): number {
  return ring.reduce((sum, [x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length]!;
    return sum + (x * ny - nx * y) / 2;
  }, 0);
}

const solid = (ring: Ring): Ring => (ringArea(ring) < 0 ? [...ring].reverse() : ring);
const hole = (ring: Ring): Ring => (ringArea(ring) > 0 ? [...ring].reverse() : ring);

const circle = (cx: number, cy: number, r: number): Ring => arc(cx, cy, r, 0, 360, 96).slice(0, -1);
const ellipse = (cx: number, cy: number, rx: number, ry: number, turn: number): Ring =>
  circle(0, 0, 1).map(([x, y]) => {
    const c = Math.cos(turn * RAD);
    const s = Math.sin(turn * RAD);
    return [cx + x * rx * c - y * ry * s, cy + x * rx * s + y * ry * c] as Point;
  });

/** A many-sided shape, with its first corner at `from` degrees. */
const regular = (sides: number, r: number, from = -90): Ring => Array.from({ length: sides }, (_, i) => polar(0, 0, r, from + (360 * i) / sides));

const star = (points: number, outer: number, inner: number, cx = 0, cy = 0): Ring =>
  Array.from({ length: points * 2 }, (_, i) => polar(cx, cy, i % 2 ? inner : outer, -90 + (180 * i) / points));

/** A polygon with its corners rounded off. */
function soften(points: Ring, r: number): Ring {
  return points.flatMap((p, i) => {
    const toward = (q: Point): Point => {
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = Math.min(r, length / 2) / length;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    };
    const a = toward(points[(i + points.length - 1) % points.length]!);
    const b = toward(points[(i + 1) % points.length]!);
    return bezier(a, [a[0] + (p[0] - a[0]) * 0.55, a[1] + (p[1] - a[1]) * 0.55], [b[0] + (p[0] - b[0]) * 0.55, b[1] + (p[1] - b[1]) * 0.55], b, 8);
  });
}

const box = (x: number, y: number, w: number, h: number, r = 0): Ring => {
  const corners: Ring = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  return r ? soften(corners, r) : corners;
};

/** A line of some thickness through the points, as overlapping pieces. */
function line(points: Point[], width: number, round = true): Ring[] {
  const half = width / 2;
  const pieces = points.slice(1).map((b, i) => {
    const a = points[i]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (-(b[1] - a[1]) / length) * half;
    const ny = ((b[0] - a[0]) / length) * half;
    return solid([
      [a[0] + nx, a[1] + ny],
      [b[0] + nx, b[1] + ny],
      [b[0] - nx, b[1] - ny],
      [a[0] - nx, a[1] - ny],
    ]);
  });
  // Round ends and corners. Without them only the corners are filled in.
  const dots = (round ? points : points.slice(1, -1)).map(([x, y]) => solid(circle(x, y, half)));
  return [...pieces, ...dots];
}

/** Petals reaching out from the middle. */
const petals = (count: number, reach: number, width: number, cy = 0): Ring[] =>
  Array.from({ length: count }, (_, i) => line([[0, cy], polar(0, cy, reach - width / 2, -90 + (360 * i) / count)], width)).flat();

/** A blade that is broad near the middle and rounded to a narrower tip. */
function blade(cy: number, turn: number): Ring {
  const at = (x: number, y: number): Point => {
    const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
    return [x * c - y * s, cy + x * s + y * c];
  };
  const tip = arc(0, -42, 8, 180, 360).map(([x, y]) => at(x, y));
  const right = bezier(at(8, -42), at(10, -26), at(13, -18), at(11, 0));
  const left = bezier(at(-11, 0), at(-13, -18), at(-10, -26), at(-8, -42));
  return solid([...left, ...tip, ...right]);
}

/** What is left of one circle after a second is cut out of it. The second must cross it. */
function moon(cx: number, cy: number, r: number, bx: number, by: number, br: number): Ring {
  const d = Math.hypot(bx - cx, by - cy);
  const toward = Math.atan2(by - cy, bx - cx) / RAD;
  const mine = Math.acos((d * d + r * r - br * br) / (2 * d * r)) / RAD;
  const theirs = Math.acos((d * d + br * br - r * r) / (2 * d * br)) / RAD;
  // Round the outside the long way, then back along the bite.
  return [...arc(cx, cy, r, toward + mine, toward + 360 - mine), ...arc(bx, by, br, toward + 180 + theirs, toward + 180 - theirs)];
}

/** A teardrop: a point at the top, running into a circle. */
function drop(cx: number, top: number, cy: number, r: number): Ring {
  const start: Point = [cx, top];
  const rise = cy - top;
  const [rx, ry] = polar(cx, cy, r, -35);
  const [lx, ly] = polar(cx, cy, r, 215);
  const pull = r * 0.38;
  const right = bezier(start, [cx + r * 0.25, top + rise * 0.3], [rx - pull * 0.574, ry - pull * 0.819], [rx, ry]);
  const left = bezier([lx, ly], [lx + pull * 0.574, ly - pull * 0.819], [cx - r * 0.25, top + rise * 0.3], start);
  return solid([...right, ...arc(cx, cy, r, -35, 215), ...left]);
}

const mirrored = (right: Point[]): Ring => [...right, ...[...right].reverse().map(([x, y]) => [-x, y] as Point)];

/** A square with little bites taken out of all four sides. */
function stamp(): Ring {
  const half = 47.5;
  const bites = [-32, -11, 11, 32];
  const side: Point[] = [[-half, -half]];
  for (const x of bites) side.push(...arc(x, -half, 6, 180, 0, 16));
  return [0, 90, 180, 270].flatMap((turn) =>
    side.map(([x, y]) => {
      const [c, s] = [Math.round(Math.cos(turn * RAD)), Math.round(Math.sin(turn * RAD))];
      return [x * c - y * s, x * s + y * c] as Point;
    }),
  );
}

export interface Shape {
  id: string;
  name: string;
  rings: () => Ring[];
}

const shape = (id: string, name: string, rings: () => Ring[]): Shape => ({ id, name, rings });
const one = (id: string, name: string, ring: () => Ring): Shape => shape(id, name, () => [solid(ring())]);

/** Eighteen to a page, in the order the picker shows them. */
export const SHAPE_PAGES: Shape[][] = [
  [
    one('circle', 'Circle', () => circle(0, 0, 48)),
    one('rounded', 'Rounded square', () => box(-47.5, -47.5, 95, 95, 12)),
    one('plus', 'Plus', () => [
      [-12, -47.5], [12, -47.5], [12, -12], [48, -12], [48, 12], [12, 12],
      [12, 47.5], [-12, 47.5], [-12, 12], [-48, 12], [-48, -12], [-12, -12],
    ]),
    shape('arc', 'Arc', () => line(arc(0, 0, 43.5, 0, 270, 72), 8.5)),
    one('triangle', 'Triangle', () => [[0, -47.5], [47.5, 47.5], [-47.5, 47.5]]),
    one('speech', 'Speech box', () => {
      const body = box(-38, -47.5, 76, 76, 9);
      const tail: Ring = [[-30, 27], [-13, 27], [-19, 47.5]];
      return [...body.slice(0, 27), [-13, 28.5], tail[2]!, [-29, 28.5], ...body.slice(27)];
    }),
    one('pie', 'Pie', () => [[0, 0], ...arc(0, 0, 44, -45, 270)]),
    one('hexagon', 'Hexagon', () => regular(6, 47.5)),
    one('equilateral', 'Even triangle', () => [[0, -41], [47.5, 41], [-47.5, 41]]),
    one('pentagon', 'Pentagon', () => regular(5, 47.5)),
    one('octagon', 'Octagon', () => regular(8, 47.5)),
    one('decagon', 'Decagon', () => regular(10, 47.5)),
    shape('petals5', 'Five petals', () => petals(5, 45, 25, 3)),
    shape('propeller', 'Propeller', () => [...[0, 120, 240].map((turn) => blade(8, turn)), solid(circle(0, 8, 13))]),
    shape('petals6', 'Six petals', () => petals(6, 46, 29)),
    shape('scallop', 'Scallop', () => [
      solid(circle(0, 0, 40)),
      ...Array.from({ length: 12 }, (_, i) => solid(circle(...polar(0, 0, 38, -90 + i * 30), 9.5))),
    ]),
    one('arrow', 'Arrow', () => [[-47.5, 29], [6, -25], [-13, -44.5], [47.5, -48], [45, 12.5], [25.5, -6.5], [-29, 47.5]]),
    one('slant', 'Slant', () => [[-47.5, -47.5], [24, -47.5], [47.5, 47.5], [-47.5, 47.5]]),
  ],
  [
    one('crescent', 'Crescent', () => moon(24.5, 0, 47.5, 64, 0, 63)),
    one('square', 'Square', () => box(-47.5, -47.5, 95, 95)),
    one('star', 'Star', () => star(5, 49.5, 24.5, 0, 3.5)),
    one('sparkle', 'Four-point star', () => star(4, 47.5, 19.5)),
    one('star6', 'Six-point star', () => star(6, 47.5, 27.4)),
    one('star8', 'Eight-point star', () => star(8, 47.5, 31)),
    one('burst', 'Burst', () => star(12, 47.5, 36)),
    shape('thinline', 'Thin line', () => line([[-42, 42], [42, -42]], 8)),
    one('thickline', 'Thick line', () => [[-47, 30.5], [30.5, -47], [47, -30.5], [-30.5, 47]]),
    one('corner', 'Corner', () => [[-47.5, -47.5], [0, -47.5], [0, 0], [47.5, 47.5], [-47.5, 47.5]]),
    one('stamp', 'Stamp', stamp),
    shape('drop', 'Drop', () => [drop(0, -47, 15.5, 32)]),
    one('heart', 'Heart', () =>
      mirrored([
        ...bezier([0, -28], [3, -37], [12, -43], [24, -43]),
        ...bezier([24, -43], [37, -43], [47.5, -31], [47.5, -15]),
        ...bezier([47.5, -15], [47.5, 6], [25, 22], [0, 42.5]),
      ]),
    ),
    shape('cloud', 'Cloud', () =>
      [circle(-29, 5, 18.5), circle(29, 5, 18.5), box(-29, -12, 58, 35.5), circle(-9.5, -7.5, 15.5), circle(10, -7.5, 15.5)].map(solid),
    ),
    one('lightning', 'Lightning', () => [[15, -46.5], [4.5, -12], [25, -12], [-17, 47], [-4.5, 4], [-25, 4]]),
    shape('check', 'Check', () => line([[-35, 9], [-18, 27], [35, -29]], 21)),
    shape('cross', 'Cross', () => [...line([[-43, -43], [43, 43]], 12.5, false), ...line([[43, -43], [-43, 43]], 12.5, false)]),
    shape('ring', 'Ring', () => [solid(circle(0, 0, 47.5)), hole(circle(0, 0, 29))]),
  ],
  [
    shape('chat', 'Chat bubble', () => [solid(circle(0, -2, 40.5)), solid([[-31, 22], [-31.5, 47], [-8, 35]])]),
    one('shield', 'Shield', () =>
      mirrored([...bezier([0, -46.5], [14, -36], [28, -32], [41, -31.5]), ...bezier([41, -31.5], [42, 14], [30, 38], [0, 48])]),
    ),
    one('house', 'House', () => [
      [0, -45], [47.5, -1], [39, -1], [39, 46.5], [10, 46.5], [10, 15], [-9, 15], [-9, 46.5], [-38, 46.5], [-38, -1], [-47, -1],
    ]),
    one('bookmark', 'Bookmark', () => soften([[-28.5, -46.5], [29, -46.5], [29, 47], [0, 25], [-28.5, 47]], 2)),
    shape('flag', 'Flag', () => [
      solid(box(-36, -37, 8.5, 85)),
      solid([
        ...bezier([-30, -36], [-10, -50], [10, -26], [36, -36]),
        ...bezier([36, 11], [10, 21], [-10, -5], [-30, 10]),
      ]),
    ]),
    shape('moonstar', 'Moon and star', () => [solid(moon(0, 0, 46.5, 18, -6, 37)), solid(star(5, 17, 7.5, 31, -4))]),
    shape('sun', 'Sun', () => [
      solid(circle(0, 0, 21.5)),
      ...Array.from({ length: 8 }, (_, i) => {
        const turn = i * 45;
        const at = (r: number, side: number): Point => {
          const [x, y] = polar(0, 0, r, turn);
          const [sx, sy] = polar(0, 0, side, turn + 90);
          return [x + sx, y + sy];
        };
        return solid([at(31, -5), at(47.5, -3.8), at(47.5, 3.8), at(31, 5)]);
      }),
    ]),
    shape('leaf', 'Leaf', () => [
      solid([...bezier([-27.5, 29], [-49, -5], [-15, -50], [40.5, -47.5]), ...bezier([40.5, -47.5], [45, 8], [10, 43], [-27.5, 29])]),
      ...line([[-43, 45], [-26, 28]], 6, false),
      hole([...bezier([-24, 23], [-10, 4], [8, -14], [28, -29]), ...bezier([28, -29], [14, -8], [-4, 10], [-24, 23])]),
    ]),
    one('badge', 'Badge', () => star(12, 47.5, 42)),
    shape('hexring', 'Hexagon outline', () => [solid(regular(6, 47.5, 0)), hole(regular(6, 32.5, 0))]),
    shape('starline', 'Star outline', () => [solid(star(5, 49.5, 23, 0, 3.5)), hole(star(5, 33, 15.5, 0, 3.5))]),
    one('chevron', 'Chevron', () => [[-26, -47.5], [-9, -47.5], [27, 0], [-9, 47.5], [-26, 47.5], [8, 0]]),
    one('doublearrow', 'Double arrow', () => [
      [-47, 0], [-20.5, -27], [-20.5, -10.5], [20.5, -10.5], [20.5, -27], [47, 0], [20.5, 27], [20.5, 10.5], [-20.5, 10.5], [-20.5, 27],
    ]),
    one('turnarrow', 'Turn arrow', () => [...arc(-6, 6.5, 41.5, 180, 360), [47.5, 6.5], [26.5, 35.5], [6, 6.5], ...arc(-6, 6.5, 23.5, 360, 180)]),
    one('parallelogram', 'Parallelogram', () => soften([[-23, -29.5], [47, -29.5], [24.5, 30], [-47.5, 30]], 5)),
    one('trapezoid', 'Trapezoid', () => soften([[-25, -29], [25, -29], [47.5, 29.5], [-47.5, 29.5]], 5)),
    shape('ticket', 'Ticket', () => [
      solid([
        ...arc(-44.5, -25.5, 3, 180, 270),
        ...arc(44.5, -25.5, 3, 270, 360),
        ...arc(47.5, 0, 9, 270, 90),
        ...arc(44.5, 25.5, 3, 0, 90),
        ...arc(-44.5, 25.5, 3, 90, 180),
        ...arc(-47.5, 0, 9, 90, -90),
      ]),
      ...[-17, -8.5, 0, 8.5, 17].map((y) => hole(circle(21, y, 2.5))),
    ]),
    shape('tag', 'Tag', () => [solid(soften([[-47.5, 0], [-22, -30], [47.5, -30], [47.5, 31], [-22, 31]], 4)), hole(circle(-22.5, 0, 7))]),
  ],
  [
    shape('crown', 'Crown', () => [
      solid(soften([[-37.5, 41.5], [-42.5, -24], [-22, 0], [0, -35], [22, 0], [42.5, -24], [37.5, 41.5]], 2)),
      ...([[-42.5, -24.5], [0, -37.5], [42.5, -24.5]] as Point[]).map(([x, y]) => solid(circle(x, y, 5.5))),
      ...[-19, 0, 19].map((x) => hole(circle(x, 26, 4))),
    ]),
    shape('eye', 'Eye', () => [
      solid([...bezier([-47.5, 0], [-22, -36], [22, -36], [47.5, 0]), ...bezier([47.5, 0], [22, 36], [-22, 36], [-47.5, 0])]),
      hole(circle(0, 0, 20)),
      solid(circle(0, 0, 9)),
    ]),
    shape('umbrella', 'Umbrella', () => [
      solid([
        ...bezier([-47.5, 8], [-44, -50], [44, -50], [47.5, 8]),
        ...bezier([47.5, 8], [38, -4], [25, -4], [16, 7]),
        ...bezier([16, 7], [7, -4], [-7, -4], [-16, 7]),
        ...bezier([-16, 7], [-25, -4], [-38, -4], [-47.5, 8]),
      ]),
      ...line([[0, -46], [0, -32]], 4, false),
      ...line([[0, -4], ...arc(-8, 39, 8, 0, 180)], 4.5),
    ]),
    shape('note', 'Music note', () => [
      solid(ellipse(-15, 29.5, 17.5, 12.5, -30)),
      solid(box(-5.5, -48, 8, 77)),
      solid([
        ...bezier([2, -46], [6, -28], [33, -30], [31, -5]),
        ...bezier([31, -5], [27, -25], [14, -23], [2, -20]),
      ]),
    ]),
    shape('drops', 'Two drops', () => [drop(-19.5, -43.5, 9, 25.5), drop(31, -4.5, 26.5, 15.5)]),
    shape('key', 'Key', () => [
      solid(circle(-28, 0, 20)),
      hole(circle(-28, 0, 9)),
      // Starts where the bow ends, so that it does not fill the bow's hole or notch its rim.
      solid([...arc(-28, 0, 20, -13, 13), [48, 4.5], [48, -4.5]]),
      solid(box(29, 4, 7.5, 14)),
      solid(box(39.5, 4, 7, 9)),
    ]),
    shape('pin', 'Map pin', () => [solid([[0, 47], ...arc(0, -15, 30, 151, 389)]), hole(circle(0, -15, 11))]),
    one('play', 'Play', () => soften([[-43.5, -47], [45, 0], [-43.5, 47]], 7)),
    shape('pause', 'Pause', () => [solid(box(-40, -47.5, 29, 95, 6)), solid(box(10.5, -47.5, 29.5, 95, 6))]),
    shape('record', 'Record', () => [solid(circle(0, 0, 47.5)), hole(circle(0, 0, 39.5)), solid(circle(0, 0, 28.5))]),
    shape('gear', 'Gear', () => [
      solid(
        Array.from({ length: 8 }, (_, i) => {
          const at = -90 + i * 45;
          return [polar(0, 0, 36, at - 14), polar(0, 0, 48, at - 9), polar(0, 0, 48, at + 9), ...arc(0, 0, 36, at + 14, at + 31)];
        }).flat(),
      ),
      hole(circle(0, 0, 14.5)),
    ]),
    shape('phone', 'Phone', () => [solid(box(-26, -47.5, 52, 95, 7)), hole(box(-22.5, -44, 45, 88, 4)), solid(circle(0, -39.5, 1.6))]),
    shape('window', 'Window', () => [solid(box(-47.5, -33, 95, 66, 5)), hole(box(-44, -21, 88, 50.5, 2))]),
  ],
];

export const SHAPES: Shape[] = SHAPE_PAGES.flat();

const paths = new Map<string, string>();

/** An SVG path in a box from 0 to 100. A shape that is not known draws as a square. */
export function shapePath(id: string): string {
  let path = paths.get(id);
  if (path === undefined) {
    const found = SHAPES.find((s) => s.id === id) ?? SHAPES.find((s) => s.id === 'square')!;
    const n = (v: number) => Math.round((v + 50) * 100) / 100;
    path = found
      .rings()
      .map((ring) => `M${ring.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`)
      .join('');
    paths.set(id, path);
  }
  return path;
}

export const shapeName = (id: string): string => SHAPES.find((s) => s.id === id)?.name ?? 'Shape';

/** What a new shape is filled with. */
export const SHAPE_FILL = '#C5CBD3';

export const FILLS = [
  '#FFFFFF', '#C5CBD3', '#6B7280', '#000000', '#EF4444', '#F97316', '#FACC15', '#22C55E',
  '#22D3EE', '#3B82F6', '#8B5CF6', '#EC4899',
];

/** "#abc", "abc" or "#AABBCC" as "#AABBCC"; null if it is not a color. */
export function typedColor(text: string): string | null {
  const hex = text.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  return `#${(hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex).toUpperCase()}`;
}
