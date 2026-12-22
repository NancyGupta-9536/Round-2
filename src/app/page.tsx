"use client";

import { useEffect, useState } from "react";
import { AuthForm } from "@/components/auth-form";
import { Genie } from "@/components/genie";
import { api, type Profile } from "@/lib/client";

export default function Home() {
  const [user, setUser] = useState<Profile | null | undefined>();
  useEffect(() => {
    api<{ user: Profile }>("/api/profile").then((r) => setUser(r.user), () => setUser(null));
  }, []);
  if (user === undefined) return <p className="p-8 text-muted">Loading…</p>;
  return user ? <Genie user={user} onUser={setUser} /> : <AuthForm onUser={setUser} />;
}
