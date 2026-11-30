/**
 * The Supabase project URL must be the bare origin, e.g.
 * https://abcd.supabase.co. The dashboard also shows endpoint URLs such as
 * https://abcd.supabase.co/rest/v1/; pasting one of those makes every auth
 * call fail with "Invalid path specified in request URL". We therefore use
 * only the origin and report when anything else was supplied.
 */
export function normalizeSupabaseUrl(raw: string | undefined): {
  url: string | undefined;
  hadExtraPath: boolean;
} {
  if (!raw || raw.trim() === "") return { url: undefined, hadExtraPath: false };
  try {
    const u = new URL(raw.trim());
    const extra = u.pathname.replace(/\/+$/, "") !== "" || u.search !== "" || u.hash !== "";
    return { url: u.origin, hadExtraPath: extra };
  } catch {
    return { url: undefined, hadExtraPath: false };
  }
}
