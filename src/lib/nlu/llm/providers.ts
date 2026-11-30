import "server-only";
/**
 * Optional LLM providers for intent extraction. Selected by LLM_PROVIDER.
 * Any failure (timeout, refusal, invalid JSON, schema mismatch) throws, and
 * the caller falls back to the rule-based parser.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { AppConfig } from "@/lib/config/env-schema";
import {
  buildSystemPrompt,
  buildUserMessage,
  LLM_JSON_SCHEMA,
  llmOutputSchema,
  type LlmOutput,
} from "./schema";

export class LlmError extends Error {}

function parseOutput(raw: string): LlmOutput {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new LlmError("invalid JSON");
  }
  const r = llmOutputSchema.safeParse(json);
  if (!r.success) throw new LlmError("schema mismatch");
  return r.data;
}

async function callAnthropic(
  llm: AppConfig["llm"],
  system: string,
  user: string,
): Promise<LlmOutput> {
  const client = new Anthropic({ apiKey: llm.apiKey, timeout: llm.timeoutMs, maxRetries: 1 });
  const res = await client.messages.create({
    model: llm.model!,
    max_tokens: 4096,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { format: { type: "json_schema", schema: LLM_JSON_SCHEMA } },
  });
  if (res.stop_reason !== "end_turn") throw new LlmError(`stop_reason ${res.stop_reason}`);
  const text = res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  return parseOutput(text);
}

async function callOpenAiCompatible(
  llm: AppConfig["llm"],
  system: string,
  user: string,
): Promise<LlmOutput> {
  const url = `${llm.baseUrl!.replace(/\/+$/, "")}/chat/completions`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${llm.apiKey}` },
    body: JSON.stringify({
      model: llm.model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `${system}\nReply with ONLY a JSON object with exactly these keys: ${LLM_JSON_SCHEMA.required.join(", ")}.`,
        },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(llm.timeoutMs),
  });
  if (!res.ok) throw new LlmError(`HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new LlmError("empty response");
  return parseOutput(content);
}

export async function extractWithLlm(
  llm: AppConfig["llm"],
  text: string,
  partyNames: string[],
  today: string,
): Promise<LlmOutput> {
  if (!llm.enabled || !llm.model || !llm.apiKey) throw new LlmError("LLM not configured");
  const system = buildSystemPrompt(today);
  const user = buildUserMessage(text, partyNames);
  if (llm.provider === "anthropic") return callAnthropic(llm, system, user);
  if (llm.provider === "openai-compatible") return callOpenAiCompatible(llm, system, user);
  throw new LlmError("unknown provider");
}
