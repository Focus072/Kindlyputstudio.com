import "server-only";
import { type CalApproval, type CalClient, type CalMedia, type CalPost, type CalStatus, isPostPlatform } from "@/lib/calendar";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const POST_COLUMNS = "id, client_id, scheduled_at, platform, platforms, caption, notes, status, media, media_link, posted_links, posted_at";

export type PostRow = {
  id: string;
  client_id: string | null;
  scheduled_at: string;
  platform: string | null;
  platforms: string[] | null;
  caption: string | null;
  notes: string | null;
  status: string;
  media: unknown;
  media_link: string | null;
  posted_links: unknown;
  posted_at: string | null;
};

type ApprovalRow = { id: string; post_id: string; approver: string; decision: string; note: string | null; via: string; created_at: string };

export async function loadClients(): Promise<{ clients: CalClient[]; ready: boolean }> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("calendar_clients").select("id, name, color, approvers").order("name");
  if (error) {
    const { data: plain, error: e2 } = await db.from("calendar_clients").select("id, name, color").order("name");
    return { clients: ((plain ?? []) as CalClient[]).map((c) => ({ ...c, approvers: [] })), ready: !e2 };
  }
  return { clients: (data ?? []).map((c) => ({ id: c.id, name: c.name, color: c.color, approvers: (c.approvers as string[] | null) ?? [] })), ready: true };
}

function toMedia(v: unknown): CalMedia[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object" && typeof (m as { url?: unknown }).url === "string")
    .map((m) => ({ url: m.url as string, name: typeof m.name === "string" ? m.name : null, isVideo: !!m.isVideo, thumb: typeof m.thumb === "string" ? m.thumb : null }));
}

export function toPost(r: PostRow, approvals: CalApproval[] = []): CalPost {
  const platforms = (r.platforms?.length ? r.platforms : r.platform ? [r.platform] : []).filter(isPostPlatform);
  const media = toMedia(r.media);
  const first = media[0];
  const links = r.posted_links && typeof r.posted_links === "object" ? (r.posted_links as Record<string, unknown>) : {};
  return {
    id: r.id,
    clientId: r.client_id,
    at: r.scheduled_at,
    platforms,
    platform: platforms[0] ?? r.platform ?? "other",
    caption: r.caption ?? "",
    status: r.status as CalStatus,
    notes: r.notes,
    media,
    mediaLink: r.media_link,
    thumb: first ? first.thumb || (first.isVideo ? null : first.url) : null,
    isVideo: !!first?.isVideo,
    postedLinks: Object.fromEntries(Object.entries(links).filter(([k, v]) => isPostPlatform(k) && typeof v === "string")),
    postedAt: r.posted_at,
    approvals,
  };
}

async function approvalsFor(ids: string[]): Promise<Map<string, CalApproval[]>> {
  const m = new Map<string, CalApproval[]>();
  if (!ids.length) return m;
  const { data } = await supabaseAdmin()
    .from("calendar_post_approvals")
    .select("id, post_id, approver, decision, note, via, created_at")
    .in("post_id", ids)
    .order("created_at");
  for (const a of (data ?? []) as ApprovalRow[]) {
    m.set(a.post_id, [
      ...(m.get(a.post_id) ?? []),
      { id: a.id, approver: a.approver, decision: a.decision === "changes" ? "changes" : "approved", note: a.note, via: a.via === "link" ? "link" : "admin", at: a.created_at },
    ]);
  }
  return m;
}

/** Every post planned in a date range, with its approvals. */
export async function loadRange(start: Date, end: Date, clientId?: string): Promise<{ posts: CalPost[]; ok: boolean }> {
  let q = supabaseAdmin().from("calendar_posts").select(POST_COLUMNS).gte("scheduled_at", start.toISOString()).lt("scheduled_at", end.toISOString());
  if (clientId) q = q.eq("client_id", clientId);
  const { data, error } = await q.order("scheduled_at").limit(2000);
  if (error) return { posts: [], ok: false };
  const rows = (data ?? []) as PostRow[];
  const approvals = await approvalsFor(rows.map((r) => r.id));
  return { posts: rows.map((r) => toPost(r, approvals.get(r.id) ?? [])), ok: true };
}

/** Posts dated before `before` that never went out (draft, waiting approval or approved). */
export async function loadOutstanding(before: Date): Promise<CalPost[]> {
  const { data, error } = await supabaseAdmin()
    .from("calendar_posts")
    .select(POST_COLUMNS)
    .lt("scheduled_at", before.toISOString())
    .in("status", ["draft", "waiting_approval", "approved"])
    .order("scheduled_at")
    .limit(500);
  if (error) return [];
  const rows = (data ?? []) as PostRow[];
  const approvals = await approvalsFor(rows.map((r) => r.id));
  return rows.map((r) => toPost(r, approvals.get(r.id) ?? []));
}

export async function loadPost(id: string): Promise<CalPost | null> {
  const { data } = await supabaseAdmin().from("calendar_posts").select(POST_COLUMNS).eq("id", id).maybeSingle();
  if (!data) return null;
  const approvals = await approvalsFor([id]);
  return toPost(data as PostRow, approvals.get(id) ?? []);
}

/** Admin display names, so approvers can be split into studio and client side. */
export async function adminNames(): Promise<string[]> {
  const { data } = await supabaseAdmin().from("admin_users").select("display_name");
  return (data ?? []).map((a) => String(a.display_name ?? "").trim()).filter(Boolean);
}
