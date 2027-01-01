import { LayoutId } from '../core/layouts';
import { color } from '../ui/theme';

/** The colors of the editor in each layout. Tool panels stay dark in all of them. */
export interface Skin {
  background: string;
  text: string;
  dim: string;
  exportFill: string;
  exportText: string;
  /** Behind the tool panel, for layouts whose background would not show its text. */
  panel?: string;
  timeline: {
    background: string;
    line: string;
    tick: string;
    playhead: string;
    selected: string;
    clip: { video: string; image: string; shape: string; audio: string; null: string; group: string };
  };
}

const rinse: Skin = {
  background: 'transparent',
  text: color.text,
  dim: color.dim,
  exportFill: color.accent,
  exportText: color.text,
  timeline: {
    background: 'rgba(255,255,255,0.03)',
    line: color.line,
    tick: color.dim,
    playhead: color.text,
    selected: color.cyan,
    clip: { video: '#3B2F6B', image: '#14505C', shape: '#14505C', audio: '#1F4E8C', null: '#6B5318', group: '#5A2D82' },
  },
};

export const SKINS: Record<LayoutId, Skin> = {
  rinse,
  // White, with pink and charcoal tracks.
  blurrr: {
    background: '#F5F5F7',
    text: '#17161C',
    dim: '#6B6A75',
    exportFill: '#D6F24A',
    exportText: '#17161C',
    panel: color.surface,
    timeline: {
      background: '#FFFFFF',
      line: '#E1E1E8',
      tick: '#8A8994',
      playhead: '#17161C',
      selected: '#17161C',
      clip: { video: '#3A3843', image: '#3A3843', shape: '#D9548A', audio: '#3F6FD1', null: '#B98A1B', group: '#8A4FC4' },
    },
  },
  // Black, with grey and yellow tracks under a white line.
  capcut: {
    background: '#000000',
    text: '#FFFFFF',
    dim: '#9A9AA2',
    exportFill: '#3FD0F5',
    exportText: '#05151A',
    panel: '#151518',
    timeline: {
      background: '#000000',
      line: '#232327',
      tick: '#77777F',
      playhead: '#FFFFFF',
      selected: '#FFFFFF',
      clip: { video: '#4B4B55', image: '#4B4B55', shape: '#9C7A14', audio: '#1D5B8F', null: '#6E6E78', group: '#6B4A8E' },
    },
  },
  // Black, with a blue bar and layers in deep red, green and grey.
  node: {
    background: '#000000',
    text: '#E8E8EE',
    dim: '#8C8C96',
    exportFill: '#2F6BFF',
    exportText: '#FFFFFF',
    panel: '#101014',
    timeline: {
      background: '#08080A',
      line: '#1E1E24',
      tick: '#70707A',
      playhead: '#2F6BFF',
      selected: '#2F6BFF',
      clip: { video: '#7A1F33', image: '#1E6340', shape: '#55555F', audio: '#203C78', null: '#7A5A14', group: '#4C2B6E' },
    },
  },
};
