import { formatINR, type Paise } from "@/lib/domain/money";
import type { Translate } from "@/lib/i18n/messages";
import { ArrowDownLeftIcon, ArrowUpRightIcon, CheckIcon } from "./icons";

export function Amount({ paise, className = "" }: { paise: Paise; className?: string }) {
  return <span className={`tabular whitespace-nowrap ${className}`}>{formatINR(paise)}</span>;
}

/**
 * Balance with text + icon + colour (never colour alone).
 * Positive = customer owes the user; negative = advance.
 */
export function BalanceBadge({
  paise,
  t,
  size = "md",
}: {
  paise: Paise;
  t: Translate;
  size?: "md" | "lg";
}) {
  const big = size === "lg";
  if (paise > 0) {
    return (
      <span className="inline-flex flex-col items-end">
        <span className={`tabular font-semibold text-owed ${big ? "text-3xl" : "text-lg"}`}>
          {formatINR(paise)}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-owed">
          <ArrowUpRightIcon size={12} /> {t("bal.owes")}
        </span>
      </span>
    );
  }
  if (paise < 0) {
    return (
      <span className="inline-flex flex-col items-end">
        <span className={`tabular font-semibold text-received ${big ? "text-3xl" : "text-lg"}`}>
          {formatINR(-paise as Paise)}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-received">
          <ArrowDownLeftIcon size={12} /> {t("bal.advance")}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-sm font-medium text-ink-muted">
      <CheckIcon size={14} /> {t("bal.settled")}
    </span>
  );
}
