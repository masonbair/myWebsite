import type { Metadata } from "next";
import { cache } from "react";
import { Tile } from "@/components/board/Tile";
import { CoverWall, GenreRing, PlaysPerDay, TopArtists } from "@/components/music/MusicParts";
import { SongHero } from "@/components/music/SongHero";
import { getMusicPage as load } from "@/lib/music-server";
import { pageShell, pageTitle } from "@/components/ui/page";

// The last song changes often; a minute keeps it close without asking Apple on every visit.
export const revalidate = 60;

const TITLE = "Music";
const DESCRIPTION = "What Mason Bair is listening to: his last song, most played artists and genres, from Apple Music.";

const getMusicPage = cache(load);

const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/music" },
  openGraph: { type: "website", siteName: "Mason Bair", title: `${TITLE} | Mason Bair`, description: DESCRIPTION, url: "/music" },
};

// The fallback page says "check back later", so search engines shouldn't keep it as the page.
export async function generateMetadata(): Promise<Metadata> {
  return (await getMusicPage()) ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

export default async function MusicPage() {
  const music = await getMusicPage();
  return (
    <main className={`${pageShell}`}>
      {!music ? (
        <Tile core="bg-surface p-6 md:p-9">
          <h1 className={`${pageTitle} text-ink`}>My music is on pause.</h1>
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
