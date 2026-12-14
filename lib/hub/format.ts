import type { Item } from "./types";

export const LIST_NAMES: Record<Item["list"], string> = { inbox: "Inbox", todo: "Todo", ideas: "Ideas", recommendations: "Recommendations" };

export function listHref(list: Item["list"]): string {
  if (list === "inbox") return "/hub";
  if (list === "ideas") return "/hub/ideas";
  return `/hub/list/${list}`;
}

/** A calendar day (YYYY-MM-DD) as "Mon, Nov 9", read in UTC so no timezone shifts the day. */
export function formatDay(date: string): string | null {
  const day = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return null;
  return day.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** A stored instant as Mason's wall clock in `timeZone`, like "2026-11-09 14:25 MST", or null when it is not a time. */
export function formatInstantIn(iso: string, timeZone: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isItemId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// Due dates are calendar days, so they are read and printed in UTC to stop a timezone shifting the day.
export function formatDue(due: Item["due"]): string | null {
  if (!due) return null;
  const date = formatDay(due.date);
  if (!date) return null;
  if (!due.time) return `Due ${date}`;
  const [hours, minutes] = due.time.split(":").map(Number);
  const clock = new Date(Date.UTC(2000, 0, 1, hours, minutes)).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return `Due ${date}, ${clock}`;
}

/** What Claude is waiting on Mason for, or null when nothing is. */
export function needsYouReason(labels: string[]): string | null {
  if (labels.includes("claude-question")) return "Claude has a question";
  if (labels.includes("claude-done")) return "Claude finished, check the result";
  return null;
}
