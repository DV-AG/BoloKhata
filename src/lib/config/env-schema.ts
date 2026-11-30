/**
 * Environment parsing for BoloKhata.
 *
 * This module is pure (no `process.env` access, no `server-only`) so it can be
 * unit-tested. Server code should use `getServerConfig()` from
 * `./server-config`; browser code should use `./public-config`.
 *
 * Design rule: a missing optional integration must never crash the app. It
 * only disables that capability, so the app always stays demonstrable
 * (demo mode + rule-based NLU + browser speech need no keys at all).
 */
import { z } from "zod";
import { normalizeSupabaseUrl } from "./supabase-url";

export const LLM_PROVIDERS = ["none", "anthropic", "openai-compatible"] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export const STT_PROVIDERS = ["browser", "sarvam"] as const;
export type SttProvider = (typeof STT_PROVIDERS)[number];

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const optionalString = z.preprocess(emptyToUndefined, z.string().trim().optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());

const booleanFlag = (defaultValue: boolean) =>
  z.preprocess((v) => {
    const s = emptyToUndefined(v);
    if (s === undefined) return defaultValue;
    if (typeof s === "string") return ["1", "true", "yes", "on"].includes(s.toLowerCase());
    return s;
  }, z.boolean());

const positiveInt = (defaultValue: number, max: number) =>
  z.preprocess(
    (v) => (emptyToUndefined(v) === undefined ? defaultValue : Number(v)),
    z.number().int().positive().max(max),
  );

/** Raw shape of the variables we read. Unknown variables are ignored. */
export const rawEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  NEXT_PUBLIC_DEMO_MODE_ENABLED: booleanFlag(true),

  LLM_PROVIDER: z.preprocess(
    (v) => (emptyToUndefined(v) === undefined ? "none" : String(v).toLowerCase()),
    z.enum(LLM_PROVIDERS),
  ),
  LLM_API_KEY: optionalString,
  LLM_MODEL: optionalString,
  LLM_BASE_URL: optionalUrl,
  LLM_TIMEOUT_MS: positiveInt(8000, 60000),

  STT_PROVIDER: z.preprocess(
    (v) => (emptyToUndefined(v) === undefined ? "browser" : String(v).toLowerCase()),
    z.enum(STT_PROVIDERS),
  ),
  SARVAM_API_KEY: optionalString,

  NLU_DAILY_LIMIT_PER_USER: positiveInt(300, 100000),
});

export type RawEnv = z.infer<typeof rawEnvSchema>;

export interface AppConfig {
  siteUrl: string;
  supabase: {
    /** Browser + server auth/data access is possible. */
    enabled: boolean;
    url?: string;
    publishableKey?: string;
    /** Server-only privileged access (needed to create pending actions). */
    adminEnabled: boolean;
    secretKey?: string;
  };
  demo: { enabled: boolean };
  llm: {
    enabled: boolean;
    provider: LlmProvider;
    model?: string;
    apiKey?: string;
    baseUrl?: string;
    timeoutMs: number;
  };
  stt: {
    /** Server-side STT provider. "browser" means no server STT is used. */
    provider: SttProvider;
    serverEnabled: boolean;
    sarvamApiKey?: string;
  };
  limits: { nluDailyPerUser: number };
  /** Human-readable configuration problems. Never contains secret values. */
  warnings: string[];
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/**
 * Parse an env-like record into an AppConfig.
 * Throws ConfigError only for values that are present but malformed
 * (e.g. an invalid URL). Missing integrations become disabled capabilities.
 */
export function parseConfig(source: Record<string, string | undefined>): AppConfig {
  const parsed = rawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new ConfigError(`Invalid environment variables: ${fields}. See .env.example.`);
  }
  const env = parsed.data;
  const warnings: string[] = [];

