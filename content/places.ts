/** A country Mason visited before the phone started logging places; names match apps/collector/src/place/countries.json. */
export type PastPlace = { country: string; cities?: string[] };

// Mason lists these by hand; the phone's own pings add everything after.
export const pastPlaces: PastPlace[] = [
  { country: "Estonia", cities: ["Tartu"] },
  { country: "Guatemala" },
  { country: "Japan" },
];
