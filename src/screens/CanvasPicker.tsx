import React from 'react';
import { Text } from 'react-native';
import { ASPECTS, Aspect, FPS_OPTIONS, RESOLUTIONS, canvasFor } from '../core/canvas';
import { Canvas } from '../core/model';
import { Chips } from '../ui/kit';
import { color } from '../ui/theme';

export function CanvasPicker({ value, onChange }: { value: Canvas; onChange: (c: Canvas) => void }) {
  const short = Math.min(value.width, value.height);
  const aspect =
    ASPECTS.find((a) => {
      const c = canvasFor(a, short, value.fps);
      return c.width === value.width && c.height === value.height;
    }) ?? '9:16';
  const label = { color: color.dim };
  return (
    <>
      <Text style={label}>Aspect ratio</Text>
      <Chips<Aspect>
        options={ASPECTS.map((a) => ({ value: a, label: a }))}
        value={aspect}
        onChange={(a) => onChange(canvasFor(a, short, value.fps))}
      />
      <Text style={label}>
        Resolution ({value.width}×{value.height})
      </Text>
      <Chips<number>
        options={RESOLUTIONS.map((r) => ({ value: r.short, label: r.label }))}
        value={short}
        onChange={(n) => onChange(canvasFor(aspect, n, value.fps))}
      />
      <Text style={label}>Frame rate</Text>
      <Chips
        options={FPS_OPTIONS.map((f) => ({ value: f, label: `${f} fps` }))}
        value={value.fps}
        onChange={(fps) => onChange({ ...value, fps })}
      />
    </>
  );
}
