import type { DynamicToolUIPart, UIMessage } from "ai";
import { Clock, MapPin, Star, TriangleAlert } from "lucide-react";
import type { z } from "zod";
import type { PreviewView, searchOutput } from "@/lib/contracts";
import { ToolTrace, toolData } from "./tool-trace";
import { VegMark } from "./ui";

type Search = z.infer<typeof searchOutput>;
type Props = { message: UIMessage; busy: boolean; onSend: (text: string) => void };

export function ChatMessage({ message, busy, onSend }: Props) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return <p className="rise ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-leaf px-4 py-2.5 text-white">{text}</p>;
  }
  const tools = message.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool");
  const lastGood = tools.findLast((t) => t.state === "output-available" && !toolData(t)?.error);
  const data = lastGood && toolData(lastGood);
  const answered = message.parts.some((p) => p.type === "text" && p.text.trim());
  return (
    <div className="rise space-y-3">
      {tools.length > 0 && <div>{tools.map((t) => <ToolTrace key={t.toolCallId} part={t} />)}</div>}
      {message.parts.map((p, i) => (p.type === "text" && p.text.trim() ? <p key={i} className="max-w-[65ch] whitespace-pre-wrap leading-relaxed">{p.text.trim()}</p> : null))}
      {answered && data && lastGood.toolName === "preview_order" && <PreviewCard preview={data as PreviewView} />}
      {answered && data && lastGood.toolName === "search_restaurants" && <DishCards search={data as Search} busy={busy} onSend={onSend} />}
    </div>
  );
}

function PreviewCard({ preview }: { preview: PreviewView }) {
  return (
    <section className="card max-w-md overflow-hidden" aria-label="Order preview">
      <div className="p-4">
        <p className="text-sm text-muted">{preview.restaurant_name}</p>
        <ul className="mt-2 space-y-1.5">
          {preview.items.map((i, n) => (
            <li key={n} className="flex gap-3"><span className="font-semibold tabular-nums text-leaf">{i.quantity} ×</span><span className="flex-1">{i.name}{i.added_by && <span className="text-muted"> for {i.added_by}</span>}</span><span className="tabular-nums">₹{i.line_total}</span></li>
          ))}
        </ul>
        <p className="mt-3 flex items-baseline justify-between border-t border-dashed border-line pt-3 font-bold"><span>Total</span><span className="text-xl tabular-nums">₹{preview.total}</span></p>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 bg-mist px-4 py-3 text-sm text-muted">
        <span className="flex items-center gap-1.5"><MapPin className="size-4" />{preview.delivery_address}</span>
        <span className="flex items-center gap-1.5"><Clock className="size-4" />{preview.eta_minutes} min</span>
      </div>
      {preview.warnings.length > 0 && (
        <p className="flex gap-2 bg-turmeric-soft px-4 py-3 text-sm text-turmeric-ink"><TriangleAlert className="mt-0.5 size-4 shrink-0" />₹{preview.total} is above your limit, so Genie will ask you twice.</p>
      )}
    </section>
  );
}

function DishCards({ search, busy, onSend }: { search: Search; busy: boolean; onSend: (text: string) => void }) {
  const picks = search.restaurants.filter((r) => r.is_open).slice(0, 6).map((r) => ({ r, d: r.matching_dishes[0] }));
  if (!picks.length) return null;
  return (
    <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0" aria-label="Matching dishes">
      {picks.map(({ r, d }) => (
        <li key={d.dish_id} className="card flex w-56 shrink-0 snap-start flex-col p-4">
          <div className="flex items-center justify-between"><VegMark type={d.veg_type} /><span className="flex items-center gap-1 text-sm font-medium"><Star className="size-3.5 fill-turmeric text-turmeric" />{d.rating}</span></div>
          <p className="mt-2 font-semibold leading-snug">{d.name}</p>
          <p className="text-sm text-muted">{r.name}, {d.eta_minutes} min</p>
          <div className="mt-auto flex items-center justify-between pt-3">
            <span className="text-lg font-bold tabular-nums">₹{d.price}</span>
            <button className="cursor-pointer rounded-lg bg-leaf-soft px-3 py-1.5 text-sm font-semibold text-leaf hover:bg-leaf hover:text-white disabled:opacity-45" disabled={busy} onClick={() => onSend(`Order ${d.name} from ${r.name}`)} aria-label={`Choose ${d.name} from ${r.name}`}>Choose</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
