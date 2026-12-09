/**
 * Small helpers of the hand-made Statistiques charts (components/admin/analytics): no chart
 * library, plain SVG and CSS. Pure functions, unit tested.
 */

/** A round axis maximum at or above `max` (1, 2, 2.5, 5 × 10ⁿ). */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (m * exp >= max) return m * exp
  }
  return 10 * exp
}

/** `count` evenly spaced ticks from 0 to `max` included. */
export function ticks(max: number, count = 4): number[] {
  return Array.from({ length: count + 1 }, (_, i) => (max * i) / count)
}

/** Indices of at most `count` labels, evenly spread, the first and last always included. */
export function labelIndices(length: number, count = 6): number[] {
  if (length <= count) return Array.from({ length }, (_, i) => i)
  const step = (length - 1) / (count - 1)
  return Array.from({ length: count }, (_, i) => Math.round(i * step))
}

/** An SVG path through the points (`M x y L x y ...`). */
export function linePath(points: [number, number][]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
}

/** A share 0..1 for a bar, safe with masked (`"<5"`) or empty values. */
export function share(value: number | string | null | undefined, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || max <= 0) return 0
  return Math.max(0, Math.min(1, value / max))
}

/** Heat level 0..4 of a calendar cell (0 = nothing). */
export function heatLevel(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)))
}

/** The relative change between two values (null when there is nothing to compare). */
export function delta(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous === 0) return null
  return (current - previous) / previous
}
