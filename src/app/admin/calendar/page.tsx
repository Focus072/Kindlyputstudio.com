import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ContentCalendar, type CalView } from "@/components/admin/calendar/ContentCalendar";
import { getAdminSession, requireAdmin } from "@/lib/auth";
import type { CalPost } from "@/lib/calendar";
import { adminNames, loadClients, loadOutstanding, loadRange } from "@/lib/calendar-data";
import { addDays, dayKey, daysRange, gridRange, isDayKey, isMonthKey, weekDays } from "@/lib/calendar-time";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Content calendar" };

const VIEWS: CalView[] = ["today", "week", "month"];

export default async function CalendarPage({ searchParams }: PageProps<"/admin/calendar">) {
  await requireAdmin();
  const sp = await searchParams;
  const today = dayKey(new Date());
  const saved = (await cookies()).get("kp-cal-view")?.value;
  const view: CalView = VIEWS.includes(sp.view as CalView) ? (sp.view as CalView) : VIEWS.includes(saved as CalView) ? (saved as CalView) : "week";
  const anchor = isDayKey(sp.d) ? sp.d : isMonthKey(sp.m) ? (today.startsWith(sp.m) ? today : `${sp.m}-01`) : today;
  const month = view === "week" ? anchor.slice(0, 7) : isMonthKey(sp.m) ? sp.m : anchor.slice(0, 7);
  const week = weekDays(anchor);

  const main = view === "week" ? daysRange(week[0], week[6]) : view === "month" ? gridRange(month) : daysRange(addDays(today, -14), addDays(today, 1));
  // The summary cards always cover the last two weeks through next week.
  const now = daysRange(addDays(today, -14), addDays(today, 7));

  const session = await getAdminSession();
  const [{ clients, ready }, mainData, nowData, admins, meRow, older] = await Promise.all([
    loadClients(),
    loadRange(main.start, main.end),
    loadRange(now.start, now.end),
    adminNames(),
    session ? supabaseAdmin().from("admin_users").select("display_name").eq("id", session.userId).maybeSingle() : null,
    // Overdue posts older than the summary window still belong in Post today.
    loadOutstanding(now.start),
  ]);
  const merged = new Map<string, CalPost>();
  for (const p of [...older, ...mainData.posts, ...nowData.posts]) merged.set(p.id, p);
  const posts = [...merged.values()].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <ContentCalendar
      view={view}
      month={month}
      anchor={anchor}
      today={today}
      clients={clients}
      posts={posts}
      dbReady={ready && mainData.ok}
      me={String(meRow?.data?.display_name ?? "").trim()}
      admins={admins}
      initialClient={typeof sp.c === "string" ? sp.c : null}
      initialStatus={typeof sp.s === "string" ? sp.s : null}
    />
  );
}
