import { describe, expect, it } from "vitest";
import { buildAnswers, DEFAULT_ANSWER } from "@/components/sections/about/answers";

const place = { city: "Tartu", region: "Tartu County", country: "Estonia", private: false, updatedAt: "2026-12-08T09:00:00Z" };

describe("buildAnswers", () => {
  it("names Mason in full in the first answer, so a quote of it alone says who 'I' is", () => {
    const who = buildAnswers({ place: null, countriesVisited: 0, bake: null }).find((a) => a.id === DEFAULT_ANSWER);
    expect(who?.body).toMatch(/^My name is Mason Bair\./);
  });

  it("dates the live location", () => {
    const where = buildAnswers({ place, countriesVisited: 23, bake: null }).find((a) => a.id === "where");
    expect(where?.tags).toEqual(["Updated Dec 8", "23 countries", "Slow traveller"]);
  });

  it("shows no date when the location is unknown", () => {
    const where = buildAnswers({ place: null, countriesVisited: 0, bake: null }).find((a) => a.id === "where");
    expect(where?.tags).toEqual(["Slow traveller"]);
  });
});
