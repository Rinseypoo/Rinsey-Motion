import { Category, EffectDef, ParamDef, TINT_SKSL, TONES, fx, motion, p, pick } from './effectKit';

/*
 * The second half of the library. As in effects.ts, shaders work in canvas space and lengths
 * are percentages of the canvas, so a preview and a larger export look the same.
 */

const HELP = `
float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }
float rnd(float2 v) { return fract(sin(dot(v, float2(127.1, 311.7))) * 43758.5453); }
float vnoise(float2 v) {
  float2 i = floor(v);
  float2 f = fract(v);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i), rnd(i + float2(1.0, 0.0)), f.x), mix(rnd(i + float2(0.0, 1.0)), rnd(i + float2(1.0, 1.0)), f.x), f.y);
}
float3 spectrum(float h) { return clamp(abs(fract(h + float3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
`;

const sh = (type: string, name: string, category: Category, params: ParamDef[], body: string): EffectDef =>
  fx(type, name, category, params, `${HELP}${TINT_SKSL}${body}`);

/** Works in the layer's own box. */
const box = (type: string, name: string, category: Category, params: ParamDef[], body: string): EffectDef => ({
  ...sh(type, name, category, params, body),
  onLayer: true,
});

/** Changes only the color of each pixel: `body` rewrites `c`, the color without its transparency. */
const grade = (type: string, name: string, params: ParamDef[], body: string, category: Category = 'Color'): EffectDef =>
  sh(type, name, category, params, `
half4 main(float2 q) {
  half4 src = image.eval(q);
  if (src.a <= 0.0) return src;
  float3 c = float3(src.rgb) / float(src.a);
${body}
  return half4(half3(clamp(c, 0.0, 1.0)) * src.a, src.a);
}`);

const amount = (def = 100) => p('amount', 'Amount', 0, 100, def);
const tone = (def = 0, key = 'tone', label = 'Color') => pick(key, label, TONES, def);
const speed = (def = 1, max = 10) => p('speed', 'Speed', 0, max, def);
const completion = p('done', 'Completion (%)', 0, 100, 50);

