import { Tile } from "@/components/board/Tile";
import type { MusicStats } from "@/lib/music-stats";

const fmt = (n: number) => n.toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};
const plays = (n: number) => `${n} play${n === 1 ? "" : "s"}`;

// A label that shows on hover or keyboard focus of its group, for exact values.
const tip =
  "pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 rounded-md border-2 border-line bg-surface px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-ink shadow-sticker-sm group-hover:block group-focus-visible:block";
const tipTarget = "group relative rounded-sm outline-none focus-visible:outline-[3px] focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent-ink";

/** Every cover from the recent plays, with the song on hover; the heading carries the totals. */
export function CoverWall({ stats }: { stats: MusicStats }) {
  const since = stats.countingSince ? dayLabel(stats.countingSince) : null;
  return (
    <Tile core="bg-surface p-6 md:p-8">
      <h2 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">
        {fmt(stats.plays)} plays · {fmt(stats.artists)} artists · {(stats.minutes / 60).toFixed(1)} hours
      </h2>
      <p className="mt-1 text-sm text-mute">{since ? `Since I started counting on ${since}.` : "Since I started counting."} Hover a cover for the song.</p>
      <ul className="mt-5 grid grid-cols-5 gap-1.5 sm:grid-cols-8 lg:grid-cols-10">
        {stats.recent.map((s, i) => (
          <li key={`${s.id}-${i}`}>
            <span tabIndex={0} aria-label={`${s.name} by ${s.artist}`} className={`${tipTarget} block`}>
              {s.artwork ? (
                // eslint-disable-next-line @next/next/no-img-element -- Apple serves covers sized already.
                <img src={s.artwork.replace(/\/\d+x\d+bb\./, "/160x160bb.")} alt="" width={160} height={160} loading="lazy" className="aspect-square w-full rounded-sm border-2 border-line object-cover transition-transform duration-150 group-hover:-rotate-3 group-hover:scale-105 motion-reduce:transition-none" />
              ) : (
                <span className="block aspect-square w-full rounded-sm border-2 border-line bg-accent/30" />
              )}
              <span className={tip}>
                {s.name} · {s.artist}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Tile>
  );
}

/** The most played artists as a numbered list, like the back of a record. */
export function TopArtists({ stats }: { stats: MusicStats }) {
  return (
    <Tile core="bg-surface p-6 md:p-8">
      <h2 className="text-xl font-bold tracking-tight text-ink">Top artists</h2>
      <ol className="mt-4">
        {stats.topArtists.slice(0, 8).map((a, i) => (
          <li key={a.name} className="grid grid-cols-[2rem_2.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b-[1.5px] border-dashed border-line/25 py-2 last:border-b-0">
            <span className="font-mono text-sm font-bold text-accent-ink">{String(i + 1).padStart(2, "0")}</span>
            {a.artwork ? (
              // eslint-disable-next-line @next/next/no-img-element -- Apple serves covers sized already.
              <img src={a.artwork.replace(/\/\d+x\d+bb\./, "/80x80bb.")} alt="" width={40} height={40} loading="lazy" className="size-10 rounded border-[1.5px] border-line object-cover" />
            ) : (
              <span className="size-10 rounded border-[1.5px] border-line bg-accent/30" />
            )}
            <span className="min-w-0">
              <b className="block truncate text-ink">{a.name}</b>
              <span className="block text-sm text-mute">{plays(a.plays)}</span>
            </span>
            <span className="font-mono text-sm text-ink">×{a.plays}</span>
          </li>
        ))}
      </ol>
    </Tile>
  );
}

const RING = ["var(--color-accent)", "var(--color-night)", "var(--color-snow)", "var(--color-rose)", "color-mix(in srgb, var(--color-accent) 55%, var(--color-night))", "color-mix(in srgb, var(--color-night) 40%, var(--color-tea))"];

/** Share of plays by Apple's genre tags, as a ring with a legend that gives each percent. */
export function GenreRing({ stats }: { stats: MusicStats }) {
  const genres = stats.topGenres.slice(0, RING.length);
  const total = genres.reduce((s, g) => s + g.plays, 0);
  const turn = (plays: number) => (plays / total) * Math.PI * 2;
  const arcs = genres.map((g, i) => {
    const a0 = -Math.PI / 2 + genres.slice(0, i).reduce((sum, p) => sum + turn(p.plays), 0);
    const a1 = a0 + turn(g.plays);
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const [c0, s0, c1, s1] = [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)];
    const d = `M ${c0 * 50} ${s0 * 50} A 50 50 0 ${big} 1 ${c1 * 50} ${s1 * 50} L ${c1 * 28} ${s1 * 28} A 28 28 0 ${big} 0 ${c0 * 28} ${s0 * 28} Z`;
    return { g, d, fill: RING[i], pct: Math.round((g.plays / total) * 100) };
  });
  return (
    <Tile tilt="left" core="bg-tea p-6 text-night md:p-8">
      <h2 className="text-xl font-bold tracking-tight">Genres</h2>
      {total === 0 ? (
        <p className="mt-4 text-sm">No genres yet.</p>
      ) : (
        <div className="mt-4 grid items-center gap-6 sm:grid-cols-[170px_minmax(0,1fr)]">
          <svg viewBox="-56 -56 112 112" className="w-[170px]" role="img" aria-label={`Genres: ${arcs.map((a) => `${a.g.name} ${a.pct}%`).join(", ")}`}>
            {arcs.map((a) => (
              <path key={a.g.name} d={a.d} fill={a.fill} stroke="var(--color-night)" strokeWidth={2}>
                <title>{`${a.g.name} · ${a.pct}%`}</title>
              </path>
            ))}
          </svg>
          <ul className="grid gap-1.5 text-sm">
            {arcs.map((a) => (
              <li key={a.g.name} className="flex items-center gap-2">
                <i className="size-3 shrink-0 rounded-[3px] border-[1.5px] border-night" style={{ background: a.fill }} />
                {a.g.name}
                <span className="ml-auto font-mono text-[13px] font-semibold">{a.pct}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Tile>
  );
}

/** A bar per day for the last 30 days, with the exact count on hover. */
export function PlaysPerDay({ stats }: { stats: MusicStats }) {
  const most = Math.max(1, ...stats.days.map((d) => d.plays));
  return (
    <Tile core="bg-surface p-6 md:p-8">
      <h2 className="text-xl font-bold tracking-tight text-ink">Plays per day</h2>
      <div className="mt-5 grid h-28 grid-cols-[repeat(30,minmax(0,1fr))] items-end gap-[3px] border-b-2 border-line">
        {stats.days.map((d) => (
          <span key={d.date} tabIndex={0} aria-label={`${dayLabel(d.date)}: ${plays(d.plays)}`} className={`${tipTarget} flex h-full items-end`}>
            <span
              className={`block w-full rounded-t-[3px] border-[1.5px] border-b-0 ${d.plays ? "border-line bg-accent" : "border-line/20"}`}
              style={{ height: d.plays ? `${Math.max(6, (d.plays / most) * 100)}%` : "3px" }}
            />
            <span className={tip}>
              {dayLabel(d.date)} · {plays(d.plays)}
            </span>
          </span>
        ))}
      </div>
      <p className="mt-3 text-sm text-mute">Apple doesn&apos;t say when a song played, so each play is dated to the hour the site saw it.</p>
    </Tile>
  );
}
