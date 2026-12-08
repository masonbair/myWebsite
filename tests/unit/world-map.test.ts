import { describe, expect, it } from "vitest";
import countryNames from "@/apps/collector/src/place/countries.json";
import { pastPlaces } from "@/content/places";
import { buildPlaceStats, type PlaceStats } from "@/lib/places";
import { worldMapData } from "@/lib/world-map";

const stats = (countries: string[], cities: [string, string][] = []): PlaceStats => ({
  countries: countries.map((country) => ({ country, lastSeen: null })),
  cities: cities.map(([city, country]) => ({ city, country, ms: 0, stays: 0, firstSeen: null, lastSeen: null })),
});

describe("worldMapData", () => {
  it("stars every city on Mason's list", () => {
    const listed = buildPlaceStats([], pastPlaces, Date.now());
    const starred = new Set(worldMapData(listed).stars.map((s) => `${s.city}|${s.country}`));
    expect(listed.cities.map((c) => `${c.city}|${c.country}`).filter((k) => !starred.has(k))).toEqual([]);
  });

  it("fills in every country on Mason's list", () => {
    const map = worldMapData(buildPlaceStats([], pastPlaces, Date.now()));
    expect(map.countries.filter((c) => c.visited)).toHaveLength(pastPlaces.length);
  });

  it("matches the phone's country names that the atlas spells another way", () => {
    const map = worldMapData(stats(["United States", "The Netherlands", "Bosnia and Herzegovina", "Ivory Coast"]));
    expect(map.countries.filter((c) => c.visited).map((c) => c.name).sort()).toEqual(
      ["Bosnia and Herz.", "Côte d'Ivoire", "Netherlands", "United States of America"].sort(),
    );
  });

  it("knows a shape for every phone country big enough for the atlas", () => {
    const shown = new Set(worldMapData(stats(Object.values(countryNames))).countries.filter((c) => c.visited).map((c) => c.name));
    // 177 shapes, less Antarctica and the three without a GeoNames country (N. Cyprus, Somaliland, Kosovo).
    expect(shown.size).toBeGreaterThanOrEqual(172);
  });

  it("leaves Antarctica out and keeps the frame wider than tall", () => {
    const map = worldMapData(stats([]));
    expect(map.countries.some((c) => c.name === "Antarctica")).toBe(false);
    expect(map.height).toBeGreaterThan(300);
    expect(map.height).toBeLessThan(map.width);
  });

  it("stars a city inside the frame, west of east and north of south", () => {
    const map = worldMapData(stats([], [["Lisbon", "Portugal"], ["Tokyo", "Japan"], ["Tartu", "Estonia"], ["Sydney", "Australia"]]));
    const at = Object.fromEntries(map.stars.map((s) => [s.city, s]));
    expect(Object.keys(at).sort()).toEqual(["Lisbon", "Sydney", "Tartu", "Tokyo"]);
    for (const s of map.stars) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(map.width);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(map.height);
    }
    expect(at.Lisbon.x).toBeLessThan(at.Tokyo.x);
    expect(at.Tartu.y).toBeLessThan(at.Sydney.y);
  });

  it("skips a city it cannot place instead of guessing", () => {
    const map = worldMapData(stats([], [["Nowhereville", "Portugal"], ["Lisbon", "Atlantis"]]));
    expect(map.stars).toEqual([]);
  });
});

describe("worldMapData europe", () => {
  it("shows Europe only, with its cities and no stars for places outside the frame", () => {
    const map = worldMapData(stats(["Germany", "Japan"], [["Munich", "Germany"], ["Tokyo", "Japan"]]), "europe");
    const names = map.countries.map((c) => c.name);
    expect(names).toContain("Germany");
    expect(names).not.toContain("Japan");
    expect(map.countries.filter((c) => c.visited).map((c) => c.name)).toEqual(["Germany"]);
    expect(map.stars.map((s) => s.city)).toEqual(["Munich"]);
  });
});
