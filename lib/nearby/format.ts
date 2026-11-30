import { daysBetween, shortDay } from "./dates";
import type { Event } from "./event";

// ntfy cuts message bodies at 4096 bytes.
export const MAX_BYTES = 4000;

/** "register by Thu, Nov 19 (2d)", "register ahead", or null when no sign-up is needed. */
export function deadlineText(e: Event, today: string): string | null {
  const r = e.registration;
  if (!r.required) return null;
  if (!r.deadline) return "register ahead";
  const left = daysBetween(today, r.deadline);
  return left <= 0 ? "register TODAY" : `register by ${shortDay(r.deadline)} (${left}d)`;
}

/** "every Tuesday 7pm", or "Thu, Nov 19 6:00pm". */
export const whenText = (e: Event) => e.recurring ?? `${shortDay(e.date)}${e.time ? ` ${e.time}` : ""}`;

/** One event as short lines for a phone notification. */
export function eventLine(e: Event, today: string): string {
  const extras = [deadlineText(e, today), e.cost].filter(Boolean).join(" · ");
  return `• ${e.title} — ${whenText(e)}, ${e.venue}${extras ? `\n  ${extras}` : ""}`;
}

/** The notification body; ends with "+N more in the hub" when the list doesn't fit. */
export function pingBody(events: Event[], today: string): string {
  const lines: string[] = [];
  const bytes = (s: string) => Buffer.byteLength(s);
  for (const [i, e] of events.entries()) {
    const line = eventLine(e, today);
    const more = `\n+${events.length - i} more in the hub`;
    if (bytes([...lines, line].join("\n")) + bytes(more) > MAX_BYTES) return lines.join("\n") + more;
    lines.push(line);
  }
  return lines.join("\n");
}

export function pingTitle(kind: "weekly" | "daily", count: number, area: string): string {
  return kind === "weekly" ? `This week near ${area}: ${count} events` : `${count} new near ${area}`;
}
