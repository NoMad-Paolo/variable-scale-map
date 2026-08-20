import { geoContains } from "d3-geo";

/** Any nested GeoJSON coordinate array — [x,y] pairs, or arrays thereof, at any depth. */
export type CoordTree = [number, number] | CoordTree[];

export interface Axis1D {
  (value: number): number;
}

export interface WarpTransform {
  mapX: Axis1D;
  mapY: Axis1D;
}

const OCEAN_FLOOR = 0.25;
// below this land fraction a column/row is "purely oceanic"; above it, "has noticeable land"
const LAND_SMOOTHSTEP_EDGE0 = 0;
const LAND_SMOOTHSTEP_EDGE1 = 0.15;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Land fraction (0..1) -> scale-retention coefficient (OCEAN_FLOOR..1). */
function retentionCoefficient(landFraction: number): number {
  return OCEAN_FLOOR + (1 - OCEAN_FLOOR) * smoothstep(LAND_SMOOTHSTEP_EDGE0, LAND_SMOOTHSTEP_EDGE1, landFraction);
}

/**
 * Builds a monotonic piecewise-linear remap of one axis: cells with more land keep their
 * width/height, cells that are pure ocean shrink toward OCEAN_FLOOR. The total extent is
 * preserved (widths are renormalized), so the canvas size never changes — land simply claims
 * more of the fixed space and ocean claims less.
 */
function buildAxisMap(cellSize: number, count: number, coeffs: number[], total: number): Axis1D {
  const scaledSizes = coeffs.map((c) => cellSize * c);
  const scaledTotal = scaledSizes.reduce((a, b) => a + b, 0);
  const k = total / scaledTotal;
  const newSizes = scaledSizes.map((s) => s * k);

  const cumNew = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) cumNew[i + 1] = cumNew[i] + newSizes[i];

  return (value: number): number => {
    let i = Math.floor(value / cellSize);
    if (i < 0) i = 0;
    if (i >= count) i = count - 1;
    const localT = (value - i * cellSize) / cellSize;
    return cumNew[i] + localT * newSizes[i];
  };
}

/**
 * Computes the X/Y warp transform for a projected plane of size width×height, given the
 * (unprojected, lon/lat) land geometry and the inverse of the projection used to place it
 * on that plane. Land coverage is sampled on the sphere (geoContains) at each grid cell's
 * center to avoid antimeridian/pole artifacts that planar point-in-polygon tests would have.
 */
export function buildWarpTransform(
  landGeometry: object,
  invert: (point: [number, number]) => [number, number] | null,
  width: number,
  height: number,
  cols: number,
  rows: number,
): WarpTransform {
  const cellW = width / cols;
  const cellH = height / rows;

  const occupancy: boolean[][] = [];
  for (let i = 0; i < cols; i++) {
    const x = (i + 0.5) * cellW;
    const col: boolean[] = [];
    for (let j = 0; j < rows; j++) {
      const y = (j + 0.5) * cellH;
      const lonlat = invert([x, y]);
      col.push(lonlat ? geoContains(landGeometry as never, lonlat) : false);
    }
    occupancy.push(col);
  }

  const colFraction = occupancy.map((col) => col.filter(Boolean).length / rows);
  const rowFraction: number[] = [];
  for (let j = 0; j < rows; j++) {
    let hits = 0;
    for (let i = 0; i < cols; i++) if (occupancy[i][j]) hits++;
    rowFraction.push(hits / cols);
  }

  const mapX = buildAxisMap(cellW, cols, colFraction.map(retentionCoefficient), width);
  const mapY = buildAxisMap(cellH, rows, rowFraction.map(retentionCoefficient), height);

  return { mapX, mapY };
}

/** Deep-maps every [x,y] leaf of a coordinate tree through `fn`, preserving nesting shape. */
export function mapCoordinates(coords: CoordTree, fn: (x: number, y: number) => [number, number]): CoordTree {
  if (typeof coords[0] === "number") {
    const [x, y] = coords as [number, number];
    return fn(x, y);
  }
  return (coords as CoordTree[]).map((c) => mapCoordinates(c, fn));
}

/** Deep-interpolates between two same-shaped coordinate trees. */
export function lerpCoordinates(a: CoordTree, b: CoordTree, t: number): CoordTree {
  if (typeof a[0] === "number") {
    const [x0, y0] = a as [number, number];
    const [x1, y1] = b as [number, number];
    return [x0 + t * (x1 - x0), y0 + t * (y1 - y0)];
  }
  return (a as CoordTree[]).map((c, i) => lerpCoordinates(c, (b as CoordTree[])[i], t));
}
