export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  def: number;
  /** Turns the parameter into a picker; the value is the index. */
  choices?: string[];
}

export type Category = 'Motion' | 'Blur' | 'Distort' | 'Stylize' | 'Color' | 'Frame' | 'Transition' | 'Mask' | '3D';

export interface EffectDef {
  type: string;
  name: string;
  category: Category;
  params: ParamDef[];
  /** Body of the SkSL program. Absent for motion effects and Gaussian blur. */
  sksl?: string;
  /** Works in the layer's own box, so it travels, turns and scales with the layer. */
  onLayer?: boolean;
}

const p = (key: string, label: string, min: number, max: number, def: number): ParamDef => ({ key, label, min, max, def });
const pick = (key: string, label: string, choices: string[], def = 0): ParamDef => ({
  key,
  label,
  min: 0,
  max: choices.length - 1,
  def,
  choices,
});

const motion = (type: string, name: string, params: ParamDef[]): EffectDef => ({ type, name, category: 'Motion', params });
const fx = (type: string, name: string, category: Category, params: ParamDef[], sksl: string): EffectDef => ({
  type,
  name,
  category,
  params,
  sksl,
});

/*
 * Shaders work in canvas space. Lengths are percentages of the canvas, never pixels,
 * so a preview and a larger export look the same.
 */
