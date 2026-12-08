import type { ReactNode } from "react";
import { Camera, CircleAlert, CircleCheck, Flag, Link2, TriangleAlert, Users, CalendarDays } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { getCommandCenter, type CcClient, type CcInvoice, type CcItem, type CcTeam, type CommandCenter } from "@/lib/command-center";
import { STUDIO_TZ } from "@/lib/calendar-time";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "Command Center" };

// Admin home. Read-only: everything shown here comes from the cc_* tables,
// which Moe updates with SQL (docs/command-center.md). Nothing is hardcoded.

const DAY = 86_400_000;

const tone = {
  action: { bar: "bg-clay", text: "text-clay", soft: "bg-clay-soft text-clay", dot: "bg-clay" },
  heads_up: { bar: "bg-ochre", text: "text-ochre", soft: "bg-ochre-soft text-ochre", dot: "bg-ochre" },
  moving: { bar: "bg-sage", text: "text-sage", soft: "bg-sage-soft text-sage", dot: "bg-sage" },
  neutral: { bar: "bg-steel", text: "text-slate-brand", soft: "bg-cloud text-slate-brand", dot: "bg-steel" },
};

const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Today", "Tomorrow", "Yesterday", "Thu, Dec 11". */
function dayName(day: string, today: string) {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" };
  if (day.slice(0, 4) !== today.slice(0, 4)) opts.year = "numeric";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", opts);
}

function clock(t: string | null) {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m));
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: m ? "2-digit" : undefined, timeZone: "UTC" });
}

function stampLabel(iso: string) {
  return new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: STUDIO_TZ });
}

function invoiceState(i: CcInvoice, today: string): CcInvoice["status"] {
  if (i.status === "sent" && i.due_date && i.due_date < today) return "overdue";
  return i.status;
}

/** Does an item's client belong to this client card? ("Quality Furniture" -> "FurnitureLand / Quality Furniture") */
function sameClient(card: string, client: string | null) {
  if (!client) return false;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const c = norm(client);
  return [card, ...card.split("/")].some((part) => {
    const p = norm(part);
    return p && (p === c || p.includes(c) || c.includes(p));
  });
}

export default async function CommandCenterPage() {
  await requireAdmin();
  const cc = await getCommandCenter();

  return (
    <main>
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <p className="font-typewriter text-sm text-slate-500 max-sm:hidden">Studio</p>
          <h1 className="font-display text-[2.375rem] uppercase leading-none text-ink sm:text-5xl">Command Center</h1>
        </div>
        {cc && <Updated iso={cc.lastUpdated} now={cc.now} />}
      </header>
      {cc ? <Board cc={cc} /> : <NotSetUp />}
    </main>
  );
}

function Updated({ iso, now }: { iso: string | null; now: number }) {
  const stale = !iso || now - new Date(iso).getTime() > DAY;
  return (
    <p className="flex items-center gap-2 text-[13px] text-slate-500 sm:pb-1.5">
      <span className={`size-2 rounded-full ${stale ? "bg-ochre" : "bg-sage"}`} aria-hidden />
      {iso ? (
        <span>
          Updated <span className="font-semibold text-ink">{timeAgo(iso)}</span>
          <span className="max-sm:hidden"> · {stampLabel(iso)}</span>
        </span>
      ) : (
        <span>No updates yet</span>
      )}
    </p>
  );
}

function NotSetUp() {
  return (
    <div className="mt-6 rounded-[18px] bg-white p-6 text-[15px] text-slate-500 ring-1 ring-slate-200/80">
      <p className="font-semibold text-ink">The Command Center tables aren&apos;t set up yet.</p>
      <p className="mt-1">Run migration 0010_command_center.sql in Supabase, then this page fills in from the data.</p>
    </div>
  );
}

