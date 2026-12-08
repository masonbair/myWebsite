import type { Metadata } from "next";
import { DESCRIPTION, PlacesPage, TITLE } from "@/components/places/PlacesPage";

// Reached through the /places?q= rewrite in next.config.ts, so the ask box answers without JavaScript.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/places" },
  robots: { index: false, follow: true },
};

export default async function AskPage({
  searchParams,
}: PageProps<"/places/ask">) {
  const { q } = await searchParams;
  return <PlacesPage asked={typeof q === "string" ? q.slice(0, 100) : ""} />;
}
