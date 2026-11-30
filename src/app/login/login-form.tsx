"use client";

import { useId, useState } from "react";
import { useI18n } from "@/components/i18n/language-provider";
import { Button } from "@/components/ui/button";
import { GoogleIcon, MailIcon } from "@/components/ui/icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export function LoginForm({ next, initialError }: { next: string; initialError: boolean }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ? t("auth.error") : null);
  const ids = { email: useId(), code: useId() };
  const supabase = getSupabaseBrowserClient();
  const callback = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function google() {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback() },
    });
    if (error) {
      setError(t("auth.error"));
      setBusy(false);
    }
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, emailRedirectTo: callback() },
    });
    setBusy(false);
    if (error) setError(error.status === 429 ? t("err.rate_limited") : t("auth.error"));
    else setStage("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });
    if (error) {
      setError(t("auth.error"));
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
        <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3">
          {error}
        </p>
      )}
    </div>
  );
}
