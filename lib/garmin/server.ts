import "server-only";
import { readFile } from "node:fs/promises";
import { garminFetch, loadMoving, type Moving } from "./moving";

/** The /moving page's data, or null when Garmin is not set up or did not answer. GARMIN_FIXTURE (a Moving JSON file) stands in for Garmin outside production. */
export async function getMoving(): Promise<Moving | null> {
  const fixture = process.env.NODE_ENV === "production" ? undefined : process.env.GARMIN_FIXTURE;
  if (fixture) return JSON.parse(await readFile(fixture, "utf8")) as Moving;
  const key = process.env.GARMIN_KEY?.trim();
  if (!key) return null;
  try {
    return await loadMoving(await garminFetch(key));
  } catch (err) {
    console.error("garmin load failed", err);
    return null;
  }
}
