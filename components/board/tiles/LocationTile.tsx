import { formatLocation } from "@/lib/location";
import type { PublicEvent } from "@/lib/nearby/public";
import type { Place } from "@/lib/now";
import { timeAgo } from "@/lib/time";
import Link from "next/link";
import { focusRingOnColor, tag } from "@/components/ui/sticker";
import { Prompt, Tile } from "../Tile";

function CountryStamp({ count }: { count: number }) {
  return (
    <Link
      href="/places"
      aria-label={`${count} ${count === 1 ? "country" : "countries"}: see the places I have been`}
      data-stamp
      className={`relative grid size-24 shrink-0 -rotate-[10deg] place-items-center rounded-full border-[3px] border-dashed border-night text-center text-[13px] leading-tight font-bold transition-transform duration-300 ease-spring group-hover:-rotate-[4deg] hover:-rotate-[4deg] motion-reduce:transition-none ${focusRingOnColor}`}
    >
      <span>
        <span className="font-mono text-3xl leading-none">{count}</span>
        <br />
        {count === 1 ? "country" : "countries"}
      </span>
    </Link>
  );
}

// Server-only by design: a private place still carries its city, and only formatLocation's output may reach HTML.
export function LocationTile({ place, countriesVisited, nearby = [] }: { place: Place | null; countriesVisited: number; nearby?: PublicEvent[] }) {
  const showStamp = !place || countriesVisited > 0;
  return (
    <Tile tilt="left" core="group flex flex-col justify-between gap-5 bg-tea p-6 text-night">
      {/* Makes the whole tile open the map. The stamp stays the one link keyboards and screen readers get, so this copy hides from them. */}
      {showStamp && <Link href="/places" aria-hidden tabIndex={-1} data-tile-link className="absolute inset-0" />}
      <div>
        <Prompt>whereami</Prompt>
        <span className={`${tag} text-[11px] mt-1.5 border-line bg-surface text-ink`}>{place ? "Digital nomad, right now" : "Digital nomad"}</span>
      </div>
      {place ? (
        <>
          <div>
            <p className="text-3xl leading-none font-bold tracking-tight">{formatLocation(place)}</p>
            <p className="mt-2 text-sm font-medium">updated {timeAgo(place.updatedAt)}</p>
          </div>
          {nearby.length > 0 && (
            <div className="min-w-0">
              <p className="text-sm font-bold">happening near me</p>
              <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                {nearby.map((e) => (
                  <li key={e.url} className="min-w-0 truncate">
                    <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className={`relative underline decoration-2 underline-offset-2 ${focusRingOnColor}`}>
                      → {e.title}
                    </a>{" "}
                    <span className="font-medium">({e.day})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {showStamp && (
            <div className="flex justify-end">
              <CountryStamp count={countriesVisited} />
            </div>
          )}
        </>
      ) : (
        <div className="flex items-end justify-between gap-3">
          <p className="text-2xl leading-tight font-bold">countries so far</p>
          <CountryStamp count={countriesVisited} />
        </div>
      )}
    </Tile>
  );
}
