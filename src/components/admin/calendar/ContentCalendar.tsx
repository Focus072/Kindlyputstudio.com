"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarCheck2, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Hourglass, LayoutGrid, Lightbulb, Plus, Settings, X } from "lucide-react";
import { movePost } from "@/app/admin/calendar/actions";
import { type CalClient, type CalPost, type CalStatus, STATUS_DOT, STATUS_LABEL, UNASSIGNED, UNASSIGNED_COLOR, isEditable } from "@/lib/calendar";
import { addDays, addMonths, dayKey, dayLabel, monthGrid, monthLabel, timeLabel, weekDays, weekLabel } from "@/lib/calendar-time";
import { PlatformIcon } from "./PlatformIcon";
import { PostCard } from "./PostCard";
import { type EditorSeed, PostEditor } from "./PostEditor";
import { PostToday } from "./PostToday";

export type CalView = "today" | "week" | "month";

type Props = {
  view: CalView;
  month: string;
  anchor: string;
  today: string;
  clients: CalClient[];
  posts: CalPost[];
  dbReady: boolean;
  me: string;
  admins: string[];
  initialClient: string | null;
  initialStatus: string | null;
};

type StatusFilter = "all" | "open" | CalStatus;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CLIENT_KEY = "kp-calendar-client";
const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "open", label: "Not posted yet" },
  { id: "idea", label: "Ideas" },
  { id: "draft", label: "Drafts" },
  { id: "waiting_approval", label: "Waiting approval" },
  { id: "approved", label: "Approved" },
  { id: "posted", label: "Posted" },
  { id: "skipped", label: "Skipped" },
];

export function ContentCalendar(props: Props) {
  return <Calendar key={`${props.view}-${props.view === "week" ? props.anchor : props.month}`} {...props} />;
}

function rememberView(v: CalView) {
  document.cookie = `kp-cal-view=${v}; path=/admin; max-age=31536000; samesite=lax`;
}

function matchesStatus(p: CalPost, f: StatusFilter) {
  if (f === "all") return true;
  if (f === "open") return p.status !== "posted" && p.status !== "skipped";
  return p.status === f;
}

