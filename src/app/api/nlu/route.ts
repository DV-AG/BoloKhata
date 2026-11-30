import { z } from "zod";
import { todayIst } from "@/lib/domain/dates";
import { getServerConfig } from "@/lib/config/server-config";
import { extractWithLlm } from "@/lib/nlu/llm/providers";
import { toInterpretation } from "@/lib/nlu/llm/schema";
import { interpretRules } from "@/lib/nlu/rules";
import { interpretationSchema } from "@/lib/nlu/types";
import { parseBody } from "@/lib/server/api-schemas";
import { ApiError, assertSameOrigin, handleError, json, readJson } from "@/lib/server/http";
import { listBalances } from "@/lib/server/ledger-repo";
import { takeDailyToken } from "@/lib/server/rate-limit";
import { requireSessionUser } from "@/lib/server/session";

const body = z.object({ text: z.string().trim().min(1).max(500) });

/**
 * Optional LLM understanding (real mode only). Returns a validated
 * Interpretation; on any LLM problem it returns the rule-based reading.
 * Transcripts are never logged or stored.
 */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireSessionUser();
    const { text } = parseBody(body, await readJson(request));
    const config = getServerConfig();
    const today = todayIst();
    const rules = interpretRules(text, today);

    if (!config.llm.enabled) return json({ interpretation: rules, fallback: "not_configured" });
    if (!takeDailyToken(user.userId, config.limits.nluDailyPerUser, today)) {
      throw new ApiError("rate_limited");
    }
    try {
      const names = (await listBalances(user.supabase)).map((b) => b.name);
      const out = await extractWithLlm(config.llm, text, names, today);
      const interpretation = interpretationSchema.parse(toInterpretation(out, text, today, rules));
      return json({ interpretation });
    } catch (e) {
      console.warn("LLM extraction failed; using rules", e instanceof Error ? e.name : "error");
      return json({ interpretation: rules, fallback: "llm_error" });
    }
  } catch (e) {
    return handleError(e);
  }
}
