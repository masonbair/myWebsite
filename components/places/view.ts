import type { CountryGroup } from "@/lib/places";
import type { PlaceStats } from "@/lib/places-ask";
import type { WorldMapData } from "@/lib/world-map";

/** Everything the places page shows, ready to draw. */
export type PlacesView = {
  asked: string;
  answer: string;
  /** What the ask box searches, in the browser. */
  known: PlaceStats;
  countryCount: number;
  cityCount: number;
  top: { city: string; country: string; time: string }[];
  groups: CountryGroup[];
  map: WorldMapData;
  europe: WorldMapData | null;
};
