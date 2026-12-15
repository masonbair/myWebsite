import type { NextRequest } from "next/server";
import { z } from "zod";
import { developerToken, musicKeys, saveUserToken } from "@/lib/apple-music";
import { checkOwner } from "@/lib/auth/require-owner";
import { isSameOriginRequest } from "@/lib/auth/same-origin";
import { serviceClient } from "@/lib/supabase/server";

const refuse = (message: string, status: number) => Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

/** The developer token MusicKit needs in the browser to show Apple's sign-in; Mason only. */
export async function GET() {
  if (!(await checkOwner()).ok) return refuse("Only Mason can connect Apple Music.", 403);
  const keys = musicKeys();
  if (!keys) return refuse("The Apple Music keys are missing in Vercel.", 500);
  return Response.json({ developerToken: developerToken(keys) }, { headers: { "Cache-Control": "no-store" } });
}

const Body = z.object({ userToken: z.string().min(20).max(4000) });

/** Saves the Music User Token Apple's sign-in returned. */
export async function POST(request: NextRequest) {
  if (!request.headers.has("origin") || !isSameOriginRequest(request)) return refuse("Cross-site request refused.", 403);
  if (!(await checkOwner()).ok) return refuse("Only Mason can connect Apple Music.", 403);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return refuse("That sign-in did not return a token.", 400);
  await saveUserToken(serviceClient(), body.data.userToken);
  return new Response(null, { status: 204 });
}
