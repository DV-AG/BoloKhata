import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Completes Google OAuth (PKCE `code`) and email-link sign-in (`token_hash`).
 * Session cookies are written by the server client.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"));
  const fail = () => NextResponse.redirect(new URL("/login?error=1", request.url));

  const supabase = await getSupabaseServerClient();
  if (!supabase) return fail();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail();
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) return fail();
  } else {
    return fail();
  }
  return NextResponse.redirect(new URL(next, request.url));
}