  const supabaseUrl = normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  if (supabaseUrl.url && /^https?:\/\/(www\.)?supabase\.com$/.test(supabaseUrl.url)) {
    warnings.push(
      "NEXT_PUBLIC_SUPABASE_URL looks like the Supabase dashboard address. Use the Project URL instead (https://<project-ref>.supabase.co).",
    );
  }
  if (supabaseUrl.hadExtraPath) {
    warnings.push(
      `NEXT_PUBLIC_SUPABASE_URL should be just ${supabaseUrl.url} (no path such as /rest/v1). The extra part is being ignored; please fix .env.local.`,
    );
  }
  const supabaseEnabled = Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  if (
    !supabaseEnabled &&
    (env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  ) {
    warnings.push(
      "Supabase is partly configured: both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are required.",
    );
  }
  const adminEnabled = supabaseEnabled && Boolean(env.SUPABASE_SECRET_KEY);
  if (supabaseEnabled && !adminEnabled) {
    warnings.push(
      "SUPABASE_SECRET_KEY is not set: signed-in users can browse data but cannot record new entries.",
    );
  }

  let llmEnabled = env.LLM_PROVIDER !== "none";
  if (llmEnabled && !env.LLM_API_KEY) {
    warnings.push(
      `LLM_PROVIDER=${env.LLM_PROVIDER} but LLM_API_KEY is missing; using rule-based NLU.`,
    );
    llmEnabled = false;
  }
  if (llmEnabled && !env.LLM_MODEL) {
    warnings.push(
      `LLM_PROVIDER=${env.LLM_PROVIDER} but LLM_MODEL is missing; using rule-based NLU.`,
    );
    llmEnabled = false;
  }
  if (llmEnabled && env.LLM_PROVIDER === "openai-compatible" && !env.LLM_BASE_URL) {
    warnings.push("LLM_PROVIDER=openai-compatible requires LLM_BASE_URL; using rule-based NLU.");
    llmEnabled = false;
  }

  let sttServerEnabled = env.STT_PROVIDER === "sarvam";
  if (sttServerEnabled && !env.SARVAM_API_KEY) {
    warnings.push("STT_PROVIDER=sarvam but SARVAM_API_KEY is missing; using browser speech only.");
    sttServerEnabled = false;
  }

  const demoEnabled = env.NEXT_PUBLIC_DEMO_MODE_ENABLED;
  if (!supabaseEnabled && !demoEnabled) {
    warnings.push(
      "Neither Supabase nor demo mode is enabled; the app has no usable data store. Demo mode has been re-enabled.",
    );
  }

  return {
    siteUrl: env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    supabase: {
      enabled: supabaseEnabled,
      url: supabaseEnabled ? supabaseUrl.url : undefined,
      publishableKey: supabaseEnabled ? env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY : undefined,
      adminEnabled,
      secretKey: adminEnabled ? env.SUPABASE_SECRET_KEY : undefined,
    },
    demo: { enabled: demoEnabled || !supabaseEnabled },
    llm: {
      enabled: llmEnabled,
      provider: llmEnabled ? env.LLM_PROVIDER : "none",
      model: llmEnabled ? env.LLM_MODEL : undefined,
      apiKey: llmEnabled ? env.LLM_API_KEY : undefined,
      baseUrl: llmEnabled ? env.LLM_BASE_URL : undefined,
      timeoutMs: env.LLM_TIMEOUT_MS,
    },
    stt: {
      provider: sttServerEnabled ? env.STT_PROVIDER : "browser",
      serverEnabled: sttServerEnabled,
      sarvamApiKey: sttServerEnabled ? env.SARVAM_API_KEY : undefined,
    },
    limits: { nluDailyPerUser: env.NLU_DAILY_LIMIT_PER_USER },
    warnings,
  };
}

/** Capability summary that is safe to send to the browser (no secrets). */
export interface PublicCapabilities {
  supabase: boolean;
  recording: boolean;
  demo: boolean;
  nlu: "llm" | "rules";
  llmProvider: LlmProvider;
  serverStt: boolean;
  warnings: string[];
}

export function toPublicCapabilities(config: AppConfig): PublicCapabilities {
  return {
    supabase: config.supabase.enabled,
    recording: config.supabase.adminEnabled,
    demo: config.demo.enabled,
    nlu: config.llm.enabled ? "llm" : "rules",
    llmProvider: config.llm.provider,
    serverStt: config.stt.serverEnabled,
    warnings: config.warnings,
  };
}
