import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { firstZipEntry, readFitRecords, routeShape, type FitRecord } from "@/lib/garmin/fit";
import { loadMoving, placeOf, summarize, type GarminFetch } from "@/lib/garmin/moving";

const DEG_TO_SEMI = 2 ** 31 / 180;

/** A minimal FIT file: one record definition (timestamp, lat, lon, distance) and one data message per point. */
function fitFile(points: { ts: number; lat: number; lon: number; dist: number }[]): Buffer {
  const def = Buffer.from([0x40, 0, 0, 20, 0, 4, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 5, 4, 0x86]);
  const msgs = points.map((p) => {
    const body = Buffer.alloc(17);
    body.writeUInt32LE(p.ts, 1);
    body.writeInt32LE(Math.round(p.lat * DEG_TO_SEMI), 5);
    body.writeInt32LE(Math.round(p.lon * DEG_TO_SEMI), 9);
    body.writeUInt32LE(Math.round(p.dist * 100), 13);
    return body;
  });
  const data = Buffer.concat([def, ...msgs]);
  const header = Buffer.alloc(12);
  header[0] = 12;
  header.writeUInt32LE(data.length, 4);
  header.write(".FIT", 8, "ascii");
  return Buffer.concat([header, data]);
}

function zipOf(name: string, content: Buffer): Buffer {
  const packed = deflateRawSync(content);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const centralAt = 30 + name.length + packed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt32LE(centralAt, 16);
  return Buffer.concat([local, Buffer.from(name), packed, central, Buffer.from(name), eocd]);
}

const line = (n: number, stepM = 100) =>
  Array.from({ length: n }, (_, i) => ({ ts: 1000 + i, lat: 50.85, lon: 4.3 + i * 0.0014, dist: i * stepM }));

describe("readFitRecords", () => {
  it("reads time, position and distance from record messages", () => {
    const recs = readFitRecords(fitFile(line(3)));
    expect(recs).toHaveLength(3);
    expect(recs[2].ts).toBe(1002);
    expect(recs[2].dist).toBe(200);
    expect(recs[0].lat).toBeCloseTo(50.85, 5);
    expect(recs[1].lon).toBeCloseTo(4.3014, 5);
  });

  it("rejects a file that is not FIT", () => {
    expect(() => readFitRecords(Buffer.alloc(20))).toThrow("not a FIT file");
  });
});

describe("firstZipEntry", () => {
  it("unpacks the one file in Garmin's download zip", () => {
    const fit = fitFile(line(3));
    expect(firstZipEntry(zipOf("123_ACTIVITY.fit", fit)).equals(fit)).toBe(true);
  });
});

describe("routeShape", () => {
  it("cuts the first and last 500 m and scales the rest to 0..100", () => {
    const recs: FitRecord[] = line(60);
    const shape = routeShape(recs)!;
    expect(shape.width).toBe(100);
    expect(shape.points.length).toBe(48);
    expect(Math.min(...shape.points.map((p) => p[0]))).toBe(0);
  });

  it("returns null without enough GPS points", () => {
    expect(routeShape(line(5))).toBeNull();
    expect(routeShape(line(30).map(({ ts, dist }) => ({ ts, dist })))).toBeNull();
  });
});

describe("placeOf", () => {
  it("drops Garmin's activity word", () => {
    expect(placeOf("Sint-Jans-Molenbeek Running")).toBe("Sint-Jans-Molenbeek");
    expect(placeOf("Acatenango Hiking")).toBe("Acatenango");
    expect(placeOf("")).toBe("somewhere");
  });
});

const run = (date: string, km: number, place = "Kent") => ({
  activityId: Number(date.replace(/-/g, "")),
  activityName: `${place} Running`,
  startTimeLocal: `${date} 07:50:00`,
  activityType: { typeKey: "running" },
  distance: km * 1000,
  duration: km * 290,
});

describe("summarize", () => {
  it("totals steps, goal days, runs and places", () => {
    const days = [
      { date: "2026-12-12", steps: 23420, goal: 12170 },
      { date: "2026-12-13", steps: 28233, goal: 12420 },
      { date: "2026-12-14", steps: 9000, goal: 12670 },
    ];
    const walk = { ...run("2026-12-12", 3, "Brussels"), activityName: "Brussels Walking", activityType: { typeKey: "walking" } };
    const swim = { ...run("2026-12-12", 1), activityType: { typeKey: "lap_swimming" } };
    const m = summarize(2026, days, [run("2026-12-13", 8.16, "Sint-Jans-Molenbeek"), walk, swim, run("2026-11-26", 9.67)], null)!;
    expect(m.totalSteps).toBe(60653);
    expect(m.goalDays).toBe(2);
    expect(m.best.date).toBe("2026-12-13");
    expect(m).toMatchObject({ runs: 2, runKm: 17.8, walks: 1, places: 3 });
    expect(m.activities["2026-12-12"]).toEqual([{ type: "walk", km: 3 }]);
    expect(m.lastRun).toMatchObject({ date: "2026-12-13", place: "Sint-Jans-Molenbeek", km: 8.16 });
  });

  it("is null with no step days", () => {
    expect(summarize(2026, [], [], null)).toBeNull();
  });
});

describe("loadMoving", () => {
  it("fetches the year in 28-day windows and reads the latest run's route", async () => {
    const paths: string[] = [];
    const fit = fitFile(line(60));
    const get: GarminFetch = async (path) => {
      paths.push(path);
      if (path.includes("/steps/daily/")) {
        const from = path.split("/").at(-2)!;
        return Response.json([{ calendarDate: from, totalSteps: 10000, stepGoal: 9000 }, { calendarDate: "2027-01-01", totalSteps: null, stepGoal: null }]);
      }
      if (path.includes("/activities/search/")) return Response.json([run("2026-12-13", 8.16)]);
      if (path.includes("/download-service/")) return new Response(new Uint8Array(zipOf("a.fit", fit)));
      return new Response("", { status: 404 });
    };
    const m = (await loadMoving(get, new Date("2026-12-14T12:00:00Z")))!;
    const windows = paths.filter((p) => p.includes("/steps/daily/"));
    expect(windows[0]).toContain("/2026-01-01/2026-01-28");
    expect(windows.at(-1)).toMatch(/\/2026-12-15$/);
    expect(m.days.every((d) => d.date.startsWith("2026"))).toBe(true);
    expect(m.lastRun?.route?.width).toBe(100);
  });
});
