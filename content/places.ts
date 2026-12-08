/** A country Mason visited before the phone started logging places; names match apps/collector/src/place/countries.json. */
export type PastPlace = { country: string; cities?: string[] };

// Mason's list as of 2026-12-08; the phone's own pings add everything after.
export const pastPlaces: PastPlace[] = [
  {
    country: "United States",
    cities: [
      "New York",
      "Boston",
      "Burlington",
      "Washington",
      "Myrtle Beach",
      "Orlando",
      "Fort Lauderdale",
      "Atlanta",
      "Nashville",
      "Cincinnati",
      "Columbus",
      "Cleveland",
      "Chicago",
      "San Francisco",
      "Los Angeles",
      "Seattle",
      "Grand Canyon",
      "Baltimore",
      "Pittsburgh",
      "Buffalo",
      "Detroit",
      "Puerto Rico",
    ],
  },
  { country: "Canada", cities: ["Toronto", "Ottawa", "Montreal"] },
  {
    country: "Mexico",
    cities: [
      "Mexico City",
      "Oaxaca",
      "San Cristóbal de las Casas",
      "Puerto Escondido",
    ],
  },
  {
    country: "Guatemala",
    cities: ["Lake Atitlán", "Antigua", "Flores", "Semuc Champey"],
  },
  { country: "Bahamas", cities: ["Nassau"] },
  { country: "Japan", cities: ["Tokyo", "Osaka", "Kyoto", "Nara", "Hakone"] },
  {
    country: "Estonia",
    cities: [
      "Tallinn",
      "Tartu",
      "Narva",
      "Viljandi",
      "Pärnu",
      "Matsi",
      "Saaremaa",
      "Valga",
    ],
  },
  { country: "Finland", cities: ["Helsinki", "Rovaniemi", "Saariselkä"] },
  { country: "Sweden", cities: ["Stockholm"] },
  { country: "Norway", cities: ["Bugøynes"] },
  { country: "United Kingdom", cities: ["London", "Gibraltar"] },
  { country: "Denmark", cities: ["Copenhagen"] },
  { country: "Latvia", cities: ["Riga", "Valka"] },
  {
    country: "Germany",
    cities: [
      "Düsseldorf",
      "Cologne",
      "Bonn",
      "Berlin",
      "Bielefeld",
      "Paderborn",
      "Münster",
    ],
  },
  { country: "Austria", cities: ["Vienna"] },
  { country: "Czechia", cities: ["Prague", "Pardubice"] },
  { country: "Slovakia", cities: ["Bratislava"] },
  { country: "The Netherlands", cities: ["Enschede"] },
  { country: "Belgium", cities: ["Roeselare", "Bruges", "Brussels"] },
  { country: "Romania", cities: ["Bucharest", "Brașov"] },
  { country: "Bulgaria", cities: ["Obzor"] },
  { country: "Poland", cities: ["Gdańsk", "Kraków", "Warsaw"] },
  {
    country: "Spain",
    cities: [
      "Madrid",
      "Granada",
      "Seville",
      "Córdoba",
      "Caminito del Rey",
      "Málaga",
      "Alicante",
      "Barcelona",
    ],
  },
];

/** Countries on the list above; the site never shows fewer than this. */
export const pastCountryCount = new Set(pastPlaces.map((p) => p.country)).size;
