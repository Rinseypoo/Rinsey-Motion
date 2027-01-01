/** What every effect is made of, shared by the files that list them. */

export interface ParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  def: number;
  /** Turns the parameter into a picker; the value is the index. */
  choices?: string[];
}

export type Category =
  | 'Color'
  | 'Drawing'
  | 'Blur'
  | 'Distort'
  | 'Procedural'
  | '3D'
  | 'Motion'
  | 'Repeat'
  | 'Mask'
  | 'Opacity'
  | 'Transition'
  | 'Stylize'
  | 'Frame';

export interface EffectDef {
  type: string;
  name: string;
  category: Category;
  params: ParamDef[];
  /** Body of the SkSL program. Absent for motion effects and Gaussian blur. */
  sksl?: string;
  /** Works in the layer's own box, so it travels, turns and scales with the layer. */
  onLayer?: boolean;
}

export const p = (key: string, label: string, min: number, max: number, def: number): ParamDef => ({ key, label, min, max, def });
export const pick = (key: string, label: string, choices: string[], def = 0): ParamDef => ({
  key,
  label,
  min: 0,
  max: choices.length - 1,
  def,
  choices,
});

/** An effect that moves, scales or fades the layer and needs no shader. */
export const motion = (type: string, name: string, params: ParamDef[], category: Category = 'Motion'): EffectDef => ({
  type,
  name,
  category,
  params,
});

export const fx = (type: string, name: string, category: Category, params: ParamDef[], sksl: string): EffectDef => ({
  type,
  name,
  category,
  params,
  sksl,
});

/** Colors offered by effects that paint something. */
export const TONES = ['White', 'Black', 'Red', 'Yellow', 'Cyan', 'Purple', 'Pink', 'Green', 'Blue', 'Orange'];

/** `tint(i)` is the color at that place in TONES. */
export const TINT_SKSL = `
float3 tint(float i) {
  if (i < 0.5) return float3(1.0, 1.0, 1.0);
  if (i < 1.5) return float3(0.0, 0.0, 0.0);
  if (i < 2.5) return float3(0.96, 0.25, 0.35);
  if (i < 3.5) return float3(1.0, 0.85, 0.2);
  if (i < 4.5) return float3(0.13, 0.83, 0.93);
  if (i < 5.5) return float3(0.55, 0.36, 0.96);
  if (i < 6.5) return float3(0.98, 0.4, 0.75);
  if (i < 7.5) return float3(0.2, 0.85, 0.4);
  if (i < 8.5) return float3(0.2, 0.4, 1.0);
  return float3(1.0, 0.55, 0.1);
}`;
