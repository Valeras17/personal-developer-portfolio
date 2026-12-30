import type { MetadataRoute } from "next";
import { buildCanonicalUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/media/"],
        disallow: ["/admin", "/admin/", "/api", "/api/"],
      },
    ],
    sitemap: buildCanonicalUrl("/sitemap.xml"),
  };
}