export const EFFECTS: EffectDef[] = [
  motion('oscillate', 'Oscillate', [
    pick('target', 'Affects', ['Position', 'Rotation', 'Scale', 'Opacity']),
    pick('wave', 'Wave', ['Sine', 'Square', 'Triangle', 'Sawtooth']),
    p('frequency', 'Frequency (Hz)', 0, 20, 2),
    p('amplitude', 'Amplitude', 0, 100, 8),
    p('phase', 'Phase (°)', 0, 360, 0),
    p('offset', 'Offset', -100, 100, 0),
    p('direction', 'Direction (°)', 0, 360, 0),
    p('speed', 'Speed (×)', 0, 4, 1),
    p('start', 'Start (s)', 0, 60, 0),
    p('end', 'End (s, 60 = clip end)', 0, 60, 60),
    p('damping', 'Damping', 0, 10, 0),
  ]),
  motion('shake', 'Shake', [p('amount', 'Amount', 0, 50, 6), p('speed', 'Speed', 1, 60, 18), p('rotation', 'Rotation (°)', 0, 45, 3), p('decay', 'Decay', 0, 10, 0)]),
  motion('wiggle', 'Wiggle', [p('amount', 'Amount', 0, 50, 5), p('speed', 'Speed', 0.1, 10, 2), p('rotation', 'Rotation (°)', 0, 45, 0)]),
  motion('bounce', 'Bounce', [p('height', 'Height', 0, 60, 10), p('frequency', 'Bounces per s', 0.2, 8, 2), p('damping', 'Damping', 0, 10, 1.5)]),
  motion('swing', 'Swing', [p('angle', 'Angle (°)', 0, 90, 12), p('frequency', 'Frequency (Hz)', 0.1, 8, 1), p('damping', 'Damping', 0, 10, 0)]),
  motion('spin', 'Rotation', [p('speed', 'Degrees per s', -1080, 1080, 90)]),
  motion('zoom', 'Zoom', [p('from', 'From (%)', 10, 400, 140), p('to', 'To (%)', 10, 400, 100), p('time', 'Duration (s)', 0.05, 10, 0.4)]),

  { type: 'gaussian', name: 'Gaussian Blur', category: 'Blur', params: [p('radius', 'Radius', 0, 10, 1.5)] },
  fx('directional', 'Motion / Directional Blur', 'Blur', [p('length', 'Length', 0, 30, 6), p('angle', 'Angle (°)', 0, 360, 0)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float2 d = float2(cos(a), sin(a)) * length_ * 0.01 * size.x;
  half4 c = half4(0.0);
  for (int i = 0; i < 16; i++) c += image.eval(q + d * (float(i) / 15.0 - 0.5));
  return c / 16.0;
}`),
  fx('zoomblur', 'Zoom Blur', 'Blur', [p('amount', 'Amount', 0, 50, 12), p('centerX', 'Center X', 0, 100, 50), p('centerY', 'Center Y', 0, 100, 50)], `
half4 main(float2 q) {
  float2 m = size * float2(centerX, centerY) * 0.01;
  half4 c = half4(0.0);
  for (int i = 0; i < 16; i++) c += image.eval(m + (q - m) * (1.0 - amount * 0.01 * float(i) / 15.0));
  return c / 16.0;
}`),
  fx('radial', 'Radial Blur', 'Blur', [p('angle', 'Angle (°)', 0, 60, 10)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  half4 c = half4(0.0);
  for (int i = 0; i < 16; i++) {
    float a = angle * 0.0174533 * (float(i) / 15.0 - 0.5);
    c += image.eval(size * 0.5 + float2(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a)));
  }
  return c / 16.0;
}`),
  fx('box', 'Box Blur', 'Blur', [p('radius', 'Radius', 0, 8, 1.5)], `
half4 main(float2 q) {
  float r = radius * 0.01 * size.x;
  half4 c = half4(0.0);
  for (int x = 0; x < 5; x++)
    for (int y = 0; y < 5; y++) c += image.eval(q + float2(float(x) - 2.0, float(y) - 2.0) * r * 0.5);
  return c / 25.0;
}`),

  {
    ...fx('tiles', 'Tiles', 'Distort', [
    p('countX', 'Tile count X', 1, 12, 1),
    p('countY', 'Tile count Y', 1, 12, 1),
    p('scale', 'Scale (%)', 10, 400, 100),
    p('offsetX', 'Offset X', -100, 100, 0),
    p('offsetY', 'Offset Y', -100, 100, 0),
    p('rotation', 'Rotation (°)', -180, 180, 0),
    p('centerX', 'Center X', 0, 100, 50),
    p('centerY', 'Center Y', 0, 100, 50),
    pick('mirror', 'Mirror edges', ['Off', 'On'], 1),
    pick('repeat', 'Repeat', ['Off', 'On'], 1),
    p('blend', 'Edge blending', 0, 50, 0),
  ], `
half4 main(float2 q) {
  float2 m = size * float2(centerX, centerY) * 0.01;
  float a = -rotation * 0.0174533;
  float2 v = q - m;
  v = float2(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a)) / (scale * 0.01);
  float2 u = (v + m) / size - float2(offsetX, offsetY) * 0.01;
  if (repeat_ < 0.5 && (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0)) return half4(0.0);
  float2 t = (u - 0.5) * float2(floor(countX + 0.5), floor(countY + 0.5)) + 0.5;
  float2 f = fract(t);
  if (mirror > 0.5) f = mix(f, 1.0 - f, mod(floor(t), 2.0));
  half4 c = image.eval(f * size);
  if (blend > 0.0) {
    float2 e = min(f, 1.0 - f);
    float k = 0.5 * (1.0 - smoothstep(0.0, blend * 0.01, min(e.x, e.y)));
    c = mix(c, image.eval((1.0 - f) * size), k);
  }
  return c;
}`),
    onLayer: true,
  },
  fx('mirror', 'Mirror', 'Distort', [pick('side', 'Keep', ['Left', 'Right', 'Top', 'Bottom']), p('center', 'Center', 5, 95, 50)], `
half4 main(float2 q) {
  float2 m = size * center * 0.01;
  if (side < 0.5) { if (q.x > m.x) q.x = 2.0 * m.x - q.x; }
  else if (side < 1.5) { if (q.x < m.x) q.x = 2.0 * m.x - q.x; }
  else if (side < 2.5) { if (q.y > m.y) q.y = 2.0 * m.y - q.y; }
  else { if (q.y < m.y) q.y = 2.0 * m.y - q.y; }
  return image.eval(q);
}`),
  fx('kaleidoscope', 'Kaleidoscope', 'Distort', [p('segments', 'Segments', 2, 24, 6), p('angle', 'Angle (°)', 0, 360, 0)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float wedge = 6.2831853 / floor(segments + 0.5);
  float a = mod(atan(v.y, v.x), wedge);
  a = abs(a - wedge * 0.5) + angle * 0.0174533;
  return image.eval(size * 0.5 + float2(cos(a), sin(a)) * length(v));
}`),
  fx('wave', 'Wave Warp', 'Distort', [p('amplitude', 'Amplitude', 0, 20, 3), p('wavelength', 'Wavelength', 2, 100, 25), p('speed', 'Speed', -10, 10, 1), pick('axis', 'Waves move', ['Sideways', 'Up and down'])], `
half4 main(float2 q) {
  float amp = amplitude * 0.01 * size.x;
  float len = wavelength * 0.01 * size.x;
  if (axis < 0.5) q.x += amp * sin(6.2831853 * (q.y / len + time * speed));
  else q.y += amp * sin(6.2831853 * (q.x / len + time * speed));
  return image.eval(q);
}`),
  fx('ripple', 'Ripple', 'Distort', [p('amplitude', 'Amplitude', 0, 10, 2), p('wavelength', 'Wavelength', 2, 60, 12), p('speed', 'Speed', -10, 10, 2)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float d = length(v);
  float s = sin(6.2831853 * (d / (wavelength * 0.01 * size.x) - time * speed));
  return image.eval(q + v / max(d, 0.001) * s * amplitude * 0.01 * size.x);
}`),
  fx('twirl', 'Twirl', 'Distort', [p('angle', 'Angle (°)', -720, 720, 120), p('radius', 'Radius', 5, 150, 60)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float k = max(0.0, 1.0 - length(v) / (radius * 0.01 * size.x));
  float a = angle * 0.0174533 * k * k;
  return image.eval(size * 0.5 + float2(v.x * cos(a) - v.y * sin(a), v.x * sin(a) + v.y * cos(a)));
}`),
  fx('bulge', 'Bulge / Pinch', 'Distort', [p('strength', 'Pinch ← → Bulge', -100, 100, 50), p('radius', 'Radius', 5, 150, 60)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float r = radius * 0.01 * size.x;
  float d = length(v) / r;
  if (d < 1.0 && d > 0.0) v *= pow(d, strength * 0.008);
  return image.eval(size * 0.5 + v);
}`),
  fx('turbulence', 'Turbulence', 'Distort', [p('amount', 'Amount', 0, 20, 3), p('scale', 'Detail', 1, 40, 8), p('speed', 'Speed', 0, 10, 1)], `
float hash(float2 v) { return fract(sin(dot(v, float2(127.1, 311.7))) * 43758.5453); }
float noise(float2 v) {
  float2 i = floor(v);
  float2 f = fract(v);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), f.x), mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), f.x), f.y);
}
half4 main(float2 q) {
  float2 u = q / size.x * scale + time * speed;
  float2 d = float2(noise(u), noise(u + float2(19.3, 7.1))) - 0.5;
  return image.eval(q + d * amount * 0.02 * size.x);
}`),

  fx('rgbsplit', 'RGB Split', 'Stylize', [p('amount', 'Amount', 0, 10, 1.5), p('angle', 'Angle (°)', 0, 360, 0)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float2 d = float2(cos(a), sin(a)) * amount * 0.01 * size.x;
  half4 r = image.eval(q + d);
  half4 g = image.eval(q);
  half4 b = image.eval(q - d);
  return half4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`),
  fx('chromatic', 'Chromatic Aberration', 'Stylize', [p('amount', 'Amount', 0, 10, 2)], `
half4 main(float2 q) {
  float2 m = size * 0.5;
  float k = amount * 0.01;
  half4 g = image.eval(q);
  return half4(image.eval(m + (q - m) * (1.0 - k)).r, g.g, image.eval(m + (q - m) * (1.0 + k)).b, g.a);
}`),
  fx('glow', 'Glow', 'Stylize', [p('intensity', 'Intensity', 0, 300, 120), p('radius', 'Radius', 0, 10, 3), p('threshold', 'Threshold', 0, 100, 55)], `
half4 main(float2 q) {
  half4 base = image.eval(q);
  half3 sum = half3(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.399963;
    float r = radius * 0.01 * size.x * sqrt((float(i) + 0.5) / 24.0) * 2.0;
    half4 s = image.eval(q + float2(cos(a), sin(a)) * r);
    sum += max(s.rgb - threshold * 0.01, half3(0.0));
  }
  half3 g = clamp(sum / 24.0 * intensity * 0.03, half3(0.0), half3(1.0));
  return half4(min(base.rgb + g * (1.0 - base.rgb), half3(base.a)), base.a);
}`),
  fx('sharpen', 'Sharpen', 'Stylize', [p('amount', 'Amount', 0, 300, 100)], `
half4 main(float2 q) {
  float d = size.x / 540.0;
  half4 c = image.eval(q);
  half4 n = image.eval(q + float2(d, 0.0)) + image.eval(q - float2(d, 0.0)) + image.eval(q + float2(0.0, d)) + image.eval(q - float2(0.0, d));
  half3 o = c.rgb + (c.rgb - n.rgb * 0.25) * amount * 0.02;
  return half4(clamp(o, half3(0.0), half3(c.a)), c.a);
}`),
  fx('pixelate', 'Pixelate', 'Stylize', [p('block', 'Block size', 0.3, 15, 3)], `
half4 main(float2 q) {
  float b = block * 0.01 * size.x;
  return image.eval((floor(q / b) + 0.5) * b);
}`),
  fx('edges', 'Edge Detection', 'Stylize', [p('strength', 'Strength', 50, 600, 250)], `
half4 main(float2 q) {
  float d = size.x / 540.0;
  half3 x = image.eval(q + float2(d, 0.0)).rgb - image.eval(q - float2(d, 0.0)).rgb;
  half3 y = image.eval(q + float2(0.0, d)).rgb - image.eval(q - float2(0.0, d)).rgb;
  float a = image.eval(q).a;
  return half4(min(sqrt(x * x + y * y) * strength * 0.01, half3(a)), a);
}`),
  fx('vignette', 'Vignette', 'Stylize', [p('amount', 'Amount', 0, 100, 70), p('radius', 'Radius', 0, 100, 45), p('softness', 'Softness', 1, 100, 45)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float d = length(q / size - 0.5) * 1.41421;
  float k = smoothstep(radius * 0.01, (radius + softness) * 0.01, d) * amount * 0.01;
  return half4(c.rgb * (1.0 - k), c.a);
}`),
  fx('grain', 'Noise / Grain', 'Stylize', [p('amount', 'Amount', 0, 100, 25)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 v = floor(q / size.x * 720.0) + fract(time * 13.0) * 100.0;
  float n = fract(sin(dot(v, float2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return half4(clamp(c.rgb + n * amount * 0.008 * c.a, half3(0.0), half3(c.a)), c.a);
}`),
  fx('vhs', 'VHS', 'Stylize', [p('amount', 'Amount', 0, 100, 50)], `
half4 main(float2 q) {
  float k = amount * 0.01;
  float line = floor(q.y / size.y * 240.0);
  float j = fract(sin(line * 91.7 + floor(time * 24.0) * 7.3) * 43758.5453) - 0.5;
  float x = q.x + j * k * 0.012 * size.x;
  float d = k * 0.012 * size.x;
  half4 g = image.eval(float2(x, q.y));
  half3 c = half3(image.eval(float2(x + d, q.y)).r, g.g, image.eval(float2(x - d, q.y)).b);
  c *= 1.0 - k * 0.25 * mod(line, 2.0);
  return half4(c, g.a);
}`),
  fx('glitch', 'Glitch', 'Stylize', [p('amount', 'Amount', 0, 100, 40), p('block', 'Band height', 1, 25, 6), p('speed', 'Speed', 1, 30, 10)], `
half4 main(float2 q) {
  float row = floor(q.y / (block * 0.01 * size.y));
  float seed = fract(sin(row * 12.9898 + floor(time * speed) * 78.233) * 43758.5453);
  float shift = seed > 0.7 ? (seed - 0.85) * amount * 0.012 * size.x : 0.0;
  float x = q.x + shift;
  half4 g = image.eval(float2(x, q.y));
  return half4(image.eval(float2(x + shift * 0.4, q.y)).r, g.g, image.eval(float2(x - shift * 0.4, q.y)).b, g.a);
}`),

  fx('color', 'Color Correction', 'Color', [
    p('exposure', 'Exposure', -100, 100, 0),
    p('brightness', 'Brightness', -100, 100, 0),
    p('contrast', 'Contrast', -100, 100, 0),
    p('saturation', 'Saturation', -100, 100, 0),
    p('temperature', 'Temperature', -100, 100, 0),
    p('tint', 'Tint', -100, 100, 0),
    p('hue', 'Hue (°)', -180, 180, 0),
    p('highlights', 'Highlights', -100, 100, 0),
    p('shadows', 'Shadows', -100, 100, 0),
    p('whites', 'Whites', -100, 100, 0),
    p('blacks', 'Blacks', -100, 100, 0),
  ], `
half4 main(float2 q) {
  half4 src = image.eval(q);
  if (src.a <= 0.0) return src;
  float3 c = src.rgb / src.a;
  c *= pow(2.0, exposure * 0.02);
  c += brightness * 0.004;
  float black = -blacks * 0.0015;
  float white = 1.0 - whites * 0.0015;
  c = (c - black) / (white - black);
  float l = dot(c, float3(0.2126, 0.7152, 0.0722));
  c += shadows * 0.003 * (1.0 - smoothstep(0.0, 0.6, l));
  c += highlights * 0.003 * smoothstep(0.4, 1.0, l);
  c = (c - 0.5) * (1.0 + contrast * 0.01) + 0.5;
  c.r += temperature * 0.0015;
  c.b -= temperature * 0.0015;
  c.g -= tint * 0.0015;
  float a = hue * 0.0174533;
  float3 k = float3(0.57735);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  c = mix(float3(dot(c, float3(0.2126, 0.7152, 0.0722))), c, 1.0 + saturation * 0.01);
  return half4(clamp(c, 0.0, 1.0) * src.a, src.a);
}`),
  fx('invert', 'Color Inversion', 'Color', [p('amount', 'Amount', 0, 100, 100)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  return half4(mix(c.rgb, c.a - c.rgb, amount * 0.01), c.a);
}`),
  fx('posterize', 'Posterize', 'Color', [p('levels', 'Levels', 2, 16, 5)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float n = floor(levels + 0.5) - 1.0;
  return half4(floor(c.rgb / c.a * n + 0.5) / n * c.a, c.a);
}`),
];

/** Colors offered by the border and shadow effects. */
const TONES = ['White', 'Black', 'Red', 'Yellow', 'Cyan', 'Purple'];
const TONE_SKSL = `
half3 pick(float i) {
  if (i < 0.5) return half3(1.0, 1.0, 1.0);
  if (i < 1.5) return half3(0.0, 0.0, 0.0);
  if (i < 2.5) return half3(0.96, 0.25, 0.35);
  if (i < 3.5) return half3(1.0, 0.85, 0.2);
  if (i < 4.5) return half3(0.13, 0.83, 0.93);
  return half3(0.55, 0.36, 0.96);
}`;

EFFECTS.push(
  // Drawn just inside the picture's edge, so it shows even when the clip fills the screen.
  fx('border', 'Border', 'Frame', [p('width', 'Width', 0, 10, 1.5), pick('tone', 'Color', TONES)], `${TONE_SKSL}
half4 main(float2 q) {
  half4 c = image.eval(q);
  float w = width * 0.01 * size.x;
  if (c.a <= 0.0 || w <= 0.0) return c;
  float inside = 1.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.3926991;
    inside = min(inside, image.eval(q + float2(cos(a), sin(a)) * w).a);
  }
  return mix(half4(pick(tone) * c.a, c.a), c, inside);
}`),
  // Falls outside the picture, so the clip has to be smaller than the screen to show it.
  fx(
    'shadow',
    'Drop Shadow',
    'Frame',
    [
      p('reach', 'Distance', 0, 20, 4),
      p('angle', 'Angle (°)', 0, 360, 45),
      p('softness', 'Softness', 0, 10, 2),
      p('strength', 'Strength', 0, 100, 80),
      pick('tone', 'Color', TONES, 5),
    ],
    `${TONE_SKSL}
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a >= 1.0) return c;
  float a = angle * 0.0174533;
  float2 from = q - float2(cos(a), sin(a)) * reach * 0.01 * size.x;
  float cover = 0.0;
  for (int i = 0; i < 24; i++) {
    float turn = float(i) * 2.399963;
    float r = softness * 0.01 * size.x * sqrt((float(i) + 0.5) / 24.0);
    cover += image.eval(from + float2(cos(turn), sin(turn)) * r).a;
  }
  float s = cover / 24.0 * strength * 0.01;
  return c + half4(pick(tone) * s, s) * (1.0 - c.a);
}`,
  ),
);

export const effectDef = (type: string): EffectDef | undefined => EFFECTS.find((e) => e.type === type);

/** Parameter names that clash with SkSL words get a trailing underscore. */
export const uniformName = (key: string): string => (key === 'length' || key === 'repeat' ? `${key}_` : key);

/** Complete program. Uniform order is size, time, then the parameters as listed. */
export function shaderSource(def: EffectDef): string {
  const uniforms = def.params.map((param) => `uniform float ${uniformName(param.key)};`).join('\n');
  return `uniform shader image;\nuniform float2 size;\nuniform float time;\n${uniforms}\n${def.sksl}`;
}

/** Colors offered by the aura. */
const FLAMES = ['Red', 'Purple', 'Blue', 'Cyan', 'Yellow', 'Green', 'White', 'Black'];

/*
 * A flame-like glow hugging the subject: rings of samples find how near the silhouette a
 * pixel is, and moving noise tears that into tongues. Bright jagged streaks, a crack of
 * energy across the middle and drifting embers go on top.
 */
EFFECTS.push(
  fx(
    'aura',
    'Aura',
    'Stylize',
    [
      pick('shape', 'Shape from', ['Cut-out', 'Bright parts']),
      p('cut', 'Dark cut (%)', 0, 90, 15),
      p('reach', 'Size', 0, 25, 7),
      p('strength', 'Intensity', 0, 150, 100),
      p('flame', 'Flames', 0, 100, 65),
      p('speed', 'Speed', 0, 10, 3),
      p('sparks', 'Lightning', 0, 100, 60),
      p('crack', 'Energy crack', 0, 100, 50),
      p('embers', 'Embers', 0, 100, 45),
      pick('tone', 'Color', FLAMES),
    ],
    `
float3 paint(float i) {
  if (i < 0.5) return float3(1.0, 0.04, 0.09);
  if (i < 1.5) return float3(0.62, 0.2, 1.0);
  if (i < 2.5) return float3(0.1, 0.35, 1.0);
  if (i < 3.5) return float3(0.05, 0.86, 0.98);
  if (i < 4.5) return float3(1.0, 0.76, 0.05);
  if (i < 5.5) return float3(0.1, 0.95, 0.3);
  if (i < 6.5) return float3(0.96, 0.97, 1.0);
  return float3(0.02, 0.0, 0.03);
}
float rand(float2 p) {
  p = fract(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rand(i), rand(i + float2(1.0, 0.0)), f.x), mix(rand(i + float2(0.0, 1.0)), rand(i + float2(1.0, 1.0)), f.x), f.y);
}
float fbm(float2 p) {
  return vnoise(p) * 0.57 + vnoise(p * 2.03 + 11.7) * 0.29 + vnoise(p * 4.01 + 3.1) * 0.14;
}
float body(float2 p) {
  half4 c = image.eval(p);
  if (shape < 0.5) return c.a;
  float k = cut * 0.01;
  return smoothstep(k, k + 0.08, max(c.r, max(c.g, c.b)));
}
float around(float2 p, float r, float twist) {
  float total = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988 + twist;
    total += body(p + float2(cos(a), sin(a)) * r);
  }
  return total / 12.0;
}
half4 main(float2 q) {
  half4 src = image.eval(q);
  float r = reach * 0.01 * size.x;
  if (r <= 0.0 || strength <= 0.0) return src;
  float t = time * speed;
  float2 n = q / r;
  float3 tone_ = paint(tone);
  float3 hot = mix(tone_, float3(1.0), 0.7);
  float power = strength * 0.01;

  float2 warp = float2(fbm(n * 1.3 + float2(0.0, t)), fbm(n * 1.3 + float2(7.3, t * 1.3))) - 0.5;
  float2 at = q + warp * r * flame * 0.018;
  at.y += r * flame * 0.008 * fbm(n * 1.9 + float2(3.0, t * 1.7));
  float near = min(1.0, around(at, r * 0.25, 0.0) * 3.0) + min(1.0, around(at, r * 0.5, 0.26) * 3.0)
    + min(1.0, around(at, r * 0.75, 0.13) * 3.0) + min(1.0, around(at, r, 0.39) * 3.0);
  near *= 0.25;
  float tongues = near + (fbm(n * 2.6 + float2(t * 0.4, t * 2.0)) - 0.5) * flame * 0.014;
  float glow = max(smoothstep(0.36, 0.6, tongues) * step(0.01, near), near * near * 0.55);
  float inside = body(q);
  float a = clamp(glow * power, 0.0, 1.0) * (1.0 - inside);
  float hotness = smoothstep(0.8, 1.0, near) * smoothstep(0.35, 0.75, fbm(n * 3.5 - float2(0.0, t * 3.0)));
  float3 flameColor = mix(tone_ * (0.55 + 0.45 * smoothstep(0.3, 0.9, tongues)), hot, hotness);
  float3 rgb = float3(src.rgb) * (1.0 - a) + flameColor * a;
  float alpha = src.a * (1.0 - a) + a;

  float rim = 0.0;
  if (inside > 0.001) {
    rim = inside * smoothstep(0.05, 0.6, 1.0 - around(q + warp * r * 0.4, r * 0.45, 0.2)) * min(power, 1.0);
    rgb = mix(rgb, tone_ * alpha, rim * 0.8);
  }

  float ridge = 1.0 - abs(vnoise(n * 2.4 + warp * 5.0 + float2(floor(time * 12.0) * 7.1, 0.0)) * 2.0 - 1.0);
  float bolt = smoothstep(0.9, 0.99, ridge) * smoothstep(0.4, 0.65, vnoise(n * 0.8 + float2(t, 0.0)));
  bolt *= max(rim, a * smoothstep(0.55, 0.95, near)) * sparks * 0.01;
  rgb = mix(rgb, hot * alpha, clamp(bolt * 1.6, 0.0, 1.0));

  if (crack > 0.0 && inside > 0.001) {
    float x = q.x / size.x - 0.5;
    float jag = (fbm(float2(q.x / size.x * 26.0, floor(time * 10.0) * 3.7)) - 0.5) * 0.09;
    float base = (q.y - size.y * 0.5) / size.x + x * 0.22;
    float d = abs(base - jag);
    float span = 1.0 - smoothstep(0.14, 0.3, abs(x));
    float k = crack * 0.01 * inside * span;
    rgb = mix(rgb, tone_ * alpha, (1.0 - smoothstep(0.0, 0.11, abs(base))) * min(1.0, k * 1.6));
    rgb = mix(rgb, hot * alpha, (1.0 - smoothstep(0.004, 0.022, d)) * min(1.0, k * 1.8));
  }

  float2 g = float2(q.x, q.y + time * speed * 0.035 * size.x) / (0.09 * size.x);
  float2 id = floor(g);
  if (rand(id) < embers * 0.0045) {
    float2 f = fract(g) - 0.5 - (float2(rand(id + 1.7), rand(id + 5.3)) - 0.5) * 0.55;
    f.x *= 1.7;
    float spot = 1.0 - smoothstep(0.07, 0.2, length(f) + (vnoise(g * 7.0) - 0.5) * 0.16);
    if (spot > 0.0) {
      spot *= smoothstep(0.0, 0.08, around(q, r * 2.4, 0.3)) * (1.0 - inside) * min(power, 1.0);
      rgb = rgb * (1.0 - spot) + tone_ * spot;
      alpha = alpha * (1.0 - spot) + spot;
    }
  }
  return half4(half3(clamp(rgb, 0.0, alpha)), half(alpha));
}`,
  ),
);

/* Transitions. Keyframe Completion from 0 to 100 to wipe a layer away, or 100 to 0 to reveal it. */
EFFECTS.push(
  {
    ...fx('wipe', 'Wipe', 'Transition', [p('amount', 'Completion (%)', 0, 100, 50), p('angle', 'Angle (°)', -180, 180, 0), p('feather', 'Feather', 0, 100, 3)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float2 d = float2(cos(a), sin(a));
  float along = dot(q - size * 0.5, d) / (abs(d.x) * size.x + abs(d.y) * size.y) + 0.5;
  float f = feather * 0.005 + 0.001;
  float c = amount * 0.01 * (1.0 + 2.0 * f) - f;
  return image.eval(q) * smoothstep(c - f, c + f, along);
}`),
    onLayer: true,
  },
  {
    ...fx('radialwipe', 'Radial Wipe', 'Transition', [
      p('amount', 'Completion (%)', 0, 100, 50),
      p('angle', 'Start angle (°)', -180, 180, 0),
      pick('dir', 'Direction', ['Clockwise', 'Counter', 'Both']),
      p('centerX', 'Center X', 0, 100, 50),
      p('centerY', 'Center Y', 0, 100, 50),
      p('feather', 'Feather', 0, 100, 2),
    ], `
half4 main(float2 q) {
  float2 v = q - size * float2(centerX, centerY) * 0.01;
  float turn = fract((atan(v.y, v.x) * 57.29578 + 90.0 - angle) / 360.0);
  float along = dir < 0.5 ? turn : dir < 1.5 ? 1.0 - turn : 1.0 - abs(turn * 2.0 - 1.0);
  float f = feather * 0.005 + 0.001;
  float c = amount * 0.01 * (1.0 + 2.0 * f) - f;
  return image.eval(q) * smoothstep(c - f, c + f, along);
}`),
    onLayer: true,
  },
);

