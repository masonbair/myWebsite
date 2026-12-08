export type CityStat = { city: string; country: string; ms: number; stays: number; firstSeen: string | null; lastSeen: string | null };
export type CountryStat = { country: string; lastSeen: string | null };
export type PlaceStats = { countries: CountryStat[]; cities: CityStat[] };

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "united states",
  us: "united states",
  america: "united states",
  "united states of america": "united states",
  uk: "united kingdom",
  england: "united kingdom",
  scotland: "united kingdom",
  wales: "united kingdom",
  "great britain": "united kingdom",
  holland: "the netherlands",
  netherlands: "the netherlands",
  "czech republic": "czechia",
  korea: "south korea",
};
export const countryKey = (s: string) => COUNTRY_ALIASES[norm(s)] ?? norm(s);

/** "about 3 days" or "5 hours", rounded the way a person would say it. */
export function timeSpent(ms: number): string {
  const hours = Math.round(ms / 3_600_000);
  if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.round(hours / 24);
  return days < 60 ? `about ${days} days` : `about ${Math.round(days / 30)} months`;
}

export type VisitAnswer =
  | { kind: "country"; country: CountryStat }
  | { kind: "city"; city: CityStat }
  | { kind: "country-only"; asked: string; country: CountryStat }
  | { kind: "no"; asked: string };

/** Answers "has Mason been to <q>?" from a city, a country, or "city, country". */
export function hasVisited(stats: PlaceStats, q: string): VisitAnswer | null {
  const [placePart, countryPart] = q.split(",").map((s) => s.trim());
  if (!placePart) return null;
  const findCountry = (s: string) => stats.countries.find((c) => countryKey(c.country) === countryKey(s));
  if (!countryPart) {
    const country = findCountry(placePart);
    if (country) return { kind: "country", country };
  }
  const city = stats.cities.find(
    (c) => norm(c.city) === norm(placePart) && (!countryPart || countryKey(c.country) === countryKey(countryPart)),
  );
  if (city) return { kind: "city", city };
  const country = countryPart ? findCountry(countryPart) : undefined;
  return country ? { kind: "country-only", asked: placePart, country } : { kind: "no", asked: q.trim() };
}

const month = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** The sentence the places page shows for an answer, in Mason's voice. */
export function answerText(a: VisitAnswer): string {
  switch (a.kind) {
    case "country":
      return `Yes, I have been to ${a.country.country}${a.country.lastSeen ? `. Last there in ${month(a.country.lastSeen)}` : ""}.`;
    case "city": {
      const { city, country, ms, lastSeen } = a.city;
      const stay = ms > 0 ? `, ${timeSpent(ms)} in total` : "";
      return `Yes, I have been to ${city}, ${country}${stay}${lastSeen ? `. Last there in ${month(lastSeen)}` : ""}.`;
    }
    case "country-only":
      return `Not ${a.asked} as far as I know, but I have been to ${a.country.country}.`;
    case "no":
      return `Not yet. ${a.asked} is not on my list.`;
  }
}
