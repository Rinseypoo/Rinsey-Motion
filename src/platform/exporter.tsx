import React from 'react';
import { requireOptionalNativeModule } from 'expo';
import { AlphaType, ColorType, Fill, Skia, drawAsImage } from '@shopify/react-native-skia';
import type { SkImage } from '@shopify/react-native-skia';
import { audioParts, exportFrameCount, exportSize, frameLayers, videoBitrate } from '../core/exportPlan';
import { Project } from '../core/model';
import { describeLayer } from '../core/render';
import { SHAPE_FILL } from '../core/shapes';
import { Layer, Scene, stack } from '../editor/Preview';
import { shapeImage } from '../editor/shapeImage';
import { mediaUri } from './services';

interface NativeExport {
  start(width: number, height: number, fps: number, bitrate: number, totalSec: number, parts: object[]): Promise<void>;
  addFrame(rgba: Uint8Array): Promise<void>;
  finish(name: string): Promise<string>;
  cancel(): Promise<void>;
  hasAudio(uri: string): Promise<boolean>;
}

const native = requireOptionalNativeModule<NativeExport>('RinseExport');

export const canExport = !!native;

/** Whether a media file carries any sound. Assumed so where the phone cannot be asked. */
export const hasSound = async (uri: string): Promise<boolean> => (native ? native.hasAudio(uri) : true);

export interface ExportOptions {
  short: number;
  fps: number;
  bitsPerPixel: number;
}

const fileName = (project: Project) => {
  const clean = project.name.replace(/[\\/:*?"<>|.\x00-\x1f]/g, '').trim() || 'Video';
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return `${clean} ${stamp}`;
};

type Video = Awaited<ReturnType<typeof Skia.Video>>;

/**
 * Seeks until the decoder shows the wanted moment. A decoder that has just been opened, on a
 * busy phone, can take more than one go to produce its first picture.
 */
export async function frameAt(video: Video, ms: number, frameMs: number) {
  const position = video as { currentTime?: () => number };
  for (let attempt = 1; ; attempt++) {
    video.seek(ms);
    const image = video.nextImage();
    const reached = position.currentTime?.() ?? ms;
    // The end of a file can sit short of its stated length, so only try a few times for the exact moment.
    if (image && (Math.abs(reached - ms) <= frameMs * 1.5 || attempt >= 4)) return image;
    if (attempt >= 15) return null;
    image?.dispose();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Draws every frame with the same code as the preview and hands it to the phone's encoder.
 * Resolves with where the file went, or null if cancelled.
 */
export async function exportVideo(
  project: Project,
  options: ExportOptions,
  onProgress: (done: number, total: number) => void,
  cancelled: () => boolean,
): Promise<string | null> {
  if (!native) throw new Error('Export is only built for Android so far.');
  const size = exportSize(project, options.short);
  const total = exportFrameCount(project, options.fps);
  if (total === 0) throw new Error('Add a video, picture or shape first.');

  const videos = new Map<string, Awaited<ReturnType<typeof Skia.Video>>>();
  const stills = new Map<string, SkImage>();

  try {
    await native.start(
      size.width,
      size.height,
      options.fps,
      videoBitrate(size.width, size.height, options.fps, options.bitsPerPixel),
      total / options.fps,
      audioParts(project).map(({ file, ...part }) => ({ uri: mediaUri(file), ...part })),
    );
    for (let i = 0; i < total; i++) {
      if (cancelled()) {
        await native.cancel();
        return null;
      }
      const layers = frameLayers(project, i, options.fps);
      const scenes: Layer[] = [];
      const copies: SkImage[] = [];
      for (const { clip, offset, sourceSec } of layers) {
        const asset = project.assets[clip.assetId]!;
        const uri = asset ? mediaUri(asset.file) : '';
        let image: SkImage;
        let turn = 0;
        if (clip.shape) {
          // Drawn as sharp as the video being made, however big that is.
          const drawn = shapeImage(clip.shape, clip.fill ?? SHAPE_FILL, Math.min(2048, Math.min(size.width, size.height)));
          if (!drawn) throw new Error(`Could not draw ${clip.name ?? 'a shape'}`);
          image = drawn;
        } else if (asset.kind === 'video') {
          // One decoder per clip: two layers of one file are usually at different times.
          let video = videos.get(clip.id);
          if (!video) {
            video = await Skia.Video(uri);
            videos.set(clip.id, video);
          }
          const texture = await frameAt(video, sourceSec * 1000, 1000 / project.fps);
          if (!texture) throw new Error(`Could not read a frame of ${asset.name}`);
          // The decoder reuses its buffer, so take a copy.
          const copy = texture.makeNonTextureImage();
          texture.dispose();
          if (!copy) throw new Error(`Could not read a frame of ${asset.name}`);
          copies.push(copy);
          image = copy;
          turn = video.rotation();
        } else {
          let still = stills.get(asset.id);
          if (!still) {
            const loaded = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
            if (!loaded) throw new Error(`Could not open ${asset.name}`);
            still = loaded;
            stills.set(asset.id, still);
          }
          image = still;
        }
        const described = describeLayer(project.clips, clip, offset, project.fps);
        scenes.push({
          clip,
          frame: described,
          scene: <Scene key={clip.id} image={image} raw={{ width: image.width(), height: image.height() }} turn={turn} canvas={size} frame={described} />,
        });
      }

      const drawn = await drawAsImage(
        <>
          <Fill color="black" />
          {stack(scenes, project.clips, size)}
        </>,
        size,
      );
      if (!drawn) throw new Error('This phone could not draw a frame at that size. Try a smaller one.');
      const pixels = drawn.readPixels(0, 0, { ...size, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul });
      drawn.dispose();
      copies.forEach((c) => c.dispose());
      if (!pixels) throw new Error('Could not read the drawn frame');
      await native.addFrame(pixels as Uint8Array);
      // Decoders for clips that have finished are closed, so long projects do not pile them up.
      const reached = (i * project.fps) / options.fps;
      for (const clip of project.clips) {
        const video = videos.get(clip.id);
        if (!video || clip.start + clip.durationFrames > reached) continue;
        (video as { dispose?: () => void }).dispose?.();
        videos.delete(clip.id);
      }
      onProgress(i + 1, total);
      if (i % 30 === 0) console.log(`export frame ${i + 1} of ${total}`);
    }
    const saved = await native.finish(fileName(project));
    console.log(`export saved ${saved}`);
    return saved;
  } catch (e) {
    console.log(`export failed: ${String(e)}`);
    await native.cancel().catch(() => {});
    throw e;
  } finally {
    videos.forEach((v) => (v as { dispose?: () => void }).dispose?.());
    stills.forEach((s) => s.dispose());
  }
}