/*
 * The 3D effects. Each traces a ray from a viewer in front of the screen through every pixel
 * and finds where it meets the shape, so the perspective is true. Lengths here are fractions
 * of the longer side of the layer's box. The shape is turned by turning the ray the other way.
 */
const VIEW = `
// Which way the nulls above have turned the layer.
uniform float3 basisX;
uniform float3 basisY;
uniform float3 basisZ;
float3 carried(float3 v) { return float3(dot(basisX, v), dot(basisY, v), dot(basisZ, v)); }

float unit() { return max(size.x, size.y); }
float focal() { return mix(4.0, 0.6, persp * 0.01); }
float3 unturn(float3 v, float3 degrees) {
  float3 a = degrees * 0.0174533;
  float c = cos(a.z);
  float s = sin(a.z);
  v = float3(c * v.x + s * v.y, c * v.y - s * v.x, v.z);
  c = cos(a.y);
  s = sin(a.y);
  v = float3(c * v.x - s * v.z, v.y, s * v.x + c * v.z);
  c = cos(a.x);
  s = sin(a.x);
  return float3(v.x, c * v.y + s * v.z, c * v.z - s * v.y);
}
float3 ray(float2 q) { return float3((q - size * 0.5) / unit(), focal()); }
half4 lit(half4 c, float facing) {
  c.rgb *= half(mix(1.0, 0.25 + 0.75 * facing, shade * 0.01));
  return c;
}
/* Reads the picture, keeping half a pixel inside it so shapes have no seam at their edges. */
half4 picture(float2 at) { return image.eval(clamp(at, float2(0.75), size - 0.75)); }
`;

