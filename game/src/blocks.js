// The isle's seven block kinds and the palette every other module reads them by. Air is not a block.
// Colours are sRGB 0..1; the mesher multiplies each by a face shade and an ambient-occlusion term, so a
// block's colour here is the colour of its fully lit top face.

export const AIR = 0;
export const TURF = 1;
export const SOIL = 2;
export const STONE = 3;
export const REED = 4;
export const LUMEN = 5;
export const BLOOM = 6;
export const HEART = 7;

export const BLOCKS = {
  [TURF]: { name: 'Turf', short: 'TURF', color: [0.37, 0.66, 0.31], glow: 0.0, note: 'the isle’s living skin' },
  [SOIL]: { name: 'Soil', short: 'SOIL', color: [0.55, 0.37, 0.25], glow: 0.0, note: 'packed drift earth' },
  [STONE]: { name: 'Stone', short: 'STONE', color: [0.52, 0.52, 0.57], glow: 0.0, note: 'the isle’s cold bone' },
  [REED]: { name: 'Reedweave', short: 'REED', color: [0.86, 0.63, 0.28], glow: 0.0, note: 'the only thing you can build with' },
  [LUMEN]: { name: 'Lumen', short: 'LUMEN', color: [1.00, 0.89, 0.60], glow: 0.85, note: 'warm light, dug out of stone' },
  [BLOOM]: { name: 'Driftbloom', short: 'BLOOM', color: [0.28, 0.94, 0.98], glow: 1.35, note: 'the Heart’s only food' },
  [HEART]: { name: 'Heart', short: 'HEART', color: [1.00, 0.15, 0.45], glow: 1.5, note: 'the isle’s core; it cannot be broken' },
};

/** The five kinds the player may place, in hotbar order. */
export const HOTBAR = [TURF, SOIL, STONE, REED, LUMEN];

/** A block's label for the hotbar. */
export function shortName(id) {
  return BLOCKS[id]?.short ?? '—';
}

