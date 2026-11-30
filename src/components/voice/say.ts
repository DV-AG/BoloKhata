import { isIsoDate } from "@/lib/domain/dates";
import { formatDate } from "@/lib/i18n/describe";
import type { Language, Translate } from "@/lib/i18n/messages";
import type { Option, Say } from "@/lib/nlu/planner";

/** Render a planner message; ISO dates in a `date` variable are formatted. */
export function renderSay(say: Say, t: Translate, lang: Language, today: string): string {
  const vars = { ...(say.vars ?? {}) };
  if (typeof vars.date === "string" && isIsoDate(vars.date)) {
    vars.date = formatDate(vars.date, lang, t, today);
  }
  return t(say.key, vars).replace(/\s+$/, "");
}

export function renderOption(o: Option, t: Translate, lang: Language, today: string): string {
  return "text" in o.label ? o.label.text : renderSay(o.label, t, lang, today);
}
