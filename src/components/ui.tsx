"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** The dish cover with a leaf for a handle. Same drawing as app/icon.svg. */
export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-lg font-bold tracking-tight ${light ? "text-white" : "text-ink"}`}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="9" fill={light ? "#ffffff" : "#0e6239"} />
        <path d="M7 21a9 9 0 0 1 18 0z" fill={light ? "#0e6239" : "#ffffff"} />
        <path d="M6 23.5h20" stroke="#f5b521" strokeWidth="2" strokeLinecap="round" />
        <path d="M16 11c0-3 2-5 5-5 0 3-2 5-5 5z" fill="#f5b521" />
      </svg>
      Twiggy Genie
    </span>
  );
}

/** The veg / non-veg mark printed on every food packet in India. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const look = { veg: ["border-leaf", "bg-leaf", "Vegetarian"], egg: ["border-turmeric", "bg-turmeric", "Contains egg"], nonveg: ["border-chilli", "bg-chilli", "Non-vegetarian"] }[type];
  return (
    <span role="img" aria-label={look[2]} className={`inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] border-2 ${look[0]}`}>
      <span className={`size-1.5 rounded-full ${look[1]}`} />
    </span>
  );
}

type SheetProps = { open: boolean; onClose: () => void; title: string; children: React.ReactNode };

/** A modal: a bottom sheet on phones, a centred window on larger screens. The browser handles focus and Escape. */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <dialog
      ref={ref} onClose={onClose} aria-label={title}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white text-ink backdrop:bg-ink/50 sm:m-auto sm:max-w-lg sm:rounded-3xl"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Close"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
