import type { Metadata } from "next";
import { cache } from "react";
import { Tile } from "@/components/board/Tile";
import { RouteShape } from "@/components/moving/RouteShape";
import { StepsYear } from "@/components/moving/StepsYear";
import { getMoving as load } from "@/lib/garmin/server";
import { pageShell, pageTitle } from "@/components/ui/page";

export const revalidate = 3600;

const TITLE = "Moving";
const DESCRIPTION = "Mason Bair's steps, runs and walks this year, from his Garmin watch.";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const getMoving = cache(load);

const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/moving" },
  openGraph: { type: "website", siteName: "Mason Bair", title: `${TITLE} | Mason Bair`, description: DESCRIPTION, url: "/moving" },
};

// The fallback page says "check back later", so search engines shouldn't keep it as the page.
export async function generateMetadata(): Promise<Metadata> {
  return (await getMoving()) ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

const fmt = (n: number) => n.toLocaleString("en-US");
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

export default async function MovingPage() {
  const moving = await getMoving();
  return (
    <main className={`${pageShell}`}>
      {!moving ? (
        <Tile core="bg-surface p-6 md:p-9">
          <h1 className={`${pageTitle} text-ink`}>My step counter is taking a break.</h1>
          <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-mute">My Garmin did not answer just now. Check back in an hour.</p>
        </Tile>
      ) : (
        <div className="flex flex-col gap-5">
          <Tile core="bg-surface p-6 md:p-9">
            <h1 className={`${pageTitle} text-ink`}>
              {fmt(moving.totalSteps)} steps so far this year.
            </h1>
            <p className="mt-4 max-w-[60ch] text-lg leading-relaxed text-mute">
              Over my goal on {moving.goalDays} days. My biggest day was {dayLabel(moving.best.date)}, with {fmt(moving.best.steps)} steps.
            </p>
            <div className="mt-6">
              <StepsYear year={moving.year} days={moving.days} activities={moving.activities} />
            </div>
          </Tile>
          <div className="grid items-start gap-5 md:grid-cols-12">
            {moving.lastRun && (
              <div className="md:col-span-5">
                <Tile tilt="left" core="flex flex-col gap-4 bg-tea p-6 text-night md:p-7">
                  {moving.lastRun.route && (
                    <RouteShape route={moving.lastRun.route} label={`Outline of my ${moving.lastRun.km.toFixed(1)} km run`} />
                  )}
                  <p className="text-xl leading-tight font-bold tracking-tight">
                    Last run: {moving.lastRun.km.toFixed(1)} km in {moving.lastRun.place}
                  </p>
                  <p className="text-sm">
                    {dayLabel(moving.lastRun.date)} · {moving.lastRun.minutes} min
                  </p>
                </Tile>
              </div>
            )}
            <div className="md:col-span-7">
              <Tile core="bg-surface p-6 md:p-7">
                <p className="max-w-[46ch] text-xl leading-snug text-ink">
                  This year I&apos;ve run <b>{moving.runs} times</b>, <b>{fmt(moving.runKm)} km</b> in total, plus {moving.walks} walks and
                  hikes, in <b>{moving.places} places</b>.
                </p>
              </Tile>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
