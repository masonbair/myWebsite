import { tag } from "@/components/ui/sticker";
import type { WorldMapData } from "@/lib/world-map";

// A five-point star in a 24-unit box.
const STAR =
  "M12 1.6l3.1 6.9 7.4.7-5.6 5 1.7 7.3L12 17.6l-6.6 3.9 1.7-7.3-5.6-5 7.4-.7z";

/** Visited countries filled in over a land mask file, cities starred. The stars are HTML on top of the SVG so they stay the same size on a phone. */
export function WorldMap({ map, label }: { map: WorldMapData; label: string }) {
  const visited = map.visited.length;
  const pct = (n: number, of: number) => `${((n / of) * 100).toFixed(2)}%`;
  return (
    <figure>
      <div className="relative">
        <div
          aria-hidden
          className="absolute inset-0 bg-ink/25"
          style={{
            mask: `url(/places/land/${map.view}.svg) 0 0 / 100% 100% no-repeat`,
          }}
        />
        <svg
          viewBox={`0 0 ${map.width} ${map.height}`}
          role="img"
          aria-label={`${label}, with the ${visited} ${visited === 1 ? "country" : "countries"} I have been to filled in and ${map.stars.length} ${map.stars.length === 1 ? "city" : "cities"} starred.`}
          className="relative block h-auto w-full"
        >
          {map.visited.map((c) => (
            <path
              key={c.name}
              d={c.d}
              vectorEffect="non-scaling-stroke"
              className="fill-accent stroke-line stroke-[1.25]"
            >
              <title>{c.name}</title>
            </path>
          ))}
        </svg>
        <ul aria-hidden className="pointer-events-none absolute inset-0">
          {map.stars.map((s) => (
            <li
              key={`${s.city}|${s.country}`}
              className="group pointer-events-auto absolute size-3.5 -translate-x-1/2 -translate-y-1/2 hover:z-10 md:size-[18px]"
              style={{ left: pct(s.x, map.width), top: pct(s.y, map.height) }}
            >
              <svg
                viewBox="0 0 24 24"
                className="size-full overflow-visible drop-shadow-[1px_1px_0_var(--color-night)]"
              >
                <path
                  d={STAR}
                  className="fill-tea stroke-night stroke-[2] [stroke-linejoin:round]"
                />
              </svg>
              <span
                className={`${tag} pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 border-line bg-surface text-xs text-ink opacity-0 shadow-tile transition-opacity duration-150 group-hover:opacity-100 motion-reduce:transition-none`}
              >
                {s.city}, {s.country}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-mute">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block size-3.5 rounded-sm border-2 border-line bg-accent"
          />
          Countries I have been to
        </span>
        <span className="inline-flex items-center gap-2">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-4 overflow-visible"
          >
            <path
              d={STAR}
              className="fill-tea stroke-night stroke-[2] [stroke-linejoin:round]"
            />
          </svg>
          Cities
        </span>
      </figcaption>
    </figure>
  );
}
