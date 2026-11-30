import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { ApiError } from "./http";

export interface SessionUser {
  supabase: SupabaseClient;
  userId: string;
  email: string | null;
}

/**
 * The signed-in user, verified with `auth.getClaims()` (validates the JWT).
 * Returns null when signed out or when Supabase is not configured.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || typeof sub !== "string") return null;
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  return { supabase, userId: sub, email };
}

export async function requireSessionUser(): Promise<SessionUser> {
  const supabase = await getSupabaseServerClient();
  if (!supabase) throw new ApiError("not_configured", "Supabase is not configured");
  const user = await getSessionUser();
  if (!user) throw new ApiError("not_authenticated");
  return user;
}
