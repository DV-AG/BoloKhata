"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { useI18n } from "@/components/i18n/language-provider";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useLedger } from "@/components/ledger/ledger-provider";
import { useVoice } from "@/components/voice/voice-provider";
import { HomeIcon, ListIcon, LogOutIcon, MicIcon, UsersIcon } from "@/components/ui/icons";

export function AppShell({ children, email }: { children: ReactNode; email?: string | null }) {
  const { t } = useI18n();
  const { mode, basePath, resetDemo } = useLedger();
  const voice = useVoice();
  const pathname = usePathname();

  const nav = [
    { href: basePath, label: t("nav.home"), icon: <HomeIcon />, exact: true },
    { href: `${basePath}/customers`, label: t("nav.customers"), icon: <UsersIcon /> },
    { href: `${basePath}/history`, label: t("nav.history"), icon: <ListIcon /> },
  ];
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link href={basePath} aria-label="BoloKhata home">
            <Logo size={34} />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            {mode === "real" && (
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-ink/5"
                  aria-label={t("shell.signOut")}
                  title={email ? `${t("shell.signOut")} (${email})` : t("shell.signOut")}
                >
                  <LogOutIcon size={20} />
                </button>
              </form>
            )}
          </div>
        </div>
        {mode === "demo" && (
          <div className="bg-marigold-soft">
            <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span className="rounded-full bg-marigold px-2 py-0.5 text-xs font-bold uppercase tracking-wide">
                  Demo
                </span>
                {t("shell.demoBanner")}
              </span>
              {resetDemo && (
                <button
                  type="button"
                  className="min-h-9 shrink-0 font-semibold underline"
                  onClick={() => {
                    if (window.confirm(t("shell.demoResetConfirm"))) resetDemo();
                  }}
                >
                  {t("shell.demoReset")}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pb-32 pt-5">
        {children}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 items-end px-2">
          {nav.slice(0, 2).map((n) => (
            <NavLink key={n.href} {...n} active={isActive(n.href, n.exact)} />
          ))}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => voice.open({ listen: true })}
              className="-mt-7 mb-1 flex size-[4.5rem] flex-col items-center justify-center rounded-full bg-marigold text-ink shadow-lg ring-4 ring-paper transition-transform hover:scale-105"
              aria-label={t("voice.title")}
            >
              <MicIcon size={30} />
              <span className="text-[0.7rem] font-bold leading-none">{t("nav.speak")}</span>
            </button>
          </div>
          <NavLink {...nav[2]!} active={isActive(nav[2]!.href)} />
        </div>
      </nav>
    </div>
  );
}

function NavLink({
  href,
  label,
  icon,
  active,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
        active ? "text-brand" : "text-ink-muted hover:text-ink"
      }`}
    >
      {icon}
      {label}
    </Link>
  );
}
