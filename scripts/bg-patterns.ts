// Writes the candidate page-background patterns to public/bg/. Run after content/places.ts changes: npm run bg:patterns
import { mkdirSync, writeFileSync } from "node:fs";
import { pastPlaces } from "@/content/places";

const OUT = new URL("../public/bg/", import.meta.url);
const W = 1600;
const H = 900;

// Seeded so a rerun with the same places draws the same picture.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const svg = (body: string, w = W, h = H) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`;
const n = (v: number) => Math.round(v * 10) / 10;

// Rough capital (or home town) per country; a missing one fails the build so a new country is never silently dropped.
const coords: Record<string, [lat: number, lon: number]> = {
  "United States": [41.2, -81.4],
  Canada: [45.4, -75.7],
  Mexico: [19.4, -99.1],
  Guatemala: [14.6, -90.5],
  Bahamas: [25.0, -77.3],
  Japan: [35.7, 139.7],
  Estonia: [58.4, 26.7],
  Finland: [60.2, 24.9],
  Sweden: [59.3, 18.1],
  Norway: [59.9, 10.7],
  "United Kingdom": [51.5, -0.1],
  Denmark: [55.7, 12.6],
  Latvia: [56.9, 24.1],
  Germany: [52.5, 13.4],
  Austria: [48.2, 16.4],
  Czechia: [50.1, 14.4],
  Slovakia: [48.1, 17.1],
  "The Netherlands": [52.4, 4.9],
  Belgium: [50.8, 4.4],
  Romania: [44.4, 26.1],
  Bulgaria: [42.7, 23.3],
  Poland: [52.2, 21.0],
  Spain: [40.4, -3.7],
};

const project = ([lat, lon]: [number, number]): [number, number] => [((lon + 120) / 275) * W, ((72 - lat) / 67) * H];

function routes(): string {
  const rand = random(23);
  const at = (country: string) => {
    const c = coords[country];
    if (!c) throw new Error(`No coordinates for ${country}; add it to coords in scripts/bg-patterns.ts`);
    const [x, y] = project(c);
    return [x + (rand() - 0.5) * 10, y + (rand() - 0.5) * 10] as [number, number];
  };
  const points = new Map(pastPlaces.map((p) => [p.country, at(p.country)]));
  const home = "United States";
  const americas = pastPlaces.filter((p) => project(coords[p.country])[0] < 500 && p.country !== home).map((p) => p.country);
  const far = pastPlaces.filter((p) => project(coords[p.country])[0] > 1200).map((p) => p.country);
  const europe = pastPlaces.filter((p) => !americas.includes(p.country) && !far.includes(p.country) && p.country !== home).map((p) => p.country);

  const legs: [string, string][] = [
    ...americas.map((c) => [home, c] as [string, string]),
    ...far.map((c) => [home, c] as [string, string]),
    [home, europe[0]],
    ...europe.slice(1).map((c, i) => [europe[i], c] as [string, string]),
  ];

  let paths = "";
  let planes = "";
  for (const [from, to] of legs) {
    const [x1, y1] = points.get(from)!;
    const [x2, y2] = points.get(to)!;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    // Bow every arc upward, like a great circle on a flat map, by a hand-wobbly amount.
    const bow = len * (0.22 + rand() * 0.12);
    const sign = dx >= 0 ? -1 : 1;
    const cx = (x1 + x2) / 2 + (sign * dy * bow) / len;
    const cy = (y1 + y2) / 2 - (sign * dx * bow) / len;
    paths += `M${n(x1)} ${n(y1)}Q${n(cx)} ${n(cy)} ${n(x2)} ${n(y2)}`;
    if (len > 260) {
      const t = 0.42 + rand() * 0.16;
      const px = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t ** 2 * x2;
      const py = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t ** 2 * y2;
      const angle = (Math.atan2(2 * (1 - t) * (cy - y1) + 2 * t * (y2 - cy), 2 * (1 - t) * (cx - x1) + 2 * t * (x2 - cx)) * 180) / Math.PI;
      planes += `<use href="#p" transform="translate(${n(px)} ${n(py)}) rotate(${n(angle)})"/>`;
    }
  }

  let marks = "";
  for (const [country, [x, y]] of points) {
    marks += `<circle cx="${n(x)}" cy="${n(y)}" r="2.6"/>`;
    // A few places get a rubber-stamp ring, picked by the seed so they look hand-chosen.
    if (country === home || rand() < 0.3) {
      marks += `<circle cx="${n(x)}" cy="${n(y)}" r="${n(9 + rand() * 4)}" fill="none" stroke-width="1.6" stroke-dasharray="3 3" transform="rotate(${n(rand() * 90)} ${n(x)} ${n(y)})"/>`;
    }
  }

  const plane = `<symbol id="p" overflow="visible"><path d="M-8-1H4l4 1-4 1H-8zM-1-1l-3-6h2l5 6zM-1 1l-3 6h2l5-6zM-8-1l-1-3h2l2 3zM-8 1l-1 3h2l2-3z"/></symbol>`;
  return svg(
    `<defs>${plane}</defs><path d="${paths}" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="7 8"/><g fill="#000" stroke="#000">${marks}</g><g fill="#000">${planes}</g>`,
  );
}

