import Link from "next/link";
import { connection } from "next/server";
import { Logo } from "@/components/brand/logo";
import { toPublicCapabilities, type PublicCapabilities } from "@/lib/config/env-schema";
import { getServerConfig } from "@/lib/config/server-config";

export const metadata = { title: "Setup status" };

/**
 * Setup status: which integrations are configured (no secrets shown).
 */
export default async function StatusPage() {
  await connection(); // read configuration at request time, not build time
  const caps = toPublicCapabilities(getServerConfig());

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pb-12 pt-8">
      <header className="flex items-center justify-between">
        <Logo />
        <span className="rounded-full bg-marigold-soft px-3 py-1 text-sm font-medium text-ink">
          Setup
        </span>
      </header>

      <section className="flex flex-col items-center gap-6 rounded-[var(--radius-card)] bg-surface px-6 py-10 text-center shadow-[var(--shadow-card)]">
        <p className="font-display text-3xl font-bold leading-tight text-ink">
          Bolo, aur khata
          <br />
          likh jaaye.
        </p>
        <p className="text-ink-muted">
          बोलिए, और हिसाब अपने आप लिख जाए। Speak naturally in Hindi, English or Hinglish to record
          udhaar, payments and expenses.
        </p>

        <div className="relative my-2 flex size-36 items-center justify-center" aria-hidden="true">
          <span className="absolute inset-0 rounded-full bg-marigold-soft" />
          <span className="absolute inset-4 rounded-full bg-marigold/30" />
          <span className="relative flex size-24 items-center justify-center rounded-full bg-marigold shadow-lg">
            <MicIcon />
          </span>
        </div>
        <p className="text-sm text-ink-muted">
          Voice entry is not built yet. It arrives in Phase 2.
        </p>
        <Link href="/" className="font-semibold text-brand underline">
          Home
        </Link>
      </section>

      <SetupStatus caps={caps} />
    </main>
  );
}

function SetupStatus({ caps }: { caps: PublicCapabilities }) {
  const rows: { label: string; on: boolean; onText: string; offText: string }[] = [
    {
      label: "Supabase (accounts & saved data)",
      on: caps.supabase,
      onText: "Connected",
      offText: "Not configured",
    },
    {
      label: "Recording entries (server key)",
      on: caps.recording,
      onText: "Ready",
      offText: "Not configured",
    },
    { label: "Demo mode", on: caps.demo, onText: "Available", offText: "Disabled" },
    {
      label: "Understanding speech (NLU)",
      on: caps.nlu === "llm",
      onText: `LLM (${caps.llmProvider})`,
      offText: "Rule-based (free)",
    },
    {
      label: "Speech recognition",
      on: caps.serverStt,
      onText: "Browser + Sarvam",
      offText: "Browser only",
    },
  ];

  return (
    <section aria-labelledby="setup-heading" className="flex flex-col gap-3">
      <h2 id="setup-heading" className="font-display text-xl font-semibold">
        Setup status
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4 px-4 py-3">
            <span>{r.label}</span>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium ${
                r.on ? "bg-received-soft text-received" : "bg-paper text-ink-muted"
              }`}
            >
              {r.on ? "✓ " : "○ "}
              {r.on ? r.onText : r.offText}
            </span>
          </li>
        ))}
      </ul>
      {caps.warnings.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm text-ink-muted">
          {caps.warnings.map((w) => (
            <li key={w} className="rounded-xl bg-marigold-soft px-3 py-2 text-ink">
              {w}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MicIcon() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="var(--color-ink)" />
      <path
        d="M6 11a6 6 0 0 0 12 0M12 17v4m-3 0h6"
        stroke="var(--color-ink)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
