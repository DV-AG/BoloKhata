"use client";

import type { ActionDescription } from "@/lib/i18n/describe";
import type { Translate } from "@/lib/i18n/messages";
import { Button } from "@/components/ui/button";
import { CheckIcon, ClockIcon, XIcon } from "@/components/ui/icons";

/**
 * Read-back of a pending action. Generated from the STORED draft, so what the
 * user confirms is exactly what will be saved. Reused by the voice flow.
 */
export function ConfirmationCard({
  description,
  t,
  busy,
  onConfirm,
  onReject,
  error,
  warnings = [],
}: {
  description: ActionDescription;
  t: Translate;
  busy: boolean;
  onConfirm: () => void;
  onReject: () => void;
  error?: string | null;
  warnings?: string[];
}) {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-3xl bg-marigold-soft px-5 py-5">
        <p className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
          {t("confirm.title")}
        </p>
        <p className="mt-2 font-display text-2xl font-semibold leading-snug" aria-live="polite">
          {description.sentence}
        </p>
        {description.rows.length > 0 && (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
            {description.rows.map((r) => (
              <div key={r.label + r.value} className="contents">
                <dt className="text-ink-muted">{r.label}</dt>
                <dd className="font-medium">{r.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {warnings.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="warnings">
          {warnings.map((w) => (
            <li
              key={w}
              className="flex items-start gap-2 rounded-2xl bg-owed-soft px-4 py-3 font-medium text-ink"
            >
              <span aria-hidden="true">⚠️</span> {w}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3 text-ink">
          {error}
        </p>
      )}

      <div className="grid grid-cols-[auto_1fr] gap-3">
        <Button variant="secondary" size="lg" onClick={onReject} disabled={busy}>
          <XIcon size={20} /> {t("confirm.no")}
        </Button>
        <Button variant="primary" size="lg" onClick={onConfirm} disabled={busy} autoFocus>
          <CheckIcon size={20} /> {busy ? t("confirm.saving") : t("confirm.yes")}
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-sm text-ink-muted">
        <ClockIcon size={14} /> {t("confirm.expiresNote")}
      </p>
    </div>
  );
}
