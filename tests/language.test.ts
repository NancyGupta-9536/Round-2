import { expect, it } from "vitest";
import { replyLanguage } from "@/lib/language";

it.each([
  [["order something spicy under 300"], "English"],
  [["Kuch meetha chahiye, 150 ke andar"], "Hinglish"],
  [["मुझे बिरयानी चाहिए"], "Hindi"],
  [["kuch spicy chahiye mujhe", "haan"], "Hinglish"],
  [["chicken biryani for two", "yes"], "English"],
])("%j is answered in %s", (texts, expected) => expect(replyLanguage(texts)).toBe(expected));
