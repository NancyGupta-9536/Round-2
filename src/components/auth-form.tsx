"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { api, type Profile } from "@/lib/client";
import { ProfileFields, readProfile } from "./profile-fields";
import { Logo, VegMark } from "./ui";

/** A real exchange from the app, shown as it looks in the chat. */
function Example() {
  return (
    <div className="hidden space-y-3 lg:block" aria-label="Example conversation">
      <p className="ml-auto w-fit max-w-xs rounded-2xl rounded-br-md bg-white/15 px-4 py-2.5">Something spicy under ₹300 in 30 minutes</p>
      <div className="max-w-sm rounded-2xl rounded-bl-md bg-white p-4 text-ink">
        <p className="text-sm text-muted">Sweet Corner 85</p>
        <p className="mt-1 flex items-center gap-2 font-semibold"><VegMark type="veg" /> Mysore Masala Dosa <span className="ml-auto">₹272</span></p>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-leaf"><Check className="size-4" /> Vegetarian, no peanuts, 18 minutes away</p>
        <p className="mt-3 border-t border-line pt-3 text-sm">Shall I place this order?</p>
      </div>
    </div>
  );
}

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
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="flex flex-col justify-between gap-8 bg-leaf-deep px-6 py-7 text-white sm:px-10 lg:p-14">
        <Logo light />
        <div>
          <h1 className="max-w-lg text-3xl font-bold leading-[1.1] tracking-tight text-balance sm:text-4xl lg:text-6xl">Say what you feel like eating.</h1>
          <p className="mt-4 max-w-md text-white/80 lg:text-lg">Genie finds dishes that fit your diet, allergies and budget. Nothing is ordered until you say yes.</p>
        </div>
        <Example />
      </section>

      <section className="flex items-start justify-center px-6 py-10 sm:px-10 lg:items-center">
        <form key={mode} onSubmit={submit} className="rise w-full max-w-md space-y-5">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{signup ? "Create your account" : "Welcome back"}</h2>
            <p className="mt-1 text-muted">{signup ? "Tell Genie what you can eat, once." : "Log in to start an order."}</p>
          </div>
          <label className="block text-sm font-medium">Email
            <input name="email" type="email" required className="field mt-1.5" autoComplete="email" />
          </label>
          <label className="block text-sm font-medium">Password
            <input name="password" type="password" required minLength={signup ? 8 : 1} className="field mt-1.5" autoComplete={signup ? "new-password" : "current-password"} />
            {signup && <span className="mt-1 block font-normal text-muted">At least 8 characters</span>}
          </label>
          {signup && <ProfileFields />}
          {error && <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-sm text-chilli">{error}</p>}
          <button className="btn w-full" disabled={busy}>
            {busy && <LoaderCircle className="size-4 animate-spin" />}{signup ? "Create account" : "Log in"}
          </button>
          <p className="text-center text-muted">
            {signup ? "Already have an account?" : "New to Twiggy?"}{" "}
            <button type="button" className="cursor-pointer font-semibold text-leaf underline-offset-4 hover:underline" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); }}>
              {signup ? "Log in" : "Create an account"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