const COLOR: EffectDef[] = [
  grade('mono', 'Black & White', [amount()], `  c = mix(c, float3(luma(c)), amount * 0.01);`),
  grade('sepia', 'Sepia', [amount()], `
  float3 s = float3(dot(c, float3(0.393, 0.769, 0.189)), dot(c, float3(0.349, 0.686, 0.168)), dot(c, float3(0.272, 0.534, 0.131)));
  c = mix(c, s, amount * 0.01);`),
  grade('colorfill', 'Color Fill', [tone(5), amount(70)], `  c = mix(c, tint(tone), amount * 0.01);`),
  grade('gradientmap', 'Gradient Map', [tone(1, 'dark', 'Shadows'), tone(6, 'light', 'Highlights'), amount()], `
  c = mix(c, mix(tint(dark), tint(light), luma(c)), amount * 0.01);`),
  grade('colorize', 'Colorize', [p('hue', 'Hue (°)', 0, 360, 260), p('sat', 'Saturation', 0, 100, 65), amount()], `
  float3 wash = mix(float3(1.0), spectrum(hue / 360.0), sat * 0.01);
  float l = luma(c);
  float3 made = l < 0.5 ? wash * l * 2.0 : mix(wash, float3(1.0), (l - 0.5) * 2.0);
  c = mix(c, made, amount * 0.01);`),
  grade('hueshift', 'Hue Cycle', [p('hue', 'Hue (°)', 0, 360, 90), p('speed', 'Turns per s', 0, 4, 0.3)], `
  float a = (hue * 0.0174533) + time * speed * 6.2831853;
  float3 k = float3(0.57735);
  c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));`),
  grade('vibrance', 'Vibrance', [p('amount', 'Amount', -100, 100, 60)], `
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(float3(luma(c)), c, 1.0 + amount * 0.01 * (1.0 - sat));`),
  grade('gamma', 'Gamma', [p('gamma', 'Gamma', 0.2, 3, 1.4)], `  c = pow(c, float3(1.0 / gamma));`),
  grade('threshold', 'Threshold', [p('cut', 'Level', 0, 100, 50), p('soft', 'Softness', 0, 50, 3)], `
  c = float3(smoothstep(cut * 0.01 - soft * 0.01 - 0.001, cut * 0.01 + soft * 0.01 + 0.001, luma(c)));`),
  grade('solarize', 'Solarize', [p('cut', 'Level', 0, 100, 55), amount()], `
  float3 s = float3(c.r > cut * 0.01 ? 1.0 - c.r : c.r, c.g > cut * 0.01 ? 1.0 - c.g : c.g, c.b > cut * 0.01 ? 1.0 - c.b : c.b);
  c = mix(c, s * 1.6, amount * 0.01);`),
  grade('channels', 'Channel Swap', [pick('order', 'Order', ['BGR', 'GBR', 'BRG', 'RBG', 'GRB'])], `
  if (order < 0.5) c = c.bgr;
  else if (order < 1.5) c = c.gbr;
  else if (order < 2.5) c = c.brg;
  else if (order < 3.5) c = c.rbg;
  else c = c.grb;`),
  grade('flash', 'Flash', [tone(), p('speed', 'Flashes per s', 0.5, 20, 4), amount(85)], `
  float k = pow(1.0 - fract(time * speed), 3.0);
  c = mix(c, tint(tone), k * amount * 0.01);`),
  grade('lightflicker', 'Light Flicker', [speed(8, 30), amount(40)], `
  float k = vnoise(float2(time * speed, 3.0)) - 0.5;
  c *= 1.0 + k * amount * 0.016;`),
  grade('nightvision', 'Night Vision', [amount()], `
  float n = rnd(floor(q / size.x * 540.0) + fract(time * 7.0) * 91.0) - 0.5;
  float l = luma(c);
  float3 green = float3(0.08, 1.0, 0.2) * (l * 1.5 + n * 0.18);
  float edge = 1.0 - smoothstep(0.35, 0.72, length(q / size - 0.5));
  c = mix(c, green * edge, amount * 0.01);`),
  grade('thermal', 'Thermal', [amount()], `
  float l = luma(c);
  float3 heat = l < 0.5 ? mix(float3(0.05, 0.0, 0.5), float3(0.95, 0.05, 0.25), l * 2.0) : mix(float3(0.95, 0.05, 0.25), float3(1.0, 0.95, 0.3), l * 2.0 - 1.0);
  c = mix(c, heat, amount * 0.01);`),
  grade('bleach', 'Bleach Bypass', [amount(80)], `
  float l = luma(c);
  float3 over = l < 0.5 ? 2.0 * c * l : 1.0 - 2.0 * (1.0 - c) * (1.0 - l);
  c = mix(c, over, amount * 0.01);`),
  grade('tealorange', 'Teal & Orange', [amount(75)], `
  float l = luma(c);
  float3 graded = c + mix(float3(-0.12, 0.05, 0.12), float3(0.13, 0.03, -0.12), smoothstep(0.15, 0.75, l));
  c = mix(c, (graded - 0.5) * 1.08 + 0.5, amount * 0.01);`),
  grade('neontone', 'Cyber Tone', [amount(75)], `
  float l = luma(c);
  float3 night = mix(float3(0.12, 0.0, 0.35), float3(1.0, 0.25, 0.85), smoothstep(0.0, 0.65, l));
  night = mix(night, float3(0.3, 0.95, 1.0), smoothstep(0.6, 1.0, l));
  c = mix(c, night, amount * 0.01);`),
  sh('lightleak', 'Light Leak', 'Color', [tone(9), speed(0.5, 4), amount(60)], `
half4 main(float2 q) {
  half4 src = image.eval(q);
  float2 u = q / size;
  float a = vnoise(u * 2.2 + float2(time * speed, time * speed * 0.4));
  float b = vnoise(u * 3.1 - float2(time * speed * 0.7, 2.0));
  float k = smoothstep(0.35, 0.9, a) * (1.0 - u.x * 0.6) + smoothstep(0.55, 0.95, b) * u.x * 0.8;
  float3 add = tint(tone) * k * amount * 0.012 * float(src.a);
  return half4(half3(1.0 - (1.0 - float3(src.rgb)) * (1.0 - clamp(add, 0.0, 1.0))), src.a);
}`),
  sh('lightsweep', 'Light Sweep', 'Color', [p('width', 'Width', 1, 60, 14), p('angle', 'Angle (°)', -90, 90, 25), p('speed', 'Sweeps per s', 0, 4, 0.6), amount(70), tone()], `
half4 main(float2 q) {
  half4 src = image.eval(q);
  float a = angle * 0.0174533;
  float along = dot(q - size * 0.5, float2(cos(a), sin(a))) / size.x;
  float at = fract(time * speed + 0.25) * 2.4 - 1.2;
  float k = 1.0 - smoothstep(0.0, width * 0.01, abs(along - at));
  return half4(half3(min(float3(src.rgb) + tint(tone) * k * amount * 0.01 * float(src.a), float3(src.a))), src.a);
}`),
  sh('bloom', 'Dreamy Bloom', 'Color', [p('radius', 'Radius', 0, 10, 3), amount(70)], `
half4 main(float2 q) {
  half4 base = image.eval(q);
  float3 sum = float3(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.399963;
    float r = radius * 0.01 * size.x * sqrt((float(i) + 0.5) / 24.0);
    sum += float3(image.eval(q + float2(cos(a), sin(a)) * r).rgb);
  }
  float3 soft = sum / 24.0 * amount * 0.01;
  float3 made = 1.0 - (1.0 - float3(base.rgb)) * (1.0 - soft);
  return half4(half3(min(made, float3(base.a))), base.a);
}`),
  sh('rays', 'Light Rays', 'Color', [p('reach', 'Length', 0, 80, 35), p('centerX', 'Center X', 0, 100, 50), p('centerY', 'Center Y', 0, 100, 25), amount(70)], `
half4 main(float2 q) {
  half4 base = image.eval(q);
  float2 m = size * float2(centerX, centerY) * 0.01;
  float3 sum = float3(0.0);
  for (int i = 0; i < 24; i++) {
    float k = float(i) / 23.0;
    float4 s = float4(image.eval(m + (q - m) * (1.0 - reach * 0.01 * k)));
    sum += max(s.rgb - 0.45, float3(0.0)) * (1.0 - k);
  }
  float3 add = sum / 12.0 * amount * 0.05;
  float3 made = 1.0 - (1.0 - float3(base.rgb)) * (1.0 - clamp(add, 0.0, 1.0));
  return half4(half3(min(made, float3(base.a))), base.a);
}`),
  sh('lensflare', 'Lens Flare', 'Color', [p('posX', 'X (%)', 0, 100, 28), p('posY', 'Y (%)', 0, 100, 24), p('reach', 'Size', 2, 60, 20), tone(3), amount(80)], `
half4 main(float2 q) {
  half4 src = image.eval(q);
  float2 m = size * float2(posX, posY) * 0.01;
  float r = reach * 0.01 * size.x;
  float d = length(q - m) / r;
  float k = exp(-d * d * 6.0) + 0.35 / (1.0 + d * d * 4.0);
  k += exp(-abs(q.y - m.y) / (r * 0.04)) * exp(-abs(q.x - m.x) / (r * 2.5)) * 0.7;
  float2 across = size * 0.5 - m;
  for (int i = 1; i < 5; i++) {
    float2 spot = m + across * (float(i) * 0.55);
    k += (1.0 - smoothstep(0.75, 1.0, length(q - spot) / (r * (0.12 + 0.07 * float(i))))) * 0.18;
  }
  float3 add = mix(tint(tone), float3(1.0), exp(-d * d * 14.0)) * k * amount * 0.01 * float(src.a);
  return half4(half3(min(float3(src.rgb) + add, float3(src.a))), src.a);
}`),
];

