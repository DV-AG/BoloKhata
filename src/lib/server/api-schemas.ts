import "server-only";
import { z } from "zod";
import { ACTION_SOURCES, INTENTS } from "@/lib/domain/types";
import { isUuid } from "@/lib/domain/validation";
import { ApiError } from "./http";

export const actionRequest = z.object({
  intent: z.enum(INTENTS),
  payload: z.record(z.string(), z.unknown()),
  source: z.enum(ACTION_SOURCES),
});

export const partyRequest = z.object({
  name: z.string().max(200),
  phone: z.string().max(40).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  archived: z.boolean().optional(),
});

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new ApiError("invalid_payload", "request body is not valid");
  return r.data;
}

export function requireUuid(id: string, code: "party_not_found" | "action_not_found"): string {
  if (!isUuid(id)) throw new ApiError(code);
  return id;
}
