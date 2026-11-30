import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServerConfig } from "@/lib/config/server-config";

/**
 * Privileged Supabase client (secret / service-role key). It bypasses RLS.
 *
 * Allowed uses ONLY:
 *  - calling `create_pending_action`, after the server has verified the
 *    user's identity and validated the request.
 *
 * Never import this from client code, never pass a user-supplied user id to
 * it, and never use it for reads that could be done as the user.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const { supabase } = getServerConfig();
  if (!supabase.adminEnabled || !supabase.url || !supabase.secretKey) return null;
  return createClient(supabase.url, supabase.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
