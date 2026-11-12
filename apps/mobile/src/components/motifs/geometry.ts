/** Small helpers for drawing radial motifs in SVG user units. */
const rad = (deg: number) => (deg * Math.PI) / 180;

export interface Point {
  x: number;
  y: number;
}

/** Point at `r` from (cx, cy) in direction `deg` (0° = right, clockwise). */
export const polar = (cx: number, cy: number, r: number, deg: number): Point => ({
  x: cx + r * Math.cos(rad(deg)),
  y: cy + r * Math.sin(rad(deg)),
});

export const fmt = ({ x, y }: Point) => `${x.toFixed(2)},${y.toFixed(2)}`;

/** `count` angles evenly spaced around a circle, starting at `offset` degrees. */
export const angles = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => offset + (360 / count) * i);
