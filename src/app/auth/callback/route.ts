import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { authReason } from "@/lib/auth/auth-reason";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Completes Google OAuth (PKCE `code`) and email-link sign-in (`token_hash`).
 * Session cookies are written by the server client.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"));
  const fail = (reason?: unknown) => {
    const login = new URL("/login", request.url);
    login.searchParams.set("error", "1");
    const why = authReason(reason);
    if (why) login.searchParams.set("reason", why);
    return NextResponse.redirect(login);
  };

  // Supabase / Google report problems as query parameters on the redirect.
  const providerError = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (providerError) return fail(providerError);

  const supabase = await getSupabaseServerClient();
  if (!supabase) return fail("Supabase is not configured");

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail(error.message);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return fail(error.message);
  } else {
    return fail("The sign-in link is missing its code");
  }
  return NextResponse.redirect(new URL(next, request.url));
}
