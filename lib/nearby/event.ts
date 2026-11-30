import { z } from "zod";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const eventSchema = z.object({
  title: z.string().min(1),
  topic: z.string(),
  date: z.string().regex(DATE),
  time: z.string().nullable(),
  recurring: z.string().nullable(),
  venue: z.string(),
  url: z.url(),
  cost: z.string().nullable(),
  registration: z.object({
    required: z.boolean(),
    deadline: z.string().regex(DATE).nullable(),
    note: z.string().nullable(),
  }),
});

export type Event = z.infer<typeof eventSchema>;

/** Keeps the events that pass the schema; a bad one is dropped, not fatal. */
export function parseEvents(raw: unknown): Event[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((e) => {
    const r = eventSchema.safeParse(e);
    return r.success ? [r.data] : [];
  });
}
