"use client";

import { useId, useState } from "react";
import type { Party } from "@/lib/domain/types";
import { errorMessageKey } from "@/lib/client/client-error";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useLedger } from "./ledger-provider";

/** Add or edit a customer. Customer details are not money, so no confirmation step. */
export function PartyFormSheet({
  party,
  onClose,
  onSaved,
}: {
  party?: Party;
  onClose: () => void;
  onSaved?: (p: Party) => void;
}) {
  const { client, invalidate } = useLedger();
  const { t } = useI18n();
  const toast = useToast();
  const [name, setName] = useState(party?.name ?? "");
  const [phone, setPhone] = useState(party?.phone ?? "");
  const [notes, setNotes] = useState(party?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = { name: useId(), phone: useId(), notes: useId() };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      const input = { name, phone: phone || null, notes: notes || null };
      const saved = party
        ? await client.updateParty(party.id, input)
        : await client.createParty(input);
      invalidate();
      toast({ message: t("confirm.saved") });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(t(errorMessageKey(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={party ? t("cust.edit") : t("cust.add")}
      closeLabel={t("hist.close")}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label htmlFor={ids.name} className="flex flex-col gap-2">
          <span className="font-semibold">{t("cust.name")}</span>
          <input
            id={ids.name}
            value={name}
            required
            maxLength={80}
            autoFocus
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
          />
        </label>
        <label htmlFor={ids.phone} className="flex flex-col gap-2">
          <span className="font-semibold">{t("cust.phone")}</span>
          <input
            id={ids.phone}
            value={phone}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            onChange={(e) => setPhone(e.target.value)}
            className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
          />
        </label>
        <label htmlFor={ids.notes} className="flex flex-col gap-2">
          <span className="font-semibold">{t("cust.notes")}</span>
          <input
            id={ids.notes}
            value={notes}
            maxLength={280}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy || !name.trim()}>
          {t("cust.save")}
        </Button>
      </form>
    </Sheet>
  );
}
