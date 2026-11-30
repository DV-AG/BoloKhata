"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { todayIst } from "@/lib/domain/dates";
import { describeAction, type ActionDescription } from "@/lib/i18n/describe";
import { translatorFor, type Language } from "@/lib/i18n/messages";
import type { LedgerClient, ProposedAction } from "@/lib/ledger/contracts";
import {
  applyOption,
  EMPTY_CONTEXT,
  planTurn,
  type ConversationContext,
  type Option,
  type Plan,
  type PlannerData,
  type Say,
} from "@/lib/nlu/planner";
import { interpretRules } from "@/lib/nlu/rules";
import { interpretationSchema, type Interpretation } from "@/lib/nlu/types";
import { errorMessageKey } from "@/lib/client/client-error";
import {
  createBrowserSpeechInput,
  type SpeechErrorCode,
  type SpeechInput,
} from "@/lib/voice/speech-input";
import { createBrowserSpeechOutput, type SpeechOutput } from "@/lib/voice/speech-output";
import { renderSay } from "./say";

export type VoicePhase = "idle" | "listening" | "thinking" | "confirming" | "clarifying" | "saving";

export interface Turn {
  id: number;
  who: "user" | "bot";
  text: string;
  tone?: "error" | "success" | "info";
}

interface Options {
  client: LedgerClient | null;
  lang: Language;
  /** Use the server LLM endpoint (real mode with an LLM configured). */
  serverNlu: boolean;
  onCommitted: (entryId: string | undefined) => void;
}

const MAX_TURNS = 12;

/** Pick the speech alternative that the parser understands best. */
function bestInterpretation(
  alternatives: string[],
  today: string,
): { text: string; it: Interpretation } {
  let first: { text: string; it: Interpretation } | null = null;
  for (const text of alternatives) {
    const it = interpretRules(text, today);
    first ??= { text, it };
    if (it.intent !== "unknown" && (it.amount || it.intent !== "record_unclear"))
      return { text, it };
  }
  return first ?? { text: "", it: interpretRules("", today) };
}

