import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeSupabaseUrl } from "@/lib/config/supabase-url";

export interface SessionRefresh {
  response: NextResponse;
  /** Verified user id (JWT `sub`), or null when signed out / not configured. */
  userId: string | null;
  configured: boolean;
}

/**
 * Refreshes the Supabase auth session on each request so Server Components
 * always see a valid session. No-op when Supabase is not configured.
 */
export async function refreshSupabaseSession(request: NextRequest): Promise<SessionRefresh> {
  let response = NextResponse.next({ request });

  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL).url;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { response, userId: null, configured: false };

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // Must run before the response is generated; validates and refreshes the token.
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return { response, userId: typeof sub === "string" ? sub : null, configured: true };
}

/** Redirect while keeping any refreshed auth cookies. */
export function redirectWithCookies(from: NextResponse, url: URL): NextResponse {
  const redirect = NextResponse.redirect(url);
  from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  redirect.headers.set("Cache-Control", "private, no-store");
  return redirect;
}
