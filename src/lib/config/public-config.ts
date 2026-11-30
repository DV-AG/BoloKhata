/**
 * Browser-safe configuration. Next.js inlines `NEXT_PUBLIC_*` variables at
 * build time only when they are referenced literally, so each one is read
 * explicitly here.
 */
import { normalizeSupabaseUrl } from "./supabase-url";

export const publicConfig = {
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  supabaseUrl: normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL).url,
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined,
} as const;

export function isSupabaseConfiguredPublic(): boolean {
  return Boolean(publicConfig.supabaseUrl && publicConfig.supabasePublishableKey);
}
