import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { siteUrl } from "@/content/site";
import { PERSON_ID } from "@/lib/jsonld";
import { PlacesDesignA } from "@/components/places/PlacesDesignA";
import { PlacesDesignB } from "@/components/places/PlacesDesignB";
import type { PlacesView } from "@/components/places/view";
import { citiesByCountry, hasVisited, loadPlaceStats, timeSpent, topCities, type VisitAnswer } from "@/lib/places";
import { worldMapData } from "@/lib/world-map";

const TITLE = "Places I have been";
const DESCRIPTION = "Every country I have been to, the cities I have spent the most time in, and a box to ask if I have been somewhere.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/places" },
  openGraph: { type: "website", siteName: "Mason Bair", title: TITLE, description: DESCRIPTION, url: "/places" },
};

const month = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function answerText(a: VisitAnswer): string {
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

export default async function PlacesPage({ searchParams }: PageProps<"/places">) {
  const { q, design } = await searchParams;
  const asked = typeof q === "string" ? q.slice(0, 100) : "";
  const stats = await loadPlaceStats();
  const answer = asked ? hasVisited(stats, asked) : null;
  const europe = worldMapData(stats, "europe");
  const view: PlacesView = {
    asked,
    answer: answer ? answerText(answer) : "",
    countryCount: stats.countries.length,
    cityCount: stats.cities.length,
    top: topCities(stats).map((c) => ({ city: c.city, country: c.country, time: timeSpent(c.ms) })),
    groups: citiesByCountry(stats),
    map: worldMapData(stats),
    europe: europe.countries.some((c) => c.visited) ? europe : null,
  };
  const Design = design === "b" ? PlacesDesignB : PlacesDesignA;

  return (
    <>
      <JsonLd
        data={{ "@context": "https://schema.org", "@type": "WebPage", url: `${siteUrl}/places`, name: TITLE, description: DESCRIPTION, about: { "@id": PERSON_ID } }}
      />
      <Design title={TITLE} view={view} designParam={design === "b" ? "b" : undefined} />
    </>
  );
}
