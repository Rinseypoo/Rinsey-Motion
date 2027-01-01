import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Fill, drawAsImage, useImage } from '@shopify/react-native-skia';
import { EffectDef } from '../core/effects';
import { Clip, defaultTransform, still } from '../core/model';
import { describeFrame } from '../core/render';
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

/** A real rendering of the effect on the sample picture, made once and kept. */
export function EffectThumbnail({ def, size }: { def: EffectDef; size: number }) {
  const source = useImage(require('../../assets/sample.png'));
  const [uri, setUri] = useState(cache.get(def.type));

  useEffect(() => {
    const done = cache.get(def.type);
    if (done || !source) return setUri(done);
    let live = true;
    const frame = describeFrame(sample(def), def.type === 'zoom' ? 1 : 11, 30);
    drawAsImage(
      <>
        <Fill color="#12131C" />
        <Scene image={source} raw={{ width: source.width(), height: source.height() }} turn={0} canvas={SIZE} frame={frame} />
      </>,
      SIZE,
    )
      .then((image) => {
        if (!image) return;
        const made = `data:image/png;base64,${image.encodeToBase64()}`;
        image.dispose();
        cache.set(def.type, made);
        if (live) setUri(made);
      })
      // The name still shows, so a failed preview does not block choosing the effect.
      .catch((e) => console.log(`thumbnail ${def.type} failed: ${String(e)}`));
    return () => {
      live = false;
    };
  }, [source, def.type]);

  return (
    <View style={[s.box, { width: size, height: size }]}>
      {!!uri && <Image source={{ uri }} style={{ width: size, height: size }} fadeDuration={0} />}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: radius.s, overflow: 'hidden', backgroundColor: '#12131C' },
});
