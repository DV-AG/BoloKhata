import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { buttonClass } from "@/components/ui/button";
import { CheckIcon, ScaleIcon, UndoIcon } from "@/components/ui/icons";
import { getServerConfig } from "@/lib/config/server-config";
import { translatorFor } from "@/lib/i18n/messages";
import { getRequestLanguage } from "@/lib/i18n/server";
import { getSessionUser } from "@/lib/server/session";

export default async function LandingPage() {
  await connection();
  const config = getServerConfig();
  if (config.supabase.enabled && (await getSessionUser())) redirect("/app");
  const t = translatorFor(await getRequestLanguage());

  const features = [
    { icon: <ScaleIcon />, title: t("landing.f1.title"), body: t("landing.f1.body") },
    { icon: <CheckIcon />, title: t("landing.f2.title"), body: t("landing.f2.body") },
    { icon: <UndoIcon />, title: t("landing.f3.title"), body: t("landing.f3.body") },
  ];

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pb-12 pt-6">
      <header className="flex items-center justify-between gap-3">
        <Logo />
        <LanguageSwitcher compact />
      </header>

      <section className="flex flex-col gap-5 pt-4">
        <h1 className="font-display text-4xl font-bold leading-tight">{t("app.tagline")}</h1>
        <p className="text-lg text-ink-muted">{t("app.subtitle")}</p>
        <div className="flex flex-col gap-3">
          {config.demo.enabled && (
            <Link href="/demo" className={buttonClass("accent", "lg")}>
              {t("landing.tryDemo")}
            </Link>
          )}
          {config.supabase.enabled && (
            <Link href="/login" className={buttonClass("primary", "lg")}>
              {t("landing.signIn")}
            </Link>
          )}
        </div>
        {config.demo.enabled && <p className="text-sm text-ink-muted">{t("landing.demoNote")}</p>}
      </section>

      <ul className="flex flex-col gap-3">
        {features.map((f) => (
          <li
            key={f.title}
            className="flex gap-4 rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-card)]"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
              {f.icon}
            </span>
            <span className="flex flex-col">
              <span className="font-display text-lg font-semibold">{f.title}</span>
              <span className="text-ink-muted">{f.body}</span>
            </span>
          </li>
        ))}
      </ul>

      <p className="rounded-2xl bg-marigold-soft px-4 py-3 text-sm">{t("landing.voiceSoon")}</p>

      <footer className="text-center text-sm text-ink-muted">
        <Link href="/status" className="underline">
          {t("landing.setupStatus")}
        </Link>
      </footer>
    </main>
  );
}
