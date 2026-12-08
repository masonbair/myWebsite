import { describe, expect, it } from "vitest";
import countryNames from "@/apps/collector/src/place/countries.json";
import { pastPlaces } from "@/content/places";
import { buildPlaceStats, citiesByCountry, flagOf, hasVisited, toStays, topCities, type Ping } from "@/lib/places";

const H = 60 * 60_000;
const T0 = Date.parse("2026-03-01T00:00:00Z");
const at = (h: number) => new Date(T0 + h * H).toISOString();
const ping = (h: number, city: string | null, country: string, priv = false): Ping => ({
  city,
  region: "",
  country,
  private: priv,
  updatedAt: at(h),
});

describe("toStays", () => {
  it("joins repeat pings of one city into one stay that lasts until the next place", () => {
    const stays = toStays([ping(0, "Lisbon", "Portugal"), ping(6, "Lisbon", "Portugal"), ping(10, "Porto", "Portugal")], T0 + 11 * H);
    expect(stays.map((s) => [s.city, (s.end - s.start) / H])).toEqual([
      ["Lisbon", 10],
      ["Porto", 1],
    ]);
  });

  it("does not count time after the phone went quiet for over 12 hours", () => {
    const stays = toStays([ping(0, "Lisbon", "Portugal"), ping(100, "Lisbon", "Portugal")], T0 + 101 * H);
    expect(stays.map((s) => (s.end - s.start) / H)).toEqual([12, 1]);
  });
});

describe("buildPlaceStats", () => {
  it("leaves out a layover: one ping, then the flight to another country", () => {
    const stats = buildPlaceStats(
      [ping(0, "Toronto", "Canada"), ping(10, "Dublin", "Ireland"), ping(18, "Lisbon", "Portugal"), ping(24, "Lisbon", "Portugal")],
      [],
      T0 + 30 * H,
    );
    expect(stats.countries.map((c) => c.country)).toEqual(["Portugal"]);
    expect(stats.cities.map((c) => [c.city, c.ms / H])).toEqual([["Lisbon", 12]]);
  });

  it("skips a stay under 5 hours in the same country", () => {
    const stats = buildPlaceStats([ping(0, "Porto", "Portugal"), ping(4, "Lisbon", "Portugal")], [], T0 + 10 * H);
    expect(stats.cities.map((c) => c.city)).toEqual(["Lisbon"]);
  });

  it("counts a territory as part of the country that owns it", () => {
    const stats = buildPlaceStats([ping(0, "San Juan", "Puerto Rico"), ping(6, "San Juan", "Puerto Rico")], [], T0 + 6 * H);
    expect(stats.countries.map((c) => c.country)).toEqual(["United States"]);
    expect(stats.cities.map((c) => [c.city, c.country])).toEqual([["San Juan", "United States"]]);
  });

  it("counts a private place's country but never its city", () => {
    const stats = buildPlaceStats(
      [ping(0, null, "United States", true), ping(6, null, "United States", true), ping(7, "Lisbon", "Portugal"), ping(13, "Lisbon", "Portugal")],
      [],
      T0 + 13 * H,
    );
    expect(stats.countries.map((c) => c.country)).toEqual(["Portugal", "United States"]);
    expect(stats.cities.map((c) => c.city)).toEqual(["Lisbon"]);
  });

  it("adds listed past countries once, and ranks top cities by time", () => {
    const stats = buildPlaceStats(
      [
        ping(0, "Tartu", "Estonia"),
        ping(8, "Tallinn", "Estonia"),
        ping(14, "Tallinn", "Estonia"),
        ping(20, "Tartu", "Estonia"),
      ],
      [{ country: "Estonia", cities: ["Tartu", "Narva"] }, { country: "Japan" }],
      T0 + 30 * H,
    );
    expect(stats.countries.map((c) => c.country)).toEqual(["Estonia", "Japan"]);
    expect(topCities(stats).map((c) => [c.city, c.ms / H, c.stays])).toEqual([
      ["Tartu", 18, 2],
      ["Tallinn", 12, 1],
    ]);
    expect(stats.cities.find((c) => c.city === "Narva")?.ms).toBe(0);
  });
});

describe("hasVisited", () => {
  const stats = buildPlaceStats(
    [
      ping(0, "Lisbon", "Portugal"),
      ping(6, "Lisbon", "Portugal"),
      ping(12, "São Paulo", "Brazil"),
      ping(18, "São Paulo", "Brazil"),
      ping(24, null, "United States", true),
      ping(30, null, "United States", true),
    ],
    [{ country: "The Netherlands" }],
    T0 + 36 * H,
  );

  it("finds a country by name or common nickname", () => {
    expect(hasVisited(stats, "portugal")).toMatchObject({ kind: "country" });
    expect(hasVisited(stats, "USA")).toMatchObject({ kind: "country", country: { country: "United States" } });
    expect(hasVisited(stats, "Holland")).toMatchObject({ kind: "country" });
  });

  it("finds a city with or without accents and a country", () => {
    expect(hasVisited(stats, "sao paulo")).toMatchObject({ kind: "city", city: { city: "São Paulo" } });
    expect(hasVisited(stats, "Lisbon, Portugal")).toMatchObject({ kind: "city" });
    expect(hasVisited(stats, "Lisbon, Spain")).toMatchObject({ kind: "no" });
  });

  it("says when only the country matches", () => {
    expect(hasVisited(stats, "Porto, Portugal")).toMatchObject({ kind: "country-only", asked: "Porto" });
  });

  it("never matches the city of a private place", () => {
    expect(hasVisited(stats, "Denver")).toMatchObject({ kind: "no" });
  });

  it("ignores an empty question", () => {
    expect(hasVisited(stats, "  ")).toBeNull();
  });
});

it("past places use the same country names the phone sends", () => {
  const names = new Set(Object.values(countryNames as Record<string, string>));
  expect(pastPlaces.filter((p) => !names.has(p.country))).toEqual([]);
});

it("lists Mason's 23 past countries", () => {
  expect(new Set(pastPlaces.map((p) => p.country)).size).toBe(23);
});

describe("citiesByCountry", () => {
  it("groups cities under their country, both A to Z, with the country's flag", () => {
    const stats = buildPlaceStats([], [{ country: "Spain", cities: ["Seville", "Madrid"] }, { country: "Estonia" }], Date.now());
    expect(citiesByCountry(stats)).toEqual([
      { country: "Estonia", flag: "🇪🇪", cities: [] },
      { country: "Spain", flag: "🇪🇸", cities: ["Madrid", "Seville"] },
    ]);
  });

  it("finds a flag for every listed country", () => {
    expect(pastPlaces.filter((p) => flagOf(p.country) === "").map((p) => p.country)).toEqual([]);
  });
});
