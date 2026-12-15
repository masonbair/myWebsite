import type { Metadata } from "next";
import { Tile } from "@/components/board/Tile";
import { CoverWall, GenreRing, PlaysPerDay, TopArtists } from "@/components/music/MusicParts";
import { SongHero } from "@/components/music/SongHero";
import { getMusicPage } from "@/lib/music-server";

// The last song changes often; a minute keeps it close without asking Apple on every visit.
export const revalidate = 60;

const TITLE = "Music";
const DESCRIPTION = "What Mason Bair is listening to: his last song, most played artists and genres, from Apple Music.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/music" },
  openGraph: { type: "website", siteName: "Mason Bair", title: `${TITLE} | Mason Bair`, description: DESCRIPTION, url: "/music" },
};

export default async function MusicPage() {
  const music = await getMusicPage();
  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 pt-24 pb-24 md:px-8">
      {!music ? (
        <Tile core="bg-surface p-6 md:p-9">
          <h1 className="text-4xl leading-[0.95] font-bold tracking-[-0.04em] text-ink md:text-6xl">My music is on pause.</h1>
          <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-mute">No songs are saved yet, or the site couldn&apos;t reach them. Check back in a few minutes.</p>
        </Tile>
      ) : (
        <div className="flex flex-col gap-5">
          <SongHero song={music.song} />
          <CoverWall stats={music.stats} />
          <div className="grid items-start gap-5 md:grid-cols-12">
            <div className="md:col-span-7">
              <TopArtists stats={music.stats} />
            </div>
            <div className="md:col-span-5">
              <GenreRing stats={music.stats} />
            </div>
          </div>
          <PlaysPerDay stats={music.stats} />
        </div>
      )}
    </main>
  );
}
