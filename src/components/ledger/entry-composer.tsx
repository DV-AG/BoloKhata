"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactNode,
} from "react";
import { addDays, todayIst } from "@/lib/domain/dates";
import { formatINR, isValidEntryAmount, parseRupeeString, toPaise } from "@/lib/domain/money";
import {
  DUE_DATE_MAX_FUTURE_DAYS,
  ENTRY_DATE_MAX_PAST_DAYS,
  EXPENSE_CATEGORIES,
  NOTE_MAX_LENGTH,
  PAYMENT_MODES,
  type ActionInput,
  type EntryView,
  type ExpenseCategory,
  type PartyBalance,
  type PaymentMode,
} from "@/lib/domain/types";
import { describeAction, categoryKey, modeKey } from "@/lib/i18n/describe";
import type { ProposedAction } from "@/lib/ledger/contracts";
import { errorMessageKey } from "@/lib/client/client-error";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { ArrowDownLeftIcon, ArrowUpRightIcon, ReceiptIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { ConfirmationCard } from "./confirmation-card";
import { CustomerPicker, type PartyChoice } from "./customer-picker";
import { useLedger } from "./ledger-provider";

type FormKind = "gave" | "got" | "expense";

export type ComposerRequest =
  | { type: "new"; kind?: FormKind; partyId?: string; partyName?: string }
  | { type: "correct"; entry: EntryView }
  | { type: "reverse"; entryId: string };

const ComposerContext = createContext<(req: ComposerRequest) => void>(() => {});
export const useComposer = () => useContext(ComposerContext);

interface FormState {
  kind: FormKind;
  amount: string;
  party: PartyChoice;
  entryDate: string;
  dueDate: string;
  note: string;
  paymentMode: PaymentMode | null;
  category: ExpenseCategory | null;
}

function initialForm(req: ComposerRequest, today: string): FormState {
  if (req.type === "correct") {
    const e = req.entry;
    return {
      kind: e.kind === "reversal" ? "gave" : e.kind,
      amount: formatINR(e.amountPaise, { symbol: false }).replace(/,/g, ""),
      party: e.partyId ? { partyId: e.partyId, name: e.partyName ?? "" } : null,
      entryDate: e.entryDate,
      dueDate: "",
      note: e.note ?? "",
      paymentMode: e.paymentMode,
      category: e.category,
    };
  }
  return {
    kind: req.type === "new" ? (req.kind ?? "gave") : "gave",
    amount: "",
    party:
      req.type === "new" && req.partyId
        ? { partyId: req.partyId, name: req.partyName ?? "" }
        : null,
    entryDate: today,
    dueDate: "",
    note: "",
    paymentMode: null,
    category: null,
  };
}

const KIND_META: Record<FormKind, { icon: ReactNode; active: string }> = {
  gave: { icon: <ArrowUpRightIcon size={18} />, active: "bg-owed text-surface" },
  got: { icon: <ArrowDownLeftIcon size={18} />, active: "bg-received text-surface" },
  expense: { icon: <ReceiptIcon size={18} />, active: "bg-ink text-paper" },
};

export function ComposerProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<ComposerRequest | null>(null);
  const [key, setKey] = useState(0);
  const open = useCallback((r: ComposerRequest) => {
    setReq(r);
    setKey((k) => k + 1);
  }, []);
  return (
    <ComposerContext.Provider value={open}>
      {children}
      {req && <Composer key={key} request={req} onClose={() => setReq(null)} reopen={open} />}
    </ComposerContext.Provider>
  );
}

