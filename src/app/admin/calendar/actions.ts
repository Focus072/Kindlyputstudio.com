"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getAdminSession, requireAdmin } from "@/lib/auth";
import { type CalMedia, type CalStatus, type PostPlatform, isHexColor, isPostPlatform, isStatus } from "@/lib/calendar";
import { loadPost } from "@/lib/calendar-data";
import { studioToUtc, timeInput } from "@/lib/calendar-time";
import { supabasePublicConfig } from "@/lib/env";
import { guardStatus, recordDecision } from "@/lib/post-approvals";
import { PREVIEWS_BUCKET, previewUrl } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ActionState = { error?: string; ok?: string } | undefined;
type Result = { ok: true; id?: string; message?: string; status?: CalStatus } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/;

function text(fd: FormData, key: string, max = 120) {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function refresh() {
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/calendar/settings");
  revalidatePath("/admin/calendar/ideas");
}

function validLink(v: string): string | null | "" {
  if (!v) return "";
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

async function myName(): Promise<string> {
  const s = await getAdminSession();
  if (!s) return "";
  const { data } = await supabaseAdmin().from("admin_users").select("display_name").eq("id", s.userId).maybeSingle();
  return String(data?.display_name ?? "").trim();
}

// Clients --------------------------------------------------------------------

export async function saveClient(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = text(fd, "id", 36);
  const name = text(fd, "name", 60);
  const color = text(fd, "color", 7);
  if (!name) return { error: "Add the client's name." };
  if (!isHexColor(color)) return { error: "Pick a color." };
  const db = supabaseAdmin().from("calendar_clients");
  const { error } = UUID.test(id) ? await db.update({ name, color }).eq("id", id) : await db.insert({ name, color });
  if (error) return { error: "Couldn't save. Try again." };
  refresh();
  return { ok: UUID.test(id) ? "Saved." : `${name} added.` };
}

export async function saveApprovers(clientId: string, names: string[]): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(clientId)) return { ok: false, error: "Pick a client." };
  const list = [...new Set(names.map((n) => clean(n, 60)).filter(Boolean))].slice(0, 6);
  const { error } = await supabaseAdmin().from("calendar_clients").update({ approvers: list }).eq("id", clientId);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  refresh();
  return { ok: true };
}

// Posts ----------------------------------------------------------------------

export type PostInput = {
  id?: string | null;
  clientId: string | null;
  date: string;
  time: string;
  platforms: string[];
  caption: string;
  notes: string;
  status: string;
  media: CalMedia[];
  mediaLink: string;
  ideaId?: string | null;
};

export async function savePost(input: PostInput): Promise<Result> {
  await requireAdmin();
  const id = input.id && UUID.test(input.id) ? input.id : null;
  const clientId = input.clientId && UUID.test(input.clientId) ? input.clientId : null;
  const date = clean(input.date, 10);
  const time = clean(input.time, 5) || "09:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "Pick a date." };
  if (!/^\d{2}:\d{2}$/.test(time)) return { ok: false, error: "Pick a time." };
  const platforms = [...new Set((input.platforms ?? []).filter(isPostPlatform))] as PostPlatform[];
  if (!platforms.length) return { ok: false, error: "Pick at least one platform." };
  const mediaLink = validLink(clean(input.mediaLink, 600));
  if (mediaLink === null) return { ok: false, error: "That media link doesn't look right." };
  const media = (input.media ?? [])
    .filter((m) => m && typeof m.url === "string" && /^https?:\/\//.test(m.url))
    .slice(0, 20)
    .map((m) => ({ url: m.url.slice(0, 1000), name: clean(m.name, 200) || null, isVideo: !!m.isVideo, thumb: m.thumb && /^https?:\/\//.test(m.thumb) ? m.thumb.slice(0, 1000) : null }));
  const wanted: CalStatus = isStatus(input.status) ? input.status : "draft";
  const { status, missing } = await guardStatus(id, clientId, wanted);

  const row: Record<string, unknown> = {
    client_id: clientId,
    scheduled_at: studioToUtc(date, time).toISOString(),
    platform: platforms[0],
    platforms,
    status,
    caption: clean(input.caption, 5000) || null,
    notes: clean(input.notes, 2000) || null,
    media,
    media_link: mediaLink || null,
    updated_at: new Date().toISOString(),
  };
  if (status === "posted") {
    const prev = id ? await loadPost(id) : null;
    if (!prev?.postedAt) row.posted_at = new Date().toISOString();
  }
  const db = supabaseAdmin().from("calendar_posts");
  const res = id ? await db.update(row).eq("id", id).select("id").single() : await db.insert(row).select("id").single();
  if (res.error || !res.data) return { ok: false, error: "Couldn't save the post. Try again." };
  const savedId = res.data.id as string;

  // A post made from a client idea: link them up.
  if (input.ideaId && UUID.test(input.ideaId)) {
    await supabaseAdmin()
      .from("calendar_ideas")
      .update({ status: "scheduled", post_id: savedId, scheduled_at: row.scheduled_at, updated_at: new Date().toISOString() })
      .eq("id", input.ideaId);
  }
  refresh();
  return {
    ok: true,
    id: savedId,
    status,
    message: wanted === "approved" && missing.length ? `Waiting on ${missing.join(" and ")} to approve.` : "Saved.",
  };
}

export async function deletePost(id: string): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "Missing post." };
  await supabaseAdmin().from("calendar_posts").delete().eq("id", id);
  refresh();
  return { ok: true };
}

export async function setPostStatus(id: string, wanted: string): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(id) || !isStatus(wanted)) return { ok: false, error: "Something went wrong." };
  const post = await loadPost(id);
  if (!post) return { ok: false, error: "That post is gone." };
  const { status, missing } = await guardStatus(id, post.clientId, wanted);
  const row: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (status === "posted" && !post.postedAt) row.posted_at = new Date().toISOString();
  if (status !== "posted" && post.status === "posted") row.posted_at = null;
  const { error } = await supabaseAdmin().from("calendar_posts").update(row).eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  refresh();
  return { ok: true, status, message: missing.length ? `Waiting on ${missing.join(" and ")} to approve.` : undefined };
}

