import { describe, expect, it } from "vitest";
import { interpretRules } from "@/lib/nlu/rules";
import { generatedCases, HAND_WRITTEN, TODAY, type Expect } from "../nlu/golden-cases";

const ALL = [...HAND_WRITTEN, ...generatedCases()];

function check(text: string, e: Expect): string[] {
  const r = interpretRules(text, TODAY);
  const problems: string[] = [];
  if (r.intent !== e.intent) problems.push(`intent ${r.intent} != ${e.intent}`);
  if (e.amount !== undefined) {
    const got = r.amount ? r.amount.paise / 100 : null;
    if (got !== e.amount) problems.push(`amount ${got} != ${e.amount}`);
  }
  if (e.party !== undefined) {
    const got = r.partyMention?.toLowerCase() ?? null;
    if (got !== (e.party?.toLowerCase() ?? null)) problems.push(`party ${got} != ${e.party}`);
  }
  if (e.entry !== undefined && r.entryDate?.date !== e.entry)
    problems.push(`entry ${r.entryDate?.date} != ${e.entry}`);
  if (e.due !== undefined && r.dueDate?.date !== e.due)
    problems.push(`due ${r.dueDate?.date} != ${e.due}`);
  if (e.cat !== undefined && r.category !== e.cat) problems.push(`cat ${r.category} != ${e.cat}`);
  if (e.mode !== undefined && r.paymentMode !== e.mode)
    problems.push(`mode ${r.paymentMode} != ${e.mode}`);
  if (e.kal && !r.dateAmbiguous) problems.push("expected ambiguous kal");
  if (e.correction !== undefined && r.correction !== e.correction) problems.push("correction flag");
  if (e.amountAmbiguous !== undefined && r.amountAmbiguous !== e.amountAmbiguous)
    problems.push("amountAmbiguous flag");
  return problems;
}

describe("NLU golden set (rule-based)", () => {
  it(`has at least 150 cases (has ${ALL.length})`, () => {
    expect(ALL.length).toBeGreaterThanOrEqual(150);
  });

  it.each(ALL)("%s", (text, e) => {
    expect(check(text, e)).toEqual([]);
  });

  it("meets the accuracy targets", () => {
    const withAmount = ALL.filter(([, e]) => typeof e.amount === "number");
    const amountOk = withAmount.filter(
      ([t, e]) => interpretRules(t, TODAY).amount?.paise === Math.round(e.amount! * 100),
    );
    const directional = ALL.filter(
      ([, e]) => e.intent === "record_gave" || e.intent === "record_got",
    );
    const directionOk = directional.filter(
      ([t, e]) => interpretRules(t, TODAY).intent === e.intent,
    );
    // A wrong amount must never be returned silently: either correct, or no amount.
    const silentWrong = withAmount.filter(([t, e]) => {
      const a = interpretRules(t, TODAY).amount;
      return a !== null && a.paise !== Math.round(e.amount! * 100);
    });
    expect(amountOk.length / withAmount.length).toBeGreaterThanOrEqual(0.99);
    expect(directionOk.length / directional.length).toBeGreaterThanOrEqual(0.97);
    expect(silentWrong).toEqual([]);
  });
});
