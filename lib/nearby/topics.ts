/** Topic groups to search, each a few search phrases; one Claude call per group on Sundays. */
export type Topics = Record<string, string[]>;

export const TOPICS_KEY = "nearby:topics";
export const MAX_GROUPS = 6;
const MAX_PHRASES = 10;
const MAX_LEN = 60;

export const DEFAULT_TOPICS: Topics = {
  moving: ["run clubs", "yoga classes", "fitness and movement classes", "bouldering and climbing", "group hikes"],
  tech: ["AI meetups", "hackathons", "tech talks and demo nights", "developer meetups"],
  hobbies: ["baking classes", "cooking classes", "D&D and fantasy game nights", "board game nights"],
  people: ["coffee chats", "networking events", "social meetups", "travel and digital nomad meetups"],
};

/** Stored topics when they are valid, otherwise the defaults. */
export function parseTopics(raw: unknown): Topics {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return DEFAULT_TOPICS;
  const out: Topics = {};
  for (const [group, list] of Object.entries(raw).slice(0, MAX_GROUPS)) {
    if (!Array.isArray(list)) continue;
    const phrases = list.filter((p): p is string => typeof p === "string" && p.trim() !== "").map((p) => p.trim().slice(0, MAX_LEN));
    if (group.trim() && phrases.length) out[group.trim().slice(0, MAX_LEN)] = phrases.slice(0, MAX_PHRASES);
  }
  return Object.keys(out).length ? out : DEFAULT_TOPICS;
}

/** One "group: phrase, phrase" line per group, the text the hub page edits. */
export const topicsText = (t: Topics) =>
  Object.entries(t)
    .map(([g, list]) => `${g}: ${list.join(", ")}`)
    .join("\n");

export class TopicsError extends Error {}

/** Parses the hub page's text; throws TopicsError naming the bad line. */
export function topicsFromText(text: string): Topics {
  const out: Topics = {};
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) throw new TopicsError("Add at least one line, like: tech: AI meetups, hackathons");
  if (lines.length > MAX_GROUPS) throw new TopicsError(`At most ${MAX_GROUPS} groups.`);
  for (const line of lines) {
    const at = line.indexOf(":");
    const group = line.slice(0, at).trim();
    const phrases = line.slice(at + 1).split(",").map((p) => p.trim()).filter(Boolean);
    if (at < 1 || !group || phrases.length === 0) throw new TopicsError(`"${line.slice(0, 40)}" needs a group, a colon, then phrases.`);
    if (group.length > MAX_LEN || phrases.some((p) => p.length > MAX_LEN)) throw new TopicsError(`Keep each name under ${MAX_LEN} characters.`);
    if (phrases.length > MAX_PHRASES) throw new TopicsError(`At most ${MAX_PHRASES} phrases in "${group}".`);
    out[group] = phrases;
  }
  return out;
}
