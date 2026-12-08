"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Plus, X } from "lucide-react";
import { saveApprovers } from "@/app/admin/calendar/actions";
import type { CalClient } from "@/lib/calendar";

export function ApproverSettings({ clients, admins }: { clients: CalClient[]; admins: string[] }) {
  return (
    <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-3xl bg-white ring-1 ring-slate-200">
      {clients.map((c) => (
        <Row key={c.id} client={c} admins={admins} />
      ))}
      {!clients.length && <li className="px-4 py-6 text-sm text-slate-500">No clients yet.</li>}
    </ul>
  );
}

function Row({ client, admins }: { client: CalClient; admins: string[] }) {
  const router = useRouter();
  const [names, setNames] = useState<string[]>(client.approvers ?? []);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const isStudio = (n: string) => admins.some((a) => a.toLowerCase() === n.toLowerCase());

  function save(next: string[]) {
    setNames(next);
    setMsg(null);
    start(async () => {
      const r = await saveApprovers(client.id, next);
      setMsg(r.ok ? "Saved" : r.error);
      router.refresh();
    });
  }

  function add() {
    const n = draft.trim();
    if (!n || names.some((x) => x.toLowerCase() === n.toLowerCase())) return setDraft("");
    setDraft("");
    save([...names, n]);
  }

  const quick = admins.filter((a) => !names.some((n) => n.toLowerCase() === a.toLowerCase()));

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-center gap-2">
        <span className="size-3 rounded-full" style={{ background: client.color }} />
        <span className="font-semibold text-ink">{client.name}</span>
        {msg && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
            {msg === "Saved" && <Check className="size-3.5 text-sage" />} {msg}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {names.length === 0 && <span className="text-sm text-slate-400">No approval step</span>}
        {names.map((n) => (
          <span key={n} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-100 pl-3 pr-1 text-sm font-semibold text-ink">
            {n}
            <span className="text-[11px] font-medium text-slate-500">{isStudio(n) ? "studio" : "client link"}</span>
            <button onClick={() => save(names.filter((x) => x !== n))} disabled={pending} aria-label={`Remove ${n}`} className="inline-flex size-7 items-center justify-center rounded-full text-slate-500 hover:bg-white hover:text-ink">
              <X className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {quick.map((a) => (
          <button key={a} onClick={() => save([...names, a])} disabled={pending} className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600 hover:border-ink hover:text-ink">
            <Plus className="size-3.5" /> {a}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex w-full min-w-0 items-center gap-1.5 sm:w-auto sm:max-w-xs sm:flex-1"
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a client contact" aria-label={`Add an approver for ${client.name}`} className="h-9 min-w-0 flex-1 rounded-full border border-slate-200 px-3.5 text-base outline-none focus:border-ink sm:text-sm" />
          <button disabled={!draft.trim() || pending} className="h-9 shrink-0 rounded-full bg-ink px-3.5 text-sm font-semibold text-white disabled:opacity-40">
            Add
          </button>
        </form>
      </div>
    </li>
  );
}
