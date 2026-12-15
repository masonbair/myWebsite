import { revalidatePath } from "next/cache";
import { anthropicClient } from "@/lib/ai/claude";
import { musicKeys } from "@/lib/apple-music";
import { runMusicJob } from "@/lib/apple-music-plays";
import { createSnapshotSource, runBackup, vercelBlobs } from "@/lib/hub/backup";
import { DEFAULT_TIME_ZONE, handleEventRequest, masonTimeZone, readLatestPlaceZone } from "@/lib/hub/events";
import { createHubStore } from "@/lib/hub/store";
import { ideasRunner } from "@/lib/ideas/runner";
import { learnCapUsd } from "@/lib/learn/budget";
import { signingKey } from "@/lib/learn/grant";
import { runLearnJob } from "@/lib/learn/job";
import { supabaseLearnStore } from "@/lib/learn/store";
import { capUsd } from "@/lib/news/budget";
import { nearbyCapUsd, runNearbyJob } from "@/lib/nearby/job";
import { supabaseNearbyStore } from "@/lib/nearby/store";
import { NEWS_MODEL, runNewsJob } from "@/lib/news/job";
import { fetchPage, liveReadableDeps } from "@/lib/news/shared-fetch";
import { photoCapUsd, runPhotoLabelJob } from "@/lib/photos/job";
import { supabasePhotoLabelStore } from "@/lib/photos/store";
import { serviceClient } from "@/lib/supabase/server";

// The ideas run (lib/ideas/runner.ts) stops starting reviews 90 seconds before its 270-second budget, inside this limit.
export const maxDuration = 300;
// One extraction can take about a minute, so none starts past 180 s; clustering chunks may start until 240 s.
const NEWS_DEADLINE_MS = 180_000;

function newsRunner() {
  const anthropic = anthropicClient("news");
  if (!anthropic) return null;
  return () =>
    runNewsJob({
      client: serviceClient(),
      anthropic,
      model: NEWS_MODEL,
      now: () => new Date(),
      deadlineMs: NEWS_DEADLINE_MS,
      cap: capUsd(process.env),
      ntfyTopic: process.env.NTFY_TOPIC,
      fetchFn: fetch,
      timeZone: process.env.HUB_TIME_ZONE || "UTC",
    });
}

function learnRunner() {
  const anthropic = anthropicClient("learn");
  if (!anthropic) return null;
  return async () => {
    const client = serviceClient();
    return runLearnJob({
      store: supabaseLearnStore(client),
      anthropic,
      key: signingKey(process.env.LEARN_GRANT_PRIVATE_KEY),
      now: () => new Date(),
      timeZone: await masonTimeZone(client),
      defaultTimeZone: process.env.HUB_TIME_ZONE || DEFAULT_TIME_ZONE,
      cap: learnCapUsd(process.env),
      fetchFn: fetch,
    });
  };
}

// Each label is a few seconds, so this leaves room inside maxDuration.
const PHOTOS_DEADLINE_MS = 200_000;

function photosRunner() {
  const anthropic = anthropicClient("photos");
  if (!anthropic) return null;
  return async () => {
    const result = await runPhotoLabelJob({
      store: supabasePhotoLabelStore(serviceClient()),
      anthropic,
      now: () => new Date(),
      cap: photoCapUsd(process.env),
      deadlineMs: PHOTOS_DEADLINE_MS,
    });
    // New labels move photos into the slideshow, About and coffee spots; the pages otherwise wait out their hourly cache.
    if (result.labeled.length > 0) {
      revalidatePath("/");
      revalidatePath("/coffee");
      revalidatePath("/hub/now");
    }
    return result;
  };
}

function nearbyRunner() {
  const anthropic = anthropicClient("nearby");
  if (!anthropic) return null;
  return async () => {
    const result = await runNearbyJob({
      store: supabaseNearbyStore(serviceClient()),
      anthropic,
      now: () => new Date(),
      cap: nearbyCapUsd(process.env),
      ntfyTopic: process.env.NTFY_TOPIC,
      fetchFn: fetch,
      fetchPage: (url) => fetchPage(url, liveReadableDeps),
    });
    if (result.ran) {
      revalidatePath("/hub/nearby");
      revalidatePath("/");
    }
    return result;
  };
}

function musicRunner() {
  if (!musicKeys()) return null;
  return async () => {
    const result = await runMusicJob(serviceClient());
    if (result.added > 0) revalidatePath("/music");
    return result;
  };
}

// Called by pg_cron and the items trigger through pg_net; the service role still cannot complete or delete anything.
export async function POST(request: Request, ctx: { params: Promise<{ event: string }> }) {
  const { event } = await ctx.params;
  const routineUrl = process.env.ROUTINE_FIRE_URL;
  const routineToken = process.env.ROUTINE_FIRE_TOKEN;
  return handleEventRequest(request, event, {
    token: process.env.HUB_EVENTS_TOKEN,
    store: () => createHubStore(serviceClient(), { kind: "worker", runId: "events" }),
    now: () => new Date(),
    timeZone: process.env.HUB_TIME_ZONE || undefined,
    latestPlaceZone: () => readLatestPlaceZone(serviceClient()),
    ntfyTopic: process.env.NTFY_TOPIC,
    routine: routineUrl && routineToken ? { url: routineUrl, token: routineToken } : null,
    fetchFn: fetch,
    backup: process.env.BLOB_STORE_ID
      ? () => runBackup({ source: createSnapshotSource(serviceClient()), blobs: vercelBlobs(), now: new Date() })
      : null,
    ideas: ideasRunner(),
    news: newsRunner(),
    learn: learnRunner(),
    photos: photosRunner(),
    nearby: nearbyRunner(),
    music: musicRunner(),
  });
}