/* A flat picture standing in space. */
const CARD = `${VIEW}
half4 card(float2 q, float3 angles, float away) {
  float3 o = unturn(carried(float3(0.0, 0.0, -focal() - away)), angles);
  float3 d = unturn(carried(ray(q)), angles);
  if (abs(d.z) < 0.00001) return half4(0.0);
  float t = -o.z / d.z;
  if (t <= 0.0) return half4(0.0);
  float2 at = (o.xy + t * d.xy) * unit() + size * 0.5;
  return lit(image.eval(at), abs(d.z) / length(d));
}
`;

/* A box with the picture on all six sides, cropped to fit each one. */
const BOX = `${VIEW}
half4 face(float3 at, float3 h, float3 d) {
  float3 n = abs(at / h);
  float2 uv;
  float2 span;
  float facing;
  if (n.x >= n.y && n.x >= n.z) {
    uv = float2(at.x > 0.0 ? at.z : -at.z, at.y);
    span = 2.0 * h.zy;
    facing = abs(d.x);
  } else if (n.y >= n.z) {
    uv = float2(at.x, at.y < 0.0 ? -at.z : at.z);
    span = 2.0 * h.xz;
    facing = abs(d.y);
  } else {
    uv = float2(at.z < 0.0 ? at.x : -at.x, at.y);
    span = 2.0 * h.xy;
    facing = abs(d.z);
  }
  float2 px = span * unit();
  float fit = max(px.x / size.x, px.y / size.y);
  return lit(picture(uv * unit() / fit + size * 0.5), facing / length(d));
}
half4 solid(float2 q, float3 h) {
  float3 angles = float3(rotX, rotY, rotZ);
  float3 turning = float3(0.0, time * spin, 0.0);
  float3 o = unturn(unturn(carried(float3(0.0, 0.0, -focal())), angles), turning);
  float3 d = unturn(unturn(carried(ray(q)), angles), turning);
  float3 inv = 1.0 / (d + 0.000001);
  float3 a = (-h - o) * inv;
  float3 b = (h - o) * inv;
  float3 lo = min(a, b);
  float3 hi = max(a, b);
  float enter = max(max(lo.x, lo.y), lo.z);
  float leave = min(min(hi.x, hi.y), hi.z);
  if (enter > leave || leave < 0.0) return half4(0.0);
  half4 front = face(o + d * enter, h, d);
  return front + face(o + d * leave, h, d) * (1.0 - front.a);
}
`;

