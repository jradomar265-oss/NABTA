/**
 * Stem geometry — pure, no DOM.
 *
 * Points arrive in learning order; the returned path is one continuous cubic
 * Bézier chain that passes exactly through every point (Catmull-Rom → Bézier,
 * control points p ± (next − prev)/6). Because it is derived from positions and
 * not from a fixed template, the same function serves LTR and RTL.
 */

export type Point = { x: number; y: number };

const round = (n: number) => Math.round(n * 100) / 100;

export function catmullRomPath(points: Point[], tension = 1): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${round(points[0].x)} ${round(points[0].y)}`;

  let d = `M ${round(points[0].x)} ${round(points[0].y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? points[i + 1];
    const c1x = p1.x + ((p2.x - p0.x) / 6) * tension;
    const c1y = p1.y + ((p2.y - p0.y) / 6) * tension;
    const c2x = p2.x - ((p3.x - p1.x) / 6) * tension;
    const c2y = p2.y - ((p3.y - p1.y) / 6) * tension;
    d += ` C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(p2.x)} ${round(p2.y)}`;
  }
  return d;
}

/** Path from `index` to the end — used when the stem is laid out bottom-to-top. */
export function grownTailPath(points: Point[], index: number): string {
  if (points.length === 0) return "";
  return catmullRomPath(points.slice(Math.max(0, Math.min(index, points.length - 1))));
}

/** Path up to and including `index` — the "grown" portion of the stem. */
export function grownPath(points: Point[], index: number): string {
  if (index < 0) return "";
  return catmullRomPath(points.slice(0, Math.min(index + 1, points.length)));
}
