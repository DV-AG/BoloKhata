import "server-only";
import { NextResponse } from "next/server";
import { isErrorCode, LedgerError, type ErrorCode } from "@/lib/domain/validation";

const STATUS: Partial<Record<ErrorCode, number>> = {
  not_authenticated: 401,
  forbidden_origin: 403,
  action_not_found: 404,
  party_not_found: 404,
  entry_not_found: 404,
  action_not_pending: 409,
  already_reversed: 409,
  not_reversible: 409,
  rate_limited: 429,
  not_configured: 503,
  server_error: 500,
};

export function errorResponse(code: ErrorCode, message?: string) {
  return NextResponse.json(
    { error: { code, message: message ?? code } },
    { status: STATUS[code] ?? 400, headers: { "Cache-Control": "no-store" } },
  );
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

interface DbError {
  code?: string;
  message?: string;
  hint?: string | null;
}

/** Map a Supabase/PostgREST error to one of our error codes. */
export function codeFromDbError(error: DbError): ErrorCode {
  if (isErrorCode(error.hint)) return error.hint;
  const prefix = error.message?.split(":")[0]?.trim();
  if (isErrorCode(prefix)) return prefix;
  if (error.code === "42501") return "not_authenticated";
  return "server_error";
}

/** Convert any thrown value into an error response (never leaks internals). */
export function handleError(error: unknown) {
  if (error instanceof LedgerError) return errorResponse(error.code, error.message);
  if (error instanceof ApiError) return errorResponse(error.code, error.message);
  console.error("Unexpected API error", error instanceof Error ? error.name : typeof error);
  return errorResponse("server_error");
}

export class ApiError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

/**
 * CSRF defence for state-changing requests: the Origin header must match the
 * request's own host. Supabase session cookies are also SameSite=Lax.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) throw new ApiError("forbidden_origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError("forbidden_origin");
  }
  if (!host || originHost !== host) throw new ApiError("forbidden_origin");
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError("invalid_payload", "body must be JSON");
  }
}
