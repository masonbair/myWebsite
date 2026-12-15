import { describe, expect, it } from "vitest";
import { getWeather, pickPlace, readWeather } from "@/lib/weather";

const paris = { city: "Paris", region: "Île-de-France", country: "France", private: false, updatedAt: "2026-12-15T17:00:00Z" };
const results = [
  { latitude: 33.66, longitude: -95.56, country: "United States", admin1: "Texas", population: 24782 },
  { latitude: 48.85341, longitude: 2.3488, country: "France", admin1: "Île-de-France Region", population: 2138551 },
];

describe("readWeather", () => {
  it("rounds the temperature and names the sky", () => {
    expect(readWeather({ temperature_2m: 11.3, weather_code: 2, is_day: 1 })).toEqual({ tempC: 11, kind: "partly", words: "partly cloudy", day: true });
    expect(readWeather({ temperature_2m: -0.4, weather_code: 0, is_day: 0 })).toMatchObject({ tempC: -0, kind: "clear", words: "clear night" });
    expect(readWeather({ temperature_2m: 5, weather_code: 42 })).toBeNull();
  });
});

describe("pickPlace", () => {
  it("takes the town in the right country, not the first of that name", () => {
    expect(pickPlace(results, paris)?.latitude).toBe(48.85341);
    expect(pickPlace(results, { ...paris, country: "Germany" })).toBeNull();
  });
});

describe("getWeather", () => {
  it("looks the city up, then asks for its weather", async () => {
    const urls: string[] = [];
    const w = await getWeather(paris, async (url) => {
      urls.push(String(url));
      return String(url).includes("geocoding") ? Response.json({ results }) : Response.json({ current: { temperature_2m: 8.6, weather_code: 61, is_day: 1 } });
    });
    expect(w).toMatchObject({ tempC: 9, kind: "rain", words: "rainy" });
    expect(urls[1]).toContain("latitude=48.85&longitude=2.35");
  });

  it("stays quiet at a private place, without asking anyone", async () => {
    let asked = false;
    expect(await getWeather({ ...paris, private: true }, async () => ((asked = true), Response.json({})))).toBeNull();
    expect(asked).toBe(false);
  });
});