function Calendar({ view, month, anchor, today, clients, posts, dbReady, me, admins, initialClient, initialStatus }: Props) {
  const router = useRouter();
  const [client, setClient] = useState<string>(initialClient && (initialClient === UNASSIGNED || clients.some((c) => c.id === initialClient)) ? initialClient : "all");
  const [status, setStatus] = useState<StatusFilter>(STATUS_FILTERS.some((s) => s.id === initialStatus) ? (initialStatus as StatusFilter) : "all");
  const [selected, setSelected] = useState(today.startsWith(month) ? today : view === "week" ? anchor : `${month}-01`);
  const [editor, setEditor] = useState<{ post: CalPost | null; seed?: EditorSeed } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (initialClient) return;
    try {
      const saved = localStorage.getItem(CLIENT_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore after hydration
      if (saved && (saved === UNASSIGNED || clients.some((c) => c.id === saved))) setClient(saved);
    } catch {
      /* ignore */
    }
  }, [initialClient, clients]);

  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    railRef.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [client]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  function syncUrl(key: string, value: string | null) {
    const u = new URL(window.location.href);
    if (value) u.searchParams.set(key, value);
    else u.searchParams.delete(key);
    window.history.replaceState(null, "", u.toString());
  }

  function pickClient(id: string) {
    setClient(id);
    try {
      if (id === "all") localStorage.removeItem(CLIENT_KEY);
      else localStorage.setItem(CLIENT_KEY, id);
    } catch {
      /* ignore */
    }
    syncUrl("c", id === "all" ? null : id);
  }

  function pickStatus(s: StatusFilter) {
    setStatus(s);
    syncUrl("s", s === "all" ? null : s);
  }

  const byId = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const clientOf = (p: { clientId: string | null }) => (p.clientId && byId.has(p.clientId) ? p.clientId : UNASSIGNED);
  const colorOf = (id: string) => byId.get(id)?.color ?? UNASSIGNED_COLOR;

  const withMoves = useMemo(() => posts.map((p) => (moved[p.id] ? { ...p, at: moved[p.id] } : p)), [posts, moved]);
  const scoped = useMemo(() => withMoves.filter((p) => client === "all" || clientOf(p) === client), // eslint-disable-next-line react-hooks/exhaustive-deps
    [withMoves, client, byId]);
  const shown = useMemo(() => scoped.filter((p) => matchesStatus(p, status)), [scoped, status]);
  const byDay = useMemo(() => {
    const m = new Map<string, CalPost[]>();
    for (const p of shown) {
      const k = dayKey(p.at);
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const list of m.values()) list.sort((a, b) => a.at.localeCompare(b.at));
    return m;
  }, [shown]);

  // Quick numbers across the loaded range (respecting the client filter).
  const summary = useMemo(() => {
    const due = scoped.filter((p) => dayKey(p.at) <= today && (p.status === "approved" || p.status === "waiting_approval" || p.status === "draft"));
    const dueToday = scoped.filter((p) => dayKey(p.at) === today && p.status !== "skipped");
    const waiting = scoped.filter((p) => p.status === "waiting_approval");
    const weekEnd = addDays(today, 7);
    const upcoming = scoped.filter((p) => dayKey(p.at) > today && dayKey(p.at) <= weekEnd && p.status !== "skipped");
    return { due, dueToday, waiting, upcoming, late: due.filter((p) => dayKey(p.at) < today) };
  }, [scoped, today]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of withMoves) m.set(clientOf(p), (m.get(clientOf(p)) ?? 0) + 1);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withMoves, byId]);
  const hasUnassigned = posts.some((p) => clientOf(p) === UNASSIGNED);

  // Navigation ---------------------------------------------------------------
  const week = weekDays(anchor);
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams(extra);
    if (client !== "all") p.set("c", client);
    if (status !== "all") p.set("s", status);
    return `/admin/calendar?${p.toString()}`;
  };
  const prevHref = view === "week" ? qs({ view, d: addDays(anchor, -7) }) : qs({ view, m: addMonths(month, -1) });
  const nextHref = view === "week" ? qs({ view, d: addDays(anchor, 7) }) : qs({ view, m: addMonths(month, 1) });
  const isCurrent = view === "week" ? week.includes(today) : today.startsWith(month);
  const rangeLabel = view === "week" ? weekLabel(week) : monthLabel(month);
  const inRange = shown.filter((p) => (view === "week" ? week.includes(dayKey(p.at)) : dayKey(p.at).startsWith(month)));

  function setView(v: CalView) {
    rememberView(v);
    if (v === "today") return router.push(qs({ view: v }));
    router.push(v === "week" ? qs({ view: v, d: view === "week" ? anchor : today.startsWith(month) ? today : `${month}-01` }) : qs({ view: v, m: view === "week" ? anchor.slice(0, 7) : month }));
  }

  function newPost(date = selected) {
    setEditor({ post: null, seed: { date: date >= today ? date : today, clientId: client !== "all" && client !== UNASSIGNED ? client : null } });
  }

  async function drop(day: string) {
    const p = shown.find((x) => x.id === dragId);
    setDragId(null);
    setDropDay(null);
    if (!p || dayKey(p.at) === day) return;
    const target = new Date(new Date(p.at).getTime() + (Date.parse(`${day}T12:00:00Z`) - Date.parse(`${dayKey(p.at)}T12:00:00Z`))).toISOString();
    setMoved((m) => ({ ...m, [p.id]: target }));
    const r = await movePost(p.id, day);
    if (!r.ok) {
      setMoved((m) => {
        const n = { ...m };
        delete n[p.id];
        return n;
      });
      setToast(r.error);
    } else {
      setToast(`Moved to ${dayLabel(day, { weekday: "short", month: "short", day: "numeric" })}.`);
      router.refresh();
    }
  }

  const dropProps = (k: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      setDropDay(k);
    },
    onDragLeave: () => setDropDay((d) => (d === k ? null : d)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      drop(k);
    },
  });
  const dragProps = (p: CalPost) =>
    isEditable(p)
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData("text/plain", p.id);
            e.dataTransfer.effectAllowed = "move";
            setDragId(p.id);
          },
          onDragEnd: () => {
            setDragId(null);
            setDropDay(null);
          },
        }
      : {};

  const card = (p: CalPost, showDate = false) => (
    <PostCard
      key={p.id}
      post={p}
      client={byId.get(p.clientId ?? "") ?? null}
      me={me}
      admins={admins}
      showDate={showDate}
      onEdit={() => (setOpenId(null), setEditor({ post: p }))}
      onToast={setToast}
    />
  );
  const openPost = posts.find((p) => p.id === openId) ?? null;

  const chips = [
    ...clients.map((c) => ({ id: c.id, name: c.name, color: c.color })),
    ...(hasUnassigned ? [{ id: UNASSIGNED, name: "No client", color: UNASSIGNED_COLOR }] : []),
  ];
  const activeClient = chips.find((c) => c.id === client);

  return (
    <main>
      {/* Header */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-typewriter text-sm text-slate-500 max-sm:hidden">What&rsquo;s going out</p>
          <h1 className="font-display text-[2.375rem] uppercase leading-none text-ink sm:text-5xl">Calendar</h1>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
          <Link
            href={`/admin/calendar/ideas${client !== "all" && client !== UNASSIGNED ? `?c=${client}` : ""}`}
            title="Share a client's calendar and ideas board"
            aria-label="Client plans"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 hover:border-ink hover:text-ink max-sm:size-10 max-sm:border-0 max-sm:bg-transparent max-sm:px-0 max-sm:text-ink max-sm:active:bg-slate-200/70"
          >
            <Lightbulb className="size-[19px] sm:size-4" /> <span className="hidden sm:inline">Client plans</span>
          </Link>
          <Link
            href="/admin/calendar/settings"
            aria-label="Calendar settings"
            className="inline-flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:border-ink hover:text-ink max-sm:size-10 max-sm:border-0 max-sm:bg-transparent max-sm:text-ink max-sm:active:bg-slate-200/70"
          >
            <Settings className="size-[19px] sm:size-5" />
          </Link>
          <button
            onClick={() => newPost(view === "today" || isCurrent ? today : selected)}
            disabled={!dbReady}
            aria-label="New post"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-slate-brand disabled:opacity-40 max-sm:ml-1.5 max-sm:size-11 max-sm:px-0"
          >
            <Plus className="size-5 sm:size-4" strokeWidth={2.4} /> <span className="max-sm:hidden">New post</span>
          </button>
        </div>
      </div>

      {!dbReady && <Notice>The calendar&rsquo;s database update hasn&rsquo;t run yet, so posts can&rsquo;t be saved.</Notice>}

      {/* Client filter */}
      {chips.length > 0 && (
        <nav ref={railRef} aria-label="Filter by client" className="-mx-4 mt-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:mt-5 sm:px-0">
          <div className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap sm:gap-2">
            <Chip active={client === "all"} onClick={() => pickClient("all")} label="All clients" count={posts.length} />
            {chips.map((c) => (
              <Chip key={c.id} active={client === c.id} onClick={() => pickClient(c.id)} label={c.name} color={c.color} count={counts.get(c.id) ?? 0} />
            ))}
          </div>
        </nav>
      )}

      {/* Right now */}
      <section aria-label="Right now" className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-2xl bg-slate-200/80 ring-1 ring-slate-200/80 sm:mt-4 sm:gap-3 sm:overflow-visible sm:rounded-none sm:bg-transparent sm:ring-0">
        <Stat
          icon={<CalendarCheck2 className="size-4" />}
          label="Post today"
          value={`${summary.due.length}`}
          detail={summary.late.length ? `${summary.late.length} overdue` : summary.dueToday.length ? `${summary.dueToday.filter((p) => p.status === "posted").length} of ${summary.dueToday.length} done` : "All caught up"}
          warn={summary.late.length > 0}
          active={view === "today"}
          onClick={() => setView("today")}
        />
        <Stat
          icon={<Hourglass className="size-4" />}
          label="To approve"
          value={`${summary.waiting.length}`}
          detail={summary.waiting.length ? "Tap to see them" : "Nothing waiting"}
          active={status === "waiting_approval"}
          onClick={() => pickStatus(status === "waiting_approval" ? "all" : "waiting_approval")}
        />
        <Stat icon={<CalendarRange className="size-4" />} label="Next 7 days" value={`${summary.upcoming.length}`} detail="planned" onClick={() => router.push(qs({ view: "week", d: today }))} />
      </section>

      {/* View switch, range and status filter */}
      <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-2.5 sm:mt-4 sm:rounded-3xl sm:bg-white sm:p-2 sm:shadow-sm sm:ring-1 sm:ring-slate-200">
        <div role="radiogroup" aria-label="View" className="flex shrink-0 rounded-full bg-slate-100 p-1 max-sm:w-full max-sm:rounded-[10px] max-sm:bg-slate-200/70 max-sm:p-0.5">
          {(
            [
              { id: "today", label: "Post today", icon: CalendarCheck2 },
              { id: "week", label: "Week", icon: CalendarRange },
              { id: "month", label: "Month", icon: LayoutGrid },
            ] as const
          ).map((v) => (
            <button
              key={v.id}
              role="radio"
              aria-checked={view === v.id}
              onClick={() => view !== v.id && setView(v.id)}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold max-sm:flex-1 max-sm:rounded-lg max-sm:text-[13px] ${view === v.id ? "bg-white text-ink shadow-sm" : "text-slate-500 hover:text-ink"}`}
            >
              <v.icon className="size-4 max-sm:hidden" />
              {v.label}
            </button>
          ))}
        </div>

        {view !== "today" && (
          <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:gap-1">
            <Link href={prevHref} aria-label={view === "week" ? "Previous week" : "Previous month"} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-100 max-sm:-ml-2">
              <ChevronLeft className="size-5" />
            </Link>
            <div className="min-w-0 sm:px-1">
              <p className="truncate font-display text-[1.5rem] uppercase leading-none text-ink sm:text-[1.75rem]">{rangeLabel}</p>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {inRange.length} post{inRange.length === 1 ? "" : "s"}
                {activeClient ? ` · ${activeClient.name}` : ""}
              </p>
            </div>
            <Link href={nextHref} aria-label={view === "week" ? "Next week" : "Next month"} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-slate-100">
              <ChevronRight className="size-5" />
            </Link>
            {!isCurrent && (
              <Link href={qs({ view })} className="ml-1 inline-flex h-9 shrink-0 items-center rounded-full border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:border-ink hover:text-ink">
                Today
              </Link>
            )}
          </div>
        )}
      </div>

      {view !== "today" && (
        <div className="-mx-4 mt-2.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <div role="radiogroup" aria-label="Status" className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s.id}
                role="radio"
                aria-checked={status === s.id}
                onClick={() => pickStatus(s.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${status === s.id ? "bg-ink text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-ink"}`}
              >
                {s.id !== "all" && s.id !== "open" && <span className={`size-2 rounded-full ${STATUS_DOT[s.id]} ${status === s.id ? "ring-1 ring-white/60" : ""}`} />}
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Views */}
      {view === "today" && <PostToday today={today} posts={scoped} clients={clients} card={(p) => card(p, true)} onNew={() => newPost(today)} />}

      {view === "week" && (
        <>
          <div className="mt-4 hidden overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200 lg:grid lg:grid-cols-7">
            {week.map((k, i) => {
              const items = byDay.get(k) ?? [];
              const past = k < today;
              return (
                <div key={k} id={`day-${k}`} {...dropProps(k)} className={`group flex min-h-[28rem] min-w-0 flex-col ${i ? "border-l border-slate-100" : ""} ${dropDay === k && dragId ? "bg-steel/30" : past ? "bg-slate-50/60" : ""}`}>
                  <div className={`flex items-center justify-between gap-1 border-b border-slate-100 px-2.5 py-2 ${k === today ? "bg-ink text-white" : ""}`}>
                    <span className="flex items-baseline gap-1.5">
                      <span className={`text-[11px] font-bold uppercase tracking-wider ${k === today ? "text-mist" : "text-slate-400"}`}>{WEEKDAYS[i]}</span>
                      <span className={`font-display text-2xl leading-none ${k === today ? "text-white" : past ? "text-slate-400" : "text-ink"}`}>{Number(k.slice(8))}</span>
                    </span>
                    {dbReady && (
                      <button
                        onClick={() => newPost(k)}
                        aria-label={`New post on ${dayLabel(k)}`}
                        className={`inline-flex size-7 items-center justify-center rounded-full opacity-0 transition group-hover:opacity-100 focus:opacity-100 ${k === today ? "hover:bg-white/15" : "hover:bg-slate-100"}`}
                      >
                        <Plus className="size-4" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-2">
                    {items.map((p) => (
                      <WeekTile key={p.id} post={p} clientName={byId.get(p.clientId ?? "")?.name ?? "No client"} color={colorOf(clientOf(p))} onOpen={() => setOpenId(p.id)} dragging={dragId === p.id} {...dragProps(p)} />
                    ))}
                    {!items.length && !past && dbReady && (
                      <button onClick={() => newPost(k)} className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-transparent text-xs font-semibold text-slate-300 hover:border-slate-300 hover:text-slate-500">
                        + Plan a post
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 space-y-5 lg:hidden">
            {week.map((k) => {
              const items = byDay.get(k) ?? [];
              const past = k < today;
              return (
                <section key={k} id={`day-m-${k}`} className="scroll-mt-24">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h2 className={`font-display text-[1.375rem] uppercase leading-none sm:text-2xl ${past ? "text-slate-400" : "text-ink"}`}>
                      {dayLabel(k, { weekday: "long", month: "short", day: "numeric" })}
                      {k === today && <span className="ml-2 rounded-full bg-ink px-2 py-0.5 align-middle font-sans text-[10px] font-bold text-white">TODAY</span>}
                    </h2>
                    {dbReady && (
                      <button onClick={() => newPost(k)} aria-label={`New post on ${dayLabel(k)}`} className="-my-1 inline-flex size-10 items-center justify-center rounded-full text-ink active:bg-slate-200/70 sm:size-9 sm:border sm:border-slate-200 sm:bg-white">
                        <Plus className="size-4" />
                      </button>
                    )}
                  </div>
                  {items.length ? (
                    <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
                      {items.map((p) => (
                        <li key={p.id}>{card(p)}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-2xl bg-white/60 px-4 py-2.5 text-sm text-slate-400">Nothing {past ? "went out" : "planned"}.</p>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      {view === "month" && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:mt-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
            <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400 max-sm:bg-white max-sm:text-[10px]">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-2 max-sm:py-1.5">
                  <span className="sm:hidden">{d[0]}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {monthGrid(month).flat().map((k, i) => {
                const items = byDay.get(k) ?? [];
                const outside = !k.startsWith(month);
                const isSel = k === selected;
                return (
                  <div
                    key={k}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelected(k)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setSelected(k))}
                    {...dropProps(k)}
                    aria-label={`${dayLabel(k)}, ${items.length} post${items.length === 1 ? "" : "s"}`}
                    aria-pressed={isSel}
                    className={`relative flex min-h-[3.25rem] cursor-pointer flex-col items-stretch gap-1 border-slate-100 px-0.5 pb-1.5 pt-1 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-brand sm:min-h-28 sm:p-1.5 ${i % 7 ? "sm:border-l" : ""} ${i >= 7 ? "border-t" : ""} ${dropDay === k && dragId ? "bg-steel/40" : outside ? "sm:bg-slate-50/70" : "bg-white"} ${isSel ? "sm:z-[1] sm:ring-2 sm:ring-inset sm:ring-ink" : "hover:bg-slate-50"}`}
                  >
                    <span className={`flex size-8 items-center justify-center self-center rounded-full text-[15px] tabular-nums sm:hidden ${isSel ? "bg-ink font-semibold text-white" : k === today ? "font-bold text-ink ring-1 ring-ink/70" : outside ? "text-slate-300" : "text-ink"}`}>
                      {Number(k.slice(8))}
                    </span>
                    <span className={`hidden size-6 items-center justify-center self-start rounded-full text-xs font-bold sm:flex ${k === today ? "bg-ink text-white" : outside ? "text-slate-300" : "text-slate-600"}`}>{Number(k.slice(8))}</span>
                    {items.length > 0 && (
                      <span className="flex h-1.5 flex-wrap justify-center gap-[3px] overflow-hidden sm:hidden">
                        {items.slice(0, 3).map((p) => (
                          <span key={p.id} className="size-1.5 rounded-full" style={{ background: colorOf(clientOf(p)), opacity: outside ? 0.5 : 1 }} />
                        ))}
                      </span>
                    )}
                    <span className={`hidden flex-col gap-1 sm:flex ${outside ? "opacity-50" : ""}`}>
                      {items.slice(0, 3).map((p) => {
                        const c = colorOf(clientOf(p));
                        return (
                          <span
                            key={p.id}
                            {...dragProps(p)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelected(k);
                              setOpenId(p.id);
                            }}
                            className={`flex min-w-0 items-center gap-1 rounded-md border-l-[3px] px-1 py-0.5 text-[11px] leading-tight text-ink hover:brightness-95 ${p.status === "skipped" ? "line-through opacity-60" : ""} ${isEditable(p) ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${dragId === p.id ? "opacity-40" : ""}`}
                            style={{ borderLeftColor: c, background: `${c}1f` }}
                            title={`${byId.get(p.clientId ?? "")?.name ?? "No client"} · ${STATUS_LABEL[p.status]} · ${timeLabel(p.at)}`}
                          >
                            <span className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT[p.status]}`} />
                            <span className="min-w-0 truncate font-semibold">{byId.get(p.clientId ?? "")?.name ?? "No client"}</span>
                          </span>
                        );
                      })}
                      {items.length > 3 && <span className="px-1 text-[11px] font-semibold text-slate-500">+{items.length - 3} more</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <section aria-live="polite" className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none max-sm:ring-0 lg:sticky lg:top-24">
            <div className="flex items-center justify-between gap-2 max-sm:px-1">
              <h2 className="font-display text-2xl uppercase leading-none text-ink max-sm:text-[1.375rem]">{dayLabel(selected)}</h2>
              <button onClick={() => newPost(selected)} disabled={!dbReady} aria-label="New post on this day" className="inline-flex size-9 items-center justify-center rounded-full bg-ink text-white hover:bg-slate-brand disabled:opacity-40 max-sm:size-10 max-sm:bg-transparent max-sm:text-ink">
                <Plus className="size-5 sm:size-4" />
              </button>
            </div>
            {(byDay.get(selected) ?? []).length === 0 ? (
              <button onClick={() => newPost(selected)} disabled={!dbReady} className="mt-4 flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500 hover:border-ink hover:text-ink max-sm:mt-2.5 max-sm:border-0 max-sm:bg-white max-sm:py-6 max-sm:ring-1 max-sm:ring-slate-200/80">
                <CalendarDays className="size-6 text-slate-300" />
                Nothing planned. Tap to add a post.
              </button>
            ) : (
              <ul className="mt-3 min-w-0 space-y-3 max-sm:mt-2.5">
                {(byDay.get(selected) ?? []).map((p) => (
                  <li key={p.id}>{card(p)}</li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {toast && (
        <p role="status" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-center text-sm font-semibold text-white shadow-xl sm:bottom-6">
          {toast}
        </p>
      )}

      {openPost && (
        <PostSheet onClose={() => setOpenId(null)}>{card(openPost, true)}</PostSheet>
      )}
      {editor && <PostEditor post={editor.post} seed={editor.seed} clients={clients} onClose={() => setEditor(null)} onSaved={setToast} />}
    </main>
  );
}

function Chip({ active, onClick, label, color, count }: { active: boolean; onClick: () => void; label: string; color?: string; count: number }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold transition sm:text-sm ${active ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-slate-200/80 hover:ring-ink"}`}
    >
      {color ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} /> : <LayoutGrid className="size-4" />}
      <span className="whitespace-nowrap">{label}</span>
      <span className={`rounded-full px-1.5 text-[11px] font-bold ${active ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"}`}>{count}</span>
    </button>
  );
}

function Stat({ icon, label, value, detail, onClick, warn, active }: { icon: React.ReactNode; label: string; value: string; detail: string; onClick?: () => void; warn?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-w-0 p-3 text-left transition sm:rounded-2xl sm:p-4 sm:shadow-sm sm:ring-1 ${active ? "bg-ink text-white sm:ring-ink" : "bg-white active:bg-slate-50 sm:ring-slate-200 sm:hover:ring-ink"}`}
    >
      <span className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider sm:text-[11px] ${active ? "text-mist" : "text-slate-400"}`}>
        <span className="max-sm:hidden">{icon}</span> <span className="truncate">{label}</span>
      </span>
      <span className="mt-0.5 block font-display text-[1.75rem] leading-none sm:text-3xl">{value}</span>
      <span className={`mt-0.5 block truncate text-xs ${active ? "text-mist" : warn ? "font-semibold text-clay" : "text-slate-500"}`}>{detail}</span>
    </button>
  );
}

function WeekTile({
  post,
  clientName,
  color,
  onOpen,
  dragging,
  ...drag
}: {
  post: CalPost;
  clientName: string;
  color: string;
  onOpen: () => void;
  dragging: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      {...drag}
      className={`w-full overflow-hidden rounded-xl bg-white text-left ring-1 ring-slate-200 transition hover:shadow-md hover:ring-ink ${drag.draggable ? "cursor-grab active:cursor-grabbing" : ""} ${dragging ? "opacity-40" : ""} ${post.status === "skipped" ? "opacity-60" : ""}`}
      style={{ boxShadow: `inset 3px 0 0 ${color}` }}
    >
      <span className="block px-2.5 pt-2 text-[12px] font-bold leading-tight text-ink">
        <span className="line-clamp-1">{clientName}</span>
      </span>
      <span className="flex items-center gap-1 px-2.5 pb-1.5 pt-0.5">
        <span className="flex -space-x-1">
          {post.platforms.map((p) => (
            <PlatformIcon key={p} service={p} badge className="size-4" />
          ))}
        </span>
        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500">{timeLabel(post.at)}</span>
        <span className={`size-2 shrink-0 rounded-full ${STATUS_DOT[post.status]}`} title={STATUS_LABEL[post.status]} />
      </span>
      {post.thumb && (
        <span className="relative mx-2 block aspect-square overflow-hidden rounded-lg bg-slate-100">
          <img src={post.thumb} alt="" loading="lazy" className="size-full object-cover" />
          {post.media.length > 1 && <span className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-[10px] font-bold text-white">{post.media.length}</span>}
        </span>
      )}
      <span className={`block px-2.5 pb-2 pt-1.5 text-[11px] leading-snug text-slate-600 ${post.thumb ? "line-clamp-2" : "line-clamp-3"} ${post.status === "skipped" ? "line-through" : ""}`}>
        {post.caption || <span className="italic text-slate-400">No caption</span>}
      </span>
      <span className="block px-2.5 pb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">{STATUS_LABEL[post.status]}</span>
    </button>
  );
}

function PostSheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Post" onClick={(e) => e.stopPropagation()} className="relative max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-[#f6f7f8] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <div className="mb-2 flex justify-end">
          <button onClick={onClose} aria-label="Close" className="inline-flex size-9 items-center justify-center rounded-full bg-white text-slate-600 ring-1 ring-slate-200 hover:text-ink">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 rounded-2xl bg-ochre-soft px-4 py-3 text-sm text-ochre">{children}</p>;
}
