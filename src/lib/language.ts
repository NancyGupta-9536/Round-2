export type Language = "English" | "Hinglish" | "Hindi";

const HINGLISH = /\b(hai|hain|kuch|mujhe|chahiye|kar|karo|kardo|do na|mein|ke|ka|ki|ko|se|nahi|aur|bhi|kya|koi|wala|wali|andar|meetha|teekha|khana|bhej|mangwa|haan|yaar|acha|accha)\b/gi;

export function detectLanguage(text: string): Language {
  if (/[\u0900-\u097F]/.test(text)) return "Hindi";
  return (text.match(HINGLISH)?.length ?? 0) >= 2 ? "Hinglish" : "English";
}

/** A bare "yes" or "ok" says little about language, so look back to the last message with three or more words. */
export function replyLanguage(userTexts: string[]): Language {
  const telling = userTexts.findLast((t) => t.trim().split(/\s+/).length > 2) ?? userTexts.at(-1) ?? "";
  return detectLanguage(telling);
}