const DRAWING: EffectDef[] = [
  sh('outline', 'Outline', 'Drawing', [p('width', 'Width', 0.2, 6, 1.2), tone()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a >= 1.0) return c;
  float w = width * 0.01 * size.x;
  float cover = 0.0;
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 0.3926991;
    cover = max(cover, float(image.eval(q + float2(cos(a), sin(a)) * w).a));
    cover = max(cover, float(image.eval(q + float2(cos(a), sin(a)) * w * 0.5).a));
  }
  return c + half4(half3(tint(tone) * cover), half(cover)) * (1.0 - c.a);
}`),
  sh('halo', 'Glow Outline', 'Drawing', [p('reach', 'Size', 0.5, 20, 6), tone(4), amount(90)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a >= 1.0) return c;
  float cover = 0.0;
  for (int i = 0; i < 32; i++) {
    float a = float(i) * 2.399963;
    float r = reach * 0.01 * size.x * sqrt((float(i) + 0.5) / 32.0);
    cover += float(image.eval(q + float2(cos(a), sin(a)) * r).a);
  }
  float k = clamp(cover / 32.0 * 2.2 * amount * 0.01, 0.0, 1.0);
  return c + half4(half3(tint(tone) * k), half(k)) * (1.0 - c.a);
}`),
  sh('neonedges', 'Neon Edges', 'Drawing', [p('strength', 'Strength', 50, 600, 260), tone(4), p('keep', 'Keep picture (%)', 0, 100, 15)], `
half4 main(float2 q) {
  float d = size.x / 540.0;
  float3 x = float3(image.eval(q + float2(d, 0.0)).rgb - image.eval(q - float2(d, 0.0)).rgb);
  float3 y = float3(image.eval(q + float2(0.0, d)).rgb - image.eval(q - float2(0.0, d)).rgb);
  half4 c = image.eval(q);
  float edge = clamp(length(sqrt(x * x + y * y)) * strength * 0.008, 0.0, 1.0);
  float3 made = float3(c.rgb) * keep * 0.01 + tint(tone) * edge * float(c.a);
  return half4(half3(min(made, float3(c.a))), c.a);
}`),
  sh('sketch', 'Pencil Sketch', 'Drawing', [p('strength', 'Strength', 50, 800, 320), amount()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float d = size.x / 540.0;
  float x = luma(float3(image.eval(q + float2(d, 0.0)).rgb - image.eval(q - float2(d, 0.0)).rgb));
  float y = luma(float3(image.eval(q + float2(0.0, d)).rgb - image.eval(q - float2(0.0, d)).rgb));
  float ink = clamp(sqrt(x * x + y * y) * strength * 0.012, 0.0, 1.0);
  float paper = 0.94 - 0.08 * rnd(floor(q / d));
  float shade = luma(float3(c.rgb) / float(c.a));
  float3 made = float3(paper * (0.75 + 0.25 * shade) * (1.0 - ink));
  return half4(mix(c.rgb, half3(made) * c.a, half(amount * 0.01)), c.a);
}`),
  sh('cartoon', 'Cartoon', 'Drawing', [p('levels', 'Color steps', 2, 10, 5), p('ink', 'Lines', 0, 100, 70)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float d = size.x / 540.0;
  float x = luma(float3(image.eval(q + float2(d, 0.0)).rgb - image.eval(q - float2(d, 0.0)).rgb));
  float y = luma(float3(image.eval(q + float2(0.0, d)).rgb - image.eval(q - float2(0.0, d)).rgb));
  float n = floor(levels + 0.5);
  float3 flat_ = floor(float3(c.rgb) / float(c.a) * n + 0.5) / n;
  float line_ = 1.0 - smoothstep(0.08, 0.2, sqrt(x * x + y * y)) * ink * 0.01;
  return half4(half3(clamp(flat_ * 1.05, 0.0, 1.0) * line_) * c.a, c.a);
}`),
  sh('emboss', 'Emboss', 'Drawing', [p('strength', 'Strength', 0, 600, 220), p('angle', 'Angle (°)', 0, 360, 135), amount()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float a = angle * 0.0174533;
  float2 d = float2(cos(a), sin(a)) * size.x / 360.0;
  float lift = 0.5 + luma(float3(image.eval(q + d).rgb - image.eval(q - d).rgb)) * strength * 0.01;
  return half4(mix(c.rgb, half3(clamp(lift, 0.0, 1.0)) * c.a, half(amount * 0.01)), c.a);
}`),
  sh('halftone', 'Halftone', 'Drawing', [p('cell', 'Dot spacing', 0.6, 8, 2), p('angle', 'Angle (°)', 0, 90, 30), tone(1, 'paper', 'Paper'), pick('ink', 'Dots', ['Picture color', 'White', 'Black'])], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float a = angle * 0.0174533;
  float s = cell * 0.01 * size.x;
  float2 r = float2(cos(a) * q.x + sin(a) * q.y, cos(a) * q.y - sin(a) * q.x);
  float2 mid = (floor(r / s) + 0.5) * s;
  float2 back = float2(cos(a) * mid.x - sin(a) * mid.y, sin(a) * mid.x + cos(a) * mid.y);
  half4 here = image.eval(back);
  float3 col = float3(here.rgb) / max(float(here.a), 0.001);
  float weight = ink < 0.5 ? 0.35 + 0.65 * sqrt(luma(col)) : ink < 1.5 ? sqrt(luma(col)) : sqrt(1.0 - luma(col));
  float dotted = 1.0 - smoothstep(-1.0, 1.0, length(r - mid) - weight * s * 0.68);
  float3 mark = ink < 0.5 ? col : ink < 1.5 ? float3(1.0) : float3(0.0);
  return half4(half3(mix(tint(paper), mark, dotted)) * c.a, c.a);
}`),
  sh('hatch', 'Crosshatch', 'Drawing', [p('cell', 'Line spacing', 0.5, 5, 1.2), amount()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float s = cell * 0.01 * size.x;
  float l = luma(float3(c.rgb) / float(c.a));
  float made = 1.0;
  if (l < 0.8 && mod(q.x + q.y, s) < s * 0.22) made = 0.12;
  if (l < 0.55 && mod(q.x - q.y, s) < s * 0.22) made = 0.12;
  if (l < 0.35 && mod(q.x + q.y + s * 0.5, s) < s * 0.22) made = 0.08;
  if (l < 0.18 && mod(q.x - q.y + s * 0.5, s) < s * 0.22) made = 0.05;
  return half4(mix(c.rgb, half3(made) * c.a, half(amount * 0.01)), c.a);
}`),
  sh('linescreen', 'Line Screen', 'Drawing', [p('cell', 'Line spacing', 0.4, 6, 1.4), p('angle', 'Angle (°)', 0, 180, 0), tone(1, 'paper', 'Paper')], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float a = angle * 0.0174533;
  float s = cell * 0.01 * size.x;
  float along = q.y * cos(a) - q.x * sin(a);
  float l = luma(float3(c.rgb) / float(c.a));
  float d = abs(fract(along / s) - 0.5) * 2.0;
  float on = 1.0 - smoothstep(l - 0.15, l + 0.15, d);
  return half4(half3(mix(tint(paper), float3(c.rgb) / float(c.a), on)) * c.a, c.a);
}`),
];

