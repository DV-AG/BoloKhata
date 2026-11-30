import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig, toPublicCapabilities } from "@/lib/config/env-schema";

const SUPABASE = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

describe("parseConfig", () => {
  it("works with an empty environment (demo + rules + browser speech)", () => {
    const c = parseConfig({});
    expect(c.supabase.enabled).toBe(false);
    expect(c.demo.enabled).toBe(true);
    expect(c.llm.enabled).toBe(false);
    expect(c.llm.provider).toBe("none");
    expect(c.stt.provider).toBe("browser");
    expect(c.siteUrl).toBe("http://localhost:3000");
    expect(c.limits.nluDailyPerUser).toBe(300);
  });

  it("treats empty strings as unset", () => {
    const c = parseConfig({ NEXT_PUBLIC_SUPABASE_URL: "", LLM_PROVIDER: "", LLM_TIMEOUT_MS: "" });
    expect(c.supabase.enabled).toBe(false);
    expect(c.llm.timeoutMs).toBe(8000);
  });

  it("enables Supabase only when URL and key are both present", () => {
    expect(parseConfig(SUPABASE).supabase.enabled).toBe(true);
    const partial = parseConfig({ NEXT_PUBLIC_SUPABASE_URL: SUPABASE.NEXT_PUBLIC_SUPABASE_URL });
    expect(partial.supabase.enabled).toBe(false);
    expect(partial.warnings.join(" ")).toMatch(/partly configured/);
  });

  it("requires the secret key for recording entries", () => {
    const noSecret = parseConfig(SUPABASE);
    expect(noSecret.supabase.adminEnabled).toBe(false);
    expect(noSecret.warnings.join(" ")).toMatch(/SUPABASE_SECRET_KEY/);
    const withSecret = parseConfig({ ...SUPABASE, SUPABASE_SECRET_KEY: "sb_secret_x" });
    expect(withSecret.supabase.adminEnabled).toBe(true);
  });

  it("can disable demo mode when Supabase is configured", () => {
    const c = parseConfig({ ...SUPABASE, NEXT_PUBLIC_DEMO_MODE_ENABLED: "false" });
    expect(c.demo.enabled).toBe(false);
  });

  it("forces demo mode on when there is no other data store", () => {
    const c = parseConfig({ NEXT_PUBLIC_DEMO_MODE_ENABLED: "false" });
    expect(c.demo.enabled).toBe(true);
    expect(c.warnings.join(" ")).toMatch(/demo mode has been re-enabled/i);
  });

  it("falls back to rules when the LLM is misconfigured", () => {
    expect(parseConfig({ LLM_PROVIDER: "anthropic" }).llm.enabled).toBe(false);
    expect(parseConfig({ LLM_PROVIDER: "anthropic", LLM_API_KEY: "k" }).llm.enabled).toBe(false);
    expect(
      parseConfig({ LLM_PROVIDER: "openai-compatible", LLM_API_KEY: "k", LLM_MODEL: "m" }).llm
        .enabled,
    ).toBe(false);
  });

  it("enables a fully configured LLM", () => {
    const c = parseConfig({
      LLM_PROVIDER: "openai-compatible",
      LLM_API_KEY: "k",
      LLM_MODEL: "some-model",
      LLM_BASE_URL: "https://llm.example.com/v1",
    });
    expect(c.llm).toMatchObject({
      enabled: true,
      provider: "openai-compatible",
      model: "some-model",
    });
  });

  it("only enables Sarvam STT with a key", () => {
    expect(parseConfig({ STT_PROVIDER: "sarvam" }).stt.serverEnabled).toBe(false);
    expect(parseConfig({ STT_PROVIDER: "sarvam", SARVAM_API_KEY: "k" }).stt).toMatchObject({
      serverEnabled: true,
      provider: "sarvam",
    });
  });

  it("throws on malformed values", () => {
    expect(() => parseConfig({ NEXT_PUBLIC_SUPABASE_URL: "not a url" })).toThrow(ConfigError);
    expect(() => parseConfig({ LLM_PROVIDER: "mystery" })).toThrow(ConfigError);
    expect(() => parseConfig({ LLM_TIMEOUT_MS: "-5" })).toThrow(ConfigError);
  });
});

describe("toPublicCapabilities", () => {
  it("never exposes secrets", () => {
    const c = parseConfig({
      ...SUPABASE,
      SUPABASE_SECRET_KEY: "sb_secret_TOPSECRET",
      LLM_PROVIDER: "anthropic",
      LLM_API_KEY: "sk-TOPSECRET",
      LLM_MODEL: "m",
      STT_PROVIDER: "sarvam",
      SARVAM_API_KEY: "sarvam-TOPSECRET",
    });
    const pub = toPublicCapabilities(c);
    expect(JSON.stringify(pub)).not.toMatch(/TOPSECRET/);
    expect(pub).toMatchObject({ supabase: true, recording: true, nlu: "llm", serverStt: true });
  });
});

describe("Supabase URL normalisation", () => {
  it.each([
    ["https://abcd.supabase.co", "https://abcd.supabase.co", false],
    ["https://abcd.supabase.co/", "https://abcd.supabase.co", false],
    ["https://abcd.supabase.co/rest/v1/", "https://abcd.supabase.co", true],
    ["https://abcd.supabase.co/auth/v1", "https://abcd.supabase.co", true],
  ])("%s -> %s (extra path: %s)", async (raw, url, extra) => {
    const { normalizeSupabaseUrl } = await import("@/lib/config/supabase-url");
    expect(normalizeSupabaseUrl(raw)).toEqual({ url, hadExtraPath: extra });
  });

  it("uses the origin and warns when a path was pasted", () => {
    const c = parseConfig({
      ...SUPABASE,
      NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co/rest/v1/",
    });
    expect(c.supabase.url).toBe("https://abc.supabase.co");
    expect(c.warnings.join(" ")).toMatch(/no path such as \/rest\/v1/);
  });
});

it("warns when the dashboard URL is pasted instead of the project URL", () => {
  const c = parseConfig({
    ...SUPABASE,
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.com/dashboard/project/abcd",
  });
  expect(c.warnings.join(" ")).toMatch(/dashboard address/);
});