function Board({ cc }: { cc: CommandCenter }) {
  const { today } = cc;
  const by = (s: CcItem["section"]) => cc.items.filter((i) => i.section === s);
  const action = by("action");
  const heads = by("heads_up");
  const moving = by("moving");
  const upcoming = by("upcoming")
    .filter((i) => !i.due_date || i.due_date >= today)
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || (a.due_time ?? "").localeCompare(b.due_time ?? ""));

  const live = cc.invoices.map((i) => ({ ...i, state: invoiceState(i, today) }));
  const open = live.filter((i) => i.state === "sent" || i.state === "overdue");
  const overdue = live.filter((i) => i.state === "overdue");
  const month = today.slice(0, 7);
  const paidMonth = live.filter((i) => i.state === "paid" && i.paid_on?.startsWith(month));
  const sum = (l: { amount: number }[]) => l.reduce((n, i) => n + i.amount, 0);

  const glance = [
    { href: "#action", label: "Needs you", value: String(action.length), t: action.length ? tone.action : tone.neutral },
    { href: "#heads-up", label: "Heads ups", value: String(heads.length), t: heads.length ? tone.heads_up : tone.neutral },
    { href: "#money", label: "To collect", value: money(sum(open)), t: overdue.length ? tone.action : tone.neutral },
    { href: "#upcoming", label: "Next 7 days", value: String(upcoming.filter((i) => i.due_date && i.due_date <= addDays(today, 7)).length), t: tone.neutral },
  ];

  return (
    <div className="mt-5 space-y-7 sm:mt-7 sm:space-y-9">
      {/* The 10-second read. */}
      <nav aria-label="At a glance" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {glance.map((g) => (
          <a
            key={g.label}
            href={g.href}
            className="flex min-h-[76px] flex-col justify-between rounded-[18px] bg-white p-3.5 ring-1 ring-slate-200/80 transition-colors hover:bg-slate-50 sm:p-4"
          >
            <span className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-500">
              <span className={`size-2 rounded-full ${g.t.dot}`} aria-hidden />
              {g.label}
            </span>
            <span className={`text-[1.75rem] font-bold leading-none tabular-nums ${g.t === tone.neutral ? "text-ink" : g.t.text}`}>{g.value}</span>
          </a>
        ))}
      </nav>

      <div className="grid gap-7 [&>*]:min-w-0 lg:grid-cols-3 lg:gap-5">
        <ItemSection id="action" title="Needs my action now" items={action} t={tone.action} today={today} empty="Nothing needs you right now." icon={CircleAlert} />
        <ItemSection id="heads-up" title="Heads ups" items={heads} t={tone.heads_up} today={today} empty="No heads ups." icon={TriangleAlert} />
        <ItemSection id="moving" title="Moving or done" items={moving} t={tone.moving} today={today} empty="Nothing logged yet." icon={CircleCheck} limit={8} />
      </div>

      <Section id="clients" title="Clients" count={cc.clients.length}>
        {cc.clients.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cc.clients.map((c) => (
              <ClientCard key={c.client} c={c} items={cc.items} invoices={live} />
            ))}
          </div>
        ) : (
          <Empty>No client cards yet.</Empty>
        )}
      </Section>

      <div className="grid gap-7 lg:grid-cols-5 lg:gap-5">
        <div className="min-w-0 lg:col-span-3">
          <Section id="money" title="Money">
            <Money cc={cc} open={sum(open)} overdue={overdue} paidMonth={sum(paidMonth)} paidCount={paidMonth.length} live={live} month={month} />
          </Section>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Section id="upcoming" title="Upcoming" count={upcoming.length}>
            <Upcoming items={upcoming} today={today} />
          </Section>
        </div>
      </div>

      <Section id="team" title="Team status" count={cc.team.length}>
        {cc.team.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {cc.team.map((m) => (
              <TeamCard key={m.name} m={m} now={cc.now} />
            ))}
          </div>
        ) : (
          <Empty>No team members yet.</Empty>
        )}
      </Section>
    </div>
  );
}