function topo(): string {
  const rand = random(7);
  const bumps = Array.from({ length: 16 }, () => ({ x: rand() * W, y: rand() * H, r: 120 + rand() * 260, h: (rand() - 0.35) * 2 }));
  const field = (x: number, y: number) =>
    bumps.reduce((sum, b) => sum + b.h * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.r ** 2)), 0) + 0.08 * Math.sin(x / 90 + y / 140);
  const STEP = 12;
  const cols = Math.ceil(W / STEP) + 1;
  const rows = Math.ceil(H / STEP) + 1;
  const grid = Array.from({ length: rows }, (_, j) => Array.from({ length: cols }, (_, i) => field(i * STEP, j * STEP)));

  let d = "";
  for (let level = -0.6; level <= 1.6; level += 0.22) {
    const segs: [number, number, number, number][] = [];
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const v = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
        const corners = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const cross: [number, number][] = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e];
          const b = v[(e + 1) % 4];
          if (a < level !== b < level) {
            const t = (level - a) / (b - a);
            const [ax, ay] = corners[e];
            const [bx, by] = corners[(e + 1) % 4];
            cross.push([(ax + (bx - ax) * t) * STEP, (ay + (by - ay) * t) * STEP]);
          }
        }
        if (cross.length >= 2) segs.push([...cross[0], ...cross[1]]);
        if (cross.length === 4) segs.push([...cross[2], ...cross[3]]);
      }
    }
    d += chains(segs).map(simplify).filter((c) => c.length > 4).map(pathOf).join("");
  }
  return svg(`<path d="${d}" fill="none" stroke="#000" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`);
}

type Pt = [number, number];
const key = ([x, y]: Pt) => `${Math.round(x * 100)},${Math.round(y * 100)}`;

function chains(segs: [number, number, number, number][]): Pt[][] {
  const byEnd = new Map<string, number[]>();
  segs.forEach(([x1, y1, x2, y2], i) => {
    for (const k of [key([x1, y1]), key([x2, y2])]) byEnd.set(k, [...(byEnd.get(k) ?? []), i]);
  });
  const used = new Set<number>();
  const out: Pt[][] = [];
  for (let s = 0; s < segs.length; s++) {
    if (used.has(s)) continue;
    used.add(s);
    const chain: Pt[] = [
      [segs[s][0], segs[s][1]],
      [segs[s][2], segs[s][3]],
    ];
    for (const atTail of [true, false]) {
      for (;;) {
        const end = atTail ? chain[chain.length - 1] : chain[0];
        const next = (byEnd.get(key(end)) ?? []).find((i) => !used.has(i));
        if (next === undefined) break;
        used.add(next);
        const [x1, y1, x2, y2] = segs[next];
        const p: Pt = key([x1, y1]) === key(end) ? [x2, y2] : [x1, y1];
        if (atTail) chain.push(p);
        else chain.unshift(p);
      }
    }
    out.push(chain);
  }
  return out;
}

