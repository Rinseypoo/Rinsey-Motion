import { Canvas, Fps } from './model';

export const ASPECTS = ['9:16', '16:9', '1:1', '4:5'] as const;
export const RESOLUTIONS = [
  { label: '720p', short: 720 },
  { label: '1080p', short: 1080 },
  { label: '1440p', short: 1440 },
  { label: '4K', short: 2160 },
] as const;
export const FPS_OPTIONS: Fps[] = [24, 30, 60];

export type Aspect = (typeof ASPECTS)[number];

export function canvasFor(aspect: Aspect, short: number, fps: Fps): Canvas {
  const [w, h] = aspect.split(':').map(Number) as [number, number];
  const unit = short / Math.min(w, h);
  return { width: Math.round(w * unit), height: Math.round(h * unit), fps };
}

export const TEMPLATES: { name: string; hint: string; canvas: Canvas }[] = [
  { name: 'Vertical edit', hint: 'TikTok, Reels, Shorts', canvas: canvasFor('9:16', 1080, 30) },
  { name: 'Smooth vertical', hint: '60 fps velocity edits', canvas: canvasFor('9:16', 1080, 60) },
  { name: 'Widescreen AMV', hint: 'YouTube, 24 fps anime source', canvas: canvasFor('16:9', 1080, 24) },
  { name: 'Square post', hint: 'Feed posts', canvas: canvasFor('1:1', 1080, 30) },
];
