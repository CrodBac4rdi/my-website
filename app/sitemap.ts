import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const routes: { path: string; priority: number; freq: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
    { path: "", priority: 1.0, freq: "daily" },
    { path: "/discover", priority: 0.8, freq: "daily" },
    { path: "/calendar", priority: 0.8, freq: "daily" },
    { path: "/search", priority: 0.7, freq: "weekly" },
    { path: "/community", priority: 0.6, freq: "daily" },
    { path: "/backgrounds", priority: 0.5, freq: "weekly" },
    { path: "/faq", priority: 0.4, freq: "monthly" },
    { path: "/legal", priority: 0.3, freq: "yearly" },
  ];

  return routes.map((r) => ({
    url: `${SITE_URL}${r.path}`,
    lastModified: now,
    changeFrequency: r.freq,
    priority: r.priority,
  }));
}