function Composer({
  request,
  onClose,
  reopen,
}: {
  request: ComposerRequest;
  onClose: () => void;
  reopen: (r: ComposerRequest) => void;
}) {
  const { client, invalidate } = useLedger();
  const { t, lang } = useI18n();
  const toast = useToast();
  const today = todayIst();
  const [form, setForm] = useState<FormState>(() => initialForm(request, today));
  const [parties, setParties] = useState<PartyBalance[]>([]);
  const [proposal, setProposal] = useState<ProposedAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const ids = { amount: useId(), date: useId(), due: useId(), note: useId() };

  const isCorrect = request.type === "correct";
  const isReverse = request.type === "reverse";

  useEffect(() => {
    if (!client || isReverse) return;
    client.listBalances().then(setParties, () => setParties([]));
  }, [client, isReverse]);

  const propose = useCallback(
    async (input: ActionInput) => {
      if (!client) return;
      setBusy(true);
      setError(null);
      try {
        setProposal(await client.proposeAction(input));
      } catch (e) {
        setError(t(errorMessageKey(e)));
      } finally {
        setBusy(false);
      }
    },
    [client, t],
  );

  // A reversal needs no form: go straight to the read-back.
  useEffect(() => {
    if (request.type !== "reverse" || !client) return;
    let cancelled = false;
    client
      .proposeAction({
        intent: "reverse_entry",
        payload: { entry_id: request.entryId },
        source: "manual",
      })
      .then(
        (p) => !cancelled && setProposal(p),
        (e: unknown) => !cancelled && setError(t(errorMessageKey(e))),
      );
    return () => {
      cancelled = true;
    };
  }, [request, client, t]);

  const amountPaise = parseRupeeString(form.amount);
  const amountOk = amountPaise !== null && isValidEntryAmount(amountPaise);
  const partyOk = form.kind === "expense" || form.party !== null;
  const categoryOk = form.kind !== "expense" || form.category !== null;

  function buildInput(): ActionInput | null {
    if (!amountOk || !partyOk || !categoryOk || amountPaise === null) return null;
    const body: Record<string, unknown> = {
      amount_paise: amountPaise,
      entry_date: form.entryDate,
    };
    if (form.note.trim()) body.note = form.note.trim();
    if (form.kind !== "expense" && form.paymentMode) body.payment_mode = form.paymentMode;
    if (form.kind === "expense") {
      body.category = form.category;
      if (form.paymentMode) body.payment_mode = form.paymentMode;
    }
    if (request.type === "correct") {
      if (form.party && "partyId" in form.party) body.party_id = form.party.partyId;
      return {
        intent: "correct_entry",
        payload: { entry_id: request.entry.id, replacement: { kind: form.kind, ...body } },
        source: "manual",
      };
    }
    if (form.kind !== "expense" && form.party) {
      if ("partyId" in form.party) body.party_id = form.party.partyId;
      else body.new_party_name = form.party.newName;
    }
    if (form.kind === "gave" && form.dueDate) body.due_date = form.dueDate;
    const intent =
      form.kind === "gave" ? "record_gave" : form.kind === "got" ? "record_got" : "record_expense";
    return { intent, payload: body, source: "manual" };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    const input = buildInput();
    if (input) await propose(input);
  }

  async function onConfirm() {
    if (!client || !proposal) return;
    setBusy(true);
    setError(null);
    try {
      const result = await client.confirmAction(proposal.action.id);
      if (result.status === "expired") {
        setError(t("confirm.expired"));
        setProposal(null);
        return;
      }
      invalidate();
      onClose();
      const undoId = result.entry_id;
      toast({
        message: t("confirm.saved"),
        action:
          undoId && proposal.action.intent !== "correct_entry"
            ? {
                label: t("confirm.undo"),
                onClick: () => reopen({ type: "reverse", entryId: undoId }),
              }
            : undefined,
      });
    } catch (err) {
      setError(t(errorMessageKey(err)));
    } finally {
      setBusy(false);
    }
  }

  async function onReject() {
    if (client && proposal) {
      // Best effort: the draft also expires on its own.
      client.cancelAction(proposal.action.id).catch(() => undefined);
    }
    setProposal(null);
    setError(null);
    if (isReverse) {
      onClose();
      toast({ message: t("confirm.cancelled"), tone: "info" });
    }
  }

  const title = isCorrect
    ? t("form.titleCorrect")
    : isReverse
      ? t("hist.reverse")
      : t("form.titleNew");

  return (
    <Sheet open onClose={onClose} title={title} closeLabel={t("hist.close")}>
      {proposal ? (
        <ConfirmationCard
          description={describeAction(
            proposal.action.intent,
            proposal.action.payload,
            proposal.context,
            lang,
            t,
            proposal.today,
          )}
          t={t}
          busy={busy}
          error={error}
          onConfirm={onConfirm}
          onReject={onReject}
        />
      ) : isReverse ? (
        <div className="flex flex-col gap-3">
          {error ? (
            <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3">
              {error}
            </p>
          ) : (
            <p className="text-ink-muted">{t("common.loading")}</p>
          )}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
          {isCorrect && (
            <p className="rounded-2xl bg-paper px-4 py-3 text-sm">{t("form.correctHint")}</p>
          )}

          <div role="radiogroup" aria-label={t("form.titleNew")} className="grid grid-cols-3 gap-2">
            {(["gave", "got", "expense"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={form.kind === k}
                onClick={() => setForm((f) => ({ ...f, kind: k }))}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-sm font-semibold ring-1 ring-line transition-colors ${
                  form.kind === k ? KIND_META[k].active : "bg-surface text-ink hover:bg-paper"
                }`}
              >
                {KIND_META[k].icon}
                {t(`kind.${k}`)}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor={ids.amount} className="font-semibold">
              {t("form.amount")}
            </label>
            <div
              className={`flex items-center gap-2 rounded-2xl bg-paper px-4 ring-1 ${
                showErrors && !amountOk ? "ring-owed" : "ring-line"
              } focus-within:ring-2 focus-within:ring-brand`}
            >
              <span className="font-display text-3xl text-ink-muted">₹</span>
              <input
                id={ids.amount}
                inputMode="decimal"
                autoComplete="off"
                autoFocus={!isCorrect}
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="0"
                className="tabular min-h-16 w-full bg-transparent font-display text-4xl font-semibold outline-none"
                aria-invalid={(showErrors && !amountOk) || undefined}
                aria-describedby={showErrors && !amountOk ? `${ids.amount}-err` : undefined}
              />
            </div>
            {amountOk && amountPaise !== null && (
              <p className="text-sm text-ink-muted">{formatINR(toPaise(amountPaise))}</p>
            )}
            {showErrors && !amountOk && (
              <p id={`${ids.amount}-err`} className="text-sm font-medium text-owed">
                {t("form.amountInvalid")}
              </p>
            )}
          </div>

          {form.kind !== "expense" ? (
            <div className="flex flex-col gap-2">
              <span className="font-semibold">{t("form.customer")}</span>
              <CustomerPicker
                parties={parties}
                value={form.party}
                onChange={(party) => setForm((f) => ({ ...f, party }))}
                allowNew={!isCorrect}
                t={t}
                invalid={showErrors && !partyOk}
              />
              {showErrors && !partyOk && (
                <p className="text-sm font-medium text-owed">{t("form.customerRequired")}</p>
              )}
            </div>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{t("form.category")}</legend>
              <div className="flex flex-wrap gap-2">
                {EXPENSE_CATEGORIES.map((c) => (
                  <Chip
                    key={c}
                    selected={form.category === c}
                    onClick={() => setForm((f) => ({ ...f, category: c }))}
                  >
                    {t(categoryKey(c))}
                  </Chip>
                ))}
              </div>
              {showErrors && !categoryOk && (
                <p className="text-sm font-medium text-owed">{t("err.invalid_payload")}</p>
              )}
            </fieldset>
          )}

          {form.kind !== "gave" && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{t("form.paymentMode")}</legend>
              <div className="flex flex-wrap gap-2">
                {PAYMENT_MODES.map((m) => (
                  <Chip
                    key={m}
                    selected={form.paymentMode === m}
                    onClick={() =>
                      setForm((f) => ({ ...f, paymentMode: f.paymentMode === m ? null : m }))
                    }
                  >
                    {t(modeKey(m))}
                  </Chip>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid grid-cols-2 items-end gap-3">
            <label htmlFor={ids.date} className="flex flex-col gap-2">
              <span className="font-semibold">{t("form.date")}</span>
              <input
                id={ids.date}
                type="date"
                value={form.entryDate}
                min={addDays(today, -ENTRY_DATE_MAX_PAST_DAYS)}
                max={today}
                required
                onChange={(e) => setForm((f) => ({ ...f, entryDate: e.target.value || today }))}
                className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
              />
            </label>
            {form.kind === "gave" && !isCorrect && (
              <label htmlFor={ids.due} className="flex flex-col gap-2">
                <span className="font-semibold">{t("form.dueDate")}</span>
                <input
                  id={ids.due}
                  type="date"
                  value={form.dueDate}
                  min={today}
                  max={addDays(today, DUE_DATE_MAX_FUTURE_DAYS)}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
                />
              </label>
            )}
          </div>

          <label htmlFor={ids.note} className="flex flex-col gap-2">
            <span className="font-semibold">{t("form.note")}</span>
            <input
              id={ids.note}
              value={form.note}
              maxLength={NOTE_MAX_LENGTH}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
            />
          </label>

          {error && (
            <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3">
              {error}
            </p>
          )}

          <div className="grid grid-cols-[auto_1fr] gap-3">
            <Button variant="secondary" size="lg" onClick={onClose}>
              {t("form.cancel")}
            </Button>
            <Button type="submit" size="lg" disabled={busy || !client}>
              {t("form.review")}
            </Button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 rounded-full px-4 text-sm font-medium ring-1 transition-colors ${
        selected ? "bg-brand text-paper ring-brand" : "bg-surface text-ink ring-line hover:bg-paper"
      }`}
    >
      {children}
    </button>
  );
}
