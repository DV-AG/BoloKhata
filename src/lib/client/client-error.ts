import { isErrorCode, type ErrorCode } from "@/lib/domain/validation";
import type { MessageKey } from "@/lib/i18n/messages";

export type ClientErrorCode = ErrorCode | "network";

export class ClientError extends Error {
  readonly code: ClientErrorCode;
  constructor(code: ClientErrorCode, message?: string) {
    super(message ?? code);
    this.name = "ClientError";
    this.code = code;
  }
}

export function errorCodeOf(e: unknown): ClientErrorCode {
  if (e instanceof ClientError) return e.code;
  if (e && typeof e === "object" && "code" in e && isErrorCode((e as { code: unknown }).code)) {
    return (e as { code: ErrorCode }).code;
  }
  return "server_error";
}

export function errorMessageKey(e: unknown): MessageKey {
  return `err.${errorCodeOf(e)}` as MessageKey;
}
