import type { NextRequest } from "next/server";
import { redirectWithCookies, refreshSupabaseSession } from "@/lib/supabase/session-proxy";

const isAppPath = (p: string) => p === "/app" || p.startsWith("/app/");

export async function proxy(request: NextRequest) {
  const { response, userId, configured } = await refreshSupabaseSession(request);
  const { pathname, search } = request.nextUrl;

  if (isAppPath(pathname)) {
    if (!configured) return redirectWithCookies(response, new URL("/demo", request.url));
    if (!userId) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", pathname + search);
      return redirectWithCookies(response, login);
    }
  }
  if (pathname === "/login" && userId) {
    return redirectWithCookies(response, new URL("/app", request.url));
  }
  return response;
}

export const config = {
  matcher: [
    // Skip static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
