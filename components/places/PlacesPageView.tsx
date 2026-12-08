import { Tile } from "@/components/board/Tile";
import { focusRing, tag } from "@/components/ui/sticker";
import { AskForm } from "./AskForm";
import type { PlacesView } from "./view";
import { WorldMap } from "./WorldMap";

const TOP_TILTS = ["left", "none", "right", "none", "left"] as const;
const STICKER_TILTS = [
  "-rotate-2",
  "rotate-1",
  "-rotate-1",
  "rotate-2",
  "rotate-0",
  "-rotate-3",
  "rotate-3",
];
const STICKER_FILLS = [
  "bg-accent text-night",
  "bg-tea text-night",
  "bg-rose text-night",
];

const sectionTitle = "text-3xl leading-none font-bold tracking-[-0.04em]";

const panel = `rounded-[18px] border-2 border-line/80 bg-surface p-4 md:p-8 shadow-[0_0_28px_color-mix(in_oklab,var(--color-accent)_35%,transparent),5px_5px_0_var(--color-line)]`;

/** Centered title, counts and question box, glowing map panels, then the top five, country stickers and every city. */
export function PlacesPageView({
  title,
  view,
}: {
  title: string;
  view: PlacesView;
}) {
  return (
    <main className="mx-auto flex w-full max-w-[1366px] flex-col gap-24 px-4 pt-28 pb-24 md:gap-28 md:px-8">
      <div className="flex flex-col gap-8">
        <header className="flex flex-col items-center text-center">
          <h1 className="text-5xl leading-[1.08] font-medium tracking-[-0.03em] text-ink md:text-7xl">
            {title}
          </h1>
          <dl className="mt-9 flex gap-11">
            {[
              { label: "Countries", value: view.countryCount },
              { label: "Cities", value: view.cityCount },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-col-reverse items-center">
                <dt className="text-sm text-mute">{label}</dt>
                <dd className="font-mono text-[28px] leading-tight font-medium tracking-tight text-line">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <section
            aria-label="Have I been to…?"
            className="mt-14 w-[424px] max-w-full"
          >
            <AskForm
              known={view.known}
              asked={view.asked}
              answer={view.answer}
              boxClass="-rotate-[0.4deg] rounded-[18px] border-2 border-line/85 bg-surface p-3.5 shadow-[0_0_28px_color-mix(in_oklab,var(--color-accent)_35%,transparent),5px_5px_0_var(--color-line)]"
              className="flex min-h-[50px] items-center gap-2 rounded-[10px] bg-canvas py-1 pr-1 pl-3.5"
              inputClass={`min-w-0 flex-1 rounded-sm bg-transparent text-lg text-ink placeholder:text-mute ${focusRing}`}
              buttonClass={`min-h-11 rounded-[10px] border border-line/20 bg-canvas px-5 text-lg text-line transition-colors hover:bg-line hover:text-surface motion-reduce:transition-none ${focusRing}`}
              button="Ask"
              answerClass="mt-4 min-h-[1lh] text-lg leading-snug font-medium text-ink"
              hint={
                <p className="mt-3 text-xs text-mute">
                  Try a city or a country, like Lisbon or Japan.
                </p>
              }
            />
          </section>
        </header>

        <section aria-label="World map" className={panel}>
          <WorldMap map={view.map} label="World map" />
        </section>

        {view.europe && (
          <section
            aria-labelledby="europe-title"
            className="mt-4 flex flex-col gap-6"
          >
            <h2
              id="europe-title"
              className="text-center text-4xl leading-tight font-medium tracking-[-0.03em] text-ink md:text-5xl"
            >
              Europe up close
            </h2>
            <div className={panel}>
              <div className="mx-auto max-w-3xl">
                <WorldMap map={view.europe} label="Map of Europe" />
              </div>
            </div>
          </section>
        )}
      </div>

      {view.top.length > 0 && (
        <section aria-labelledby="top-title">
          <h2 id="top-title" className={`${sectionTitle} text-ink`}>
            Where I have spent the most time
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {view.top.map((c, i) => (
              <li key={`${c.city}|${c.country}`}>
                <Tile
                  tilt={TOP_TILTS[i % TOP_TILTS.length]}
                  core="flex flex-col gap-1 bg-accent p-5 text-night"
                >
                  <span className="font-mono text-5xl leading-none font-medium">
                    {i + 1}
                  </span>
                  <span className="mt-3 text-xl leading-tight font-bold">
                    {c.city}
                  </span>
                  <span className="text-sm font-medium">{c.country}</span>
                  <span
                    className={`${tag} mt-3 self-start border-night bg-surface text-[11px] text-ink`}
                  >
                    {c.time}
                  </span>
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
                  <span
                    className="rounded-sm bg-night/15 px-1.5 font-mono text-sm font-medium"
                    aria-label={`${g.cities.length} ${g.cities.length === 1 ? "city" : "cities"}`}
                  >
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
