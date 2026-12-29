import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { EFFECTS, shaderSource } from '../src/core/effects';

const require = createRequire(path.join(process.cwd(), 'package.json'));

/** Compiles and runs every effect with the real Skia compiler. Needs canvaskit (installed with Skia). */
test('every shader compiles and draws', async (t) => {
  let entry: string;
  try {
    entry = require.resolve('canvaskit-wasm/bin/full/canvaskit.js');
  } catch {
    assert.ok(!process.env.CI, 'canvaskit-wasm must be available in CI');
    return t.skip('canvaskit-wasm not installed');
  }
  const CK = await require(entry)({ locateFile: (f: string) => path.join(path.dirname(entry), f) });
  const [w, h] = [64, 96];
  const surface = CK.MakeSurface(w, h);
  const canvas = surface.getCanvas();
  const gradient = CK.Shader.MakeLinearGradient([0, 0], [w, h], [CK.RED, CK.GREEN, CK.BLUE], null, CK.TileMode.Clamp);

  for (const def of EFFECTS.filter((e) => e.sksl)) {
    let error = '';
    const effect = CK.RuntimeEffect.Make(shaderSource(def), (e: string) => (error = e));
    assert.ok(effect, `${def.type}: ${error}`);
    // 3D shapes also take which way they have been turned: straight on here.
    const straight = def.category === '3D' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : [];
    const uniforms = [w, h, 0.5, ...def.params.map((q) => q.def), ...straight];
    assert.equal(effect.getUniformFloatCount(), uniforms.length, def.type);
    const paint = new CK.Paint();
    paint.setShader(effect.makeShaderWithChildren(uniforms, [gradient]));
    canvas.clear(CK.TRANSPARENT);
    canvas.drawPaint(paint);
    const image = surface.makeImageSnapshot();
    const pixels: Uint8Array = image.readPixels(0, 0, { width: w, height: h, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Premul, colorSpace: CK.ColorSpace.SRGB });
    assert.ok(pixels.some((v, i) => i % 4 === 3 && v > 0), `${def.type} drew nothing`);
    image.delete();
    paint.delete();
  }
});
