import { describe, expect, it } from "vitest";
import countryNames from "@/apps/collector/src/place/countries.json";
import { pastPlaces } from "@/content/places";
import { buildPlaceStats, hasVisited, toStays, topCities, type Ping } from "@/lib/places";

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
  it("skips stays under an hour, like a layover", () => {
    const stats = buildPlaceStats([ping(0, "Doha", "Qatar"), ping(0.5, "Tokyo", "Japan")], [], T0 + 30 * H);
    expect(stats.countries.map((c) => c.country)).toEqual(["Japan"]);
    expect(stats.cities.map((c) => c.city)).toEqual(["Tokyo"]);
  });

  it("counts a private place's country but never its city", () => {
    const stats = buildPlaceStats([ping(0, null, "United States", true), ping(5, "Lisbon", "Portugal")], [], T0 + 6 * H);
    expect(stats.countries.map((c) => c.country)).toEqual(["Portugal", "United States"]);
    expect(stats.cities.map((c) => c.city)).toEqual(["Lisbon"]);
  });

  it("adds listed past countries once, and ranks top cities by time", () => {
    const stats = buildPlaceStats(
      [ping(0, "Lisbon", "Portugal"), ping(2, "Tartu", "Estonia"), ping(20, "Lisbon", "Portugal")],
      [{ country: "Estonia", cities: ["Tallinn", "Tartu"] }, { country: "Japan" }],
      T0 + 21 * H,
    );
    expect(stats.countries.map((c) => c.country)).toEqual(["Estonia", "Japan", "Portugal"]);
    expect(topCities(stats).map((c) => [c.city, c.ms / H, c.stays])).toEqual([
      ["Tartu", 12, 1],
      ["Lisbon", 3, 2],
    ]);
    expect(stats.cities.find((c) => c.city === "Tallinn")?.ms).toBe(0);
  });
});

describe("hasVisited", () => {
  const stats = buildPlaceStats(
    [ping(0, "Lisbon", "Portugal"), ping(5, "São Paulo", "Brazil"), ping(9, null, "United States", true)],
    [{ country: "The Netherlands" }],
    T0 + 12 * H,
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
