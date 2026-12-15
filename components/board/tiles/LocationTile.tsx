import type { Icon } from "@phosphor-icons/react";
import { BatteryCharging, BatteryEmpty, BatteryFull, BatteryHigh, BatteryLow, BatteryMedium, Cloud, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, Moon, Sun } from "@phosphor-icons/react/dist/ssr";
import { formatLocation } from "@/lib/location";
import type { PublicEvent } from "@/lib/nearby/public";
import type { Place } from "@/lib/now";
import { timeAgo } from "@/lib/time";
import type { PhoneBattery } from "@/lib/battery";
import type { Weather, WeatherKind } from "@/lib/weather";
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

const ICONS: Record<WeatherKind, [day: Icon, night: Icon]> = {
  clear: [Sun, Moon],
  partly: [CloudSun, CloudMoon],
  cloudy: [Cloud, Cloud],
  fog: [CloudFog, CloudFog],
  drizzle: [CloudRain, CloudRain],
  rain: [CloudRain, CloudRain],
  snow: [CloudSnow, CloudSnow],
  storm: [CloudLightning, CloudLightning],
};

function WeatherLine({ weather }: { weather: Weather }) {
  const WeatherIcon = ICONS[weather.kind][weather.day ? 0 : 1];
  const tempF = Math.round((weather.tempC * 9) / 5 + 32);
  return (
    <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold">
      <WeatherIcon size={18} weight="bold" aria-hidden />
      {weather.tempC}°C ({tempF}°F), {weather.words}
    </p>
  );
}

function BatteryBadge({ battery }: { battery: PhoneBattery }) {
  const BatteryIcon = battery.charging
    ? BatteryCharging
    : [BatteryEmpty, BatteryLow, BatteryMedium, BatteryHigh, BatteryFull][Math.min(4, Math.floor(battery.level / 20))];
  return (
    <p
      aria-label={`My phone is at ${battery.level}%${battery.charging ? " and charging" : ""}`}
      title={`Phone battery${battery.charging ? ", charging" : ""}`}
      className="flex shrink-0 items-center gap-1 font-mono text-xs font-semibold"
    >
      <BatteryIcon size={20} weight="bold" aria-hidden />
      {battery.level}%
    </p>
  );
}

// Server-only by design: a private place still carries its city, and only formatLocation's output may reach HTML.
export function LocationTile({
  place,
  countriesVisited,
  nearby = [],
  weather = null,
  battery = null,
}: {
  place: Place | null;
  countriesVisited: number;
  nearby?: PublicEvent[];
  weather?: Weather | null;
  battery?: PhoneBattery | null;
}) {
  const showStamp = !place || countriesVisited > 0;
  return (
    <Tile tilt="left" core="group flex flex-col justify-between gap-5 bg-tea p-6 text-night">
      {/* Makes the whole tile open the map. The stamp stays the one link keyboards and screen readers get, so this copy hides from them. */}
      {showStamp && <Link href="/places" aria-hidden tabIndex={-1} data-tile-link className="absolute inset-0" />}
      <div className="flex items-start justify-between gap-3">
        <div>
          <Prompt>whereami</Prompt>
          <span className={`${tag} text-[11px] mt-1.5 border-line bg-surface text-ink`}>{place ? "Digital nomad, right now" : "Digital nomad"}</span>
        </div>
        {battery && <BatteryBadge battery={battery} />}
      </div>
      {place ? (
        <>
          <div>
            <p className="text-3xl leading-none font-bold tracking-tight">{formatLocation(place)}</p>
            {weather && <WeatherLine weather={weather} />}
            <p className={`${weather ? "mt-0.5" : "mt-2"} text-sm font-medium`}>updated {timeAgo(place.updatedAt)}</p>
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
