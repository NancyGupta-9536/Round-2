"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Recognition = {
  lang: string; start(): void; stop(): void; onend: () => void; onerror: () => void;
  onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
};

/** Speech in and out with the browser's own engines. en-IN copes with English and Roman Hinglish. */
export function useVoice(onText: (text: string) => void) {
  const recognition = useRef<Recognition | null>(null);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);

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
    r.onend = r.onerror = () => setListening(false);
    recognition.current = r;
    window.speechSynthesis?.cancel();
    r.start();
    setListening(true);
  };

  const speak = useCallback((text: string) => {
    const u = new SpeechSynthesisUtterance(text.replaceAll("₹", "rupees "));
    u.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    window.speechSynthesis?.speak(u);
  }, []);

  return { supported, listening, toggle, speak };
}
