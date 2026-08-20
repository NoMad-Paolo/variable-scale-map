import "./style.css";
import { geoEquirectangular, geoPath, geoGraticule10, type GeoPermissibleObjects } from "d3-geo";
import { geoProject } from "d3-geo-projection";
import { merge, mesh } from "topojson-client";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from "d3-zoom";
import type { Topology, GeometryCollection, Polygon, MultiPolygon } from "topojson-specification";
import landTopoJson from "world-atlas/land-110m.json";
import countriesTopoJson from "world-atlas/countries-110m.json";
import { buildWarpTransform, mapCoordinates, lerpCoordinates, type CoordTree } from "./warp";

const landTopo = landTopoJson as unknown as Topology<{ land: GeometryCollection }>;
const countriesTopo = countriesTopoJson as unknown as Topology<{ countries: GeometryCollection }>;

// Size of the working plane the world is projected onto before/after warping.
const PLANE_WIDTH = 2000;
const PLANE_HEIGHT = 1000;
const GRID_COLS = 80;
const GRID_ROWS = 40;

interface Layer {
  type: string;
  t0: CoordTree; // unwarped (ocean compression = 0)
  t1: CoordTree; // fully warped (ocean compression = 1)
}

function buildLayer(geometry: { type: string; coordinates: CoordTree }, warp: ReturnType<typeof buildWarpTransform>): Layer {
  const t1 = mapCoordinates(geometry.coordinates, (x, y) => [warp.mapX(x), warp.mapY(y)]);
  return { type: geometry.type, t0: geometry.coordinates, t1 };
}

function currentGeometry(layer: Layer, t: number): GeoPermissibleObjects {
  return { type: layer.type, coordinates: lerpCoordinates(layer.t0, layer.t1, t) } as unknown as GeoPermissibleObjects;
}

function init() {
  const landLonLat = merge(landTopo, landTopo.objects.land.geometries as (Polygon | MultiPolygon)[]);
  const bordersLonLat = mesh(countriesTopo, countriesTopo.objects.countries, (a, b) => a !== b);
  const graticuleLonLat = geoGraticule10();

  const projection = geoEquirectangular().fitSize([PLANE_WIDTH, PLANE_HEIGHT], { type: "Sphere" });
  const invert = projection.invert!.bind(projection);

  const landProjected = geoProject(landLonLat, projection);
  const bordersProjected = geoProject(bordersLonLat, projection);
  const graticuleProjected = geoProject(graticuleLonLat, projection);

  const warp = buildWarpTransform(landLonLat, invert, PLANE_WIDTH, PLANE_HEIGHT, GRID_COLS, GRID_ROWS);

  const landLayer = buildLayer(landProjected as { type: string; coordinates: CoordTree }, warp);
  const bordersLayer = buildLayer(bordersProjected as { type: string; coordinates: CoordTree }, warp);
  const graticuleLayer = buildLayer(graticuleProjected as { type: string; coordinates: CoordTree }, warp);

  const canvas = document.getElementById("map") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const style = getComputedStyle(document.documentElement);
  const oceanColor = style.getPropertyValue("--ocean").trim();
  const landColor = style.getPropertyValue("--land").trim();
  const borderColor = style.getPropertyValue("--border").trim();
  const graticuleColor = style.getPropertyValue("--graticule").trim();

  const pathGen = geoPath(null, ctx);

  let compression = 0;
  let transform: ZoomTransform = zoomIdentity;

  function render() {
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = oceanColor;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.k, transform.k);

    ctx.beginPath();
    pathGen(currentGeometry(graticuleLayer, compression));
    ctx.strokeStyle = graticuleColor;
    ctx.lineWidth = 0.5 / transform.k;
    ctx.stroke();

    ctx.beginPath();
    pathGen(currentGeometry(landLayer, compression));
    ctx.fillStyle = landColor;
    ctx.fill();

    ctx.beginPath();
    pathGen(currentGeometry(bordersLayer, compression));
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 0.6 / transform.k;
    ctx.stroke();
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    render();
  }

  const zoomBehavior = zoom<HTMLCanvasElement, unknown>()
    .scaleExtent([0.5, 40])
    .on("zoom", (event: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
      transform = event.transform;
      render();
    });

  const canvasSelection = select(canvas).call(zoomBehavior);

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  const fitScale = Math.min(canvas.clientWidth / PLANE_WIDTH, canvas.clientHeight / PLANE_HEIGHT) * 0.92;
  const initialTransform = zoomIdentity
    .translate(
      (canvas.clientWidth - PLANE_WIDTH * fitScale) / 2,
      (canvas.clientHeight - PLANE_HEIGHT * fitScale) / 2,
    )
    .scale(fitScale);
  zoomBehavior.transform(canvasSelection, initialTransform);

  const slider = document.getElementById("ocean-compression") as HTMLInputElement;
  const sliderValue = document.getElementById("ocean-compression-value") as HTMLSpanElement;
  slider.addEventListener("input", () => {
    compression = Number(slider.value);
    sliderValue.textContent = `${Math.round(compression * 100)}%`;
    render();
  });
}

init();
