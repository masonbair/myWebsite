"use client";

import type { Track } from "@/lib/apple-music";
import { useIdleImport } from "@/lib/use-idle-import";
import { focusRing } from "./ui/sticker";

const loadLastSong = () =>
  fetch("/api/music/now")
    .then((r) => (r.ok ? (r.json() as Promise<{ track: Track | null }>) : { track: null }))
    .then((b) => b.track);

/** The last song Mason played, as a spinning cover in the menu; it grows to the left so the links beside it never move. */
export function NowPlaying() {
  const track = useIdleImport(loadLastSong);
  if (!track) return null;
  // Apple's image service serves any size from the same path.
  const cover = track.artwork?.replace(/\/\d+x\d+bb\./, "/64x64bb.");
  return (
    // A plain anchor, like the rest of the menu, keeps next/link off the home page.
    <a
      href="/music"
      aria-label={`Last song I played: ${track.name} by ${track.artist}. See my music.`}
      title={`${track.name} · ${track.artist}`}
      className={`pointer-events-auto inline-flex h-10 max-w-56 shrink-0 items-center gap-2 rounded-full border-[2.5px] border-line bg-surface p-1 text-sm font-semibold text-ink shadow-sticker-sm xl:pr-3.5 ${focusRing}`}
    >
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- Apple already serves it at 64 px; next/image would only re-encode it.
        <img src={cover} alt="" width={28} height={28} className="size-7 shrink-0 animate-[spin_6s_linear_infinite] rounded-full border-[1.5px] border-line motion-reduce:animate-none" />
      ) : (
        <span aria-hidden className="size-7 shrink-0 rounded-full border-[1.5px] border-line bg-accent" />
      )}
      <span className="hidden truncate xl:inline">{track.name}</span>
    </a>
  );
}
