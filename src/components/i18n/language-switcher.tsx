"use client";

import { LANGUAGES, LANGUAGE_LABELS, type Language } from "@/lib/i18n/messages";
import { useI18n } from "./language-provider";

const COMPACT_LABELS: Record<Language, string> = { hinglish: "Hing", hi: "हिं", en: "En" };

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t("shell.language")}
      className="flex rounded-full bg-paper p-1 ring-1 ring-line"
    >
      {LANGUAGES.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          aria-label={LANGUAGE_LABELS[l]}
          className={`min-h-9 rounded-full px-3 text-sm font-medium transition-colors ${
            lang === l ? "bg-brand text-paper" : "text-ink-muted hover:text-ink"
          }`}
        >
          {compact ? COMPACT_LABELS[l] : LANGUAGE_LABELS[l]}
        </button>
      ))}
    </div>
  );
}
