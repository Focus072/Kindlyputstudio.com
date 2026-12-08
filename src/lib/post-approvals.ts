import "server-only";
import { type CalStatus, missingApprovals } from "@/lib/calendar";
import { loadPost } from "@/lib/calendar-data";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** The approvers a client's posts need (empty = no approval step). */
export async function approversFor(clientId: string | null): Promise<string[]> {
  if (!clientId) return [];
  const { data } = await supabaseAdmin().from("calendar_clients").select("approvers").eq("id", clientId).maybeSingle();
  return ((data?.approvers as string[] | null) ?? []).filter(Boolean);
}

/**
 * Status a post may take. "approved" is only allowed once every approver's
 * latest decision is yes; until then it stays (or goes) to waiting_approval.
 */
export async function guardStatus(postId: string | null, clientId: string | null, wanted: CalStatus): Promise<{ status: CalStatus; missing: string[] }> {
  if (wanted !== "approved") return { status: wanted, missing: [] };
  const approvers = await approversFor(clientId);
  if (!approvers.length) return { status: wanted, missing: [] };
  const post = postId ? await loadPost(postId) : null;
  const missing = missingApprovals(post ?? { approvals: [] }, approvers);
  return missing.length ? { status: "waiting_approval", missing } : { status: "approved", missing: [] };
}

/** Records one approver's decision, then moves the post along if everyone said yes. */
export async function recordDecision(
  postId: string,
  input: { approver: string; decision: "approved" | "changes"; note?: string | null; via: "admin" | "link" },
): Promise<{ ok: true; status: CalStatus; missing: string[] } | { ok: false; error: string }> {
  const db = supabaseAdmin();
  const post = await loadPost(postId);
  if (!post) return { ok: false, error: "That post is gone." };
  if (post.status === "posted" || post.status === "skipped") return { ok: false, error: "This post is already done." };
  const approvers = await approversFor(post.clientId);
  const name = approvers.find((a) => a.toLowerCase() === input.approver.trim().toLowerCase()) ?? input.approver.trim().slice(0, 60);
  if (!name) return { ok: false, error: "Who is approving?" };

  const { error } = await db
    .from("calendar_post_approvals")
    .insert({ post_id: postId, approver: name, decision: input.decision, note: input.note?.trim().slice(0, 2000) || null, via: input.via });
  if (error) return { ok: false, error: "Couldn't save that. Try again." };

  const fresh = await loadPost(postId);
  const missing = approvers.length ? missingApprovals(fresh ?? { approvals: [] }, approvers) : [];
  let status: CalStatus = post.status;
  if (input.decision === "changes") status = "waiting_approval";
  else if (!missing.length) status = "approved";
  else if (post.status === "idea" || post.status === "draft") status = "waiting_approval";
  if (status !== post.status) await db.from("calendar_posts").update({ status, updated_at: new Date().toISOString() }).eq("id", postId);
  return { ok: true, status, missing };
}
