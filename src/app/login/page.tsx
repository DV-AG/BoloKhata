import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { buttonClass } from "@/components/ui/button";
import { authReason } from "@/lib/auth/auth-reason";
import { safeNextPath } from "@/lib/auth/next-path";
import { getServerConfig } from "@/lib/config/server-config";
import { translatorFor } from "@/lib/i18n/messages";
import { getRequestLanguage } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  await connection();
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const failed = params.error !== undefined;
  const reason = authReason(typeof params.reason === "string" ? params.reason : null);
  const config = getServerConfig();
  const t = translatorFor(await getRequestLanguage());

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pb-12 pt-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" aria-label="BoloKhata home">
          <Logo />
        </Link>
        <LanguageSwitcher compact />
      </header>
      <section className="flex flex-col gap-6 rounded-[var(--radius-card)] bg-surface p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-bold">{t("auth.title")}</h1>
        {config.supabase.enabled ? (
          <LoginForm next={next} initialError={failed} initialReason={reason} />
        ) : (
          <div className="flex flex-col gap-4">
            <p>{t("auth.notConfigured")}</p>
            <Link href="/demo" className={buttonClass("accent", "lg")}>
              {t("landing.tryDemo")}
            </Link>
          </div>
        )}
        <p className="text-sm text-ink-muted">{t("auth.privacy")}</p>
      </section>
    </main>
  );
}
