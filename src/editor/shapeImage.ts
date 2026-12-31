import { Skia } from '@shopify/react-native-skia';
import type { SkImage, SkSurface } from '@shopify/react-native-skia';
import { shapePath } from '../core/shapes';

/** How many pixels across a shape is drawn for the preview. */
export const SHAPE_PIXELS = 1024;

/** Newer versions of the drawing library call an in-memory surface by the second name. */
type Surfaces = { Make?: (w: number, h: number) => SkSurface | null; MakeRaster?: (w: number, h: number) => SkSurface | null };

const cache = new Map<string, SkImage>();
const MOST = 24;

/** A shape in its color as a picture, so that it takes effects and transforms like one. */
export function shapeImage(shape: string, fill: string, pixels = SHAPE_PIXELS): SkImage | null {
  const key = `${shape} ${fill} ${pixels}`;
  const made = cache.get(key);
  if (made) return made;
  const surfaces = Skia.Surface as unknown as Surfaces;
  const surface = surfaces.MakeRaster ? surfaces.MakeRaster(pixels, pixels) : surfaces.Make!(pixels, pixels);
  const path = Skia.Path.MakeFromSVGString(shapePath(shape));
  if (!surface || !path) return null;
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(fill));
  paint.setAntiAlias(true);
  const canvas = surface.getCanvas();
  canvas.scale(pixels / 100, pixels / 100);
  canvas.drawPath(path, paint);
  surface.flush();
  const image = surface.makeImageSnapshot();
  // The oldest is let go of. It is not freed by hand, as a frame may still be drawing it.
  if (cache.size >= MOST) cache.delete(cache.keys().next().value!);
  cache.set(key, image);
  return image;
}
