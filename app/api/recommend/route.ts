import type { NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/same-origin";
import { notify } from "@/lib/hub/notify";
import { createHubStore, ITEM_URL_BASE } from "@/lib/hub/store";
import { RECOMMEND_LABEL, createRecommendHandler, itemDescription, itemTitle, type Alert, type RecommendStore } from "@/lib/recommend";
import { serviceClient } from "@/lib/supabase/server";

function hubStore(): RecommendStore | null {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const client = serviceClient();
  const hub = createHubStore(client, { kind: "agent", client: "site-recommend" });
  return {
    async countSince(since) {
      const { count, error } = await client
        .from("items")
        .select("id", { count: "exact", head: true })
        .contains("labels", [RECOMMEND_LABEL])
        .gte("created_at", since.toISOString());
      if (error) throw error;
      return count ?? 0;
    },
    async save(rec) {
      const item = await hub.addItem({
        title: itemTitle(rec.text),
        description: itemDescription(rec),
        labels: [RECOMMEND_LABEL],
        list: "recommendations",
        source: "site:recommend",
      });
      return `${ITEM_URL_BASE}${item.id}`;
    },
  };
}

function alerts(): Alert[] {
  const topic = process.env.NTFY_TOPIC;
  return topic ? [(rec, url) => notify(topic, { title: "New recommendation", message: itemTitle(rec.text), clickUrl: url })] : [];
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  return createRecommendHandler({ store: hubStore(), alerts: alerts() })(request);
}
