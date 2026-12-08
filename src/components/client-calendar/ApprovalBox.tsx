"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, CircleCheck, Loader2, MessageSquareWarning } from "lucide-react";
import { type Ctx, decideOnPost } from "@/app/cal/actions";
import type { ClientPost } from "@/lib/client-calendar";
import type { Role } from "@/lib/ideas";

const NAME_KEY = "kp-cal-name";

/** Approve or ask for changes on one post, from the client's link. */
export function ApprovalBox({ ctx, role, post, onDone }: { ctx: Ctx; role: Role; post: ClientPost; onDone: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(post.approval.needed[0] ?? "");
  const [mode, setMode] = useState<"idle" | "changes">("idle");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const needed = post.approval.needed;
  const said = new Map(post.approval.decisions.map((d) => [d.name.toLowerCase(), d]));

  useEffect(() => {
    try {
      const saved = localStorage.getItem(NAME_KEY);
      if (!saved) return;
      const match = needed.find((n) => n.toLowerCase() === saved.toLowerCase());
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore after hydration
      if (match || !needed.length) setName(match ?? saved);
    } catch {
      /* ignore */
    }
  }, [needed]);

  function send(decision: "approved" | "changes") {
    setError(null);
    start(async () => {
      const r = await decideOnPost(ctx, post.id, { name, decision, note });
      if (!r.ok) return setError(r.error);
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch {
        /* ignore */
      }
      setDone(decision === "approved" ? "Approved. Thank you!" : "Sent. We'll update it and check back.");
      router.refresh();
      setTimeout(onDone, 1200);
    });
  }

  const mine = said.get(name.toLowerCase());

  return (
    <section className="mt-5 rounded-2xl bg-[#f4f1e8] p-4 ring-1 ring-[#e7dfc6]">
      <h3 className="text-[15px] font-bold text-ink">{post.status === "waiting_approval" ? "Ready for your OK" : "Approvals"}</h3>
      {needed.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {needed.map((n) => {
            const d = said.get(n.toLowerCase());
            return (
              <li key={n} className="flex items-center gap-2 text-sm">
                {d?.decision === "approved" ? (
                  <CircleCheck className="size-4 text-sage" />
                ) : d?.decision === "changes" ? (
                  <MessageSquareWarning className="size-4 text-clay" />
                ) : (
                  <span className="size-4 rounded-full border-2 border-dashed border-[#c9b98d]" />
                )}
                <span className="font-semibold text-ink">{n}</span>
                <span className="text-slate-500">{d?.decision === "approved" ? "approved" : d?.decision === "changes" ? "asked for changes" : "hasn't approved yet"}</span>
              </li>
            );
          })}
        </ul>
      )}

      {role !== "client" ? (
        <p className="mt-2 text-xs text-slate-500">The client approves from their link.</p>
      ) : done ? (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-white px-3 py-2.5 text-sm font-semibold text-sage">
          <Check className="size-4" /> {done}
        </p>
      ) : post.status !== "waiting_approval" ? null : (
        <div className="mt-3 space-y-3">
          {needed.length > 1 ? (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-600">Who&rsquo;s approving?</p>
              <div className="flex flex-wrap gap-1.5">
                {needed.map((n) => (
                  <button key={n} type="button" aria-pressed={name === n} onClick={() => setName(n)} className={`h-9 rounded-full px-3.5 text-sm font-semibold ${name === n ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-slate-200"}`}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ) : needed.length === 1 ? (
            <p className="text-xs text-slate-500">Approving as {needed[0]}.</p>
          ) : (
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-ink" />
          )}

          {mode === "changes" && (
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              autoFocus
              placeholder="What should we change?"
              aria-label="What should we change?"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-base outline-none focus:border-ink"
            />
          )}

          {mine?.decision === "approved" && <p className="text-xs text-slate-500">You already approved this one.</p>}

          <div className="flex gap-2">
            {mode === "changes" ? (
              <>
                <button onClick={() => send("changes")} disabled={pending || !note.trim()} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white disabled:opacity-50">
                  {pending && <Loader2 className="size-4 animate-spin" />} Send changes
                </button>
                <button onClick={() => setMode("idle")} className="h-12 rounded-full bg-white px-4 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button onClick={() => send("approved")} disabled={pending || !name.trim() || mine?.decision === "approved"} className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white disabled:opacity-50">
                  {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve
                </button>
                <button onClick={() => setMode("changes")} className="h-12 rounded-full bg-white px-4 text-sm font-semibold text-slate-700 ring-1 ring-slate-200">
                  Request changes
                </button>
              </>
            )}
          </div>
          {error && <p className="text-sm font-semibold text-clay">{error}</p>}
        </div>
      )}
    </section>
  );
}