const BLUR: EffectDef[] = [
  sh('tiltshift', 'Tilt Shift', 'Blur', [p('radius', 'Blur', 0, 8, 2.5), p('center', 'Focus at (%)', 0, 100, 50), p('band', 'Focus height (%)', 0, 100, 24)], `
half4 main(float2 q) {
  float away = smoothstep(band * 0.005, band * 0.005 + 0.2, abs(q.y / size.y - center * 0.01));
  float r = radius * 0.01 * size.x * away;
  if (r < 0.5) return image.eval(q);
  half4 c = half4(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.399963;
    c += image.eval(q + float2(cos(a), sin(a)) * r * sqrt((float(i) + 0.5) / 24.0));
  }
  return c / 24.0;
}`),
  sh('bokeh', 'Lens Blur', 'Blur', [p('radius', 'Radius', 0, 8, 2), p('pop', 'Bright dots', 0, 100, 50)], `
half4 main(float2 q) {
  float4 sum = float4(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float a = float(i) * 2.399963;
    float r = radius * 0.01 * size.x * sqrt((float(i) + 0.5) / 32.0);
    float4 c = float4(image.eval(q + float2(cos(a), sin(a)) * r));
    float w = 1.0 + pow(luma(c.rgb), 4.0) * pop * 0.12;
    sum += c * w;
    total += w;
  }
  return half4(sum / total);
}`),
  sh('edgeblur', 'Edge Blur', 'Blur', [p('radius', 'Blur', 0, 8, 3), p('clear', 'Clear middle (%)', 0, 100, 40)], `
half4 main(float2 q) {
  float away = smoothstep(clear * 0.006, clear * 0.006 + 0.3, length(q / size - 0.5));
  float r = radius * 0.01 * size.x * away;
  if (r < 0.5) return image.eval(q);
  half4 c = half4(0.0);
  for (int i = 0; i < 24; i++) {
    float a = float(i) * 2.399963;
    c += image.eval(q + float2(cos(a), sin(a)) * r * sqrt((float(i) + 0.5) / 24.0));
  }
  return c / 24.0;
}`),
  sh('doublevision', 'Double Vision', 'Blur', [p('reach', 'Distance', 0, 20, 4), p('angle', 'Angle (°)', 0, 360, 0), p('wobble', 'Wobble', 0, 10, 0)], `
half4 main(float2 q) {
  float a = angle * 0.0174533 + time * wobble;
  float2 d = float2(cos(a), sin(a)) * reach * 0.01 * size.x;
  return (image.eval(q + d) + image.eval(q - d)) * 0.5;
}`),
];

