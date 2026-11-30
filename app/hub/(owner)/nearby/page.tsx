import { NearbyTopicsForm } from "@/components/hub/NearbyTopicsForm";
import { panel, sticker } from "@/components/hub/styles";
import { requireOwner } from "@/lib/auth/require-owner";
import { masonTimeZone } from "@/lib/hub/events";
import { localParts, shortDay } from "@/lib/nearby/dates";
import type { Event } from "@/lib/nearby/event";
import { deadlineText, whenText } from "@/lib/nearby/format";
import { byUrgency } from "@/lib/nearby/select";
import { readRecentRuns, type NearbyRun } from "@/lib/nearby/store";
import { parseTopics, TOPICS_KEY, topicsText } from "@/lib/nearby/topics";
import { serviceClient, sessionClient } from "@/lib/supabase/server";

export const metadata = { title: "Nearby" };

export default async function NearbyPage() {
  await requireOwner();
  const service = serviceClient();
  const [runs, topicsRow, zone] = await Promise.all([
    readRecentRuns(await sessionClient()).catch(() => null),
    service.from("hub_state").select("value").eq("key", TOPICS_KEY).maybeSingle(),
    masonTimeZone(service),
  ]);
  const today = localParts(zone, new Date()).date;
  const weekly = runs?.find((r) => r.kind === "weekly") ?? null;
  const dailies = (runs ?? []).filter((r) => r.kind === "daily");
  const fresh = dailies.flatMap((r) => r.picked).filter((e) => e.date >= today).sort(byUrgency);

  return (
    <main className="flex flex-col gap-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Nearby</h1>
        <p className="mt-2 max-w-[60ch] text-mute">
          Events near you. A full list arrives Sunday at 06:00, and a ping on other days only when something new turns up or a sign-up deadline is close.
        </p>
      </div>

      {runs === null && <p className={`${panel} p-6 text-mute`}>Could not load events. Try again in a moment.</p>}
      {runs !== null && !weekly && dailies.length === 0 && (
        <p className="rounded-tile border-2 border-dashed border-line p-6 text-mute">No events yet. The first list arrives Sunday at 06:00.</p>
      )}

      {fresh.length > 0 && <EventList title={`New since ${weekly ? shortDay(weekly.localDate) : "Sunday"}`} events={fresh} today={today} />}
      {weekly && <WeekList run={weekly} today={today} />}

      <section className={`${panel} p-5`}>
        <NearbyTopicsForm initial={topicsText(parseTopics(topicsRow.data?.value ?? null))} />
      </section>
    </main>
  );
}

function WeekList({ run, today }: { run: NearbyRun; today: string }) {
  const upcoming = run.picked.filter((e) => e.recurring || e.date >= today);
  const groups = [...new Set(upcoming.map((e) => e.topic))];
  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-xl font-semibold">
        Week of {shortDay(run.localDate)} near {run.area}
      </h2>
      {upcoming.length === 0 && <p className="text-mute">Everything from this week&apos;s list has passed.</p>}
      {groups.map((g) => (
        <EventList key={g} title={g} events={upcoming.filter((e) => e.topic === g)} today={today} small />
      ))}
    </section>
  );
}

function EventList({ title, events, today, small }: { title: string; events: Event[]; today: string; small?: boolean }) {
  const Heading = small ? "h3" : "h2";
  return (
    <section className="flex flex-col gap-3">
      <Heading className={small ? "text-sm font-bold uppercase tracking-wide text-mute" : "text-xl font-semibold"}>{title}</Heading>
      <ul className="flex flex-col gap-3">
        {events.map((e) => (
          <EventRow key={`${e.url}|${e.date}`} event={e} today={today} />
        ))}
      </ul>
    </section>
  );
}

function EventRow({ event: e, today }: { event: Event; today: string }) {
  const deadline = deadlineText(e, today);
  return (
    <li className={`${sticker} bg-surface p-4`}>
      <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline decoration-2 underline-offset-2 hover:text-accent-ink">
        {e.title}
      </a>
      <p className="mt-1 text-sm text-mute">
        {whenText(e)} · {e.venue}
        {e.cost ? ` · ${e.cost}` : ""}
      </p>
      {deadline && (
        <p className="mt-1 text-sm font-semibold text-accent-ink">
          {deadline}
          {e.registration.note ? <span className="font-normal text-mute"> · {e.registration.note}</span> : null}
        </p>
      )}
    </li>
  );
}
