import { addCacheTag } from "@vercel/functions";
import type { NextRequest } from "next/server";
import { photoCacheTag } from "@/lib/collector-photos";
import { servePhoto, supabasePhotoStore } from "@/lib/photo-server";
import { serviceClient } from "@/lib/supabase/server";

// A day on the CDN, because each miss re-encodes the photo; hiding one purges its tag (setPhotoHiddenAction).
const CACHE = "public, max-age=300, s-maxage=86400";

export async function GET(request: NextRequest, ctx: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await ctx.params;
  const response = await servePhoto(assetId, request.nextUrl.searchParams.get("w"), {
    store: () => supabasePhotoStore(serviceClient()),
    includeHidden: false,
    cacheControl: CACHE,
  });
  if (response.ok) await addCacheTag(photoCacheTag(assetId));
  return response;
}
