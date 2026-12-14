import { inflateRawSync } from "node:zlib";

export type FitRecord = { ts?: number; lat?: number; lon?: number; dist?: number };

const RECORD_MESSAGE = 20;
const SEMICIRCLE_TO_DEG = 180 / 2 ** 31;
const PRIVACY_TRIM_M = 500;
const SHAPE_POINTS = 220;

/** The first file inside a zip; Garmin's activity download is a zip holding one .fit file. */
export function firstZipEntry(zip: Buffer): Buffer {
  let eocd = -1;
  for (let i = zip.length - 22; i >= 0; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("zip has no end record");
  const central = zip.readUInt32LE(eocd + 16);
  if (zip.readUInt32LE(central) !== 0x02014b50) throw new Error("zip central directory missing");
  const method = zip.readUInt16LE(central + 10);
  const size = zip.readUInt32LE(central + 20);
  const local = zip.readUInt32LE(central + 42);
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const data = zip.subarray(start, start + size);
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error(`zip compression ${method} not supported`);
}

/** Reads the record messages (time, position, distance) of a FIT file; every other message is skipped. */
export function readFitRecords(buf: Buffer): FitRecord[] {
  const headerSize = buf[0];
  if (buf.toString("ascii", 8, 12) !== ".FIT") throw new Error("not a FIT file");
  const end = headerSize + buf.readUInt32LE(4);
  const defs = new Map<number, { global: number; be: boolean; fields: { num: number; size: number }[]; devSize: number }>();
  const records: FitRecord[] = [];
  let pos = headerSize;
  let lastTs = 0;
  while (pos < end) {
    const header = buf[pos++];
    let local: number;
    let compressedTs: number | null = null;
    if (header & 0x80) {
      local = (header >> 5) & 0x3;
      compressedTs = lastTs + (((header & 0x1f) - (lastTs & 0x1f)) & 0x1f);
    } else if (header & 0x40) {
      local = header & 0x0f;
      const be = buf[pos + 1] === 1;
      const global = be ? buf.readUInt16BE(pos + 2) : buf.readUInt16LE(pos + 2);
      const count = buf[pos + 4];
      pos += 5;
      const fields = [];
      for (let i = 0; i < count; i++, pos += 3) fields.push({ num: buf[pos], size: buf[pos + 1] });
      let devSize = 0;
      if (header & 0x20) {
        const devCount = buf[pos++];
        for (let i = 0; i < devCount; i++, pos += 3) devSize += buf[pos + 1];
      }
      defs.set(local, { global, be, fields, devSize });
      continue;
    } else {
      local = header & 0x0f;
    }
    const def = defs.get(local);
    if (!def) throw new Error("FIT data message before its definition");
    const rec: FitRecord = {};
    for (const f of def.fields) {
      if (f.size === 4) {
        const u32 = def.be ? buf.readUInt32BE(pos) : buf.readUInt32LE(pos);
        const i32 = def.be ? buf.readInt32BE(pos) : buf.readInt32LE(pos);
        if (def.global === RECORD_MESSAGE) {
          if (f.num === 0 && i32 !== 0x7fffffff) rec.lat = i32 * SEMICIRCLE_TO_DEG;
          if (f.num === 1 && i32 !== 0x7fffffff) rec.lon = i32 * SEMICIRCLE_TO_DEG;
          if (f.num === 5 && u32 !== 0xffffffff) rec.dist = u32 / 100;
        }
        if (f.num === 253) {
          lastTs = u32;
          if (def.global === RECORD_MESSAGE) rec.ts = u32;
        }
      }
      pos += f.size;
    }
    pos += def.devSize;
    if (def.global === RECORD_MESSAGE) {
      if (rec.ts === undefined && compressedTs !== null) {
        rec.ts = compressedTs;
        lastTs = compressedTs;
      }
      records.push(rec);
    }
  }
  return records;
}

function sample<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  return Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);
}

export type RouteShape = { points: [number, number][]; width: number; height: number };

/** The route's outline scaled to 0..100, with the first and last 500 m cut so it never shows where a run starts or ends. */
export function routeShape(records: FitRecord[]): RouteShape | null {
  const pts = records.filter((r): r is Required<Pick<FitRecord, "lat" | "lon" | "dist">> & FitRecord =>
    r.lat !== undefined && r.lon !== undefined && r.dist !== undefined,
  );
  if (pts.length < 10) return null;
  const total = pts[pts.length - 1].dist;
  const kept = pts.filter((p) => p.dist > PRIVACY_TRIM_M && p.dist < total - PRIVACY_TRIM_M);
  if (kept.length < 10) return null;
  const midLat = kept.reduce((s, p) => s + p.lat, 0) / kept.length;
  const xy = kept.map((p) => [p.lon * Math.cos((midLat * Math.PI) / 180), -p.lat] as const);
  const minX = Math.min(...xy.map((p) => p[0]));
  const minY = Math.min(...xy.map((p) => p[1]));
  const span = Math.max(Math.max(...xy.map((p) => p[0])) - minX, Math.max(...xy.map((p) => p[1])) - minY) || 1;
  const points = sample(xy, SHAPE_POINTS).map(([x, y]): [number, number] => [
    Math.round(((x - minX) / span) * 1000) / 10,
    Math.round(((y - minY) / span) * 1000) / 10,
  ]);
  return {
    points,
    width: Math.max(...points.map((p) => p[0])),
    height: Math.max(...points.map((p) => p[1])),
  };
}
