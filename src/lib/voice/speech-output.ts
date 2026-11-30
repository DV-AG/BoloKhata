/**
 * Text-to-speech adapter using the browser's speechSynthesis.
 * Hindi voices differ by device; when none is available we stay silent and
 * the on-screen text carries the message.
 */

export interface SpeechOutput {
  isSupported(): boolean;
  /** Resolves when speaking ends (or immediately if speech is unavailable). */
  speak(text: string, lang: "hi-IN" | "en-IN"): Promise<void>;
  cancel(): void;
  hasVoiceFor(lang: "hi-IN" | "en-IN"): boolean;
}

function pickVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const base = lang.slice(0, 2);
  return (
    voices.find((v) => v.lang === lang && /google/i.test(v.name)) ??
    voices.find((v) => v.lang === lang) ??
    voices.find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(base)) ??
    null
  );
}

export function createBrowserSpeechOutput(): SpeechOutput {
  const synth =
    typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  let voices: SpeechSynthesisVoice[] = synth?.getVoices() ?? [];
  synth?.addEventListener?.("voiceschanged", () => {
    voices = synth.getVoices();
  });

  return {
    isSupported: () => synth !== null,
    hasVoiceFor: (lang) => pickVoice(voices, lang) !== null,
    speak(text, lang) {
      if (!synth || !text) return Promise.resolve();
      const voice = pickVoice(voices, lang);
      if (!voice && lang === "hi-IN") return Promise.resolve(); // no Hindi voice: text only
      return new Promise((resolve) => {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        if (voice) u.voice = voice;
        u.rate = 1;
        const done = () => resolve();
        u.onend = done;
        u.onerror = done;
        // Some browsers never fire onend; never block the conversation for long.
        setTimeout(done, Math.min(15000, 1500 + text.length * 90));
        synth.speak(u);
      });
    },
    cancel: () => synth?.cancel(),
  };
}
