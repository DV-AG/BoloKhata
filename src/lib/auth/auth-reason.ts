/**
 * Short, displayable reason for a failed sign-in. Supabase Auth error
 * messages describe the problem (e.g. "Token has expired or is invalid")
 * and contain no secrets; we still strip markup and cap the length.
 */
export function authReason(message: unknown): string | null {
  if (typeof message !== "string") return null;
  const clean = message.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 160) : null;
}