export function useVoiceAssistant({ client, lang, serverNlu, onCommitted }: Options) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [interim, setInterim] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [proposal, setProposal] = useState<{ p: ProposedAction; warnings: Say[] } | null>(null);
  const [question, setQuestion] = useState<{ say: Say; options: Option[] } | null>(null);
  const [micError, setMicError] = useState<SpeechErrorCode | null>(null);
  const [speakOn, setSpeakOn] = useState(true);
  const [suggestForm, setSuggestForm] = useState(false);

  const ctx = useRef<ConversationContext>(EMPTY_CONTEXT);
  const data = useRef<PlannerData | null>(null);
  const viaVoice = useRef(false);
  const turnId = useRef(0);
  const speechIn = useRef<SpeechInput | null>(null);
  const speechOut = useRef<SpeechOutput | null>(null);
  const busy = useRef(false);
  /** Re-open the mic once the current turn finishes (hands-free voice loop). */
  const listenAfterTurn = useRef(false);

  useEffect(() => {
    speechIn.current = createBrowserSpeechInput();
    speechOut.current = createBrowserSpeechOutput();
    return () => {
      speechIn.current?.abort();
      speechOut.current?.cancel();
    };
  }, []);

  const t = translatorFor(lang);
  // Spoken replies use Hindi for Hinglish/Hindi (Hindi voices read Devanagari best).
  const speechLang: Language = lang === "en" ? "en" : "hi";
  const tSpeech = translatorFor(speechLang);

  const addTurn = useCallback((who: Turn["who"], text: string, tone?: Turn["tone"]) => {
    if (!text) return;
    setTurns((ts) => [...ts, { id: ++turnId.current, who, text, tone }].slice(-MAX_TURNS));
  }, []);

  const loadData = useCallback(async (): Promise<PlannerData> => {
    if (!client) throw new Error("no client");
    if (!data.current) {
      const [parties, recent] = await Promise.all([client.listBalances(), client.listEntries()]);
      data.current = { parties, recent, today: todayIst(), now: new Date() };
    }
    return { ...data.current, now: new Date(), today: todayIst() };
  }, [client]);

  const speak = useCallback(
    async (text: string) => {
      if (!speakOn || !speechOut.current || !text) return;
      await speechOut.current.speak(text, speechLang === "en" ? "en-IN" : "hi-IN");
    },
    [speakOn, speechLang],
  );

  // ---- listening
  const listenRef = useRef<() => void>(() => {});

  const understand = useCallback(
    async (alternatives: string[]): Promise<{ text: string; it: Interpretation }> => {
      const today = todayIst();
      const best = bestInterpretation(alternatives, today);
      if (!serverNlu) return best;
      try {
        const res = await fetch("/api/nlu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: best.text }),
        });
        if (!res.ok) return best;
        const body = (await res.json()) as { interpretation?: unknown };
        const parsed = interpretationSchema.safeParse(body.interpretation);
        return parsed.success ? { text: best.text, it: parsed.data } : best;
      } catch {
        return best;
      }
    },
    [serverNlu],
  );

  const resetConversation = useCallback(() => {
    ctx.current = EMPTY_CONTEXT;
    setProposal(null);
    setQuestion(null);
  }, []);

  const execute = useCallback(
    async (plan: Plan) => {
      if (!client) return;
      const today = todayIst();
      setSuggestForm(false);
      switch (plan.type) {
        case "propose": {
          if (plan.replaces) client.cancelAction(plan.replaces).catch(() => undefined);
          try {
            const p = await client.proposeAction(plan.input);
            ctx.current = {
              pending: { actionId: p.action.id, intent: p.action.intent, draft: plan.draft },
              clarify: null,
            };
            setQuestion(null);
            setProposal({ p, warnings: plan.warnings });
            setPhase("confirming");
            const spoken: ActionDescription = describeAction(
              p.action.intent,
              p.action.payload,
              p.context,
              speechLang,
              tSpeech,
              p.today,
            );
            const warn = plan.warnings
              .map((w) => renderSay(w, tSpeech, speechLang, today))
              .join(" ");
            await speak(`${spoken.sentence}. ${warn} ${tSpeech("voice.confirmPrompt")}`);
            if (viaVoice.current) listenAfterTurn.current = true;
          } catch (e) {
            resetConversation();
            addTurn("bot", t(errorMessageKey(e)), "error");
            setPhase("idle");
          }
          return;
        }
        case "confirm": {
          const pending = ctx.current.pending;
          if (!pending) return;
          setPhase("saving");
          try {
            const result = await client.confirmAction(pending.actionId);
            resetConversation();
            if (result.status === "expired") {
              addTurn("bot", t("confirm.expired"), "error");
            } else {
              data.current = null; // refresh balances / history next time
              addTurn("bot", t("voice.saved"), "success");
              onCommitted(result.entry_id);
              await speak(tSpeech("voice.saved"));
            }
          } catch (e) {
            addTurn("bot", t(errorMessageKey(e)), "error");
          }
          setPhase("idle");
          return;
        }
        case "cancel": {
          const pending = ctx.current.pending;
          if (pending) client.cancelAction(pending.actionId).catch(() => undefined);
          resetConversation();
          addTurn("bot", t("voice.cancelled"), "info");
          setPhase("idle");
          await speak(tSpeech("voice.cancelled"));
          return;
        }
        case "clarify": {
          ctx.current = {
            pending: null,
            clarify: { slot: plan.slot, draft: plan.draft, attempts: plan.attempts },
          };
          setProposal(null);
          setQuestion({ say: plan.say, options: plan.options });
          addTurn("bot", renderSay(plan.say, t, lang, today));
          setPhase("clarifying");
          await speak(renderSay(plan.say, tSpeech, speechLang, today));
          if (viaVoice.current) listenAfterTurn.current = true;
          return;
        }
        case "say": {
          const keepPending = !!ctx.current.pending && plan.say.key === "voice.confirmHint";
          if (!keepPending) resetConversation();
          setSuggestForm(!!plan.suggestForm);
          addTurn("bot", renderSay(plan.say, t, lang, today), plan.suggestForm ? "error" : "info");
          setPhase(keepPending ? "confirming" : "idle");
          await speak(renderSay(plan.say, tSpeech, speechLang, today));
          return;
        }
      }
    },
    [client, addTurn, lang, onCommitted, resetConversation, speak, speechLang, t, tSpeech],
  );

  const handleInput = useCallback(
    async (alternatives: string[], voice: boolean) => {
      const cleaned = alternatives.map((a) => a.trim()).filter(Boolean);
      if (!client || cleaned.length === 0 || busy.current) return;
      busy.current = true;
      viaVoice.current = voice;
      setInterim("");
      setMicError(null);
      try {
        setPhase("thinking");
        const { text, it } = await understand(cleaned);
        addTurn("user", text);
        const d = await loadData();
        await execute(planTurn(it, ctx.current, d, text));
      } catch (e) {
        addTurn("bot", t(errorMessageKey(e)), "error");
        setPhase(ctx.current.pending ? "confirming" : "idle");
      } finally {
        busy.current = false;
        if (listenAfterTurn.current) {
          listenAfterTurn.current = false;
          listenRef.current();
        }
      }
    },
    [client, understand, addTurn, loadData, execute, t],
  );

  const listen = useCallback(() => {
    const input = speechIn.current;
    if (!input) return;
    if (!input.isSupported()) {
      setMicError("unsupported");
      return;
    }
    if (busy.current) return;
    speechOut.current?.cancel();
    setMicError(null);
    setInterim("");
    const before = ctx.current.pending ? "confirming" : ctx.current.clarify ? "clarifying" : "idle";
    setPhase("listening");
    input.listen(lang === "en" ? "en-IN" : "hi-IN", {
      onInterim: setInterim,
      onResult: (r) => void handleInput(r.alternatives, true),
      onError: (code) => {
        if (code === "aborted") return;
        setMicError(code);
        setPhase(before);
      },
      onEnd: () => setPhase((p) => (p === "listening" ? before : p)),
    });
  }, [lang, handleInput]);

  useEffect(() => {
    listenRef.current = listen;
  }, [listen]);

  const stop = useCallback(() => {
    speechIn.current?.stop();
    speechOut.current?.cancel();
  }, []);

  const submitText = useCallback((text: string) => handleInput([text], false), [handleInput]);

  const choose = useCallback(
    async (value: string) => {
      if (busy.current) return;
      busy.current = true;
      viaVoice.current = false;
      try {
        setPhase("thinking");
        await execute(applyOption(ctx.current, value, await loadData()));
      } finally {
        busy.current = false;
      }
    },
    [execute, loadData],
  );

  const confirm = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    viaVoice.current = false;
    speechIn.current?.abort();
    try {
      await execute({ type: "confirm" });
    } finally {
      busy.current = false;
    }
  }, [execute]);

  const reject = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    speechIn.current?.abort();
    try {
      await execute({ type: "cancel" });
    } finally {
      busy.current = false;
    }
  }, [execute]);

  const toggleSpeak = useCallback(() => {
    speechOut.current?.cancel();
    setSpeakOn((s) => !s);
  }, []);

  /** Close: abandon any open draft (it would expire on its own anyway). */
  const close = useCallback(() => {
    speechIn.current?.abort();
    speechOut.current?.cancel();
    const pending = ctx.current.pending;
    if (pending && client) client.cancelAction(pending.actionId).catch(() => undefined);
    resetConversation();
    setPhase("idle");
  }, [client, resetConversation]);

  return {
    phase,
    interim,
    turns,
    proposal,
    question,
    micError,
    speakOn,
    suggestForm,
    supported: () => speechIn.current?.isSupported() ?? false,
    listen,
    stop,
    submitText,
    choose,
    confirm,
    reject,
    toggleSpeak,
    close,
  };
}
