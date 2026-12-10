export const colors = {
  brand: '#5B8DE6',
  brandDark: '#2F5FB3',
  ink: '#1F2430',
  muted: '#6B7280',
  bg: '#F3F5FA',
  card: '#FFFFFF',
  /** Warm off-white, like real paper. A faint grain goes on top (see drawing/paper.tsx). */
  paper: '#FBF8F1',
  /** The back of a folded-over section. */
  folded: '#DCE3F0',
  line: '#D5DAE3',
  /** The table the paper lies on while drawing. Dark enough that the paper stands out. */
  desk: '#454C5C',
  danger: '#C62828',
};

/**
 * Pen colors, in hue order so both the 8-wide rows and the side panel's 4-wide grid read well.
 * Includes browns and skin tones, which drawings of people and animals need. No white: on the
 * paper it would look like the eraser (which paints with the paper color).
 */
export const PALETTE_NAMED = [
  ['#1B1B1B', 'Black'],
  ['#8A8A8A', 'Gray'],
  ['#6D4C41', 'Brown'],
  ['#C68B59', 'Tan'],
  ['#E53935', 'Red'],
  ['#F06292', 'Pink'],
  ['#FB8C00', 'Orange'],
  ['#F5C6A5', 'Peach'],
  ['#FDD835', 'Yellow'],
  ['#C0CA33', 'Lime'],
  ['#43A047', 'Green'],
  ['#1B5E20', 'Dark green'],
  ['#4FC3F7', 'Sky blue'],
  ['#1E88E5', 'Blue'],
  ['#8E24AA', 'Purple'],
  ['#CE93D8', 'Lavender'],
] as const;

export const PALETTE: string[] = PALETTE_NAMED.map(([hex]) => hex);

/** Pen sizes in section units (small, medium, large). */
export const SIZES = [6, 14, 30];
