import "server-only";
import { createClient } from "@/lib/supabase/server";

export const SITE_KEYS = [
  "terms", "contact_phone", "contact_whatsapp", "contact_email", "contact_address", "contact_hours",
  "community_url", "community_note",
  "community_url_6", "community_url_7", "community_url_8", "community_url_9", "community_url_10", "community_url_11", "community_url_12",
] as const;
export type SiteKey = (typeof SITE_KEYS)[number];
export type SiteContent = Partial<Record<SiteKey, string>>;

/** The texts the admin wrote (empty when nothing is written yet, or before the D13 database update). */
export async function loadSiteContent(): Promise<SiteContent> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("site_content").select("key, value");
  if (error) return {};
  return Object.fromEntries((data ?? []).filter((r) => (r.value as string)?.trim()).map((r) => [r.key, (r.value as string).trim()]));
}
