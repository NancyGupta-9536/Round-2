"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string; start(): void; stop(): void; onend: () => void; onerror: (e: { error: string }) => void;
  onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
};

const BLOCKED = "The microphone is blocked. Allow it from the icon next to the address bar, then try again.";
const PROBLEMS: Record<string, string> = {
  "not-allowed": BLOCKED,
  "service-not-allowed": BLOCKED,
  "audio-capture": "No microphone was found.",
  "no-speech": "I did not hear anything. Tap the mic and speak again.",
  aborted: "",
};

/** Speech in and out with the browser's own engines. en-IN copes with English and Roman Hinglish. */
export function useVoice(onText: (text: string) => void) {
  const recognition = useRef<Recognition | null>(null);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
    setSupported(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => { recognition.current?.stop(); window.speechSynthesis?.cancel(); };
  }, []);

  const toggle = () => {
    if (listening) return recognition.current?.stop();
    const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
    const r = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)!();
    r.lang = "en-IN";
    r.onresult = (e) => onText(e.results[0][0].transcript);
    r.onerror = (e) => setProblem(PROBLEMS[e.error] ?? "Voice is not working in this browser. Please type instead.");
    r.onend = () => setListening(false);
    recognition.current = r;
    window.speechSynthesis?.cancel();
    setProblem("");
    r.start();
    setListening(true);
  };

  const speak = useCallback((text: string) => {
    const lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    // Chrome can cut off one long utterance, so queue the reply a sentence at a time.
    for (const sentence of text.replace(/₹\s?([\d,]+)/g, "$1 rupees").split(/(?<=[.!?।])\s+|\n+/)) {
      if (!sentence.trim()) continue;
      const u = new SpeechSynthesisUtterance(sentence);
      u.lang = lang;
      window.speechSynthesis?.speak(u);
    }
  }, []);

  return { supported, listening, problem, toggle, speak };
}
