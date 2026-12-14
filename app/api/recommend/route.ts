import type { NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/same-origin";
import { notify } from "@/lib/hub/notify";
import { createHubStore, ITEM_URL_BASE } from "@/lib/hub/store";
import { RECOMMEND_LABEL, createRecommendHandler, emailAlert, itemDescription, itemTitle, type Alert, type RecommendStore } from "@/lib/recommend";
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
        list: "inbox",
        source: "site:recommend",
      });
      return `${ITEM_URL_BASE}${item.id}`;
    },
  };
}

function alerts(): Alert[] {
  const list: Alert[] = [];
  const topic = process.env.NTFY_TOPIC;
  if (topic) {
    list.push((rec, url) => notify(topic, { title: "New recommendation", message: itemTitle(rec.text), clickUrl: url }));
  }
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.RECOMMEND_EMAIL_TO;
  if (apiKey && to) {
    // Resend's shared test sender only delivers to the account's own address; set RECOMMEND_EMAIL_FROM once a domain is verified.
    const from = process.env.RECOMMEND_EMAIL_FROM || "masonbair.com <onboarding@resend.dev>";
    list.push(emailAlert({ apiKey, from, to }));
  }
  return list;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return Response.json({ error: "forbidden" }, { status: 403 });
  return createRecommendHandler({ store: hubStore(), alerts: alerts() })(request);
}
