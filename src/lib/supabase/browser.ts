"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicConfig } from "@/lib/config/public-config";

let client: SupabaseClient | undefined;

/**
 * Supabase client for Client Components. Returns `null` when Supabase is not
 * configured (demo-only deployments), so callers must handle that case.
 * Uses the publishable key only; every query is constrained by Row-Level Security.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  const { supabaseUrl, supabasePublishableKey } = publicConfig;
  if (!supabaseUrl || !supabasePublishableKey) return null;
  client ??= createBrowserClient(supabaseUrl, supabasePublishableKey);
  return client;
}
