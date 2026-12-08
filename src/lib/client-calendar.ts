import "server-only";
import { randomBytes } from "node:crypto";
import { type CalClient, type CalMedia, type CalPost, latestDecisions } from "@/lib/calendar";
import { adminNames, loadRange } from "@/lib/calendar-data";
import { approversFor } from "@/lib/post-approvals";
import type { CalComment, Idea, IdeaStatus, Role } from "@/lib/ideas";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** What a client may see of a post: no internal notes. */
export type ClientPost = {
  id: string;
  at: string;
  platform: string;
  platforms: string[];
  caption: string;
  status: "waiting_approval" | "approved" | "posted";
  thumb: string | null;
  isVideo: boolean;
  media: (CalMedia & { alt?: string | null })[];
  channelName: string | null;
  channelAvatar: string | null;
  link: string | null;
  links: { platform: string; url: string }[];
  /** Drive/Dropbox folder with the media, shown while the post is under review. */
  mediaLink: string | null;
  type: string | null;
  /** Client-side approvers and what each said last. */
  approval: { needed: string[]; decisions: { name: string; decision: "approved" | "changes"; note: string | null }[] };
};

export type SharedClient = CalClient & { shareToken: string | null; shareCreatedAt: string | null; shareViewedAt: string | null };

/** A long random token for a share link (base64url, 32 bytes). */
export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isShareToken(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{40,60}$/.test(v);
}

export async function clientByToken(token: string): Promise<CalClient | null> {
  if (!isShareToken(token)) return null;
  const { data } = await supabaseAdmin().from("calendar_clients").select("id, name, color").eq("share_token", token).maybeSingle();
  return (data as CalClient | null) ?? null;
}

export async function loadSharedClients(): Promise<SharedClient[]> {
  const { data, error } = await supabaseAdmin()
    .from("calendar_clients")
    .select("id, name, color, share_token, share_created_at, share_viewed_at")
    .order("name");
  if (error) {
    // Database update not run yet: fall back to the plain list.
    const { data: plain } = await supabaseAdmin().from("calendar_clients").select("id, name, color").order("name");
    return ((plain ?? []) as CalClient[]).map((c) => ({ ...c, shareToken: null, shareCreatedAt: null, shareViewedAt: null }));
  }
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    shareToken: c.share_token ?? null,
    shareCreatedAt: c.share_created_at ?? null,
    shareViewedAt: c.share_viewed_at ?? null,
  }));
}

export function toClientPost(p: CalPost, clientApprovers: string[] = []): ClientPost | null {
  if (p.status !== "waiting_approval" && p.status !== "approved" && p.status !== "posted") return null;
  const links = Object.entries(p.postedLinks).map(([platform, url]) => ({ platform, url: url as string }));
  const latest = latestDecisions(p);
  return {
    id: p.id,
    at: p.at,
    platform: p.platform,
    platforms: p.platforms,
    caption: p.caption,
    status: p.status,
    thumb: p.thumb,
    isVideo: p.isVideo,
    media: p.media,
    channelName: null,
    channelAvatar: null,
    link: p.status === "posted" ? (links[0]?.url ?? null) : null,
    links: p.status === "posted" ? links : [],
    mediaLink: p.status === "posted" ? null : p.mediaLink,
    type: p.media.length > 1 ? "carousel" : null,
    approval: {
      needed: clientApprovers,
      decisions: [...latest.values()].map((d) => ({ name: d.approver, decision: d.decision, note: d.note })),
    },
  };
}

/** One client's posts in a range that they may see (waiting approval, approved, posted). */
export async function loadClientPosts(clientId: string, start: Date, end: Date): Promise<{ posts: ClientPost[]; ok: boolean }> {
  const [{ posts, ok }, approvers, admins] = await Promise.all([loadRange(start, end, clientId), approversFor(clientId), adminNames()]);
  const lowerAdmins = new Set(admins.map((a) => a.toLowerCase()));
  const clientSide = approvers.filter((a) => !lowerAdmins.has(a.toLowerCase()));
  return { posts: posts.flatMap((p) => toClientPost(p, clientSide) ?? []), ok };
}

type CommentRow = {
  id: string;
  idea_id: string | null;
  post_key: string | null;
  body: string;
  author_name: string | null;
  author_role: Role;
  created_at: string;
};

function toComment(c: CommentRow): CalComment {
  return { id: c.id, ideaId: c.idea_id, postKey: c.post_key, body: c.body, authorName: c.author_name, authorRole: c.author_role, createdAt: c.created_at };
}

/** Ideas with their comments, plus comments on posts. */
export async function loadIdeas(clientId: string): Promise<{ ideas: Idea[]; postComments: CalComment[]; ready: boolean }> {
  const db = supabaseAdmin();
  const [ideasRes, commentsRes] = await Promise.all([
    db.from("calendar_ideas").select("*").eq("client_id", clientId).order("created_at", { ascending: false }).limit(300),
    db.from("calendar_comments").select("id, idea_id, post_key, body, author_name, author_role, created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(2000),
  ]);
  if (ideasRes.error) return { ideas: [], postComments: [], ready: false };
  // Newest first from the database (so recent comments always load), oldest first on screen.
  const comments = ((commentsRes.data ?? []) as CommentRow[]).map(toComment).reverse();
  const byIdea = new Map<string, CalComment[]>();
  for (const c of comments) if (c.ideaId) byIdea.set(c.ideaId, [...(byIdea.get(c.ideaId) ?? []), c]);
  const ideas: Idea[] = (ideasRes.data ?? []).map((r) => ({
    id: r.id,
    clientId: r.client_id,
    title: r.title,
    body: r.body ?? "",
    link: r.link ?? null,
    platform: r.platform ?? null,
    targetDate: r.target_date ?? null,
    status: r.status as IdeaStatus,
    authorName: r.author_name ?? null,
    authorRole: r.author_role as Role,
    scheduledAt: r.scheduled_at ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    comments: byIdea.get(r.id) ?? [],
  }));
  return { ideas, postComments: comments.filter((c) => !c.ideaId && c.postKey), ready: true };
}
