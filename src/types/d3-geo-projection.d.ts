declare module "d3-geo-projection" {
  import type { GeoProjection } from "d3-geo";

  /** Projects a GeoJSON object's coordinates through `projection`, clipping as needed. */
  export function geoProject<T extends object>(object: T, projection: GeoProjection): T;
}
