"use client";

import { Check, Copy, MessageCircle, Users } from "lucide-react";
import { useState } from "react";

/** Under the cart: open the cart to friends, share the link, or stop. */
export function GroupShare({ groupId, busy, onGroup }: { groupId: string | null; busy: boolean; onGroup: (open: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  if (!groupId) {
    return <button className="btn-quiet w-full" disabled={busy} onClick={() => onGroup(true)}><Users className="size-5" />Order with friends</button>;
  }
  const link = `${location.origin}/g/${groupId}`;
  const message = encodeURIComponent(`Add your dish to our Twiggy order: ${link}`);
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 font-bold tracking-tight"><Users className="size-5 text-leaf" />Group order is open</h2>
      <p className="mt-1 text-sm text-muted">Friends add dishes from this link, no login needed. Only you can place the order.</p>
      <input readOnly className="field mt-3 text-sm" value={link} aria-label="Group order link" onFocus={(e) => e.target.select()} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="btn-quiet px-2" onClick={async () => {
          await navigator.clipboard.writeText(link);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy link"}</button>
        <a className="btn-quiet px-2" href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />WhatsApp</a>
      </div>
      <button className="mt-3 w-full cursor-pointer text-sm font-medium text-chilli underline-offset-4 hover:underline" disabled={busy} onClick={() => onGroup(false)}>Stop and remove friends&apos; dishes</button>
    </section>
  );
}