function Section({ id, title, count, t, icon: Icon, children }: { id: string; title: string; count?: number; t?: typeof tone.action; icon?: typeof Flag; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 lg:scroll-mt-8">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-xl font-bold tracking-tight text-ink sm:mb-3 sm:px-0 sm:text-lg">
        {Icon && t && <Icon className={`size-[18px] ${t.text}`} strokeWidth={2.2} aria-hidden />}
        {title}
        {count ? <span className="text-[15px] font-semibold text-slate-400 tabular-nums">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-[18px] bg-white/60 px-4 py-3.5 text-[15px] text-slate-400 ring-1 ring-slate-200/70">{children}</p>;
}

function Due({ date, time, today, done }: { date: string | null; time?: string | null; today: string; done?: boolean }) {
  if (!date) return null;
  const late = !done && date < today;
  const soon = !done && !late && date <= addDays(today, 1);
  return (
    <span className={`whitespace-nowrap ${late ? "font-semibold text-clay" : soon ? "font-semibold text-ink" : ""}`}>
      {late ? "Overdue · " : ""}
      {dayName(date, today)}
      {time ? `, ${clock(time)}` : ""}
    </span>
  );
}

function ItemSection({
  id,
  title,
  items,
  t,
  today,
  empty,
  icon,
  limit = 50,
}: {
  id: string;
  title: string;
  items: CcItem[];
  t: typeof tone.action;
  today: string;
  empty: string;
  icon: typeof Flag;
  limit?: number;
}) {
  const shown = items.slice(0, limit);
  const rest = items.slice(limit);
  return (
    <Section id={id} title={title} count={items.length} t={t} icon={icon}>
      {items.length ? (
        <div className="overflow-hidden rounded-[18px] bg-white ring-1 ring-slate-200/80">
          <ul className="divide-y divide-slate-200/70">
            {shown.map((i) => (
              <ItemRow key={i.id} i={i} t={t} today={today} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="group border-t border-slate-200/70">
              <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold text-slate-brand group-open:hidden">
                Show {rest.length} more
              </summary>
              <ul className="divide-y divide-slate-200/70">
                {rest.map((i) => (
                  <ItemRow key={i.id} i={i} t={t} today={today} />
                ))}
              </ul>
            </details>
          )}
        </div>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </Section>
  );
}

function ItemRow({ i, t, today }: { i: CcItem; t: typeof tone.action; today: string }) {
  const done = /^(done|complete|completed|closed)$/i.test(i.status ?? "");
  const meta = [
    i.due_date ? <Due key="d" date={i.due_date} time={i.due_time} today={today} done={done || i.section === "moving"} /> : null,
    i.owner ? <span key="o">{i.owner}</span> : null,
    i.status ? (
      <span key="s" className={`rounded-full px-2 py-px text-[11px] font-semibold ${done ? tone.moving.soft : "bg-cloud text-slate-brand"}`}>
        {i.status}
      </span>
    ) : null,
  ].filter(Boolean);
  return (
    <li className="relative flex gap-3 px-4 py-3">
      <span className={`absolute inset-y-3 left-0 w-[3px] rounded-r-full ${i.priority === 1 ? t.bar : "bg-transparent"}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug text-ink">
          {i.client && <span className={`font-bold ${t.text}`}>{i.client}</span>}
          {i.client && <span className="text-slate-300"> · </span>}
          <span className="font-semibold">{i.title}</span>
          {i.priority === 1 && <span className="sr-only"> (top priority)</span>}
        </p>
        {i.detail && <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-sm leading-snug text-slate-500">{i.detail}</p>}
        {meta.length > 0 && <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-slate-500">{meta}</p>}
      </div>
      {i.link && (
        <a
          href={i.link}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open link for ${i.title}`}
          className="-my-1 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-ink"
        >
          <Link2 className="size-[18px]" />
        </a>
      )}
    </li>
  );
}

const health = {
  good: { label: "On track", t: tone.moving },
  watch: { label: "Watch", t: tone.heads_up },
  at_risk: { label: "At risk", t: tone.action },
};

function ClientCard({ c, items, invoices }: { c: CcClient; items: CcItem[]; invoices: (CcInvoice & { state: CcInvoice["status"] })[] }) {
  const h = health[c.health] ?? health.good;
  const mine = items.filter((i) => sameClient(c.client, i.client));
  const needs = mine.filter((i) => i.section === "action").length;
  const heads = mine.filter((i) => i.section === "heads_up").length;
  const owed = invoices.filter((i) => sameClient(c.client, i.client) && (i.state === "sent" || i.state === "overdue"));
  const openSum = owed.reduce((n, i) => n + i.amount, 0);
  const lateSum = owed.filter((i) => i.state === "overdue").reduce((n, i) => n + i.amount, 0);
  return (
    <article className="flex flex-col rounded-[18px] bg-white p-4 ring-1 ring-slate-200/80 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] font-bold leading-tight text-ink">{c.client}</h3>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${h.t.soft}`}>
          <span className={`size-1.5 rounded-full ${h.t.dot}`} aria-hidden />
          {h.label}
        </span>
      </div>
      {(needs > 0 || heads > 0 || owed.length > 0) && (
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] font-semibold">
          {needs > 0 && <span className="text-clay">{needs} need{needs === 1 ? "s" : ""} you</span>}
          {heads > 0 && <span className="text-ochre">{heads} heads up</span>}
          {lateSum > 0 && <span className="text-clay">{money(lateSum)} overdue</span>}
          {openSum > lateSum && <span className="text-slate-500">{money(openSum - lateSum)} {lateSum ? "not yet due" : "open"}</span>}
        </p>
      )}
      {c.summary && <p className="mt-2 text-sm leading-snug text-slate-600">{c.summary}</p>}
      <Bullets title="Current issues" lines={c.issues} dot={tone.heads_up.dot} />
      <Bullets title="Next steps" lines={c.next_steps} dot="bg-slate-brand" />
      {!c.summary && !c.issues.length && !c.next_steps.length && <p className="mt-2 text-sm text-slate-400">No notes yet.</p>}
      <p className="mt-auto pt-3 text-xs text-slate-400">Updated {timeAgo(c.updated_at)}</p>
    </article>
  );
}

function Bullets({ title, lines, dot }: { title: string; lines: string[]; dot: string }) {
  const list = lines.filter((l) => l && l.trim());
  if (!list.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{title}</p>
      <ul className="mt-1 space-y-1">
        {list.map((l, n) => (
          <li key={n} className="flex gap-2 text-sm leading-snug text-ink">
            <span className={`mt-[7px] size-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />
            <span className="min-w-0">{l}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const invoiceChip: Record<CcInvoice["status"], string> = {
  overdue: tone.action.soft,
  sent: "bg-cloud text-slate-brand",
  draft: "bg-slate-100 text-slate-400",
  paid: tone.moving.soft,
  void: "bg-slate-100 text-slate-400",
};
const invoiceWord: Record<CcInvoice["status"], string> = { overdue: "Overdue", sent: "Sent", draft: "Draft", paid: "Paid", void: "Void" };

function Money({
  cc,
  open,
  overdue,
  paidMonth,
  paidCount,
  live,
  month,
}: {
  cc: CommandCenter;
  open: number;
  overdue: CcInvoice[];
  paidMonth: number;
  paidCount: number;
  live: (CcInvoice & { state: CcInvoice["status"] })[];
  month: string;
}) {
  const monthName = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
  // Per client: open invoices, drafts, and anything paid this month.
  const relevant = live.filter((i) => i.state !== "paid" || i.paid_on?.startsWith(month));
  const groups = [...new Set(relevant.map((i) => i.client))]
    .map((client) => {
      const list = relevant
        .filter((i) => i.client === client)
        .sort((a, b) => ["overdue", "sent", "draft", "paid"].indexOf(a.state) - ["overdue", "sent", "draft", "paid"].indexOf(b.state));
      const owed = list.filter((i) => i.state === "sent" || i.state === "overdue").reduce((n, i) => n + i.amount, 0);
      return { client, list, owed, late: list.some((i) => i.state === "overdue") };
    })
    .sort((a, b) => Number(b.late) - Number(a.late) || b.owed - a.owed || a.client.localeCompare(b.client));

  const tiles = [
    { label: "Still to collect", value: money(open), note: overdue.length ? `${money(overdue.reduce((n, i) => n + i.amount, 0))} overdue` : "Nothing overdue", late: overdue.length > 0 },
    { label: `Paid in ${monthName}`, value: money(paidMonth), note: `${paidCount} invoice${paidCount === 1 ? "" : "s"}`, late: false },
    ...cc.metrics.map((m) => ({ label: m.label, value: m.value, note: m.note ?? "", late: false })),
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-[18px] bg-white p-3.5 ring-1 ring-slate-200/80 last:odd:col-span-2 sm:p-4">
            <p className="truncate text-[13px] font-semibold text-slate-500">{t.label}</p>
            <p className="mt-1 text-2xl font-bold leading-tight tabular-nums text-ink">{t.value}</p>
            {t.note && <p className={`mt-0.5 truncate text-xs ${t.late ? "font-semibold text-clay" : "text-slate-400"}`}>{t.note}</p>}
          </div>
        ))}
      </div>
      {groups.length ? (
        <div className="overflow-hidden rounded-[18px] bg-white ring-1 ring-slate-200/80">
          <ul className="divide-y divide-slate-200/70">
            {groups.map((g) => (
              <li key={g.client} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-[15px] font-bold text-ink">{g.client}</p>
                  {g.owed > 0 && <p className={`shrink-0 text-[15px] font-bold tabular-nums ${g.late ? "text-clay" : "text-ink"}`}>{money(g.owed)}</p>}
                </div>
                <ul className="mt-1.5 space-y-1.5">
                  {g.list.map((i) => (
                    <li key={i.id} className="flex items-center gap-2.5 text-[13px] text-slate-500">
                      <span className={`w-[62px] shrink-0 rounded-full py-px text-center text-[11px] font-semibold ${invoiceChip[i.state]}`}>{invoiceWord[i.state]}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {i.label || "Invoice"}
                        {i.state === "paid" && i.paid_on ? ` · paid ${dayName(i.paid_on, cc.today)}` : i.due_date ? ` · due ${dayName(i.due_date, cc.today)}` : ""}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink">{money(i.amount)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Empty>No invoices yet.</Empty>
      )}
    </div>
  );
}

const kindIcon = { shoot: Camera, meeting: Users, deadline: Flag, other: CalendarDays };

function Upcoming({ items, today }: { items: CcItem[]; today: string }) {
  if (!items.length) return <Empty>Nothing on the books.</Empty>;
  const days = [...new Set(items.map((i) => i.due_date ?? ""))];
  return (
    <div className="overflow-hidden rounded-[18px] bg-white ring-1 ring-slate-200/80">
      {days.map((d) => (
        <div key={d || "later"}>
          <p className={`border-b border-slate-200/70 bg-slate-50/80 px-4 py-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] ${d === today ? "text-ink" : "text-slate-400"}`}>
            {d ? dayName(d, today) : "No date yet"}
          </p>
          <ul className="divide-y divide-slate-200/70">
            {items
              .filter((i) => (i.due_date ?? "") === d)
              .map((i) => {
                const Icon = kindIcon[i.kind ?? "other"] ?? CalendarDays;
                return (
                  <li key={i.id} className="flex gap-3 px-4 py-3">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-cloud text-slate-brand">
                      <Icon className="size-4" strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-snug text-ink">
                        {i.client && <span className="font-bold">{i.client}</span>}
                        {i.client && <span className="text-slate-300"> · </span>}
                        <span className="font-semibold">{i.title}</span>
                      </p>
                      <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-[13px] text-slate-500">
                        {i.due_time && <span className="font-semibold text-ink">{clock(i.due_time)}</span>}
                        {i.kind && i.kind !== "other" && <span className="capitalize">{i.kind}</span>}
                        {i.owner && <span>{i.owner}</span>}
                      </p>
                      {i.detail && <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-slate-500">{i.detail}</p>}
                    </div>
                    {i.link && (
                      <a
                        href={i.link}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open link for ${i.title}`}
                        className="-my-1 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-ink"
                      >
                        <Link2 className="size-[18px]" />
                      </a>
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}

const teamState = {
  ok: { label: "OK", t: tone.moving },
  working: { label: "Working", t: tone.neutral },
  blocked: { label: "Blocked", t: tone.action },
  offline: { label: "Offline", t: tone.neutral },
};

function TeamCard({ m, now }: { m: CcTeam; now: number }) {
  const s = teamState[m.state] ?? teamState.ok;
  const stale = now - new Date(m.updated_at).getTime() > DAY;
  return (
    <article className="rounded-[18px] bg-white p-4 ring-1 ring-slate-200/80">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-bold text-ink">{m.name}</h3>
          {m.role && <p className="truncate text-[13px] text-slate-500">{m.role}</p>}
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.t.soft}`}>
          <span className={`size-1.5 rounded-full ${s.t.dot} ${m.state === "working" ? "animate-pulse" : ""}`} aria-hidden />
          {s.label}
        </span>
      </div>
      {m.status && <p className="mt-2 line-clamp-3 text-sm leading-snug text-ink">{m.status}</p>}
      <p className={`mt-2 text-xs ${stale ? "font-semibold text-ochre" : "text-slate-400"}`}>Last update {timeAgo(m.updated_at)}</p>
    </article>
  );
}
