import { JsonLd } from "@/components/JsonLd";
import { siteUrl } from "@/content/site";
import { PERSON_ID } from "@/lib/jsonld";
import { citiesByCountry, loadPlaceStats, timeSpent, topCities } from "@/lib/places";
import { answerText, hasVisited } from "@/lib/places-ask";
import { worldMapData } from "@/lib/world-map";
import { PlacesPageView } from "./PlacesPageView";
import type { PlacesView } from "./view";

export const TITLE = "Places I have been";
export const DESCRIPTION = "Every country I have been to, the cities I have spent the most time in, and a box to ask if I have been somewhere.";

/** The whole places page; `asked` comes from ?q= only on the server-rendered /places/ask copy, so plain /places stays static. */
export async function PlacesPage({ asked }: { asked: string }) {
  const stats = await loadPlaceStats();
  const answer = asked ? hasVisited(stats, asked) : null;
  const closeUps = [
    { title: "Europe", map: worldMapData(stats, "europe") },
    { title: "North America", map: worldMapData(stats, "north-america") },
  ].filter((c) => c.map.visited.length > 0);
  const view: PlacesView = {
    asked,
    answer: answer ? answerText(answer) : "",
    known: {
      countries: stats.countries,
      cities: stats.cities.map(({ city, country, ms, lastSeen }) => ({
        city,
        country,
        ms,
        stays: 0,
        firstSeen: null,
        lastSeen,
      })),
    },
    countryCount: stats.countries.length,
    cityCount: stats.cities.length,
    top: topCities(stats).map((c) => ({
      city: c.city,
      country: c.country,
      time: timeSpent(c.ms),
    })),
    groups: citiesByCountry(stats),
    map: worldMapData(stats),
    closeUps,
  };

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          url: `${siteUrl}/places`,
          name: TITLE,
          description: DESCRIPTION,
          about: { "@id": PERSON_ID },
          mainEntity: {
            "@type": "ItemList",
            name: "Countries Mason Bair has been to",
            numberOfItems: stats.countries.length,
            itemListElement: stats.countries.map((c, i) => ({
              "@type": "ListItem",
              position: i + 1,
              item: { "@type": "Country", name: c.country },
            })),
          },
        }}
      />
      <PlacesPageView title={TITLE} view={view} />
    </>
  );
}
