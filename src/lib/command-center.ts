import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { STUDIO_TZ } from "@/lib/calendar-time";

// Command Center data. Every word on /admin comes from the cc_* tables, which
// an outside agent keeps current with plain SQL (see docs/command-center.md).

export type CcSection = "action" | "heads_up" | "moving" | "upcoming";

export type CcItem = {
  id: string;
  section: CcSection;
  client: string | null;
  title: string;
  detail: string | null;
  status: string | null;
  priority: number;
  due_date: string | null;
  due_time: string | null;
  kind: "shoot" | "meeting" | "deadline" | "other" | null;
  owner: string | null;
  link: string | null;
  updated_at: string;
};

export type CcInvoice = {
  id: string;
  client: string;
  label: string | null;
  amount: number;
  status: "draft" | "sent" | "overdue" | "paid" | "void";
  issued_on: string | null;
  due_date: string | null;
  paid_on: string | null;
  note: string | null;
  updated_at: string;
};

export type CcClient = {
  client: string;
  health: "good" | "watch" | "at_risk";
  summary: string | null;
  issues: string[];
  next_steps: string[];
  updated_at: string;
};

export type CcTeam = {
  name: string;
  role: string | null;
  state: "ok" | "working" | "blocked" | "offline";
  status: string | null;
  updated_at: string;
};

export type CcMetric = { key: string; label: string; value: string; note: string | null; updated_at: string };

export type CommandCenter = {
  items: CcItem[];
  invoices: CcInvoice[];
  clients: CcClient[];
  team: CcTeam[];
  metrics: CcMetric[];
  lastUpdated: string | null;
  today: string;
  /** Server time when loaded (ms), for "stale" checks. */
  now: number;
};

const todayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: STUDIO_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's date (YYYY-MM-DD) in the studio's time zone. */
export function studioToday(now = new Date()) {
  return todayFmt.format(now);
}

/** Null when the tables are not there yet (migration 0010 not applied). */
export async function getCommandCenter(): Promise<CommandCenter | null> {
  const db = supabaseAdmin();
  const today = studioToday();
  const [items, invoices, clients, team, metrics] = await Promise.all([
    db
      .from("cc_items")
      .select("id, section, client, title, detail, status, priority, due_date, due_time, kind, owner, link, updated_at")
      .eq("archived", false)
      .order("priority")
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("updated_at", { ascending: false })
      .limit(500),
    // Only what the page uses: unpaid invoices, plus anything paid this month.
    db
      .from("cc_invoices")
      .select("id, client, label, amount, status, issued_on, due_date, paid_on, note, updated_at")
      .or(`status.in.(draft,sent,overdue),and(status.eq.paid,paid_on.gte.${today.slice(0, 7)}-01)`)
      .limit(2000),
    db.from("cc_clients").select("client, health, summary, issues, next_steps, updated_at").eq("active", true).order("sort").order("client"),
    db.from("cc_team").select("name, role, state, status, updated_at").order("sort").order("name"),
    db.from("cc_metrics").select("key, label, value, note, updated_at").order("sort").order("key"),
  ]);
  if (items.error || invoices.error || clients.error || team.error || metrics.error) return null;

  const all = [
    ...(items.data ?? []),
    ...(invoices.data ?? []),
    ...(clients.data ?? []),
    ...(team.data ?? []),
    ...(metrics.data ?? []),
  ] as { updated_at: string }[];
  const lastUpdated = all.reduce<string | null>((max, r) => (!max || r.updated_at > max ? r.updated_at : max), null);

  return {
    items: (items.data ?? []) as CcItem[],
    invoices: ((invoices.data ?? []) as CcInvoice[]).map((i) => ({ ...i, amount: Number(i.amount) })),
    clients: ((clients.data ?? []) as CcClient[]).map((c) => ({ ...c, issues: c.issues ?? [], next_steps: c.next_steps ?? [] })),
    team: (team.data ?? []) as CcTeam[],
    metrics: (metrics.data ?? []) as CcMetric[],
    lastUpdated,
    today,
    now: new Date().getTime(),
  };
}
