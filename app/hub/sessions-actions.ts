"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireOwner } from "@/lib/auth/require-owner";
import { isSameOriginHeaders } from "@/lib/auth/same-origin";
import { clearSessions, sessionId } from "@/lib/hub/sessions";
import { serviceClient } from "@/lib/supabase/server";

export type SessionActionResult = { ok: true } | { ok: false; error: string };

/** Checks off one session, or every session when id is null. */
export async function clearSessionAction(id: string | null): Promise<SessionActionResult> {
  await requireOwner();
  if (!isSameOriginHeaders(await headers())) return { ok: false, error: "Bad request." };
  if (id !== null && !sessionId.safeParse(id).success) return { ok: false, error: "Bad request." };
  try {
    // claude_sessions grants Mason read only, so this owner-checked action writes with the service key.
    await clearSessions(serviceClient(), id);
  } catch {
    return { ok: false, error: "Could not clear. Try again." };
  }
  revalidatePath("/hub/sessions");
  return { ok: true };
}
