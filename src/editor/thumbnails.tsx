import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Fill, drawAsImage } from '@shopify/react-native-skia';
import type { SkImage } from '@shopify/react-native-skia';
import { EffectDef } from '../core/effects';
import { Clip, defaultTransform, still } from '../core/model';
import { describeFrame } from '../core/render';
import { keepPicture, keptPicture } from '../platform/pictures';
import { radius } from '../ui/theme';
import { Scene } from './Preview';

const SIZE = { width: 180, height: 180 };
const cache = new Map<string, string>();

/** Settings that make an effect easy to see in a small square. */
const SHOW: Record<string, Record<string, number>> = {
  tiles: { countX: 3, countY: 3 },
  oscillate: { amplitude: 14 },
  shake: { amount: 10, rotation: 8 },
  wiggle: { amount: 12 },
  swing: { angle: 30 },
  gaussian: { radius: 3 },
  box: { radius: 4 },
  border: { width: 6 },
  shadow: { reach: 9 },
  pixelate: { block: 6 },
  aura: { reach: 9, crack: 0 },
  wipe: { amount: 45, angle: 25 },
  radialwipe: { amount: 30 },
  shapemask: { shape: 2, wide: 85, tall: 60 },
  flip3d: { angle: 55 },
  swing3d: { amount: 50 },
  cube3d: { scale: 70 },
  extrude3d: { depth: 30, rotY: 40 },
  outline: { width: 4 },
  halo: { reach: 10 },
  halftone: { cell: 5 },
  hatch: { cell: 4 },
  linescreen: { cell: 4 },
  glasstiles: { block: 18 },
  frosted: { amount: 4, detail: 80 },
  wavecustom: { ampX: 6, ampY: 4 },
  echo: { reach: 9 },
  snow: { count: 7, reach: 22 },
  sparkles: { count: 5, reach: 80 },
  slidein: { time: 1 },
  slideout: { time: 2.8 },
  popin: { time: 0.8 },
  spinin: { time: 0.8 },
  dropin: { time: 0.8 },
  fade: { fadeIn: 0.8 },
};

function sample(def: EffectDef): Clip {
  const transform = defaultTransform();
  // Drawn a little small, so movement and edges show.
  transform.scaleX = still(80);
  transform.scaleY = still(80);
  const params = Object.fromEntries(def.params.map((p) => [p.key, still(SHOW[def.type]?.[p.key] ?? p.def)]));
  return { id: 'thumb', assetId: 'thumb', start: 0, inFrame: 0, durationFrames: 90, transform, effects: [{ id: 'thumb', type: def.type, enabled: true, params }] };
}

/** Change this when effects are drawn differently without their programs changing. */
const DRAWING = 1;
const keyOf = (def: EffectDef) => `effect ${DRAWING} ${def.type} ${def.sksl ?? ''} ${JSON.stringify([SHOW[def.type], def.params])}`;

function made(def: EffectDef): string | undefined {
  const found = cache.get(def.type) ?? keptPicture<string>(keyOf(def)) ?? undefined;
  if (found) cache.set(def.type, found);
  return found;
}

/**
 * Drawn one after another with a pause between, so that the list can be scrolled and tapped
 * while its pictures are still coming.
 */
let queue: Promise<unknown> = Promise.resolve();
function inTurn(work: () => Promise<void> | void) {
  queue = queue.then(() => new Promise((resolve) => setTimeout(resolve, 0))).then(work).catch((e) => console.log(`effect picture failed: ${String(e)}`));
}

async function draw(def: EffectDef, source: SkImage) {
  const frame = describeFrame(sample(def), def.type === 'zoom' ? 1 : 11, 30);
  const image = await drawAsImage(
    <>
      <Fill color="#12131C" />
      <Scene image={source} raw={{ width: source.width(), height: source.height() }} turn={0} canvas={SIZE} frame={frame} />
    </>,
    SIZE,
  );
  if (!image) return;
  const uri = `data:image/png;base64,${image.encodeToBase64()}`;
  image.dispose();
  cache.set(def.type, uri);
  keepPicture(keyOf(def), uri);
}

/** A real rendering of the effect on the sample picture, made once and kept. */
export const EffectThumbnail = React.memo(function EffectThumbnail({ def, size, source }: { def: EffectDef; size: number; source: SkImage | null }) {
  const [uri, setUri] = useState(() => made(def));

  useEffect(() => {
    const done = made(def);
    if (done || !source) return setUri(done);
    let live = true;
    inTurn(async () => {
      if (!live) return;
      if (!cache.has(def.type)) await draw(def, source);
      // The name still shows, so a picture that could not be made does not block choosing.
      if (live) setUri(cache.get(def.type));
    });
    return () => {
      live = false;
    };
  }, [source, def.type]);

  return (
    <View style={[s.box, { width: size, height: size }]}>
      {!!uri && <Image source={{ uri }} style={{ width: size, height: size }} fadeDuration={0} />}
    </View>
  );
});

const s = StyleSheet.create({
  box: { borderRadius: radius.s, overflow: 'hidden', backgroundColor: '#12131C' },
});
