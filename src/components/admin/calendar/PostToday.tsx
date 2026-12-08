"use client";

import { CalendarCheck2, CircleCheck, Plus } from "lucide-react";
import { type CalClient, type CalPost, UNASSIGNED_COLOR } from "@/lib/calendar";
import { dayKey, dayLabel } from "@/lib/calendar-time";

/**
 * Today's work, one group per client: every post due today plus anything
 * overdue that never went out. Each card has Copy caption and Download.
 */
export function PostToday({
  today,
  posts,
  clients,
  card,
  onNew,
}: {
  today: string;
  posts: CalPost[];
  clients: CalClient[];
  card: (p: CalPost) => React.ReactNode;
  onNew: () => void;
}) {
  const todo = posts.filter((p) => {
    const k = dayKey(p.at);
    if (p.status === "posted" || p.status === "skipped" || p.status === "idea") return false;
    return k <= today;
  });
  const done = posts.filter((p) => dayKey(p.at) === today && (p.status === "posted" || p.status === "skipped"));

  const groups = [...clients.map((c) => ({ id: c.id, name: c.name, color: c.color })), { id: "", name: "No client", color: UNASSIGNED_COLOR }]
    .map((c) => ({ ...c, posts: todo.filter((p) => (p.clientId ?? "") === c.id || (!c.id && !!p.clientId && !clients.some((x) => x.id === p.clientId))).sort((a, b) => a.at.localeCompare(b.at)) }))
    .filter((g) => g.posts.length);

  return (
    <div className="mt-4">
      <p className="mb-3 text-sm text-slate-500 max-sm:px-1">
        {dayLabel(today)} · {todo.length ? `${todo.length} to post` : "nothing left to post"}
        {done.length ? ` · ${done.length} done` : ""}
      </p>

      {!groups.length && (
        <div className="flex flex-col items-center gap-2 rounded-3xl bg-white px-4 py-12 text-center ring-1 ring-slate-200">
          <CalendarCheck2 className="size-7 text-sage" />
          <p className="font-display text-2xl uppercase text-ink">All caught up</p>
          <p className="text-sm text-slate-500">Nothing is due today.</p>
          <button onClick={onNew} className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-slate-brand">
            <Plus className="size-4" /> Plan a post
          </button>
        </div>
      )}

      <div className="space-y-6">
        {groups.map((g) => {
          const late = g.posts.filter((p) => dayKey(p.at) < today).length;
          return (
            <section key={g.id || "none"} aria-label={g.name}>
              <h2 className="mb-2 flex items-center gap-2 max-sm:px-1">
                <span className="size-3 rounded-full" style={{ background: g.color }} />
                <span className="font-display text-[1.625rem] uppercase leading-none text-ink">{g.name}</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-500 ring-1 ring-slate-200">{g.posts.length}</span>
                {late > 0 && <span className="rounded-full bg-clay-soft px-2 py-0.5 text-[11px] font-bold text-clay">{late} overdue</span>}
              </h2>
              <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 xl:grid-cols-3">
                {g.posts.map((p) => (
                  <li key={p.id}>{card(p)}</li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {done.length > 0 && (
        <details className="mt-8 rounded-2xl bg-white/70 ring-1 ring-slate-200">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-600">
            <CircleCheck className="size-4 text-sage" /> Done today ({done.length})
          </summary>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3 pt-0 md:grid-cols-2 xl:grid-cols-3">
            {done.map((p) => (
              <li key={p.id}>{card(p)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
