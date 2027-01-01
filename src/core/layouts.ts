/** The editor can be arranged like other editors people already know. */

export const LAYOUTS = [
  { id: 'rinse', name: 'Rinse Layout' },
  { id: 'blurrr', name: 'Blurrr' },
  { id: 'capcut', name: 'CapCut' },
  { id: 'node', name: 'Node Video' },
] as const;

export type LayoutId = (typeof LAYOUTS)[number]['id'];

/** Whatever was stored, as a layout that exists. */
export const layoutOf = (stored: unknown): LayoutId => LAYOUTS.find((l) => l.id === stored)?.id ?? 'rinse';
