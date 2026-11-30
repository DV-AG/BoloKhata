/**
 * The structured result of understanding one utterance. Produced by the
 * rule-based parser or (optionally) an LLM; ALWAYS validated with this schema
 * and never trusted to write data by itself.
 */
import { z } from "zod";
import { EXPENSE_CATEGORIES, PAYMENT_MODES } from "@/lib/domain/types";

export const NLU_INTENTS = [
  "record_gave",
  "record_got",
  "record_expense",
  /** Money moved, but it is unclear whether it was given or received. */
  "record_unclear",
  "set_due_date",
  "reverse_last",
  "confirm",
  "deny",
  "query",
  "help",
  /** The user borrowed money (supplier payable): out of MVP scope. */
  "payable",
  "unknown",
] as const;
export type NluIntent = (typeof NLU_INTENTS)[number];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const interpretationSchema = z.object({
  intent: z.enum(NLU_INTENTS),
  amount: z
    .object({ paise: z.number().int().positive().max(1_000_000_000), text: z.string().max(80) })
    .nullable(),
  /** Several amounts were said and none clearly wins. */
  amountAmbiguous: z.boolean(),
  /** Customer as spoken (may be Devanagari). */
  partyMention: z.string().max(80).nullable(),
  entryDate: z.object({ date: isoDate, text: z.string().max(80) }).nullable(),
  dueDate: z.object({ date: isoDate, text: z.string().max(80) }).nullable(),
  dateAmbiguous: z.object({ text: z.string().max(40), past: isoDate, future: isoDate }).nullable(),
  category: z.enum(EXPENSE_CATEGORIES).nullable(),
  paymentMode: z.enum(PAYMENT_MODES).nullable(),
  /** The user is correcting something ("500 nahi 600"). */
  correction: z.boolean(),
  source: z.enum(["rules", "llm"]),
});

export type Interpretation = z.infer<typeof interpretationSchema>;

export function emptyInterpretation(intent: NluIntent = "unknown"): Interpretation {
  return {
    intent,
    amount: null,
    amountAmbiguous: false,
    partyMention: null,
    entryDate: null,
    dueDate: null,
    dateAmbiguous: null,
    category: null,
    paymentMode: null,
    correction: false,
    source: "rules",
  };
}
