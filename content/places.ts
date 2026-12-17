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
      "Newark",
      "Austin",
      "New Orleans",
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
  { country: "Belgium", cities: ["Roeselare", "Bruges", "Brussels", "Leuven"] },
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

/** The day the list above last changed; bump it when adding a place so the sitemap tells search engines. */
export const pastPlacesUpdated = "2026-12-17";

/** Countries on the list above; the site never shows fewer than this. */
export const pastCountryCount = new Set(pastPlaces.map((p) => p.country)).size;

/** Map spots, as [longitude, latitude], for listed places the phone's city table lacks or spells differently. */
/** US states Mason has been to without a city to star, filled in on the North America map. */
export const pastStates: string[] = ["Kentucky", "Virginia", "West Virginia"];

export const extraCityPoints: Record<string, [number, number]> = {
  "Antigua|Guatemala": [-90.73, 14.56],
  "Bruges|Belgium": [3.22, 51.21],
  "Bugøynes|Norway": [29.65, 69.97],
  // The biggest Burlington is in North Carolina; Mason's is the Vermont one.
  "Burlington|United States": [-73.21, 44.48],
  "Caminito del Rey|Spain": [-4.79, 36.93],
  "Cologne|Germany": [6.96, 50.94],
  "Grand Canyon|United States": [-112.14, 36.05],
  "Hakone|Japan": [139.11, 35.23],
  "Lake Atitlán|Guatemala": [-91.2, 14.69],
  "Matsi|Estonia": [23.74, 58.34],
  "Nara|Japan": [135.8, 34.69],
  "New York|United States": [-74.01, 40.71],
  "Obzor|Bulgaria": [27.88, 42.82],
  "Puerto Rico|United States": [-66.11, 18.47],
  "Saaremaa|Estonia": [22.49, 58.25],
  "Saariselkä|Finland": [27.41, 68.42],
  "Semuc Champey|Guatemala": [-89.96, 15.53],
  "Seville|Spain": [-5.98, 37.39],
  "Valga|Estonia": [26.05, 57.78],
  "Valka|Latvia": [26.02, 57.78],
};
