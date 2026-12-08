"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, CircleCheck, Copy, Download, ExternalLink, FolderOpen, Loader2, MessageSquareWarning, Pencil, Play, Send, SkipForward, Undo2 } from "lucide-react";
import { approvePost, markPosted, setPostStatus } from "@/app/admin/calendar/actions";
import { type CalClient, type CalPost, type CalStatus, STATUS_LABEL, STATUS_TONE, latestDecisions, missingApprovals, platformInfo } from "@/lib/calendar";
import { dayLabel, dayKey, timeLabel } from "@/lib/calendar-time";
import { PlatformIcon } from "./PlatformIcon";
import { copyText, downloadMedia } from "./post-tools";

/** Kept for older imports. */
export const statusTone = STATUS_TONE;

const btn =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-slate-700 hover:border-ink hover:text-ink disabled:opacity-50";
const primary = "inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-white hover:bg-slate-brand disabled:opacity-50";

export function PostCard({
  post,
  client,
  me,
  admins,
  onEdit,
  onToast,
  showDate = false,
}: {
  post: CalPost;
  client: CalClient | null;
  me: string;
  admins: string[];
  onEdit?: () => void;
  onToast?: (msg: string) => void;
  showDate?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [links, setLinks] = useState<Record<string, string>>(() => ({ ...post.postedLinks }));
  const [dl, setDl] = useState("");
  const color = client?.color ?? "#94a3b8";
  const long = post.caption.length > 220;
  const approvers = client?.approvers ?? [];
  const latest = latestDecisions(post);
  const missing = missingApprovals(post, approvers);
  const isAdminName = (n: string) => admins.some((a) => a.toLowerCase() === n.toLowerCase());
  const mine = approvers.find((a) => a.toLowerCase() === me.toLowerCase());
  const done = post.status === "posted" || post.status === "skipped";

  const toast = (m?: string) => m && onToast?.(m);

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string } | { ok: false; error: string }>, okMsg?: string) {
    start(async () => {
      const r = await fn();
      if (!r.ok) toast("error" in r ? r.error : "Something went wrong.");
      else toast(("message" in r && r.message) || okMsg);
      router.refresh();
    });
  }

  const status = (s: CalStatus, msg: string) => run(() => setPostStatus(post.id, s), msg);

  async function copy() {
    const ok = await copyText(post.caption);
    toast(ok ? "Caption copied." : "Couldn't copy. Select the text instead.");
  }

  return (
    <article className="overflow-hidden rounded-[22px] bg-white ring-1 ring-slate-200" style={{ boxShadow: `inset 4px 0 0 ${color}` }}>
      {/* Client first, then where and when */}
      <header className="flex items-start justify-between gap-3 px-4 pb-2 pl-5 pt-3.5">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-ink">{client?.name ?? "No client"}</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
            <span className="flex shrink-0 -space-x-1">
              {post.platforms.map((p) => (
                <PlatformIcon key={p} service={p} badge className="size-[18px]" />
              ))}
            </span>
            <span className="truncate">
              {post.platforms.map((p) => (p === "googlebusiness" ? "Google" : platformInfo(p).label)).join(" + ")} · {showDate ? `${dayLabel(dayKey(post.at), { weekday: "short", month: "short", day: "numeric" })}, ` : ""}
              {timeLabel(post.at)}
            </span>
          </p>
        </div>
        <span className={`mt-0.5 shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${STATUS_TONE[post.status]}`}>{STATUS_LABEL[post.status]}</span>
      </header>

      {post.media.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto px-4 pb-3 pl-5 [scrollbar-width:none]">
          {post.media.map((m, i) => (
            <a key={m.url} href={m.url} target="_blank" rel="noreferrer" className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:size-28">
              {m.isVideo && !m.thumb ? <video src={m.url} muted playsInline preload="metadata" className="size-full object-cover" /> : <img src={m.thumb || m.url} alt="" loading="lazy" className="size-full object-cover" />}
              {m.isVideo && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/15">
                  <Play className="size-6 fill-white text-white" />
                </span>
              )}
              {post.media.length > 1 && <span className="absolute left-1 top-1 rounded-full bg-black/55 px-1.5 text-[10px] font-bold text-white">{i + 1}</span>}
            </a>
          ))}
        </div>
      )}

      {post.caption ? (
        <div className="px-4 pb-3 pl-5">
          <p className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed text-slate-700 sm:text-sm ${!open && long ? "line-clamp-4" : ""}`}>{post.caption}</p>
          {long && (
            <button onClick={() => setOpen(!open)} className="mt-1 text-xs font-semibold text-slate-500 hover:text-ink">
              {open ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      ) : (
        <p className="px-4 pb-3 pl-5 text-sm italic text-slate-400">No caption yet.</p>
      )}

      {post.notes && <p className="mx-4 mb-3 ml-5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">{post.notes}</p>}

      {/* Approvals */}
      {approvers.length > 0 && !done && (
        <div className="mx-4 mb-3 ml-5 rounded-2xl bg-slate-50 px-3 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Approvals</p>
          <ul className="mt-1.5 space-y-1.5">
            {approvers.map((a) => {
              const d = latest.get(a.toLowerCase());
              const studio = isAdminName(a);
              return (
                <li key={a} className="flex items-center gap-2 text-sm">
                  {d?.decision === "approved" ? (
                    <CircleCheck className="size-4 shrink-0 text-sage" />
                  ) : d?.decision === "changes" ? (
                    <MessageSquareWarning className="size-4 shrink-0 text-clay" />
                  ) : (
                    <span className="size-4 shrink-0 rounded-full border-2 border-dashed border-slate-300" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold text-ink">{a}</span>{" "}
                    <span className="text-slate-500">
                      {d?.decision === "approved" ? "approved" : d?.decision === "changes" ? "asked for changes" : studio ? "hasn't approved yet" : "approves from the client link"}
                    </span>
                    {d?.note && <span className="block truncate text-xs text-slate-500">&ldquo;{d.note}&rdquo;</span>}
                  </span>
                  {!studio && d?.decision !== "approved" && (
                    <button
                      onClick={() => confirm(`Record that ${a} approved this (by text or email)?`) && run(() => approvePost(post.id, a, "approved", "Approved outside the link"), `Marked as approved by ${a}.`)}
                      disabled={pending}
                      className="shrink-0 text-xs font-semibold text-slate-500 underline-offset-2 hover:text-ink hover:underline"
                    >
                      They OK&rsquo;d it
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {post.status === "posted" && (
        <div className="mx-4 mb-3 ml-5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
          <span>Posted {post.postedAt ? `${dayLabel(dayKey(post.postedAt), { month: "short", day: "numeric" })}, ${timeLabel(post.postedAt)}` : ""}</span>
          {Object.entries(post.postedLinks).map(([k, v]) => (
            <a key={k} href={v} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2 py-0.5 font-semibold text-sage hover:underline">
              <ExternalLink className="size-3" /> {k === "googlebusiness" ? "Google" : platformInfo(k).label}
            </a>
          ))}
        </div>
      )}

      {/* Mark posted: one live link per network */}
      {posting && (
        <div className="mx-4 mb-3 ml-5 space-y-2 rounded-2xl bg-slate-50 p-3">
          <p className="text-[13px] font-semibold text-ink">Paste the live links (optional)</p>
          {post.platforms.map((p) => (
            <label key={p} className="flex items-center gap-2">
              <PlatformIcon service={p} className="size-6" />
              <input
                value={links[p] ?? ""}
                onChange={(e) => setLinks((l) => ({ ...l, [p]: e.target.value }))}
                inputMode="url"
                placeholder={`${p === "googlebusiness" ? "Google" : platformInfo(p).label} post link`}
                className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-ink sm:text-sm"
              />
            </label>
          ))}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => run(() => markPosted(post.id, links), "Marked as posted.")}
              disabled={pending}
              className={`${primary} flex-1`}
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Save as posted
            </button>
            <button onClick={() => setPosting(false)} className={btn}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3 pl-5">
        {!posting && nextStep()}
        {post.caption && (
          <button onClick={copy} className={btn}>
            <Copy className="size-4" /> Copy caption
          </button>
        )}
        {post.media.length > 0 && (
          <button onClick={() => downloadMedia(post.media, setDl)} className={btn} disabled={!!dl}>
            {dl ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} {dl || (post.media.length > 1 ? `Download ${post.media.length}` : "Download")}
          </button>
        )}
        {post.mediaLink && (
          <a href={post.mediaLink} target="_blank" rel="noreferrer" className={btn}>
            <FolderOpen className="size-4" /> Open media
          </a>
        )}
        {onEdit && (
          <button onClick={onEdit} className={btn} aria-label="Edit post">
            <Pencil className="size-4" /> <span className="max-sm:hidden">Edit</span>
          </button>
        )}
      </div>
    </article>
  );

  function nextStep() {
    const s = post.status;
    if (s === "posted") {
      return (
        <>
          <button onClick={() => (setLinks({ ...post.postedLinks }), setPosting(true))} className={btn}>
            <ExternalLink className="size-4" /> Edit links
          </button>
          <button onClick={() => status("approved", "Moved back to Approved.")} disabled={pending} className={btn}>
            <Undo2 className="size-4" /> Not posted
          </button>
        </>
      );
    }
    if (s === "skipped") {
      return (
        <button onClick={() => status("draft", "Back to Draft.")} disabled={pending} className={btn}>
          <Undo2 className="size-4" /> Bring back
        </button>
      );
    }
    const skip = (
      <button onClick={() => status("skipped", "Skipped.")} disabled={pending} className={btn} aria-label="Skip this post">
        <SkipForward className="size-4" /> <span className="max-sm:hidden">Skip</span>
      </button>
    );
    if (s === "approved") {
      return (
        <>
          <button onClick={() => setPosting(true)} className={primary}>
            <Check className="size-4" /> Mark posted
          </button>
          {skip}
        </>
      );
    }
    if (s === "waiting_approval") {
      const myDecision = mine ? latest.get(mine.toLowerCase())?.decision : undefined;
      return (
        <>
          {mine && myDecision !== "approved" ? (
            <button onClick={() => run(() => approvePost(post.id, mine, "approved"), "Approved.")} disabled={pending} className={primary}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve
            </button>
          ) : !approvers.length ? (
            <button onClick={() => status("approved", "Approved.")} disabled={pending} className={primary}>
              <Check className="size-4" /> Client approved
            </button>
          ) : missing.length ? null : (
            <button onClick={() => status("approved", "Approved.")} disabled={pending} className={primary}>
              <Check className="size-4" /> Approve
            </button>
          )}
          {skip}
        </>
      );
    }
    // idea or draft
    return (
      <>
        <button onClick={() => status(approvers.length || s === "draft" ? "waiting_approval" : "draft", approvers.length ? `Sent. Waiting on ${approvers.join(" and ")}.` : "Updated.")} disabled={pending} className={primary}>
          <Send className="size-4" /> {s === "idea" && !approvers.length ? "Make it a draft" : "Send for approval"}
        </button>
        {!approvers.length && s === "draft" && (
          <button onClick={() => status("approved", "Approved.")} disabled={pending} className={btn}>
            <Check className="size-4" /> Approve
          </button>
        )}
        {skip}
      </>
    );
  }
}
