"use client";

import { useState } from "react";
import { api, type Profile } from "@/lib/client";
import { ProfileFields, readProfile } from "./profile-fields";

export function AuthForm({ onUser }: { onUser: (u: Profile) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const credentials = { email: form.get("email"), password: form.get("password") };
      onUser((await api<{ user: Profile }>(`/api/auth/${mode}`, signup ? { ...credentials, ...readProfile(form) } : credentials)).user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-5xl items-center gap-10 px-4 py-10 md:grid-cols-2">
      <div>
        <p className="font-semibold text-leaf">Twiggy Genie</p>
        <h1 className="mt-3 text-4xl font-bold leading-tight text-balance">Tell Genie what you feel like eating.</h1>
        <p className="mt-4 max-w-prose text-muted">
          It finds dishes that fit your diet, allergies and budget, shows you the cart, and orders only when you say yes.
        </p>
        <p className="mt-6 rounded-xl border border-line bg-white p-4 text-sm">“Something spicy under ₹300 in 30 minutes, no peanuts”</p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-line bg-white/60 p-6">
        <h2 className="text-xl font-semibold">{signup ? "Create your account" : "Log in"}</h2>
        <label className="block text-sm">Email
          <input name="email" type="email" required className="field mt-1" autoComplete="email" />
        </label>
        <label className="block text-sm">Password
          <input name="password" type="password" required minLength={signup ? 8 : 1} className="field mt-1" autoComplete={signup ? "new-password" : "current-password"} />
        </label>
        {signup && <ProfileFields />}
        {error && <p role="alert" className="text-sm text-chilli">{error}</p>}
        <button className="btn w-full" disabled={busy}>{signup ? "Sign up" : "Log in"}</button>
        <button type="button" className="w-full cursor-pointer text-sm text-leaf underline" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); }}>
          {signup ? "I already have an account" : "Create a new account"}
        </button>
      </form>
    </main>
  );
}
