# Variable-scale map

An interactive world map prototype where land keeps its correct proportions and ocean gets
visually compressed, so open water doesn't eat up screen space it doesn't need. This is not a
map projection — it's a custom 2D warp applied on top of an ordinary equirectangular projection.

## How it works

1. The world (from [world-atlas](https://github.com/topojson/world-atlas), 110m resolution) is
   projected with d3's equirectangular projection onto a 2000×1000 plane.
2. That plane is overlaid with an 80×40 grid. For each column and each row, land coverage is
   sampled (`d3.geoContains` against the merged land geometry, on the sphere — this avoids
   antimeridian/pole artifacts a planar point-in-polygon test would have).
3. Land fraction is turned into a "scale retention" coefficient via smoothstep: columns/rows with
   any noticeable land keep a coefficient of 1; purely oceanic columns/rows smoothly fall toward a
   floor of 0.25.
4. Walking columns left→right (and rows top→bottom) and accumulating `original size × coefficient`
   produces two independent piecewise-linear remaps, one for X and one for Y — a separable warp,
   not a full 2D diffusion. Total width/height are preserved (renormalized), so the canvas size
   never changes; land simply claims more of the fixed space and ocean claims less.
5. Land polygons, country borders, and a graticule are all projected once, then warped once, giving
   two full coordinate sets: unwarped (`t=0`) and fully warped (`t=1`).

The slider linearly interpolates every vertex between those two precomputed sets
(`x = x0 + t*(x1-x0)`) rather than recomputing the warp field on every input event, which is what
keeps it responsive while dragging.

Rendering is Canvas 2D via `d3.geoPath(null)` (identity projection — coordinates are already in
plane/screen units), with `d3-zoom` wired up for pan/zoom on top.

## Stack

- Vite + vanilla TypeScript (no framework)
- `d3-geo`, `d3-geo-projection` (for `geoProject`, which projects + clips GeoJSON onto the plane),
  `d3-zoom`, `d3-selection`
- `topojson-client` + `world-atlas` (110m) for the source geodata

## Development

```bash
npm install
npm run dev
```

```bash
npm run build    # type-checks, then builds to dist/
npm run preview  # serve the production build locally
```

## Deploying (Cloudflare Workers)

The project is set up for static-asset deployment on Cloudflare Workers via `wrangler.jsonc`
(`assets.directory` → `./dist`; no Worker script, this is a pure static site).

```bash
npm run build
npx wrangler deploy
```

**Not deployed yet** — this environment doesn't have Cloudflare credentials configured, so
`wrangler deploy` hasn't been run. The project is ready to deploy as soon as you run it with your
own Cloudflare account logged in (`npx wrangler login` first if needed).