/** Marks a post live, with its link on each network. */
export async function markPosted(id: string, links: Record<string, string>, postedAt?: string | null): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "Missing post." };
  const post = await loadPost(id);
  if (!post) return { ok: false, error: "That post is gone." };
  const clean_links: Record<string, string> = {};
  for (const [k, v] of Object.entries(links ?? {})) {
    if (!isPostPlatform(k)) continue;
    const l = validLink(clean(v, 600));
    if (l === null) return { ok: false, error: "One of the links doesn't look right." };
    if (l) clean_links[k] = l;
  }
  const when = postedAt && !Number.isNaN(Date.parse(postedAt)) ? new Date(postedAt).toISOString() : post.postedAt ?? new Date().toISOString();
  const { error } = await supabaseAdmin()
    .from("calendar_posts")
    .update({ status: "posted", posted_links: clean_links, posted_at: when, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, error: "Couldn't save. Try again." };
  if (post.status !== "posted") {
    await supabaseAdmin().from("calendar_ideas").update({ status: "done", updated_at: new Date().toISOString() }).eq("post_id", id).eq("status", "scheduled");
  }
  refresh();
  return { ok: true };
}

/** Drag and drop: same time of day, new date. */
export async function movePost(id: string, toDay: string): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(toDay)) return { ok: false, error: "Something went wrong." };
  const post = await loadPost(id);
  if (!post) return { ok: false, error: "That post is gone." };
  const time = timeInput(post.at);
  const at = studioToUtc(toDay, time).toISOString();
  const { error } = await supabaseAdmin().from("calendar_posts").update({ scheduled_at: at, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't move it. Try again." };
  refresh();
  return { ok: true };
}

/** An admin approves (as themselves), or records a client's OK that came by text or email. */
export async function approvePost(id: string, approver: string, decision: "approved" | "changes", note?: string): Promise<Result> {
  await requireAdmin();
  if (!UUID.test(id)) return { ok: false, error: "Missing post." };
  const me = await myName();
  const name = clean(approver, 60) || me;
  if (!name) return { ok: false, error: "Who is approving?" };
  const r = await recordDecision(id, { approver: name, decision: decision === "changes" ? "changes" : "approved", note: note ?? null, via: "admin" });
  if (!r.ok) return r;
  refresh();
  return { ok: true, status: r.status, message: r.missing.length ? `Still waiting on ${r.missing.join(" and ")}.` : r.status === "approved" ? "Approved by everyone." : undefined };
}

// Media ----------------------------------------------------------------------

export type PostUploadTarget = {
  url: string;
  token: string;
  path: string;
  bucket: string;
  publicUrl: string;
  resumable: { endpoint: string; apiKey: string };
};

/** A one-time upload link for a post's photo or video (public previews bucket). */
export async function createPostUpload(name: string, contentType: string): Promise<PostUploadTarget | { error: string }> {
  await requireAdmin();
  if (!/^(image|video)\//.test(contentType)) return { error: "Only photos and videos can be added." };
  const ext = (name.split(".").pop() || (contentType.startsWith("video") ? "mp4" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  const path = `posts/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ext}`;
  const { data, error } = await supabaseAdmin().storage.from(PREVIEWS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Couldn't start the upload." };
  const { url, key } = supabasePublicConfig();
  const direct = url.replace(/^https:\/\/([a-z0-9]+)\.supabase\.co$/, "https://$1.storage.supabase.co");
  return { url: data.signedUrl, token: data.token, path, bucket: PREVIEWS_BUCKET, publicUrl: previewUrl(path)!, resumable: { endpoint: `${direct}/storage/v1/upload/resumable`, apiKey: key } };
}
