export const color = {
  bg: '#07060D',
  /** Solid, for popups and the graph, which must stay readable over anything. */
  surface: '#14111F',
  raised: 'rgba(255,255,255,0.09)',
  line: 'rgba(255,255,255,0.13)',
  text: '#F4F3FA',
  dim: '#9D9AB2',
  accent: '#8B5CF6',
  /** The same purple, light enough for small marks and text on dark. */
  accentSoft: '#A78BFA',
  cyan: '#22D3EE',
  danger: '#F4506A',
};

export const radius = { s: 12, m: 20, l: 28, pill: 999 };

/** A pane of glass: a faint fill with a thin rim that catches the light along the top. */
export const glass = {
  backgroundColor: 'rgba(255,255,255,0.065)',
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.11)',
  borderTopColor: 'rgba(255,255,255,0.26)',
} as const;

/** The soft purple light round the things that matter most. */
export const glow = { boxShadow: '0px 4px 22px rgba(139,92,246,0.55)' } as const;
