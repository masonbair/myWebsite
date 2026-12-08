import type { CountryGroup } from "@/lib/places";
import type { WorldMapData } from "@/lib/world-map";

/** Everything the places page shows, ready to draw. */
export type PlacesView = {
  asked: string;
  answer: string;
  countryCount: number;
  cityCount: number;
  top: { city: string; country: string; time: string }[];
  groups: CountryGroup[];
  map: WorldMapData;
  europe: WorldMapData | null;
};

export type PlacesDesignProps = { title: string; view: PlacesView; designParam?: "b" };