const DISTORT: EffectDef[] = [
  sh('wavecustom', 'Wave Warp Custom', 'Distort', [
    p('ampX', 'Sideways size', 0, 20, 3),
    p('lenX', 'Sideways length', 2, 100, 30),
    p('ampY', 'Up-down size', 0, 20, 2),
    p('lenY', 'Up-down length', 2, 100, 40),
    p('speed', 'Speed', -10, 10, 1),
    pick('wave', 'Wave', ['Smooth', 'Sharp', 'Square']),
  ], `
float shapeOf(float x) {
  float s = sin(6.2831853 * x);
  if (wave < 0.5) return s;
  if (wave < 1.5) return abs(fract(x + 0.25) - 0.5) * 4.0 - 1.0;
  return s >= 0.0 ? 1.0 : -1.0;
}
half4 main(float2 q) {
  float2 d = float2(shapeOf(q.y / (lenX * 0.01 * size.x) + time * speed) * ampX, shapeOf(q.x / (lenY * 0.01 * size.x) + time * speed) * ampY);
  return image.eval(q + d * 0.01 * size.x);
}`),
  sh('flagwave', 'Flag Wave', 'Distort', [p('amplitude', 'Size', 0, 15, 4), p('wavelength', 'Wavelength', 10, 150, 55), speed(1.2)], `
half4 main(float2 q) {
  float k = q.x / size.x;
  float a = 6.2831853 * (q.x / (wavelength * 0.01 * size.x) - time * speed);
  float2 at = q + float2(0.0, sin(a) * amplitude * 0.01 * size.x * k);
  half4 c = image.eval(at);
  c.rgb *= half(1.0 + cos(a) * amplitude * 0.02 * k);
  return half4(min(c.rgb, half3(c.a)), c.a);
}`),
  sh('squeeze', 'Squeeze', 'Distort', [p('amount', 'Amount', -100, 100, 40), pick('axis', 'Squeezes', ['Sideways', 'Up and down'])], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float k = amount * 0.009;
  if (axis < 0.5) v.x /= max(0.05, 1.0 - k * (1.0 - min(1.0, abs(v.y) / (size.y * 0.5))));
  else v.y /= max(0.05, 1.0 - k * (1.0 - min(1.0, abs(v.x) / (size.x * 0.5))));
  return image.eval(size * 0.5 + v);
}`),
  sh('fisheye', 'Fisheye', 'Distort', [p('strength', 'Strength', -100, 100, 55)], `
half4 main(float2 q) {
  float2 v = (q - size * 0.5) / (length(size) * 0.5);
  float k = strength * 0.009;
  v *= (1.0 + k * dot(v, v)) / (1.0 + k * 0.5);
  return image.eval(size * 0.5 + v * length(size) * 0.5);
}`),
  box('skew', 'Skew', 'Distort', [p('leanX', 'Lean X', -100, 100, 30), p('leanY', 'Lean Y', -100, 100, 0)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  return image.eval(size * 0.5 + float2(v.x + v.y * leanX * 0.01, v.y + v.x * leanY * 0.01));
}`),
  sh('stretchslice', 'Stretch Slice', 'Distort', [p('center', 'Position (%)', 0, 100, 50), p('band', 'Stretch (%)', 0, 80, 25), pick('axis', 'Slice', ['Up and down', 'Sideways'])], `
half4 main(float2 q) {
  float2 u = q / size;
  float x = axis < 0.5 ? u.x : u.y;
  float m = center * 0.01;
  float h = band * 0.005;
  if (x > m + h) x -= h;
  else if (x < m - h) x += h;
  else x = m;
  if (axis < 0.5) u.x = x; else u.y = x;
  return image.eval(u * size);
}`),
  sh('slices', 'Slice Shift', 'Distort', [p('count', 'Slices', 2, 40, 10), p('shift', 'Shift', 0, 50, 8), speed(2), p('angle', 'Angle (°)', -90, 90, 0)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float2 along = float2(cos(a), sin(a));
  float across = dot(q - size * 0.5, float2(-along.y, along.x)) / size.y + 0.5;
  float n = floor(across * floor(count + 0.5));
  float k = sin(rnd(float2(n, 4.0)) * 6.2831853 + time * speed * 3.0);
  return image.eval(q + along * k * shift * 0.01 * size.x);
}`),
  sh('blockshift', 'Block Glitch', 'Distort', [p('block', 'Block size', 2, 30, 10), p('shift', 'Shift', 0, 40, 10), speed(8, 30), p('often', 'How often', 0, 100, 30)], `
half4 main(float2 q) {
  float s = block * 0.01 * size.x;
  float2 id = floor(q / float2(s * 2.0, s));
  float t = floor(time * speed);
  float on = step(rnd(id + t * 1.7), often * 0.01);
  float2 d = (float2(rnd(id + t), rnd(id - t)) - 0.5) * shift * 0.02 * size.x * on;
  half4 g = image.eval(q + d);
  half4 r = image.eval(q + d + float2(on * s * 0.3, 0.0));
  return half4(r.r, g.g, g.b, g.a);
}`),
  sh('heathaze', 'Heat Haze', 'Distort', [p('amount', 'Amount', 0, 10, 1.5), speed(2), p('detail', 'Detail', 2, 60, 18)], `
half4 main(float2 q) {
  float2 u = q / size.x * detail + float2(0.0, time * speed * 3.0);
  float2 d = float2(vnoise(u), vnoise(u + 31.7)) - 0.5;
  return image.eval(q + d * amount * 0.02 * size.x);
}`),
  sh('frosted', 'Frosted Glass', 'Distort', [p('amount', 'Amount', 0, 8, 2), p('detail', 'Grain', 30, 500, 160)], `
half4 main(float2 q) {
  float2 id = floor(q / size.x * detail);
  float2 d = float2(rnd(id), rnd(id + 17.3)) - 0.5;
  return image.eval(q + d * amount * 0.02 * size.x);
}`),
  sh('glasstiles', 'Glass Blocks', 'Distort', [p('block', 'Block size', 3, 40, 12), p('bend', 'Bend', 0, 100, 50)], `
half4 main(float2 q) {
  float s = block * 0.01 * size.x;
  float2 f = fract(q / s) - 0.5;
  half4 c = image.eval(q + f * f * f * s * bend * 0.08);
  float rim = smoothstep(0.42, 0.5, max(abs(f.x), abs(f.y)));
  return half4(min(c.rgb + half(rim * 0.18) * c.a, half3(c.a)), c.a);
}`),
  sh('magnify', 'Magnify', 'Distort', [p('centerX', 'Center X', 0, 100, 50), p('centerY', 'Center Y', 0, 100, 40), p('radius', 'Radius', 5, 100, 30), p('power', 'Zoom (%)', 100, 500, 190), pick('rim', 'Rim', ['None', 'White'], 1)], `
half4 main(float2 q) {
  float2 m = size * float2(centerX, centerY) * 0.01;
  float r = radius * 0.01 * size.x;
  float d = length(q - m);
  if (d > r) return image.eval(q);
  if (rim > 0.5 && d > r - size.x * 0.008) return half4(1.0);
  return image.eval(m + (q - m) * 100.0 / power);
}`),
  sh('polar', 'Polar Twist', 'Distort', [amount(), p('angle', 'Turn (°)', -360, 360, 0)], `
half4 main(float2 q) {
  float2 v = q - size * 0.5;
  float turn = fract(atan(v.x, -v.y) / 6.2831853 + 0.5 + angle / 360.0);
  float2 wrapped = float2(turn * size.x, length(v) / (min(size.x, size.y) * 0.5) * size.y);
  return image.eval(mix(q, wrapped, amount * 0.01));
}`),
  sh('tunnel', 'Tunnel', 'Distort', [speed(0.4, 4), p('depth', 'Depth', 5, 100, 30), pick('dark', 'Far end', ['Clear', 'Dark'], 1)], `
half4 main(float2 q) {
  float2 v = (q - size * 0.5) / size.x;
  float r = max(length(v), 0.001);
  float u = fract(atan(v.y, v.x) / 6.2831853 * 2.0);
  float w = fract(depth * 0.01 / r + time * speed);
  u = 1.0 - abs(u * 2.0 - 1.0);
  w = 1.0 - abs(w * 2.0 - 1.0);
  half4 c = image.eval(float2(u, w) * size);
  if (dark > 0.5) c.rgb *= half(smoothstep(0.0, 0.3, r));
  return c;
}`),
];

const PROCEDURAL: EffectDef[] = [
  box('fractalnoise', 'Fractal Noise', 'Procedural', [p('scale', 'Detail', 1, 30, 5), speed(0.6), tone(), amount(60)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 u = q / size.x * scale + float2(time * speed, time * speed * 0.6);
  float n = vnoise(u) * 0.55 + vnoise(u * 2.1 + 5.2) * 0.3 + vnoise(u * 4.3 + 1.7) * 0.15;
  float k = smoothstep(0.25, 0.8, n) * amount * 0.01;
  return half4(mix(c.rgb, half3(tint(tone)) * c.a, half(k)), c.a);
}`),
  box('clouds', 'Fog', 'Procedural', [p('scale', 'Size', 1, 20, 3), speed(0.4, 4), amount(65)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 u = q / size.x * scale;
  float n = vnoise(u + float2(time * speed, 0.0)) * 0.6 + vnoise(u * 2.7 - float2(time * speed * 0.6, 1.0)) * 0.4;
  float k = smoothstep(0.3, 0.85, n) * amount * 0.01 * (0.4 + 0.6 * q.y / size.y);
  return half4(mix(c.rgb, half3(0.92, 0.93, 0.97) * c.a, half(k)), c.a);
}`),
  box('gradient', 'Gradient', 'Procedural', [tone(5, 'tone', 'From'), tone(4, 'tone2', 'To'), p('angle', 'Angle (°)', 0, 360, 90), amount(65)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float a = angle * 0.0174533;
  float along = clamp(dot(q / size - 0.5, float2(cos(a), sin(a))) + 0.5, 0.0, 1.0);
  float3 g = mix(tint(tone), tint(tone2), along);
  return half4(mix(c.rgb, half3(g) * c.a, half(amount * 0.01)), c.a);
}`),
  box('rainbow', 'Rainbow', 'Procedural', [p('angle', 'Angle (°)', 0, 360, 45), speed(0.3, 4), amount(45)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float a = angle * 0.0174533;
  float along = dot(q / size - 0.5, float2(cos(a), sin(a)));
  float3 g = spectrum(along + time * speed);
  float3 made = 1.0 - (1.0 - float3(c.rgb)) * (1.0 - g * amount * 0.01 * float(c.a));
  return half4(half3(min(made, float3(c.a))), c.a);
}`),
  box('stripes', 'Stripes', 'Procedural', [p('count', 'Stripes', 1, 60, 10), p('angle', 'Angle (°)', 0, 180, 45), speed(0.5, 5), tone(), amount(55)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float a = angle * 0.0174533;
  float along = dot(q, float2(cos(a), sin(a))) / size.x * count + time * speed;
  float k = step(0.5, fract(along)) * amount * 0.01;
  return half4(mix(c.rgb, half3(tint(tone)) * c.a, half(k)), c.a);
}`),
  box('checker', 'Checkerboard', 'Procedural', [p('cell', 'Square size', 2, 50, 12), tone(1), amount(60)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 id = floor(q / (cell * 0.01 * size.x));
  float k = mod(id.x + id.y, 2.0) * amount * 0.01;
  return half4(mix(c.rgb, half3(tint(tone)) * c.a, half(k)), c.a);
}`),
  box('gridlines', 'Grid Lines', 'Procedural', [p('cell', 'Spacing', 2, 50, 12), p('thick', 'Thickness', 0.1, 3, 0.4), tone(4), amount(80)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float s = cell * 0.01 * size.x;
  float2 d = abs(fract((q - size * 0.5) / s + 0.5) - 0.5) * s;
  float k = (1.0 - smoothstep(0.0, 1.0, min(d.x, d.y) - thick * 0.005 * size.x)) * amount * 0.01;
  return half4(mix(c.rgb, half3(tint(tone)) * c.a, half(k)), c.a);
}`),
  box('scanlines', 'Scanlines', 'Procedural', [p('cell', 'Spacing', 0.3, 5, 1), speed(1), amount(45)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float s = cell * 0.01 * size.x;
  float k = step(0.5, fract(q.y / s - time * speed)) * amount * 0.01;
  return half4(c.rgb * half(1.0 - k), c.a);
}`),
  sh('speedlines', 'Anime Speed Lines', 'Procedural', [p('count', 'Lines', 20, 300, 110), p('clear', 'Clear middle (%)', 5, 90, 34), speed(12, 30), tone(), amount(90)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 v = (q - size * 0.5) / (length(size) * 0.5);
  float turn = (atan(v.y, v.x) / 6.2831853 + 0.5) * floor(count + 0.5);
  float id = floor(turn);
  float t = floor(time * speed);
  float start = clear * 0.01 + rnd(float2(id, t)) * 0.45;
  float thin = 1.0 - smoothstep(0.1, 0.5, abs(fract(turn) - 0.5));
  float k = smoothstep(start, start + 0.3, length(v)) * thin * step(0.35, rnd(float2(id + 9.0, t))) * amount * 0.01;
  return half4(half3(tint(tone) * k), half(k)) + c * half(1.0 - k);
}`),
  box('snow', 'Snow', 'Procedural', [p('count', 'Flakes', 3, 40, 14), speed(1), p('reach', 'Flake size', 1, 40, 14), amount(90)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float k = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cells = floor(count + 0.5) * (1.0 + fi * 0.6);
    float2 u = q / size.x * cells;
    u.y -= time * speed * cells * (0.12 + fi * 0.04);
    u.x += sin(u.y * 0.7 + fi * 2.0) * 0.3;
    float2 id = floor(u);
    float2 at = float2(rnd(id + fi), rnd(id + fi + 7.0)) * 0.6 + 0.2;
    float r = reach * 0.008 * (0.5 + rnd(id + 3.0));
    k = max(k, (1.0 - smoothstep(r * 0.4, r, length(fract(u) - at))) * step(0.45, rnd(id + 11.0 + fi)) * (1.0 - fi * 0.22));
  }
  k *= amount * 0.01;
  return half4(mix(c.rgb, half3(c.a), half(k)), c.a);
}`),
  box('rain', 'Rain', 'Procedural', [p('count', 'Drops', 10, 120, 50), speed(2), p('lean', 'Lean', -100, 100, 15), amount(65)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 u = q / size.x;
  u.x += u.y * lean * 0.005;
  float col = floor(u.x * count);
  float fall = fract(u.y * 1.6 - time * speed * (0.7 + 0.6 * rnd(float2(col, 1.0))) + rnd(float2(col, 2.0)));
  float thin = 1.0 - smoothstep(0.08, 0.28, abs(fract(u.x * count) - 0.5));
  float k = smoothstep(0.75, 1.0, fall) * thin * amount * 0.01;
  return half4(mix(c.rgb, half3(0.8, 0.86, 1.0) * c.a, half(k)), c.a);
}`),
  box('sparkles', 'Sparkles', 'Procedural', [p('count', 'Sparkles', 2, 30, 8), speed(1.5), p('reach', 'Size', 5, 100, 45), tone(), amount()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float2 u = q / size.x * floor(count + 0.5);
  float2 id = floor(u);
  float2 f = fract(u) - (float2(rnd(id), rnd(id + 4.0)) * 0.5 + 0.25);
  float blink = max(0.0, sin(time * speed * 6.2831853 * (0.5 + rnd(id + 8.0)) + rnd(id + 2.0) * 6.2831853));
  float r = reach * 0.005 * blink;
  float cross_ = max(0.0, 1.0 - (abs(f.x) * abs(f.y) * 900.0 + length(f) * 2.0) / max(r * 3.0, 0.001));
  float k = clamp(cross_ * step(0.4, rnd(id + 6.0)) * blink, 0.0, 1.0) * amount * 0.01;
  return half4(min(c.rgb + half3(tint(tone) * k), half3(1.0)), max(c.a, half(k)));
}`),
  box('confetti', 'Confetti', 'Procedural', [p('count', 'Pieces', 3, 30, 12), speed(1), amount()], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  float cells = floor(count + 0.5);
  float2 u = q / size.x * cells;
  u.y -= time * speed * cells * 0.2;
  float2 id = floor(u);
  float2 f = fract(u) - 0.5;
  float a = rnd(id) * 6.28 + time * speed * (rnd(id + 5.0) - 0.5) * 12.0;
  float2 v = float2(cos(a) * f.x + sin(a) * f.y, cos(a) * f.y - sin(a) * f.x);
  float on = step(abs(v.x), 0.22) * step(abs(v.y), 0.11) * step(0.5, rnd(id + 9.0)) * amount * 0.01;
  return half4(mix(c.rgb, half3(spectrum(rnd(id + 13.0))), half(on)), max(c.a, half(on)));
}`),
];