const turns = (x: number, y: number, z: number): ParamDef[] => [p('rotX', 'Tilt X (°)', -360, 360, x), p('rotY', 'Turn Y (°)', -360, 360, y), p('rotZ', 'Roll Z (°)', -360, 360, z)];
const spin = p('spin', 'Auto spin (°/s)', -360, 360, 0);
const persp = p('persp', 'Perspective', 0, 100, 60);
const shade = p('shade', 'Shading', 0, 100, 60);
const threeD = (type: string, name: string, params: ParamDef[], sksl: string): EffectDef => ({ ...fx(type, name, '3D', params, sksl), onLayer: true });

EFFECTS.push(
  threeD('flip3d', 'Flip Layer', [pick('axis', 'Flip', ['Sideways', 'Up and down']), p('angle', 'Angle (°)', -360, 360, 180), persp, shade], `${CARD}
half4 main(float2 q) {
  return card(q, axis < 0.5 ? float3(0.0, angle, 0.0) : float3(angle, 0.0, 0.0), 0.0);
}`),
  threeD('rot3d', '3D Rotate', [...turns(0, 35, 0), p('away', 'Push back', -50, 300, 0), persp, shade], `${CARD}
half4 main(float2 q) {
  return card(q, float3(rotX, rotY, rotZ), away * 0.01);
}`),
  threeD('swing3d', '3D Swing', [p('amount', 'Swing (°)', 0, 90, 35), p('speed', 'Speed', 0, 10, 0.7), pick('axis', 'Swings', ['Sideways', 'Up and down', 'Both']), persp, shade], `${CARD}
half4 main(float2 q) {
  float a = time * speed * 6.2831853;
  float3 angles = axis < 0.5 ? float3(0.0, sin(a), 0.0) : axis < 1.5 ? float3(sin(a), 0.0, 0.0) : float3(sin(a), cos(a), 0.0);
  return card(q, angles * amount, 0.0);
}`),
  threeD('cube3d', '3D Cube', [p('scale', 'Size', 5, 150, 60), ...turns(20, 35, 0), spin, persp, shade], `${BOX}
half4 main(float2 q) {
  return solid(q, float3(scale * 0.005 * min(size.x, size.y) / unit()));
}`),
  threeD('box3d', '3D Box', [p('boxW', 'Width', 5, 150, 80), p('boxH', 'Height', 5, 150, 50), p('boxD', 'Depth', 5, 150, 35), ...turns(20, 35, 0), spin, persp, shade], `${BOX}
half4 main(float2 q) {
  return solid(q, float3(boxW, boxH, boxD) * 0.005 * min(size.x, size.y) / unit());
}`),
  threeD('sphere3d', '3D Sphere', [p('scale', 'Size', 5, 150, 85), p('rotX', 'Tilt X (°)', -360, 360, 12), p('rotY', 'Turn Y (°)', -360, 360, 0), spin, pick('wrap', 'Picture wraps', ['Twice', 'Once']), persp, shade], `${VIEW}
half4 skin(float3 at, float r, float facing) {
  float u = fract(atan(at.x, -at.z) / 6.2831853 * (wrap < 0.5 ? 2.0 : 1.0) + 0.5);
  float v = asin(clamp(at.y / r, -1.0, 1.0)) / 3.14159265 + 0.5;
  return lit(picture(size * 0.5 + (float2(u, v) - 0.5) * min(size.x, size.y)), facing);
}
half4 main(float2 q) {
  float r = scale * 0.005 * min(size.x, size.y) / unit();
  float3 angles = float3(rotX, rotY, 0.0);
  float3 turning = float3(0.0, time * spin, 0.0);
  float3 o = unturn(unturn(carried(float3(0.0, 0.0, -focal())), angles), turning);
  float3 d = unturn(unturn(carried(ray(q)), angles), turning);
  float a = dot(d, d);
  float b = dot(o, d);
  // How near the ray passes to the middle gives a smooth edge.
  float cover = clamp((r - length(o - d * (b / a))) * unit() + 0.5, 0.0, 1.0);
  if (cover <= 0.0) return half4(0.0);
  float root = sqrt(max(b * b - a * (dot(o, o) - r * r), 0.0));
  float3 first = o + d * ((-b - root) / a);
  float3 second = o + d * ((-b + root) / a);
  half4 front = skin(first, r, max(0.0, -dot(first, d) / (r * sqrt(a))));
  half4 back = skin(second, r, max(0.0, dot(second, d) / (r * sqrt(a))));
  return (front + back * (1.0 - front.a)) * half(cover);
}`),
  threeD('cylinder3d', '3D Cylinder', [p('scale', 'Size', 5, 150, 70), p('rotX', 'Tilt X (°)', -360, 360, 18), p('rotZ', 'Roll Z (°)', -360, 360, 0), p('rotY', 'Turn Y (°)', -360, 360, 0), spin, persp, shade], `${VIEW}
half4 skin(float3 at, float r, float height, float3 d, bool cap) {
  if (cap) return lit(picture(size * 0.5 + at.xz / (2.0 * r) * min(size.x, size.y)), abs(d.y) / length(d));
  float u = fract(atan(at.x, -at.z) / 3.14159265 + 0.5);
  float facing = abs(dot(at.xz, d.xz)) / (r * length(d));
  return lit(picture(float2(u, at.y / height + 0.5) * size), facing);
}
half4 main(float2 q) {
  float r = scale * 0.01 * size.x / 3.14159265 / unit();
  float height = scale * 0.01 * size.y / unit();
  float3 angles = float3(rotX, rotY, rotZ);
  float3 turning = float3(0.0, time * spin, 0.0);
  float3 o = unturn(unturn(carried(float3(0.0, 0.0, -focal())), angles), turning);
  float3 d = unturn(unturn(carried(ray(q)), angles), turning);
  float a = dot(d.xz, d.xz) + 0.000001;
  float b = dot(o.xz, d.xz);
  float disc = b * b - a * (dot(o.xz, o.xz) - r * r);
  if (disc < 0.0) return half4(0.0);
  float root = sqrt(disc);
  float wallIn = (-b - root) / a;
  float wallOut = (-b + root) / a;
  float endA = (-height * 0.5 - o.y) / (d.y + 0.000001);
  float endB = (height * 0.5 - o.y) / (d.y + 0.000001);
  float enter = max(wallIn, min(endA, endB));
  float leave = min(wallOut, max(endA, endB));
  if (enter > leave || leave < 0.0) return half4(0.0);
  half4 front = skin(o + d * enter, r, height, d, enter > wallIn);
  return front + skin(o + d * leave, r, height, d, leave < wallOut) * (1.0 - front.a);
}`),
  threeD('pyramid3d', '3D Pyramid', [p('scale', 'Size', 5, 150, 80), ...turns(18, 30, 0), spin, persp, shade], `${VIEW}
float3 outward(float side, float b, float h) {
  if (side < 0.5) return float3(0.0, -b, -h);
  if (side < 1.5) return float3(h, -b, 0.0);
  if (side < 2.5) return float3(0.0, -b, h);
  if (side < 3.5) return float3(-h, -b, 0.0);
  return float3(0.0, 1.0, 0.0);
}
half4 skin(float3 at, float side, float b, float h, float3 d) {
  float2 uv;
  if (side < 0.5) uv = float2(at.x, at.y);
  else if (side < 1.5) uv = float2(at.z, at.y);
  else if (side < 2.5) uv = float2(-at.x, at.y);
  else if (side < 3.5) uv = float2(-at.z, at.y);
  else uv = float2(at.x, -at.z / (2.0 * b) * h);
  uv = float2(uv.x / (2.0 * b), uv.y / h) * min(size.x, size.y) + size * 0.5;
  return lit(picture(uv), abs(dot(normalize(outward(side, b, h)), d)) / length(d));
}
half4 main(float2 q) {
  float b = scale * 0.004 * min(size.x, size.y) / unit();
  float h = b * 2.0;
  float3 angles = float3(rotX, rotY, rotZ);
  float3 turning = float3(0.0, time * spin, 0.0);
  float3 o = unturn(unturn(carried(float3(0.0, 0.0, -focal())), angles), turning);
  float3 d = unturn(unturn(carried(ray(q)), angles), turning);
  float enter = -1000.0;
  float leave = 1000.0;
  float first = 0.0;
  float last = 0.0;
  for (int i = 0; i < 5; i++) {
    float side = float(i);
    float3 n = outward(side, b, h);
    float room = (side < 3.5 ? b * h * 0.5 : h * 0.5) - dot(n, o);
    float toward = dot(n, d) + 0.000001;
    float t = room / toward;
    if (toward < 0.0) {
      if (t > enter) { enter = t; first = side; }
    } else if (t < leave) {
      leave = t;
      last = side;
    }
  }
  if (enter > leave || leave < 0.0) return half4(0.0);
  half4 front = skin(o + d * enter, first, b, h, d);
  return front + skin(o + d * leave, last, b, h, d) * (1.0 - front.a);
}`),
  threeD('extrude3d', '3D Extrude', [p('depth', 'Thickness', 0, 60, 14), ...turns(10, 30, 0), persp, shade], `${VIEW}
half4 main(float2 q) {
  float3 angles = float3(rotX, rotY, rotZ);
  float3 o = unturn(carried(float3(0.0, 0.0, -focal())), angles);
  float3 d = unturn(carried(ray(q)), angles);
  if (abs(d.z) < 0.00001) return half4(0.0);
  float thick = depth * 0.01 * min(size.x, size.y) / unit();
  float facing = abs(d.z) / length(d);
  half4 total = half4(0.0);
  // Copies of the picture stacked through the thickness, nearest first.
  for (int i = 0; i < 40; i++) {
    float k = float(i) / 39.0;
    float z = ((d.z > 0.0 ? k : 1.0 - k) - 0.5) * thick;
    float t = (z - o.z) / d.z;
    half4 c = image.eval((o.xy + d.xy * t) * unit() + size * 0.5);
    if (i == 0) c = lit(c, facing);
    else c.rgb *= half(0.55 - 0.25 * k);
    total += c * (1.0 - total.a);
  }
  return total;
}`),
);