function simplify(points: Pt[], tolerance = 2.5): Pt[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const dist = Math.abs((b[1] - a[1]) * px - (b[0] - a[0]) * py + b[0] * a[1] - b[1] * a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    if (dist > worst) [worst, at] = [dist, i];
  }
  if (worst <= tolerance) return [a, b];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}

// Midpoint quadratic curves turn the simplified polyline into a loose, hand-drawn-looking line.
function pathOf(points: Pt[]): string {
  const r = (v: number) => Math.round(v);
  let d = `M${r(points[0][0])} ${r(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${r(x)} ${r(y)} ${r((x + nx) / 2)} ${r((y + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${r(last[0])} ${r(last[1])}`;
}

function grain(): string {
  // Two noises: fine speckle for grain, a slow one for the blotchy mottling of kraft paper; stitched so the tile repeats without seams.
  return svg(
    `<filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.4 0 0 0 -1.05"/></filter><filter id="m" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" stitchTiles="stitch" seed="4"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.2 0 0 0 -0.45"/></filter><rect width="100%" height="100%" filter="url(#f)"/><rect width="100%" height="100%" filter="url(#m)"/>`,
    240,
    240,
  );
}

const doodles: Record<string, string> = {
  cup: "M10 18h24v14a8 8 0 0 1-8 8h-8a8 8 0 0 1-8-8zM34 22h3a5 5 0 0 1 0 10h-3M17 6c-3 3 3 5 0 8M25 4c-3 3 3 5 0 8",
  cat: "M13 42c-4-6-4-15 1-21l-2-11 8 7c3-1 6-1 9 0l8-7-2 11c5 6 5 15 1 21zM19 27h1M28 27h1M23 31l1 1 1-1M37 41c6 1 9-3 7-8",
  mountain: "M3 41l14-23 8 11 7-9 13 21zM13 25l4 3 4-3M38 5a4 4 0 1 0 0.1 0",
  plane: "M4 22l38-15-12 33-8-12zM22 28l20-21M22 28l-2 10 6-6M2 41c4-3 7 2 11-1",
  shoe: "M4 33c0-6 2-12 4-18 6 2 10 6 14 10l10 2c6 1 12 4 12 8v4H6c-1 0-2-2-2-6zM4 38h40M15 21l3-3M19 25l3-3",
  d20: "M24 4l18 10v20L24 44 6 34V14zM24 12l12 20H12zM24 4v8M6 14l6 18M42 14l-6 18M12 32l12 12 12-12",
};

function doodleWall(): string {
  const rand = random(11);
  const names = Object.keys(doodles);
  const TW = 980;
  const TH = 760;
  const placed: Pt[] = [];
  let body = "";
  // Dart throwing: each doodle lands at a random spot at least 150px from the others, so the tile never reads as a grid.
  for (let k = 0; placed.length < 12 && k < 4000; k++) {
    const p: Pt = [40 + rand() * (TW - 80), 40 + rand() * (TH - 80)];
    if (placed.some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 150)) continue;
    const name = names[placed.length % names.length];
    placed.push(p);
    const scale = 0.8 + rand() * 0.45;
    body += `<path d="${doodles[name]}" transform="translate(${n(p[0])} ${n(p[1])}) rotate(${n((rand() - 0.5) * 50)}) scale(${n(scale)}) translate(-24 -24)"/>`;
  }
  return svg(`<g fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</g>`, TW, TH);
}

mkdirSync(OUT, { recursive: true });
const files = { "grain.svg": grain(), "topo.svg": topo(), "routes.svg": routes(), "doodles.svg": doodleWall() };
for (const [name, text] of Object.entries(files)) {
  writeFileSync(new URL(name, OUT), text);
  console.log(name, Buffer.byteLength(text), "bytes");
}