const REPEAT: EffectDef[] = [
  sh('radialrepeat', 'Radial Repeat', 'Repeat', [p('count', 'Copies', 2, 16, 6), p('reach', 'Radius', 0, 60, 28), p('scale', 'Size (%)', 10, 100, 40), p('spinning', 'Spin (°/s)', -360, 360, 40)], `
half4 main(float2 q) {
  float n = floor(count + 0.5);
  half4 total = half4(0.0);
  for (int i = 0; i < 16; i++) {
    if (float(i) < n) {
      float a = 6.2831853 * float(i) / n + time * spinning * 0.0174533;
      float2 at = size * 0.5 + float2(cos(a), sin(a)) * reach * 0.01 * size.x;
      float2 from = size * 0.5 + (q - at) * 100.0 / scale;
      if (from.x >= 0.0 && from.y >= 0.0 && from.x <= size.x && from.y <= size.y) total += image.eval(from) * (1.0 - total.a);
    }
  }
  return total;
}`),
  sh('echo', 'Echo', 'Repeat', [p('count', 'Copies', 1, 12, 5), p('reach', 'Spacing', 0, 30, 6), p('angle', 'Angle (°)', 0, 360, 20), p('keep', 'Fade (%)', 10, 100, 65)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float2 d = float2(cos(a), sin(a)) * reach * 0.01 * size.x;
  half4 total = image.eval(q);
  float strength = 1.0;
  for (int i = 1; i < 13; i++) {
    strength *= keep * 0.01;
    if (float(i) < floor(count + 0.5) + 0.5) total += image.eval(q + d * float(i)) * half(strength) * (1.0 - total.a);
  }
  return total;
}`),
  sh('zoomrepeat', 'Zoom Repeat', 'Repeat', [p('count', 'Frames', 1, 10, 5), p('scale', 'Each is (%)', 30, 95, 72), p('turn', 'Turn (°)', -90, 90, 0), speed(0, 3)], `
half4 main(float2 q) {
  float k = scale * 0.01;
  float grow = pow(k, -fract(time * speed));
  float a = turn * 0.0174533;
  float2 v = (q - size * 0.5) / grow;
  half4 c = image.eval(size * 0.5 + v);
  for (int i = 1; i < 11; i++) {
    if (float(i) < floor(count + 0.5) + 0.5) {
      v = float2(cos(a) * v.x + sin(a) * v.y, cos(a) * v.y - sin(a) * v.x) / k;
      if (abs(v.x) <= size.x * 0.5 && abs(v.y) <= size.y * 0.5) c = image.eval(size * 0.5 + v);
    }
  }
  return c;
}`),
  sh('splitscreen', 'Split Screen', 'Repeat', [pick('panels', 'Screens', ['2', '3', '4', '9'], 0), p('gap', 'Gap', 0, 5, 0.6)], `
half4 main(float2 q) {
  float2 n = panels < 0.5 ? float2(1.0, 2.0) : panels < 1.5 ? float2(1.0, 3.0) : panels < 2.5 ? float2(2.0, 2.0) : float2(3.0, 3.0);
  float2 cell = size / n;
  float2 f = fract(q / cell) * cell;
  float g = gap * 0.005 * size.x;
  if (min(f.x, cell.x - f.x) < g || min(f.y, cell.y - f.y) < g) return half4(0.0, 0.0, 0.0, 1.0);
  float2 wide = cell / max(cell.x / size.x, cell.y / size.y);
  float2 from = (size - wide) * 0.5 + f / cell * wide;
  return image.eval(from);
}`),
  box('scroll', 'Scroll Repeat', 'Repeat', [p('speedX', 'Sideways (per s)', -3, 3, 0.3), p('speedY', 'Up-down (per s)', -3, 3, 0), pick('flip', 'Mirror edges', ['Off', 'On'])], `
half4 main(float2 q) {
  float2 t = q / size - float2(speedX, speedY) * time;
  float2 f = fract(t);
  if (flip > 0.5) f = mix(f, 1.0 - f, mod(floor(t), 2.0));
  return image.eval(f * size);
}`),
  box('brickrepeat', 'Brick Repeat', 'Repeat', [p('count', 'Columns', 1, 10, 3), speed(0, 3)], `
half4 main(float2 q) {
  float2 t = q / size * floor(count + 0.5);
  float row = floor(t.y);
  t.x += mod(row, 2.0) * 0.5 + time * speed * (mod(row, 2.0) * 2.0 - 1.0);
  return image.eval(fract(t) * size);
}`),
];

const MATTE: EffectDef[] = [
  sh('chromakey', 'Green Screen Key', 'Mask', [pick('screen', 'Remove', ['Green', 'Blue', 'Red']), p('tolerance', 'Tolerance', 0, 100, 40), p('soft', 'Softness', 0, 50, 12), p('spill', 'Spill removal', 0, 100, 60)], `
half4 main(float2 q) {
  half4 src = image.eval(q);
  if (src.a <= 0.0) return src;
  float3 c = float3(src.rgb) / float(src.a);
  float main_ = screen < 0.5 ? c.g : screen < 1.5 ? c.b : c.r;
  float other = screen < 0.5 ? max(c.r, c.b) : screen < 1.5 ? max(c.r, c.g) : max(c.g, c.b);
  float lead = main_ - other;
  float edge = (100.0 - tolerance) * 0.005;
  float gone = smoothstep(edge - soft * 0.004 - 0.001, edge + soft * 0.004 + 0.001, lead);
  float over = max(0.0, lead) * spill * 0.01;
  if (screen < 0.5) c.g -= over; else if (screen < 1.5) c.b -= over; else c.r -= over;
  float a = float(src.a) * (1.0 - gone);
  return half4(half3(clamp(c, 0.0, 1.0) * a), half(a));
}`),
  sh('lumakey', 'Luma Key', 'Mask', [pick('side', 'Remove', ['Dark parts', 'Bright parts']), p('cut', 'Level', 0, 100, 22), p('soft', 'Softness', 0, 50, 8)], `
half4 main(float2 q) {
  half4 c = image.eval(q);
  if (c.a <= 0.0) return c;
  float l = luma(float3(c.rgb) / float(c.a));
  float kept = smoothstep(cut * 0.01 - soft * 0.01 - 0.001, cut * 0.01 + soft * 0.01 + 0.001, l);
  if (side > 0.5) kept = 1.0 - smoothstep(1.0 - cut * 0.01 - soft * 0.01 - 0.001, 1.0 - cut * 0.01 + soft * 0.01 + 0.001, l);
  return c * half(kept);
}`),
  box('featheredges', 'Feather Edges', 'Mask', [p('feather', 'Softness (%)', 0, 50, 14), p('corner', 'Round corners (%)', 0, 50, 10)], `
half4 main(float2 q) {
  float r = corner * 0.01 * min(size.x, size.y);
  float2 v = abs(q - size * 0.5) - (size * 0.5 - r);
  float d = length(max(v, float2(0.0))) + min(max(v.x, v.y), 0.0) - r;
  float soft = max(feather * 0.01 * min(size.x, size.y), 0.75);
  return image.eval(q) * half(1.0 - smoothstep(-soft, 0.0, d));
}`),
  box('gradientmatte', 'Gradient Matte', 'Mask', [p('angle', 'Angle (°)', 0, 360, 90), p('center', 'Position (%)', 0, 100, 60), p('soft', 'Softness (%)', 1, 100, 45)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float along = dot(q / size - 0.5, float2(cos(a), sin(a))) + 0.5;
  return image.eval(q) * half(1.0 - smoothstep(center * 0.01 - soft * 0.005, center * 0.01 + soft * 0.005, along));
}`),
  box('spotlight', 'Spotlight Matte', 'Mask', [p('posX', 'X (%)', 0, 100, 50), p('posY', 'Y (%)', 0, 100, 45), p('radius', 'Radius', 5, 150, 45), p('soft', 'Softness', 0, 100, 40)], `
half4 main(float2 q) {
  float r = radius * 0.01 * size.x;
  float d = length(q - size * float2(posX, posY) * 0.01);
  return image.eval(q) * half(1.0 - smoothstep(r * (1.0 - soft * 0.01) - 1.0, r * (1.0 + soft * 0.01) + 1.0, d));
}`),
];