/*
 * A shape cut into the layer, measured in the layer's own box, so it moves with the layer.
 * Include keeps what is inside the shape, and exclude cuts it out.
 */
EFFECTS.push({
  ...fx(
    'shapemask',
    'Shape Mask',
    'Mask',
    [
      pick('mode', 'Mode', ['Include', 'Exclude']),
      pick('shape', 'Shape', ['Rectangle', 'Circle', 'Heart', 'Star', 'Split']),
      p('posX', 'X (%)', -100, 100, 0),
      p('posY', 'Y (%)', -100, 100, 0),
      p('wide', 'Width (%)', 1, 300, 60),
      p('tall', 'Height (%)', 1, 300, 60),
      p('angle', 'Angle (°)', -360, 360, 0),
      p('feather', 'Soft edge (%)', 0, 50, 1),
    ],
    `
float heart(float2 p) {
  p.x = abs(p.x);
  if (p.x + p.y > 1.0) return length(p - float2(0.25, 0.75)) - 0.35355;
  float2 a = p - float2(0.0, 1.0);
  float2 b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}
float star(float2 p) {
  float2 k1 = float2(0.809016994, -0.587785252);
  float2 k2 = float2(-k1.x, k1.y);
  p.x = abs(p.x);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x);
  p.y -= 1.0;
  float2 ba = 0.45 * float2(-k1.y, k1.x) - float2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, 1.0);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
half4 main(float2 coord) {
  float2 q = coord - size * (0.5 + float2(posX, posY) * 0.01);
  float turn = radians(angle);
  q = float2(cos(turn) * q.x + sin(turn) * q.y, cos(turn) * q.y - sin(turn) * q.x);
  float2 h = max(size * float2(wide, tall) * 0.005, float2(0.5));
  float least = min(h.x, h.y);
  float d;
  if (shape < 0.5) {
    float2 out2 = abs(q) - h;
    d = length(max(out2, float2(0.0))) + min(max(out2.x, out2.y), 0.0);
  } else if (shape < 1.5) {
    d = (length(q / h) - 1.0) * least;
  } else if (shape < 2.5) {
    float2 n = q / h;
    d = heart(float2(n.x * 0.604, (1.0 - n.y) * 0.552)) * least / 0.58;
  } else if (shape < 3.5) {
    float2 n = q / h;
    d = star(float2(n.x, -n.y)) * least;
  } else {
    d = q.y;
  }
  float soft = max(feather * 0.01 * min(size.x, size.y), 0.75);
  float kept = 1.0 - smoothstep(-soft, soft, d);
  if (mode > 0.5) kept = 1.0 - kept;
  return image.eval(coord) * half(kept);
}
`,
  ),
  onLayer: true,
});
