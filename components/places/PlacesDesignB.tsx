import { MapPin } from "@phosphor-icons/react/dist/ssr";
import { focusRing } from "@/components/ui/sticker";
import { AskForm } from "./AskForm";
import type { PlacesDesignProps } from "./view";
import { WorldMap } from "./WorldMap";

const panel = `rounded-[18px] border-2 border-line/80 bg-surface p-4 md:p-8 shadow-[0_0_28px_color-mix(in_oklab,var(--color-accent)_35%,transparent),5px_5px_0_var(--color-line)]`;

function SectionHeading({ id, title, sub }: { id: string; title: string; sub: string }) {
  return (
    <div className="text-center">
      <h2 id={id} className="text-4xl leading-tight font-medium tracking-[-0.03em] text-ink md:text-5xl">
        {title}
      </h2>
      <p className="mt-2 text-base text-mute">{sub}</p>
    </div>
  );
}

/** A quieter, centered layout: soft glowing panels, ranked rows and one row per country. */
export function PlacesDesignB({ title, view, designParam }: PlacesDesignProps) {
  return (
    <main className="mx-auto flex w-full max-w-[1366px] flex-col gap-24 px-4 pt-28 pb-24 md:gap-28 md:px-8">
      <header className="flex flex-col items-center text-center">
        <h1 className="text-5xl leading-[1.08] font-medium tracking-[-0.03em] text-ink md:text-7xl">{title}</h1>
        <dl className="mt-9 flex gap-11">
          {[
            { label: "Countries", value: view.countryCount },
            { label: "Cities", value: view.cityCount },
          ].map(({ label, value }) => (
            <div key={label} className="flex flex-col-reverse items-center">
              <dt className="text-sm text-mute">{label}</dt>
              <dd className="font-mono text-[28px] leading-tight font-medium tracking-tight text-line">{value}</dd>
            </div>
          ))}
        </dl>
        <section aria-label="Have I been to…?" className="mt-14 w-[424px] max-w-full">
          <div className={`-rotate-[0.4deg] rounded-[18px] border-2 border-line/85 bg-surface p-3.5 shadow-[0_0_28px_color-mix(in_oklab,var(--color-accent)_35%,transparent),5px_5px_0_var(--color-line)]`}>
            <AskForm
              asked={view.asked}
              designParam={designParam}
              className="flex min-h-[50px] items-center gap-2 rounded-[10px] bg-canvas py-1 pr-1 pl-3.5"
              inputClass={`min-w-0 flex-1 rounded-sm bg-transparent text-lg text-ink placeholder:text-mute ${focusRing}`}
              buttonClass={`min-h-11 rounded-[10px] border border-line/20 bg-canvas px-5 text-lg text-line transition-colors hover:bg-line hover:text-surface motion-reduce:transition-none ${focusRing}`}
              button="Ask"
            />
          </div>
          <p className="mt-3 text-xs text-mute">Have I been to…? Try a city or a country.</p>
          <p role="status" className="mt-4 min-h-[1lh] text-lg leading-snug font-medium text-ink">
            {view.answer}
          </p>
        </section>
      </header>

      <section aria-label="World map" className={panel}>
        <WorldMap map={view.map} label="World map" />
      </section>

      {view.europe && (
        <section aria-labelledby="europe-title" className="flex flex-col gap-12">
          <SectionHeading id="europe-title" title="Europe up close" sub="Most of my cities are here." />
          <div className={panel}>
            <div className="mx-auto max-w-3xl">
              <WorldMap map={view.europe} label="Map of Europe" />
            </div>
          </div>
        </section>
      )}

      {view.top.length > 0 && (
        <section aria-labelledby="top-title" className="flex flex-col gap-14">
          <SectionHeading id="top-title" title="Where I have spent the most time" sub="Ranked by the hours my phone has logged." />
          <ol className="flex flex-col gap-4">
            {view.top.map((c, i) => (
              <li
                key={`${c.city}|${c.country}`}
                className={`flex min-h-[84px] items-center justify-between gap-4 rounded-[14px] border-[1.5px] border-line/20 bg-night px-6 py-4 text-snow shadow-[4px_4px_0_var(--color-line)] ${i % 2 ? "rotate-[0.3deg]" : "-rotate-[0.3deg]"}`}
              >
                <span className="flex min-w-0 items-center gap-4">
                  <span aria-hidden className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] bg-accent text-night">
                    <MapPin weight="bold" size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xl leading-snug font-medium">{c.city}</span>
                    <span className="block text-sm text-tea">
                      {c.country} · {c.time}
                    </span>
                  </span>
                </span>
                <span className="font-mono text-[22px] font-medium">{i + 1}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="countries-title" className="flex flex-col gap-14">
        <SectionHeading id="countries-title" title="Countries I have visited" sub={`${view.countryCount} so far, A to Z.`} />
        <ul className="flex flex-col gap-2.5">
          {view.groups.map((g) => (
            <li
              key={g.country}
              className={`flex min-h-[62px] items-center justify-between gap-4 rounded-[10px] border-[1.5px] border-line/15 bg-surface px-[18px] py-3.5 shadow-[3px_3px_0_color-mix(in_oklab,var(--color-accent)_35%,transparent)]`}
            >
              <span className="flex items-center gap-3.5">
                <span aria-hidden className="flex size-7 items-center justify-center rounded-lg bg-accent/25 text-xl leading-none">
                  {g.flag}
                </span>
                <span className="text-[19px] font-medium text-ink">{g.country}</span>
              </span>
              <span className="font-mono text-[13px] text-mute">
                {g.cities.length} {g.cities.length === 1 ? "city" : "cities"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cities-title" className="flex flex-col gap-14">
        <SectionHeading id="cities-title" title="All cities" sub="Every place on my list, by country." />
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {view.groups
            .filter((g) => g.cities.length > 0)
            .map((g) => (
              <div key={g.country} className="rounded-[10px] border-[1.5px] border-line/15 bg-surface p-5">
                <h3 className="flex items-center gap-2 text-base font-medium text-ink">
                  <span aria-hidden>{g.flag}</span>
                  {g.country}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-mute">{g.cities.join(" · ")}</p>
              </div>
            ))}
        </div>
      </section>
    </main>
  );
}