const OPACITY: EffectDef[] = [
  motion('fade', 'Fade In / Out', [p('fadeIn', 'Fade in (s)', 0, 10, 0.5), p('fadeOut', 'Fade out (s)', 0, 10, 0.5)], 'Opacity'),
  motion('flicker', 'Flicker', [p('speed', 'Speed', 1, 30, 12), p('amount', 'Amount', 0, 100, 70)], 'Opacity'),
  motion('blink', 'Blink', [p('rate', 'Blinks per s', 0.5, 15, 3), p('shown', 'Shown (%)', 5, 95, 50)], 'Opacity'),
  box('dissolve', 'Dissolve', 'Opacity', [completion, p('grain', 'Grain size', 0.2, 10, 0.8)], `
half4 main(float2 q) {
  float n = rnd(floor(q / (grain * 0.01 * size.x)));
  return image.eval(q) * half(step(done * 0.01, n * 0.999 + 0.0005));
}`),
  box('venetian', 'Blinds', 'Opacity', [completion, p('count', 'Blinds', 2, 40, 8), p('angle', 'Angle (°)', 0, 180, 90)], `
half4 main(float2 q) {
  float a = angle * 0.0174533;
  float along = dot(q, float2(cos(a), sin(a))) / max(size.x, size.y) * floor(count + 0.5);
  return image.eval(q) * half(step(done * 0.01, fract(along)));
}`),
  box('checkerwipe', 'Checker Wipe', 'Opacity', [completion, p('cell', 'Square size', 3, 40, 14)], `
half4 main(float2 q) {
  float2 id = floor(q / (cell * 0.01 * size.x));
  float2 f = fract(q / (cell * 0.01 * size.x));
  float k = clamp(done * 0.02 - mod(id.x + id.y, 2.0), 0.0, 1.0);
  return image.eval(q) * half(step(k, f.x * 0.998 + 0.001));
}`),
  box('circlereveal', 'Circle Reveal', 'Opacity', [completion, pick('inward', 'Direction', ['Open', 'Close']), p('soft', 'Softness', 0, 50, 2)], `
half4 main(float2 q) {
  float far = length(size) * 0.5;
  float s = soft * 0.01 * size.x + 0.75;
  float r = (inward < 0.5 ? done : 100.0 - done) * 0.01 * (far + 2.0 * s) - s;
  return image.eval(q) * half(1.0 - smoothstep(r - s, r + s, length(q - size * 0.5)));
}`),
];

