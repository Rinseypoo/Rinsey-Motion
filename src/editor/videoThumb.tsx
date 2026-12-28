import React, { useEffect, useState } from 'react';
import { Fill, Skia, drawAsImage } from '@shopify/react-native-skia';
import { TRANSFORM_DEFAULTS } from '../core/model';
import { frameAt } from '../platform/exporter';
import { Scene } from './Preview';

/** Height the picture is kept at: enough for the tallest timeline row on a sharp screen. */
const HEIGHT = 144;
const cache = new Map<string, { uri: string; aspect: number }>();
/** Decoders are scarce, so one picture is read at a time. */
let queue: Promise<unknown> = Promise.resolve();

async function read(uri: string) {
  const video = await Skia.Video(uri);
  try {
    const texture = await frameAt(video, 100, 1000);
    if (!texture) return null;
    const copy = texture.makeNonTextureImage();
    texture.dispose();
    if (!copy) return null;
    const turn = video.rotation();
    const sideways = turn === 90 || turn === 270;
    const raw = { width: copy.width(), height: copy.height() };
    const aspect = sideways ? raw.height / raw.width : raw.width / raw.height;
    const size = { width: Math.max(1, Math.round(HEIGHT * aspect)), height: HEIGHT };
    const drawn = await drawAsImage(
      <>
        <Fill color="black" />
        <Scene image={copy} raw={raw} turn={turn} canvas={size} frame={{ transform: { ...TRANSFORM_DEFAULTS }, passes: [], blur: 0, time: 0 }} />
      </>,
      size,
    );
    copy.dispose();
    if (!drawn) return null;
    const made = { uri: `data:image/png;base64,${drawn.encodeToBase64()}`, aspect };
    drawn.dispose();
    return made;
  } finally {
    (video as { dispose?: () => void }).dispose?.();
  }
}

/** A picture from near the start of a video, for its timeline block. */
export function useVideoThumb(uri: string | null) {
  const [thumb, setThumb] = useState(() => (uri ? cache.get(uri) : undefined));

  useEffect(() => {
    if (!uri) return setThumb(undefined);
    let live = true;
    queue = queue
      .then(async () => {
        const made = cache.get(uri) ?? (live ? await read(uri) : null);
        if (!made) return;
        cache.set(uri, made);
        if (live) setThumb(made);
      })
      // The block keeps its plain colour.
      .catch((e) => console.log(`video picture failed: ${String(e)}`));
    return () => {
      live = false;
    };
  }, [uri]);

  return thumb;
}
