import type { MetadataRoute } from "next";

/** Investor demo: no search engine may list any page of the site. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