const TRANSFORM: EffectDef[] = [
  motion('slidein', 'Slide In', [pick('from', 'From', ['Left', 'Right', 'Top', 'Bottom']), p('time', 'Duration (s)', 0.05, 10, 0.5)]),
  motion('slideout', 'Slide Out', [pick('from', 'To', ['Left', 'Right', 'Top', 'Bottom'], 1), p('time', 'Duration (s)', 0.05, 10, 0.5)]),
  motion('popin', 'Pop In', [p('time', 'Duration (s)', 0.05, 5, 0.45), p('bounce', 'Overshoot', 0, 100, 55)]),
  motion('spinin', 'Spin In', [p('turns', 'Turns', -5, 5, 1), p('time', 'Duration (s)', 0.05, 10, 0.6)]),
  motion('dropin', 'Drop In', [p('height', 'Height', 0, 150, 70), p('time', 'Duration (s)', 0.05, 10, 0.7)]),
  motion('pulse', 'Pulse', [p('rate', 'Beats per s', 0.2, 8, 2), p('amount', 'Size', 0, 100, 12)]),
  motion('heartbeat', 'Heartbeat', [p('rate', 'Beats per s', 0.2, 4, 1.2), p('amount', 'Size', 0, 100, 16)]),
  motion('floaty', 'Float', [p('height', 'Height', 0, 40, 3), p('rate', 'Speed', 0.05, 4, 0.5), p('sway', 'Sway (°)', 0, 45, 3)]),
  motion('drift', 'Drift', [p('speedX', 'Sideways (per s)', -100, 100, 6), p('speedY', 'Up-down (per s)', -100, 100, 0)]),
  motion('orbit', 'Orbit', [p('radius', 'Radius', 0, 60, 10), p('rate', 'Turns per s', -4, 4, 0.6)]),
  motion('squash', 'Squash & Stretch', [p('rate', 'Speed', 0.2, 8, 2), p('amount', 'Amount', 0, 80, 18)]),
  motion('jitter', 'Jitter', [p('amount', 'Amount', 0, 20, 2), p('rate', 'Jumps per s', 1, 30, 12)]),
];

export const MORE_EFFECTS: EffectDef[] = [...COLOR, ...DRAWING, ...BLUR, ...DISTORT, ...PROCEDURAL, ...REPEAT, ...MATTE, ...OPACITY, ...TRANSFORM];
