import { isControl } from './layers';
import { Project } from './model';
import { PlacedClip, placedClips, totalFrames } from './timeline';

export const EXPORT_SIZES = [
  { label: '720p', short: 720 },
  { label: '1080p', short: 1080 },
  { label: '2K', short: 1440 },
  { label: '4K', short: 2160 },
] as const;

export const QUALITIES = [
  { label: 'Small file', bitsPerPixel: 0.07 },
  { label: 'Standard', bitsPerPixel: 0.12 },
  { label: 'High', bitsPerPixel: 0.2 },
] as const;

/** The project's shape at the wanted short side. Video encoders need even numbers. */
export function exportSize(project: Project, short: number): { width: number; height: number } {
  const unit = short / Math.min(project.width, project.height);
  const even = (n: number) => Math.round((n * unit) / 2) * 2;
  return { width: even(project.width), height: even(project.height) };
}

export const videoBitrate = (width: number, height: number, fps: number, bitsPerPixel: number): number =>
  Math.round(width * height * fps * bitsPerPixel);

export const exportFrameCount = (project: Project, fps: number): number =>
  Math.round((totalFrames(project) / project.fps) * fps);

export interface FrameLayer {
  clip: PlacedClip;
  /** Project frames since the clip began. Fractional when exporting faster than the project. */
  offset: number;
  /** Position in the source file. */
  sourceSec: number;
}

/** What output frame `index` shows, bottom layer first. Empty where there is a gap. */
export function frameLayers(project: Project, index: number, fps: number): FrameLayer[] {
  const at = Math.min((index * project.fps) / fps, totalFrames(project) - 1e-3);
  return placedClips(project)
    .filter((c) => !isControl(c))
    .filter((c) => at + 1e-6 >= c.startFrame && at + 1e-6 < c.startFrame + c.durationFrames)
    .map((clip) => {
      const offset = Math.max(0, Math.min(at - clip.startFrame, clip.durationFrames - 1e-3));
      return { clip, offset, sourceSec: (clip.inFrame + offset) / project.fps };
    });
}

export interface AudioPart {
  file: string;
  /** Where it starts in the exported video. */
  atSec: number;
  /** Where it starts in the source file. */
  fromSec: number;
  durationSec: number;
}

/** The sound of every video clip that is not muted. Everything else is silence. */
export function audioParts(project: Project): AudioPart[] {
  return placedClips(project).flatMap((c) => {
    const asset = project.assets[c.assetId];
    if (asset?.kind !== 'video' || c.muted) return [];
    const sec = (frames: number) => frames / project.fps;
    return [{ file: asset.file, atSec: sec(c.startFrame), fromSec: sec(c.inFrame), durationSec: sec(c.durationFrames) }];
  });
}
