import type { MetadataRoute } from "next";
import { coffeeUpdated } from "@/content/coffee";
import { achievements, siteUpdated, siteUrl } from "@/content/site";
import { sitePhotos } from "@/lib/seo/site-images";
import { hasTrendData, readPublicTrends } from "@/lib/news/public";
import { loadPlaceStats } from "@/lib/places";
import { pastPlacesUpdated } from "@/content/places";

export const revalidate = 3600;

/** The day the newest city first showed up or the hand-kept list changed, so the date moves only when the list does, not on every hourly location ping. */
async function placesUpdated(): Promise<Date> {
  const { cities } = await loadPlaceStats();
  const start = pastPlacesUpdated > siteUpdated ? pastPlacesUpdated : siteUpdated;
  const newest = cities.reduce((max, c) => (c.firstSeen && c.firstSeen > max ? c.firstSeen : max), start);
  return new Date(newest);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: siteUrl, lastModified: new Date(siteUpdated), changeFrequency: "weekly", priority: 1, images: sitePhotos().map((p) => p.url) },
    {
      url: `${siteUrl}/projects`,
      lastModified: new Date(siteUpdated),
      changeFrequency: "monthly",
      priority: 0.8,
      images: achievements.flatMap((a) => (a.image ? [`${siteUrl}${a.image.src}`] : [])),
    },
    { url: `${siteUrl}/coffee`, lastModified: new Date(coffeeUpdated), changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/places`, lastModified: await placesUpdated(), changeFrequency: "weekly", priority: 0.6 },
    { url: `${siteUrl}/moving`, changeFrequency: "daily", priority: 0.5 },
    { url: `${siteUrl}/music`, changeFrequency: "daily", priority: 0.5 },
  ];
  const trends = await readPublicTrends();
  // /trends is left out while it has nothing to show, matching its noindex tag.
  if (hasTrendData(trends)) {
    const latest = trends.rows[trends.rows.length - 1].day;
    pages.push({ url: `${siteUrl}/trends`, lastModified: new Date(latest), changeFrequency: "daily", priority: 0.6 });
    // Every subject in the last 35 days has a page; most aren't linked from /trends, which shows only the top few.
    const subjects = new Map<string, string>();
    for (const r of trends.rows) subjects.set(`${r.kind}/${r.key}`, r.day);
    for (const [path, day] of subjects) pages.push({ url: `${siteUrl}/trends/${path}`, lastModified: new Date(day), changeFrequency: "weekly", priority: 0.4 });
  }
  return pages;
}
