/**
 * Speech-to-text adapter. The MVP uses the browser's Web Speech API
 * (Chrome / Edge, including Android Chrome). Other providers (e.g. Sarvam AI
 * via a server route) can implement the same `SpeechInput` interface later.
 *
 * Privacy: in Chrome, recognition audio is processed by Google's servers.
 */

export type SpeechErrorCode =
  "unsupported" | "permission_denied" | "no_speech" | "no_mic" | "network" | "aborted" | "unknown";

export interface SpeechResult {
  /** Most likely transcript first. */
  alternatives: string[];
  confidence: number | null;
}

export interface ListenHandlers {
  onInterim?: (text: string) => void;
  onResult: (result: SpeechResult) => void;
  onError: (code: SpeechErrorCode) => void;
  onEnd?: () => void;
}

export interface SpeechInput {
  readonly provider: "browser";
  isSupported(): boolean;
  /** Start one utterance (push-to-talk). Must be called from a user gesture the first time. */
  listen(lang: string, handlers: ListenHandlers): void;
  stop(): void;
  abort(): void;
}

// Minimal typings: the Web Speech API is not in TypeScript's DOM lib everywhere.
interface RecognitionAlternative {
  transcript: string;
  confidence: number;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function mapSpeechError(error: string): SpeechErrorCode {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "permission_denied";
    case "no-speech":
      return "no_speech";
    case "audio-capture":
      return "no_mic";
    case "network":
      return "network";
    case "aborted":
      return "aborted";
    default:
      return "unknown";
  }
}

export function createBrowserSpeechInput(): SpeechInput {
  let active: Recognition | null = null;

  return {
    provider: "browser",
    isSupported: () => ctor() !== null,
    listen(lang, handlers) {
      const C = ctor();
      if (!C) {
        handlers.onError("unsupported");
        return;
      }
      active?.abort();
      const r = new C();
      active = r;
      r.lang = lang;
      r.interimResults = true;
      r.continuous = false;
      r.maxAlternatives = 3;
      let delivered = false;

      r.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]!;
          if (res.isFinal) {
            const alternatives: string[] = [];
            for (let k = 0; k < res.length; k++) {
              const t = res[k]!.transcript.trim();
              if (t && !alternatives.includes(t)) alternatives.push(t);
            }
            if (alternatives.length > 0 && !delivered) {
              delivered = true;
              const c = res[0]!.confidence;
              handlers.onResult({
                alternatives,
                confidence: Number.isFinite(c) && c > 0 ? c : null,
              });
            }
          } else {
            interim += res[0]!.transcript;
          }
        }
        if (interim) handlers.onInterim?.(interim);
      };
      r.onerror = (e) => handlers.onError(mapSpeechError(e.error));
      r.onend = () => {
        if (active === r) active = null;
        handlers.onEnd?.();
      };
      try {
        r.start();
      } catch {
        handlers.onError("unknown");
      }
    },
    stop: () => active?.stop(),
    abort: () => {
      active?.abort();
      active = null;
    },
  };
}

/** Current microphone permission, where the browser can tell us. */
export async function microphonePermission(): Promise<"granted" | "denied" | "prompt" | "unknown"> {
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    return status.state;
  } catch {
    return "unknown";
  }
}
