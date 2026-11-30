/** A country Mason visited before the phone started logging places; names match apps/collector/src/place/countries.json. */
export type PastPlace = { country: string; cities?: string[] };

// Mason's list as of 2026-11-30; the phone's own pings add everything after.
export const pastPlaces: PastPlace[] = [
  { country: "United States" },
  { country: "Canada" },
  { country: "Mexico" },
  { country: "Guatemala" },
  { country: "Bahamas" },
  { country: "Japan" },
  { country: "Estonia", cities: ["Tartu"] },
  { country: "Finland" },
  { country: "Sweden" },
  { country: "Norway" },
  { country: "United Kingdom" },
  { country: "Denmark" },
  { country: "Latvia" },
  { country: "Germany" },
  { country: "Austria" },
  { country: "Czechia" },
  { country: "Slovakia" },
  { country: "The Netherlands" },
  { country: "Belgium" },
  { country: "Romania" },
  { country: "Bulgaria" },
  { country: "Poland" },
  { country: "Spain" },
];
