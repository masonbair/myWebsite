"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/require-owner";
import { TOPICS_KEY, topicsFromText, TopicsError } from "@/lib/nearby/topics";
import { serviceClient } from "@/lib/supabase/server";

export type TopicsResult = { ok: true } | { ok: false; error: string };

// hub_state has no grants for Mason's session, so the owner check here guards the service-role write.
export async function saveTopicsAction(text: unknown): Promise<TopicsResult> {
  await requireOwner();
  if (typeof text !== "string" || text.length > 4000) return { ok: false, error: "Bad request." };
  let topics;
  try {
    topics = topicsFromText(text);
  } catch (e) {
    if (e instanceof TopicsError) return { ok: false, error: e.message };
    throw e;
  }
  const { error } = await serviceClient().from("hub_state").upsert({ key: TOPICS_KEY, value: topics, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: "Could not save. Try again." };
  revalidatePath("/hub/nearby");
  return { ok: true };
}
