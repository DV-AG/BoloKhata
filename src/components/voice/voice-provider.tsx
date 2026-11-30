"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { todayIst } from "@/lib/domain/dates";
import { describeAction } from "@/lib/i18n/describe";
import type { MessageKey } from "@/lib/i18n/messages";
import { useI18n } from "@/components/i18n/language-provider";
import { ConfirmationCard } from "@/components/ledger/confirmation-card";
import { useComposer } from "@/components/ledger/entry-composer";
import { useLedger } from "@/components/ledger/ledger-provider";
import { Button } from "@/components/ui/button";
import { MicIcon, SendIcon, SquareIcon, VolumeIcon, VolumeOffIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { renderOption, renderSay } from "./say";
import { useVoiceAssistant, type VoicePhase } from "./use-voice-assistant";

interface VoiceContextValue {
  /** Open the voice sheet; `listen` starts the mic immediately (call from a tap). */
  open: (opts?: { listen?: boolean }) => void;
}
const VoiceContext = createContext<VoiceContextValue>({ open: () => {} });
export const useVoice = () => useContext(VoiceContext);

export function VoiceProvider({
  serverNlu,
  children,
}: {
  serverNlu: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const { client, invalidate } = useLedger();
  const { t, lang } = useI18n();
  const toast = useToast();
  const openComposer = useComposer();
  const v = useVoiceAssistant({
    client,
    lang,
    serverNlu,
    onCommitted: (entryId) => {
      invalidate();
      toast({
        message: t("confirm.saved"),
        action: entryId
          ? { label: t("confirm.undo"), onClick: () => openComposer({ type: "reverse", entryId }) }
          : undefined,
      });
    },
  });

  const open = useCallback(
    (opts?: { listen?: boolean }) => {
      setOpen(true);
      // Must run inside the user's tap so the browser allows the microphone.
      if (opts?.listen) v.listen();
    },
    [v],
  );

  const close = () => {
    v.close();
    setOpen(false);
  };

  return (
    <VoiceContext.Provider value={{ open }}>
      {children}
      <Sheet open={isOpen} onClose={close} title={t("voice.title")} closeLabel={t("hist.close")}>
        <VoicePanel
          v={v}
          onUseForm={() => {
            close();
            openComposer({ type: "new" });
          }}
        />
      </Sheet>
    </VoiceContext.Provider>
  );
}

const STATUS: Record<VoicePhase, MessageKey> = {
  idle: "voice.tapToSpeak",
  listening: "voice.listening",
  thinking: "voice.thinking",
  confirming: "voice.confirmPrompt",
  clarifying: "voice.tapToSpeak",
  saving: "confirm.saving",
};

const MIC_ERRORS: Record<string, MessageKey> = {
  unsupported: "voice.unsupported",
  permission_denied: "voice.permissionDenied",
  no_speech: "voice.noSpeech",
  no_mic: "voice.noMic",
  network: "voice.network",
  unknown: "voice.notUnderstood",
};

function VoicePanel({
  v,
  onUseForm,
}: {
  v: ReturnType<typeof useVoiceAssistant>;
  onUseForm: () => void;
}) {
  const { t, lang } = useI18n();
  const [text, setText] = useState("");
  const feedEnd = useRef<HTMLDivElement>(null);
  const today = todayIst();
  const listening = v.phase === "listening";
  const thinking = v.phase === "thinking" || v.phase === "saving";

  useEffect(() => {
    feedEnd.current?.scrollIntoView({ block: "nearest" });
  }, [v.turns.length, v.proposal, v.question]);

  const description = v.proposal
    ? describeAction(
        v.proposal.p.action.intent,
        v.proposal.p.action.payload,
        v.proposal.p.context,
        lang,
        t,
        v.proposal.p.today,
      )
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Conversation */}
      <div
        className="flex max-h-[34dvh] min-h-24 flex-col gap-2 overflow-y-auto"
        aria-live="polite"
      >
        {v.turns.length === 0 && !listening && (
          <p className="rounded-2xl bg-paper px-4 py-3 text-ink-muted">{t("voice.example")}</p>
        )}
        {v.turns.map((turn) => (
          <p
            key={turn.id}
            className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
              turn.who === "user"
                ? "self-end rounded-br-md bg-brand text-paper"
                : turn.tone === "error"
                  ? "self-start rounded-bl-md bg-owed-soft"
                  : turn.tone === "success"
                    ? "self-start rounded-bl-md bg-received-soft"
                    : "self-start rounded-bl-md bg-paper"
            }`}
          >
            {turn.who === "user" && <span className="sr-only">{t("voice.youSaid")}: </span>}
            {turn.text}
          </p>
        ))}
        {listening && v.interim && (
          <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-brand-soft px-4 py-2.5 italic">
            {v.interim}…
          </p>
        )}
        <div ref={feedEnd} />
      </div>

      {/* Question options */}
      {v.question && v.question.options.length > 0 && v.phase !== "thinking" && (
        <div className="flex flex-wrap gap-2">
          {v.question.options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => void v.choose(o.value)}
              className="min-h-11 rounded-full bg-surface px-4 text-sm font-semibold ring-1 ring-line hover:bg-paper"
            >
              {renderOption(o, t, lang, today)}
            </button>
          ))}
        </div>
      )}

      {/* Read-back */}
      {v.proposal && description && (
        <ConfirmationCard
          description={description}
          t={t}
          busy={v.phase === "saving"}
          warnings={v.proposal.warnings.map((w) => renderSay(w, t, lang, today))}
          onConfirm={() => void v.confirm()}
          onReject={() => void v.reject()}
        />
      )}

      {v.micError && (
        <p role="alert" className="rounded-2xl bg-owed-soft px-4 py-3">
          {t(MIC_ERRORS[v.micError] ?? "voice.notUnderstood")}
        </p>
      )}

      {/* Mic */}
      <div className="flex flex-col items-center gap-2 py-1">
        <button
          type="button"
          onClick={() => (listening ? v.stop() : v.listen())}
          disabled={thinking}
          aria-label={listening ? t("voice.stop") : t("voice.tapToSpeak")}
          aria-pressed={listening}
          className={`relative flex size-24 items-center justify-center rounded-full text-ink shadow-lg transition-transform active:scale-95 disabled:opacity-60 ${
            listening ? "mic-pulse bg-marigold" : "bg-marigold hover:scale-105"
          }`}
        >
          <span className="relative z-10">
            {listening ? <SquareIcon size={34} /> : <MicIcon size={40} />}
          </span>
        </button>
        <p className="min-h-6 text-center font-medium text-ink-muted" aria-live="polite">
          {thinking ? (
            <span className="thinking-dots text-brand" aria-label={t(STATUS[v.phase])}>
              <span />
              <span />
              <span />
            </span>
          ) : (
            t(STATUS[v.phase])
          )}
        </p>
      </div>

      {/* Typed input: same pipeline as voice */}
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          void v.submitText(text);
          setText("");
        }}
      >
        <label className="sr-only" htmlFor="voice-text">
          {t("voice.typePlaceholder")}
        </label>
        <input
          id="voice-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("voice.typePlaceholder")}
          autoComplete="off"
          maxLength={500}
          className="min-h-12 flex-1 rounded-2xl bg-paper px-4 ring-1 ring-line focus:ring-2 focus:ring-brand"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={thinking || !text.trim()}
          aria-label={t("voice.send")}
        >
          <SendIcon size={18} />
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={v.toggleSpeak}
          aria-pressed={v.speakOn}
          className="flex min-h-11 items-center gap-1.5 font-semibold text-ink-muted hover:text-ink"
        >
          {v.speakOn ? <VolumeIcon size={18} /> : <VolumeOffIcon size={18} />}
          {v.speakOn ? t("voice.speakOn") : t("voice.speakOff")}
        </button>
        <button
          type="button"
          onClick={onUseForm}
          className={`min-h-11 font-semibold underline ${v.suggestForm ? "text-owed" : "text-brand"}`}
        >
          {t("voice.useFormButton")}
        </button>
      </div>
      <p className="text-xs text-ink-muted">{t("voice.privacy")}</p>
    </div>
  );
}
