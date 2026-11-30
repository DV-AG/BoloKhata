import { afterEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create };
  },
}));

import { parseConfig } from "@/lib/config/env-schema";
import { extractWithLlm, LlmError } from "@/lib/nlu/llm/providers";
import { toInterpretation, type LlmOutput } from "@/lib/nlu/llm/schema";
import { interpretRules } from "@/lib/nlu/rules";

const TODAY = "2026-11-30";
const out = (o: Partial<LlmOutput>): LlmOutput => ({
  intent: "record_gave",
  amount_text: null,
  party_mention: null,
  entry_date: null,
  due_date: null,
  date_ambiguous: false,
  category: null,
  payment_mode: null,
  ...o,
});
const map = (text: string, o: Partial<LlmOutput>) =>
  toInterpretation(out(o), text, TODAY, interpretRules(text, TODAY));

describe("LLM output cross-checks", () => {
  const text = "Ramesh ko dhai hazaar udhaar diye";
  it("re-parses the amount from the quoted words", () => {
    const r = map(text, { amount_text: "dhai hazaar", party_mention: "Ramesh" });
    expect(r).toMatchObject({ amount: { paise: 250000 }, partyMention: "Ramesh", source: "llm" });
  });
  it("rejects amounts and names that are not in the transcript", () => {
    const r = map(text, { amount_text: "teen hazaar", party_mention: "Suresh" });
    expect(r.amount).toBeNull();
    expect(r.amountAmbiguous).toBe(true);
    expect(r.partyMention).toBeNull();
  });
  it("asks when the LLM and the deterministic parser disagree", () => {
    const r = map("Ramesh ko 500 diye aur 300 baaki", { amount_text: "300" });
    // rules see two amounts (ambiguous) -> no rules amount -> LLM's quoted 300 is used
    expect(r.amount?.paise).toBe(30000);
    const r2 = map("Ramesh ko ₹500 diye", { amount_text: "Ramesh ko ₹500" });
    expect(r2.amount?.paise).toBe(50000);
  });
  it("drops impossible dates", () => {
    const r = map(text, { entry_date: "2027-01-01", due_date: "2025-01-01" });
    expect(r.entryDate).toBeNull();
    expect(r.dueDate).toBeNull();
  });
});

const llm = (provider: string) =>
  parseConfig({
    LLM_PROVIDER: provider,
    LLM_API_KEY: "k",
    LLM_MODEL: "test-model",
    LLM_BASE_URL: "https://llm.example.com/v1",
  }).llm;

describe("providers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    create.mockReset();
  });

  it("anthropic: sends a JSON schema and parses the text block", async () => {
    create.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(out({ amount_text: "500" })) }],
    });
    const r = await extractWithLlm(llm("anthropic"), "Ramesh ko 500 diye", ["Ramesh Kumar"], TODAY);
    expect(r.amount_text).toBe("500");
    const args = create.mock.calls[0]![0];
    expect(args.model).toBe("test-model");
    expect(args.output_config.format.type).toBe("json_schema");
    expect(args.messages[0].content).toContain("Ramesh Kumar");
  });

  it("anthropic: refusals and bad JSON throw (caller falls back to rules)", async () => {
    create.mockResolvedValue({ stop_reason: "refusal", content: [] });
    await expect(extractWithLlm(llm("anthropic"), "x", [], TODAY)).rejects.toBeInstanceOf(LlmError);
    create.mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "{oops" }],
    });
    await expect(extractWithLlm(llm("anthropic"), "x", [], TODAY)).rejects.toBeInstanceOf(LlmError);
  });

  it("openai-compatible: posts to /chat/completions and validates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(out({ intent: "record_got" })) } }],
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await extractWithLlm(llm("openai-compatible"), "x", [], TODAY);
    expect(r.intent).toBe("record_got");
    expect(fetchMock.mock.calls[0]![0]).toBe("https://llm.example.com/v1/chat/completions");
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: '{"intent":"delete_all"}' } }] }),
      ),
    );
    await expect(extractWithLlm(llm("openai-compatible"), "x", [], TODAY)).rejects.toBeInstanceOf(
      LlmError,
    );
  });
});
