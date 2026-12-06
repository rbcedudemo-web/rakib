"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n-client";
import { cn } from "@/lib/cn";

// The browser's own speech-to-text (Chrome / Edge / Android / Safari). Free: no AI key is used.
interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
interface SpeechEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void;
}
type RecognizerClass = new () => Recognizer;

function recognizerClass(): RecognizerClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Adds spoken words to text that is already there (with a space between). */
export function appendSpoken(current: string, spoken: string) {
  const add = spoken.trim();
  if (!add) return current;
  if (!current) return add;
  return /\s$/.test(current) ? current + add : `${current} ${add}`;
}

/**
 * 🎤 button beside a text box: speak, and the words are written into the box.
 * Hidden where the browser has no speech-to-text (e.g. Firefox).
 */
export function VoiceButton({ onText, lang = "bn", className }: { onText: (spoken: string) => void; lang?: "bn" | "en"; className?: string }) {
  const { t } = useT();
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [error, setError] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const send = useRef(onText);
  send.current = onText;

  useEffect(() => {
    setSupported(recognizerClass() !== null);
    return () => rec.current?.stop();
  }, []);
  if (!supported) return null;

  const toggle = () => {
    if (on) { rec.current?.stop(); return; }
    const Cls = recognizerClass();
    if (!Cls) return;
    const r = new Cls();
    r.lang = lang === "en" ? "en-US" : "bn-BD";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) send.current(res[0].transcript);
      }
    };
    r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") setError(true); };
    r.onend = () => setOn(false);
    rec.current = r;
    setError(false);
    try {
      r.start();
      setOn(true);
    } catch {
      setError(true);
    }
  };

  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <button type="button" onClick={toggle} aria-pressed={on}
        className={cn(
          "inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold ring-1",
          on ? "animate-pulse bg-accent-600 text-white ring-accent-600" : "bg-white text-primary-700 ring-primary-600 hover:bg-primary-50",
        )}>
        🎤 {t(on ? "voice.stop" : "voice.speak")}
      </button>
      {error && <span role="alert" className="text-xs font-semibold text-accent-700">{t("voice.error")}</span>}
    </span>
  );
}
