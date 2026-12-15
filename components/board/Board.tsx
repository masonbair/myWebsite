import { liveElsewhere, lowerKeys, lowerSpans, type Board as BoardData } from "@/lib/board";
import { formatLocation } from "@/lib/location";
import { movers, risingTopics } from "@/lib/news/movers";
import { LazyBoardMotion } from "./motion/LazyBoardMotion";
import { Reveal } from "./Reveal";
import { FilmsTile } from "./tiles/FilmsTile";
import { GithubTile } from "./tiles/GithubTile";
import { HelloTile } from "./tiles/HelloTile";
import { LocationTile } from "./tiles/LocationTile";
import { NewsTile } from "./tiles/NewsTile";
import { PhotoTile } from "./tiles/PhotoTile";
import { ProjectsTile } from "./tiles/ProjectsTile";
import { TerminalTile } from "./tiles/TerminalTile";

const TALL = "md:col-span-3 md:row-span-2 lg:col-span-3 lg:row-span-2";
const HALF = "md:col-span-6 md:row-span-2 lg:col-span-6 lg:row-span-2";
// Only these settle in, and by transform alone: a fade on the first screen blanks Lighthouse's filmstrip. The rest just sit there.
const FIRST_SCREEN = new Set(["hello", "location", "photo", "github"]);

// Spans are picked from which tiles exist so every grid row is filled; dense flow alone leaves holes.
export function Board({ board }: { board: BoardData }) {
  const { now, github, trends, films } = board;
  const hasLocation = now.place !== null || now.countriesVisited > 0;
  const online = liveElsewhere(github?.online ?? []);
  const hasPhotos = now.photos.length > 0;
  const rising = trends ? risingTopics(movers(trends.rows, trends.today), 3) : [];
  const firstScreen = 2 + Number(hasLocation) + Number(hasPhotos);
  const shown = lowerKeys(firstScreen, { projects: online.length > 0, news: rising.length >= 3, films: films.length > 0 });
  const lower = lowerSpans(shown);

  const tiles = [
    { key: "hello", span: "md:col-span-6 md:row-span-2 lg:col-span-6", node: <HelloTile /> },
    hasLocation && {
      key: "location",
      span: hasPhotos ? "md:col-span-3 lg:col-span-3" : TALL,
      node: <LocationTile place={now.place} countriesVisited={now.countriesVisited} nearby={board.nearby} weather={board.weather} battery={board.battery} />,
    },
    hasPhotos && {
      key: "photo",
      span: hasLocation ? "md:col-span-6 lg:col-span-3 lg:row-span-2" : TALL,
      node: <PhotoTile photos={now.photos.map(({ src, alt }) => ({ src, alt }))} />,
    },
    {
      key: "github",
      span: hasLocation && hasPhotos ? "md:col-span-3 lg:col-span-3" : hasLocation || hasPhotos ? TALL : HALF,
      node: <GithubTile github={github} />,
    },
    shown.includes("projects") && {
      key: "projects",
      span: lower.get("projects"),
      node: <ProjectsTile repos={online} />,
    },
    shown.includes("news") && { key: "news", span: lower.get("news"), node: <NewsTile rising={rising} /> },
    shown.includes("films") && { key: "films", span: lower.get("films"), node: <FilmsTile films={films} /> },
    {
      key: "terminal",
      span: lower.get("terminal"),
      node: (
        <TerminalTile
          data={{
            // formatLocation is the only form of the place that may reach the page.
            place: now.place ? formatLocation(now.place) : null,
            countries: now.countriesVisited,
            projects: online.map((r) => ({ name: r.name, url: r.homepage })),
            contributions30d: github?.total30d ?? null,
          }}
        />
      ),
    },
  ].filter((t) => !!t);

  return (
    // Clipped sideways so a tile mid-swing (rotated) never widens the page on a phone.
    <section aria-label="Right now" className="relative mx-auto w-full max-w-[1400px] overflow-x-clip px-4 md:px-8">
      <div
        data-board-grid
        className="grid grid-flow-row-dense grid-cols-1 gap-4 md:gap-5 md:grid-cols-6 lg:grid-cols-12 lg:grid-rows-[repeat(2,minmax(17.5rem,auto))]"
      >
        {tiles.map((t, i) =>
          FIRST_SCREEN.has(t.key) ? (
            <Reveal key={t.key} tile={t.key} index={i} className={t.span}>
              {t.node}
            </Reveal>
          ) : (
            <div key={t.key} data-tile={t.key} className={t.span}>
              {t.node}
            </div>
          ),
        )}
      </div>
      {/* Reserved height for the Draw buttons, which arrive after first paint; not positioned, so the doodle canvas fills the whole section. */}
      <div className="mt-4 h-11">
        <LazyBoardMotion sunOffsetMinutes={board.sunOffsetMinutes} />
      </div>
    </section>
  );
}
