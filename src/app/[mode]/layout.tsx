import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/shell/app-shell";
import { ComposerProvider } from "@/components/ledger/entry-composer";
import { LedgerProvider } from "@/components/ledger/ledger-provider";
import { getServerConfig } from "@/lib/config/server-config";
import { getSessionUser } from "@/lib/server/session";

/**
 * /app  -> REAL mode: signed-in user, data in Supabase.
 * /demo -> DEMO mode: sample data in the visitor's browser only.
 */
export default async function ModeLayout({ children, params }: LayoutProps<"/[mode]">) {
  const { mode } = await params;
  const config = getServerConfig();

  if (mode === "app") {
    if (!config.supabase.enabled) redirect("/demo");
    const user = await getSessionUser();
    if (!user) redirect("/login?next=/app");
    return (
      <LedgerProvider mode="real">
        <ComposerProvider>
          <AppShell email={user.email}>{children}</AppShell>
        </ComposerProvider>
      </LedgerProvider>
    );
  }

  if (mode === "demo") {
    if (!config.demo.enabled) notFound();
    return (
      <LedgerProvider mode="demo">
        <ComposerProvider>
          <AppShell>{children}</AppShell>
        </ComposerProvider>
      </LedgerProvider>
    );
  }

  notFound();
}
