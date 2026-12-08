import { ArrowRight, MapPin } from "@phosphor-icons/react/dist/ssr";
import { Tile } from "@/components/board/Tile";
import { buttonBubble, focusRingOnColor, stickerButtonShape, tag } from "@/components/ui/sticker";
import { AskForm } from "./AskForm";
import type { PlacesDesignProps } from "./view";
import { WorldMap } from "./WorldMap";

const TOP_TILTS = ["left", "none", "right", "none", "left"] as const;
const STICKER_TILTS = ["-rotate-2", "rotate-1", "-rotate-1", "rotate-2", "rotate-0", "-rotate-3", "rotate-3"];
const STICKER_FILLS = ["bg-accent text-night", "bg-tea text-night", "bg-rose text-night"];

const sectionTitle = "text-3xl leading-none font-bold tracking-[-0.04em]";

/** Centered title and counts, the question box first, then map, top five, country stickers and every city. */
export function PlacesDesignA({ title, view, designParam }: PlacesDesignProps) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-10 px-4 pt-28 pb-24 md:gap-14 md:px-8">
      <header className="flex flex-col items-center text-center">
        <h1 className="text-6xl leading-[0.9] font-bold tracking-[-0.05em] text-ink md:text-8xl">{title}</h1>
        <dl className="mt-8 flex gap-x-14">
          {[
            { label: "Countries", value: view.countryCount },
            { label: "Cities", value: view.cityCount },
          ].map(({ label, value }) => (
            <div key={label} className="flex flex-col-reverse items-center">
              <dt className="text-sm text-mute">{label}</dt>
              <dd className="font-mono text-4xl font-medium tracking-tight text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <section aria-labelledby="ask-title" className="mt-10 w-full max-w-2xl text-left">
          <Tile tilt="right" core="flex flex-col bg-accent p-7 text-night md:p-9">
            <h2 id="ask-title" className={`flex items-center gap-3 ${sectionTitle}`}>
              <MapPin weight="light" size={34} aria-hidden />
              Have I been to…?
            </h2>
            <AskForm
              asked={view.asked}
              designParam={designParam}
              className="mt-6 flex flex-col gap-3 sm:flex-row"
              inputClass={`h-12 min-w-0 flex-1 rounded-md border-2 border-night bg-surface px-4 text-base text-ink placeholder:text-mute ${focusRingOnColor}`}
              buttonClass={`${stickerButtonShape} justify-between border-night bg-surface text-ink ${focusRingOnColor}`}
              button={
                <>
                  Ask
                  <span className={buttonBubble} aria-hidden>
                    <ArrowRight weight="bold" size={16} />
                  </span>
                </>
              }
            />
            <p role="status" className="mt-5 min-h-[2lh] text-lg leading-snug font-semibold">
              {view.answer}
            </p>
          </Tile>
        </section>
      </header>

      <section aria-labelledby="map-title">
        <Tile core="bg-surface p-5 md:p-10">
          <h2 id="map-title" className={`${sectionTitle} text-ink`}>
            Map
          </h2>
          <div className="mt-5 md:mt-8">
            <WorldMap map={view.map} label="World map" />
          </div>
          {view.europe && (
            <>
              <h3 className="mt-10 text-xl leading-none font-bold tracking-[-0.03em] text-ink">Europe up close</h3>
              <div className="mx-auto mt-4 max-w-3xl">
                <WorldMap map={view.europe} label="Map of Europe" />
              </div>
            </>
          )}
        </Tile>
      </section>

      {view.top.length > 0 && (
        <section aria-labelledby="top-title">
          <h2 id="top-title" className={`${sectionTitle} text-ink`}>
            Where I have spent the most time
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {view.top.map((c, i) => (
              <li key={`${c.city}|${c.country}`}>
                <Tile tilt={TOP_TILTS[i % TOP_TILTS.length]} core="flex flex-col gap-1 bg-tea p-5 text-night">
                  <span className="font-mono text-5xl leading-none font-medium">{i + 1}</span>
                  <span className="mt-3 text-xl leading-tight font-bold">{c.city}</span>
                  <span className="text-sm font-medium">{c.country}</span>
                  <span className={`${tag} mt-3 self-start border-night bg-surface text-[11px] text-ink`}>{c.time}</span>
                </Tile>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="countries-title">
        <Tile core="bg-surface p-7 md:p-10">
          <h2 id="countries-title" className={`${sectionTitle} text-ink`}>
            Countries
          </h2>
          <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-6">
            {view.groups.map((g, i) => (
              <li
                key={g.country}
                className={`inline-flex items-center gap-2 rounded-sm border-2 border-line px-3.5 py-1.5 text-base font-bold whitespace-nowrap shadow-sticker-sm ${STICKER_TILTS[i % STICKER_TILTS.length]} ${STICKER_FILLS[i % STICKER_FILLS.length]}`}
              >
                <span aria-hidden>{g.flag}</span>
                <span>{g.country}</span>
                {g.cities.length > 0 && (
                  <span className="rounded-sm bg-night/15 px-1.5 font-mono text-sm font-medium" aria-label={`${g.cities.length} ${g.cities.length === 1 ? "city" : "cities"}`}>
                    {g.cities.length}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Tile>
      </section>

      <section aria-labelledby="cities-title">
        <Tile core="bg-surface p-7 md:p-10">
          <h2 id="cities-title" className={`${sectionTitle} text-ink`}>
            Every city
          </h2>
          <div className="mt-8 columns-2 gap-8 md:columns-3 lg:columns-4">
            {view.groups
              .filter((g) => g.cities.length > 0)
              .map((g) => (
                <div key={g.country} className="mb-7 break-inside-avoid">
                  <h3 className="flex items-center gap-2 text-base font-bold text-ink">
                    <span aria-hidden>{g.flag}</span>
                    {g.country}
                  </h3>
                  <ul className="mt-2 flex flex-col gap-0.5 text-sm text-mute">
                    {g.cities.map((city) => (
                      <li key={city}>{city}</li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </Tile>
      </section>
    </main>
  );
}
