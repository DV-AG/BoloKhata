"use client";

import { useId, useState } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { GoogleIcon, MailIcon } from "@/components/ui/icons";
import { authReason } from "@/lib/auth/auth-reason";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export function LoginForm({
  next,
  initialError,
  initialReason,
}: {
  next: string;
  initialError: boolean;
  initialReason: string | null;
}) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? t("auth.error") : null);
  // Supabase's own explanation, shown to help fix setup problems.
  const [reason, setReason] = useState<string | null>(initialReason);
  const fail = (message: string, detail?: unknown) => {
    setError(message);
    setReason(authReason(detail));
  };
  const ids = { email: useId(), code: useId() };
  const supabase = getSupabaseBrowserClient();
  const callback = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function google() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setReason(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback() },
    });
    if (error) {
      fail(t("auth.error"), error.message);
      setBusy(false);
    }
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setReason(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: callback() },
    });
    setBusy(false);
    if (error) fail(error.status === 429 ? t("err.rate_limited") : t("auth.error"), error.message);
    else setStage("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    setReason(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      fail(t("auth.error"), error.message);
      setBusy(false);
      return;
    }
    // Full navigation so the server sees the new session cookies.
    window.location.assign(next);
  }

  return (
    <div className="flex flex-col gap-5">
      <Button variant="secondary" size="lg" onClick={google} disabled={busy}>
        <GoogleIcon /> {t("auth.google")}
      </Button>

      <div className="flex items-center gap-3 text-sm text-ink-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" /> {t("auth.or")}{" "}
        <span className="h-px flex-1 bg-line" />
      </div>

      {stage === "email" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-3">
          <label htmlFor={ids.email} className="font-semibold">
            {t("auth.email")}
          </label>
          <input
            id={ids.email}
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-12 rounded-2xl bg-paper px-3 ring-1 ring-line"
          />
          <Button type="submit" size="lg" disabled={busy || !email.includes("@")}>
            <MailIcon size={20} /> {t("auth.sendCode")}
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-3">
          <p>{t("auth.codeSent", { email: email.trim() })}</p>
          <label htmlFor={ids.code} className="font-semibold">
            {t("auth.code")}
          </label>
          <input
            id={ids.code}
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6,10}"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="tabular min-h-14 rounded-2xl bg-paper px-3 text-center font-display text-3xl tracking-[0.4em] ring-1 ring-line"
            autoFocus
          />
          <Button type="submit" size="lg" disabled={busy || code.length < 6}>
            {t("auth.verify")}
          </Button>
          <p className="text-sm text-ink-muted">{t("auth.linkNote")}</p>
          <button
            type="button"
            onClick={() => {
              setStage("email");
              setCode("");
            }}
            className="min-h-11 self-start text-sm font-semibold text-brand underline"
          >
            {t("auth.changeEmail")}
          </button>
        </form>
      )}

      {error && (
        <div role="alert" className="flex flex-col gap-1 rounded-2xl bg-owed-soft px-4 py-3">
          <p>{error}</p>
          {reason && (
            <p className="text-sm text-ink-muted">
              {t("auth.reason")}: <span className="font-mono">{reason}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
