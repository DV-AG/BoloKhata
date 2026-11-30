"use client";

import { useId, useMemo, useState } from "react";
import type { PartyBalance } from "@/lib/domain/types";
import { normalizePartyName } from "@/lib/domain/validation";
import type { Translate } from "@/lib/i18n/messages";
import { Amount } from "@/components/ui/money";
import { PlusIcon, SearchIcon } from "@/components/ui/icons";

export type PartyChoice = { partyId: string; name: string } | { newName: string } | null;

/** Search existing customers or name a new one (created atomically on commit). */
export function CustomerPicker({
  parties,
  value,
  onChange,
  allowNew,
  t,
  invalid,
}: {
  parties: PartyBalance[];
  value: PartyChoice;
  onChange: (v: PartyChoice) => void;
  allowNew: boolean;
  t: Translate;
  invalid?: boolean;
}) {
  const [query, setQuery] = useState("");
  const inputId = useId();
  const q = normalizePartyName(query);
  const matches = useMemo(
    () =>
      parties
        .filter((p) => !q || normalizePartyName(p.name).includes(q) || (p.phone ?? "").includes(q))
        .slice(0, 6),
    [parties, q],
  );
  const exact = parties.some((p) => normalizePartyName(p.name) === q);

  if (value) {
    const name = "partyId" in value ? value.name : value.newName;
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3">
        <span className="font-semibold">
          {name}
          {"newName" in value && (
            <span className="ml-2 rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-brand">
              {t("cust.add")}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="min-h-11 text-sm font-semibold text-brand underline"
        >
          {t("form.change")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className="sr-only">
        {t("form.customerPick")}
      </label>
      <div
        className={`flex items-center gap-2 rounded-2xl bg-paper px-3 ring-1 ${invalid ? "ring-owed" : "ring-line"} focus-within:ring-2 focus-within:ring-brand`}
      >
        <SearchIcon size={18} className="text-ink-muted" />
        <input
          id={inputId}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("cust.search")}
          autoComplete="off"
          className="min-h-12 w-full bg-transparent outline-none placeholder:text-ink-muted"
          aria-invalid={invalid || undefined}
        />
      </div>
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl ring-1 ring-line">
        {matches.map((p) => (
          <li key={p.partyId}>
            <button
              type="button"
              onClick={() => onChange({ partyId: p.partyId, name: p.name })}
              className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left hover:bg-paper"
            >
              <span className="font-medium">{p.name}</span>
              {p.balancePaise > 0 && (
                <Amount paise={p.balancePaise} className="text-sm text-owed" />
              )}
            </button>
          </li>
        ))}
        {allowNew && query.trim() && !exact && (
          <li>
            <button
              type="button"
              onClick={() => onChange({ newName: query.trim().replace(/\s+/g, " ") })}
              className="flex min-h-12 w-full items-center gap-2 px-4 text-left font-semibold text-brand hover:bg-paper"
            >
              <PlusIcon size={18} /> {t("form.customerNew", { name: query.trim() })}
            </button>
          </li>
        )}
        {matches.length === 0 && !(allowNew && query.trim()) && (
          <li className="px-4 py-3 text-ink-muted">{t("cust.emptyTitle")}</li>
        )}
      </ul>
    </div>
  );
}
