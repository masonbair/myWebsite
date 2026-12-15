import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { focusRing } from "@/components/ui/sticker";
import type { HeroSong } from "@/lib/music-server";

// Heights at rest, so the wave still reads as one with motion turned off; the delays keep the bars out of step.
const BARS = [
  { h: "h-3", delay: "0ms" },
  { h: "h-5", delay: "-300ms" },
  { h: "h-4", delay: "-600ms" },
  { h: "h-6", delay: "-150ms" },
  { h: "h-3.5", delay: "-450ms" },
];

function SoundWave() {
  return (
    <span aria-hidden className="sound-wave inline-flex h-6 items-end gap-[3px]">
      {BARS.map((b, i) => (
        <span key={i} className={`${b.h} w-[4px] origin-bottom rounded-full bg-ink`} style={{ animationDelay: b.delay }} />
      ))}
    </span>
  );
}

const button = `inline-flex items-center gap-1.5 rounded-full border-[2.5px] border-line bg-surface px-4 py-2 text-sm font-bold text-ink shadow-sticker-sm transition-[translate,box-shadow] duration-200 ease-spring hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none motion-reduce:transition-none ${focusRing}`;

/** The last song Mason played, alone: its cover, blurred, tints the whole tile behind a sharp copy and the title. */
export function SongHero({ song }: { song: HeroSong }) {
  return (
    <section
      aria-label="Last song I played"
      className="relative isolate grid gap-7 overflow-hidden rounded-tile border-[2.5px] border-line bg-surface p-6 shadow-tile md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-10 md:p-9"
    >
      {song.artwork && (
        <>
          <div aria-hidden className="absolute -inset-12 -z-20 bg-cover bg-center opacity-60 blur-[44px] saturate-150" style={{ backgroundImage: `url(${song.artwork})` }} />
          {/* Keeps the title readable over any cover, light or dark. */}
          <div aria-hidden className="absolute inset-0 -z-10 bg-surface/35" />
          {/* eslint-disable-next-line @next/next/no-img-element -- Apple serves it sized already; next/image would only re-encode it. */}
          <img src={song.artwork} alt={`Cover of ${song.name}`} width={300} height={300} className="aspect-square w-[min(260px,70vw)] rounded-md border-[2.5px] border-line object-cover shadow-tile" />
        </>
      )}
      <div className="min-w-0">
        <p className="flex items-center gap-3 font-mono text-sm font-medium text-ink">
          <SoundWave />
          Last played
        </p>
        <h1 className="mt-3 text-5xl leading-[0.95] font-bold tracking-[-0.045em] text-balance break-words text-ink md:text-7xl">{song.name}</h1>
        <p className="mt-3 text-xl font-semibold text-ink/85 md:text-2xl">{song.artist}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {song.appleUrl && (
            <a href={song.appleUrl} target="_blank" rel="noopener noreferrer" className={button}>
              Apple Music <ArrowUpRight weight="bold" size={12} aria-hidden />
            </a>
          )}
          <a href={song.spotifyUrl} target="_blank" rel="noopener noreferrer" className={button}>
            Spotify <ArrowUpRight weight="bold" size={12} aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}
