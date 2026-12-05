import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Nutzer-/Auth-Seiten nicht indexieren (leiten ohnehin auf /login um).
      disallow: ["/profile", "/watchlist", "/lists", "/import", "/feed", "/recommendations", "/api/"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
