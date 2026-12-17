import { describe, expect, it } from "vitest";
import countryNames from "@/apps/collector/src/place/countries.json";
import { pastPlaces, pastStates } from "@/content/places";
import { buildPlaceStats, type PlaceStats } from "@/lib/places";
import { landSvg, worldMapData } from "@/lib/world-map";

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
    expect(map.visited).toHaveLength(pastPlaces.length);
  });

  it("matches the phone's country names that the atlas spells another way", () => {
    const map = worldMapData(stats(["United States", "The Netherlands", "Bosnia and Herzegovina", "Ivory Coast"]));
    expect(map.visited.map((c) => c.name).sort()).toEqual(
      ["Bosnia and Herz.", "Côte d'Ivoire", "Netherlands", "United States of America"].sort(),
    );
  });

  it("knows a shape for every phone country big enough for the atlas", () => {
    const shown = new Set(worldMapData(stats(Object.values(countryNames))).visited.map((c) => c.name));
    // 177 shapes, less Antarctica and the three without a GeoNames country (N. Cyprus, Somaliland, Kosovo).
    expect(shown.size).toBeGreaterThanOrEqual(172);
  });

  it("leaves Antarctica out and keeps the frame wider than tall", () => {
    const map = worldMapData(stats(["Antarctica"]));
    expect(map.visited).toEqual([]);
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
    expect(map.visited.map((c) => c.name)).toEqual(["Germany"]);
    expect(map.stars.map((s) => s.city)).toEqual(["Munich"]);
  });
});

describe("worldMapData north america", () => {
  it("fills the states with a city in them instead of the whole US, and other countries whole", () => {
    const map = worldMapData(
      stats(["United States", "Mexico", "Germany"], [["New York", "United States"], ["Grand Canyon", "United States"], ["Mexico City", "Mexico"], ["Munich", "Germany"]]),
      "north-america",
    );
    expect(map.visited.map((c) => c.name).sort()).toEqual(["Arizona", "Mexico", "New York", ...pastStates].sort());
    expect(map.stars.map((s) => s.city).sort()).toEqual(["Grand Canyon", "Mexico City", "New York"]);
  });

  it("puts Mason's Burlington in Vermont", () => {
    const map = worldMapData(stats(["United States"], [["Burlington", "United States"]]), "north-america");
    expect(map.visited.map((c) => c.name)).toContain("Vermont");
    expect(map.visited.map((c) => c.name)).not.toContain("North Carolina");
  });

  it("puts Austin in Texas and New Orleans in Louisiana", () => {
    const map = worldMapData(stats(["United States"], [["Austin", "United States"], ["New Orleans", "United States"]]), "north-america");
    expect(map.visited.map((c) => c.name)).toEqual(expect.arrayContaining(["Texas", "Louisiana"]));
  });

  it("puts Newark in New Jersey", () => {
    const map = worldMapData(stats(["United States"], [["Newark", "United States"]]), "north-america");
    expect(map.visited.map((c) => c.name)).toContain("New Jersey");
  });

  it("fills a state Mason has been to without a city, with no star", () => {
    const map = worldMapData(stats([]), "north-america");
    expect(map.visited.map((c) => c.name).sort()).toEqual(["Kentucky", "Virginia", "West Virginia"]);
    expect(map.stars).toEqual([]);
  });

  it("doesn't fill a far-off island of a visited country", () => {
    const map = worldMapData(stats(["The Netherlands", "Mexico"]), "north-america");
    expect(map.visited.map((c) => c.name)).not.toContain("Netherlands");
    expect(map.visited.map((c) => c.name)).toContain("Mexico");
    expect(worldMapData(stats(["The Netherlands"]), "europe").visited.map((c) => c.name)).toEqual(["Netherlands"]);
  });

  it("keeps the state of Georgia apart from the country", () => {
    const map = worldMapData(stats(["Georgia"], [["Tbilisi", "Georgia"]]), "north-america");
    expect(map.visited.map((c) => c.name)).not.toContain("Georgia");
  });

  it("reaches from Alaska to Puerto Rico", () => {
    const map = worldMapData(stats([], [["Anchorage", "United States"], ["Puerto Rico", "United States"], ["Panama City", "Panama"]]), "north-america");
    expect(map.stars.map((s) => s.city).sort()).toEqual(["Anchorage", "Panama City", "Puerto Rico"]);
  });
});

describe("landSvg", () => {
  it("draws the US as its states on North America", () => {
    expect(landSvg("north-america").match(/<path /g)?.length).toBeGreaterThan(80);
  });

  it("draws every country as one mask file, with no names in it", () => {
    const svg = landSvg("world");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.match(/<path /g)?.length).toBeGreaterThan(170);
    expect(svg).not.toContain("<title>");
  });
});

describe("worldMapData page payload", () => {
  it("puts only the visited countries in the page", () => {
    const map = worldMapData(stats(["Portugal", "Japan"]));
    expect(map.visited.map((c) => c.name).sort()).toEqual(["Japan", "Portugal"]);
  });
});
