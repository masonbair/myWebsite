import type { Metadata } from "next";
import { ArrowRight, MapPin } from "@phosphor-icons/react/dist/ssr";
import { JsonLd } from "@/components/JsonLd";
import { Tile } from "@/components/board/Tile";
import { buttonBubble, focusRingOnColor, stickerButtonShape, tag } from "@/components/ui/sticker";
import { siteUrl } from "@/content/site";
import { PERSON_ID } from "@/lib/jsonld";
import { WorldMap } from "@/components/places/WorldMap";
import { hasVisited, loadPlaceStats, timeSpent, topCities, type VisitAnswer } from "@/lib/places";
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
  const { q } = await searchParams;
  const asked = typeof q === "string" ? q.slice(0, 100) : "";
  const stats = await loadPlaceStats();
  const answer = asked ? hasVisited(stats, asked) : null;
  const top = topCities(stats);
  const map = worldMapData(stats);
  const europe = worldMapData(stats, "europe");
  const showEurope = europe.countries.some((c) => c.visited);
  const counts = [
    { label: "Countries", value: stats.countries.length },
    { label: "Cities", value: stats.cities.length },
  ];

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 pt-24 pb-24 md:px-8">
      <JsonLd
        data={{ "@context": "https://schema.org", "@type": "WebPage", url: `${siteUrl}/places`, name: TITLE, description: DESCRIPTION, about: { "@id": PERSON_ID } }}
      />
      <div className="grid gap-4 md:gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Tile core="flex h-full flex-col bg-surface p-7 md:p-12">
            <h1 className="max-w-[16ch] text-5xl leading-[0.95] font-bold tracking-[-0.04em] text-ink md:text-6xl">{TITLE}</h1>
            <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-mute">
              My phone logs the city I am in. A place counts once I have stayed there 5 hours or more, so layovers do not. Places from before the phone are added by hand.
            </p>
            <dl className="mt-auto flex flex-wrap gap-x-12 gap-y-4 pt-10">
              {counts.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-sm text-mute">{label}</dt>
                  <dd className="mt-1 font-mono text-3xl font-medium tracking-tight text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          </Tile>
        </div>

        <div className="lg:col-span-5">
          <section aria-labelledby="ask-title" className="h-full">
            <Tile tilt="right" core="flex h-full flex-col bg-accent p-7 text-night md:p-10">
              <MapPin weight="light" size={40} aria-hidden />
              <h2 id="ask-title" className="mt-4 text-3xl leading-none font-bold tracking-[-0.04em]">
                Have I been to…?
              </h2>
              <form action="/places" method="get" className="mt-6 flex flex-col gap-3 sm:flex-row">
                <label htmlFor="place-q" className="sr-only">
                  A city or country
                </label>
                <input
                  id="place-q"
                  name="q"
                  defaultValue={asked}
                  maxLength={100}
                  placeholder="Lisbon, or Japan"
                  autoComplete="off"
                  className={`h-12 min-w-0 flex-1 rounded-md border-2 border-night bg-surface px-4 text-base text-ink placeholder:text-mute ${focusRingOnColor}`}
                />
                <button type="submit" className={`${stickerButtonShape} justify-between border-night bg-surface text-ink ${focusRingOnColor}`}>
                  Ask
                  <span className={buttonBubble} aria-hidden>
                    <ArrowRight weight="bold" size={16} />
                  </span>
                </button>
              </form>
              <p role="status" className="mt-5 min-h-[3lh] text-lg leading-snug font-semibold">
                {answer ? answerText(answer) : ""}
              </p>
            </Tile>
          </section>
        </div>

        <section aria-labelledby="map-title" className="lg:col-span-12">
          <Tile core="bg-surface p-5 md:p-10">
            <h2 id="map-title" className="text-3xl leading-none font-bold tracking-[-0.04em] text-ink">
              Map
            </h2>
            <div className="mt-5 md:mt-8">
              <WorldMap map={map} label="World map" />
            </div>
            {showEurope && (
              <>
                <h3 className="mt-10 text-xl leading-none font-bold tracking-[-0.03em] text-ink">Europe up close</h3>
                <div className="mx-auto mt-4 max-w-3xl">
                  <WorldMap map={europe} label="Map of Europe" />
                </div>
              </>
            )}
          </Tile>
        </section>

        {top.length > 0 && (
          <section aria-labelledby="top-title" className="lg:col-span-5">
            <Tile tilt="left" core="h-full bg-tea p-7 text-night md:p-10">
              <h2 id="top-title" className="text-3xl leading-none font-bold tracking-[-0.04em]">
                Where I have spent the most time
              </h2>
              <ol className="mt-5 flex flex-col divide-y-2 divide-dashed divide-night/30">
                {top.map((c, i) => (
                  <li key={`${c.city}|${c.country}`} className="flex items-baseline justify-between gap-4 py-2">
                    <span className="min-w-0 text-lg font-semibold">
                      <span className="font-mono text-sm">{i + 1}.</span> {c.city}, {c.country}
                    </span>
                    <span className="shrink-0 text-sm">{timeSpent(c.ms)}</span>
                  </li>
                ))}
              </ol>
            </Tile>
          </section>
        )}

        <section aria-labelledby="countries-title" className={top.length > 0 ? "lg:col-span-7" : "lg:col-span-12"}>
          <Tile core="h-full bg-surface p-7 md:p-10">
            <h2 id="countries-title" className="text-3xl leading-none font-bold tracking-[-0.04em] text-ink">
              Countries
            </h2>
            <ul className="mt-5 flex flex-wrap gap-2">
              {stats.countries.map((c) => (
                <li key={c.country} className={`${tag} border-line bg-canvas text-sm text-ink`}>
                  {c.country}
                </li>
              ))}
            </ul>
          </Tile>
        </section>
      </div>
    </main>
  );
}
