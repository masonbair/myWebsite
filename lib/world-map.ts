import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { geoAzimuthalEqualArea, geoNaturalEarth1, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/countries-110m.json";
import world50 from "world-atlas/countries-50m.json";
import { extraCityPoints } from "@/content/places";
import { norm, type PlaceStats } from "./places-ask";

/** Natural Earth shapes (public domain, via world-atlas). Tiny states such as Andorra or Malta are not in the world map. */
const WIDTH = 1000;
// GeoNames names (the phone and content/places.ts) that the atlas spells another way.
const ATLAS_NAMES: Record<string, string> = {
  "united states": "united states of america",
  "the netherlands": "netherlands",
  "democratic republic of the congo": "dem rep congo",
  "republic of the congo": "congo",
  "dominican republic": "dominican rep",
  "falkland islands": "falkland is",
  "ivory coast": "cote d ivoire",
  "central african republic": "central african rep",
  "equatorial guinea": "eq guinea",
  "palestinian territory": "palestine",
  "solomon islands": "solomon is",
  "bosnia and herzegovina": "bosnia and herz",
  "north macedonia": "macedonia",
  "south sudan": "s sudan",
  "western sahara": "w sahara",
};
const atlasKey = (country: string) => ATLAS_NAMES[norm(country)] ?? norm(country);

type Shape = { key: string; name: string; d: string };
type BaseMap = { width: number; height: number; shapes: Shape[]; project: (lngLat: [number, number]) => [number, number] | null };

export type MapView = "world" | "europe";
const bases = new Map<MapView, BaseMap>();

type Land = Feature<Geometry, { name: string }>;

/** 1:110m for the world; the close-up uses 1:50m, so coasts are not blocky when zoomed in. */
function landFeatures(view: MapView): Land[] {
  const topo = (view === "world" ? world : world50) as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
  const all = feature(topo, topo.objects.countries) as FeatureCollection<Geometry, { name: string }>;
  return all.features.filter((f) => f.properties.name !== "Antarctica");
}

// Iceland to the Urals' near side, Crete to the North Cape: where most of Mason's trips are.
const EUROPE_FRAME: Feature = {
  type: "Feature",
  properties: {},
  geometry: { type: "MultiPoint", coordinates: [[-11, 35], [33, 34.5], [44, 58], [29, 71.5], [-12, 62]] },
};

/** A projected map, built once per server instance. The world leaves out Antarctica so the land fills the frame. */
function baseMap(view: MapView): BaseMap {
  const cached = bases.get(view);
  if (cached) return cached;
  const land = landFeatures(view);
  let projection;
  let height: number;
  if (view === "world") {
    projection = geoNaturalEarth1().fitWidth(WIDTH, { type: "FeatureCollection", features: land });
    const [[, top], [, bottom]] = geoPath(projection).bounds({ type: "FeatureCollection", features: land });
    projection.translate([projection.translate()[0], projection.translate()[1] - top]);
    height = Math.ceil(bottom - top);
  } else {
    // Lambert equal-area centred on 10° E 52° N, the projection the EU uses for maps of Europe.
    projection = geoAzimuthalEqualArea().rotate([-10, -52]).clipAngle(90).fitWidth(WIDTH, EUROPE_FRAME);
    const [[, top], [, bottom]] = geoPath(projection).bounds(EUROPE_FRAME);
    projection.translate([projection.translate()[0], projection.translate()[1] - top]);
    height = Math.ceil(bottom - top);
    projection.clipExtent([[0, 0], [WIDTH, height]]);
  }
  // Whole units of a 1000-wide frame: finer than a pixel at any width the page shows, and a third smaller.
  const path = geoPath(projection).digits(0);
  const map: BaseMap = {
    width: WIDTH,
    height,
    shapes: land.map((f) => ({ key: norm(f.properties.name), name: f.properties.name, d: path(f) ?? "" })).filter((s) => s.d),
    project: (lngLat) => {
      const xy = projection(lngLat);
      return xy && xy[0] >= 0 && xy[0] <= WIDTH && xy[1] >= 0 && xy[1] <= height ? xy : null;
    },
  };
  bases.set(view, map);
  return map;
}

type CityFile = { regions: string[]; rows: [string, number, number, number, string, number][] };
let cityIndex: Map<string, [number, number]> | null = null;
let countryCodes: Map<string, string> | null = null;

const COUNTRY_FILE = join(process.cwd(), "apps/collector/src/place/countries.json");
const CITY_FILE = join(process.cwd(), "apps/collector/src/place/cities.json");

/** The phone names places from this same GeoNames table, so its cities look up exactly; the most populous wins a shared name. */
function cityPoint(city: string, country: string): [number, number] | null {
  if (!countryCodes) {
    const names = JSON.parse(readFileSync(COUNTRY_FILE, "utf8")) as Record<string, string>;
    countryCodes = new Map(Object.entries(names).map(([code, name]) => [norm(name), code]));
  }
  if (!cityIndex) {
    const file = JSON.parse(readFileSync(CITY_FILE, "utf8")) as CityFile;
    const best = new Map<string, { at: [number, number]; pop: number }>();
    for (const [name, lat100, lng100, pop, code] of file.rows) {
      const key = `${norm(name)}|${code}`;
      const seen = best.get(key);
      if (!seen || pop > seen.pop) best.set(key, { at: [lng100 / 100, lat100 / 100], pop });
    }
    cityIndex = new Map([...best].map(([k, v]) => [k, v.at]));
  }
  const listed = extraCityPoints[`${city}|${country}`];
  if (listed) return listed;
  const code = countryCodes.get(norm(country));
  // A territory listed as a city of its owner (Gibraltar under the UK) is filed under its own code.
  const ownCode = countryCodes.get(norm(city));
  return (code && cityIndex.get(`${norm(city)}|${code}`)) || (ownCode && cityIndex.get(`${norm(city)}|${ownCode}`)) || null;
}

export type MapStar = { city: string; country: string; x: number; y: number };
export type WorldMapData = {
  view: MapView;
  width: number;
  height: number;
  /** Only the visited shapes go in the page; every other country is drawn from landSvg, so the page stays small and cacheable. */
  visited: { name: string; d: string }[];
  stars: MapStar[];
};

/** Every country shape in the view, the visited ones marked, and a star for each city with a known spot inside it. */
export function worldMapData(stats: PlaceStats, view: MapView = "world"): WorldMapData {
  const map = baseMap(view);
  const visited = new Set(stats.countries.map((c) => atlasKey(c.country)));
  const stars: MapStar[] = [];
  for (const c of stats.cities) {
    let at: [number, number] | null = null;
    try {
      at = cityPoint(c.city, c.country);
    } catch (error) {
      console.error(`world map: city table unreadable: ${(error as Error).message}`);
      break;
    }
    const xy = at && map.project(at);
    if (xy) stars.push({ city: c.city, country: c.country, x: xy[0], y: xy[1] });
  }
  return {
    view,
    width: map.width,
    height: map.height,
    visited: map.shapes.filter((s) => visited.has(s.key)).map((s) => ({ name: s.name, d: s.d })),
    stars,
  };
}

/** Every country in the view as one SVG, for use as a CSS mask: fill at 40% alpha, borders solid, so one token color gives both shades; borders keep one screen width like the inline map. */
export function landSvg(view: MapView): string {
  const map = baseMap(view);
  const paths = map.shapes.map((s) => `<path d="${s.d}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${map.width} ${map.height}"><style>path{vector-effect:non-scaling-stroke}</style><g fill="#fff" fill-opacity=".4" stroke="#fff" stroke-width=".9" stroke-linejoin="round">${paths}</g></svg>`;
}
