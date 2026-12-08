"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Check, ImagePlus, Link2, Loader2, Play, Trash2, X } from "lucide-react";
import { Sheet } from "@/components/client-calendar/Sheet";
import { deletePost, savePost } from "@/app/admin/calendar/actions";
import {
  CAPTION_LIMIT,
  type CalClient,
  type CalMedia,
  type CalPost,
  type CalStatus,
  POST_PLATFORMS,
  type PostPlatform,
  STATUS_LABEL,
  missingApprovals,
  platformInfo,
} from "@/lib/calendar";
import { STUDIO_TZ_LABEL, dayKey, timeInput } from "@/lib/calendar-time";
import { uploadPostMedia } from "@/lib/post-upload";
import { PlatformIcon } from "./PlatformIcon";

export type EditorSeed = { date: string; clientId?: string | null; caption?: string; notes?: string; mediaLink?: string; platforms?: string[]; ideaId?: string | null; status?: CalStatus };

const field =
  "w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-base text-ink outline-none placeholder:text-slate-400 focus:border-ink focus:ring-4 focus:ring-ink/10 sm:text-sm";
const label = "mb-2 block text-[13px] font-semibold text-slate-600";

const EDITOR_STATUSES: CalStatus[] = ["idea", "draft", "waiting_approval", "approved", "posted", "skipped"];

type Uploading = { id: string; name: string; progress: number; isVideo: boolean; preview: string | null };

export function PostEditor({
  post,
  seed,
  clients,
  onClose,
  onSaved,
}: {
  post: CalPost | null;
  seed?: EditorSeed;
  clients: CalClient[];
  onClose: () => void;
  onSaved?: (msg: string) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(post ? post.clientId : (seed?.clientId ?? clients[0]?.id ?? null));
  const [platforms, setPlatforms] = useState<PostPlatform[]>(post ? post.platforms : ((seed?.platforms?.filter((p) => (POST_PLATFORMS as readonly string[]).includes(p)) as PostPlatform[]) ?? ["instagram"]));
  const [date, setDate] = useState(post ? dayKey(post.at) : (seed?.date ?? dayKey(new Date())));
  const [time, setTime] = useState(post ? timeInput(post.at) : "09:00");
  const [caption, setCaption] = useState(post?.caption ?? seed?.caption ?? "");
  const [notes, setNotes] = useState(post?.notes ?? seed?.notes ?? "");
  const [media, setMedia] = useState<CalMedia[]>(post?.media ?? []);
  const [mediaLink, setMediaLink] = useState(post?.mediaLink ?? seed?.mediaLink ?? "");
  const [status, setStatus] = useState<CalStatus>(post?.status ?? seed?.status ?? "draft");
  const [uploads, setUploads] = useState<Uploading[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const client = clients.find((c) => c.id === clientId) ?? null;
  const approvers = client?.approvers ?? [];
  const missing = approvers.length ? missingApprovals(post ?? { approvals: [] }, approvers) : [];
  const limit = Math.min(...platforms.map((p) => CAPTION_LIMIT[p] ?? 2200), 63206);
  const over = caption.length > limit;

  function togglePlatform(p: PostPlatform) {
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : POST_PLATFORMS.filter((x) => x === p || cur.includes(x))));
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files].filter((f) => /^(image|video)\//.test(f.type));
    if (list.length < files.length) setError("Only photos and videos can be added.");
    // Upload side by side, but keep the files in the order they were picked.
    const results = await Promise.all(
      list.map(async (f) => {
        const id = Math.random().toString(36).slice(2);
        const isVideo = f.type.startsWith("video/");
        const preview = isVideo ? null : URL.createObjectURL(f);
        setUploads((u) => [...u, { id, name: f.name, progress: 0, isVideo, preview }]);
        try {
          return await uploadPostMedia(f, (p) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, progress: p } : x))));
        } catch (e) {
          setError(e instanceof Error ? e.message : "Upload failed. Try again.");
          return null;
        } finally {
          setUploads((u) => u.filter((x) => x.id !== id));
          if (preview) URL.revokeObjectURL(preview);
        }
      }),
    );
    setMedia((cur) => [...cur, ...results.filter((m): m is CalMedia => !!m)]);
  }

  function save() {
    setError(null);
    if (uploads.length) return setError("Hang on, files are still uploading.");
    start(async () => {
      const r = await savePost({ id: post?.id ?? null, clientId, date, time, platforms, caption, notes, status, media, mediaLink, ideaId: seed?.ideaId ?? null });
      if (!r.ok) return setError(r.error);
      onSaved?.(r.message ?? "Saved.");
      router.refresh();
      onClose();
    });
  }

  function remove() {
    if (!post || !confirm("Delete this post from the calendar?")) return;
    start(async () => {
      await deletePost(post.id);
      onSaved?.("Post deleted.");
      router.refresh();
      onClose();
    });
  }

  return (
    <Sheet
      title={post ? "Edit post" : "New post"}
      onClose={onClose}
      footer={
        <div className="flex items-center gap-2">
          {post && (
            <button type="button" onClick={remove} disabled={pending} aria-label="Delete post" className="inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:border-decline hover:text-decline">
              <Trash2 className="size-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={pending || !!uploads.length || over}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white hover:bg-slate-brand disabled:opacity-50"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Saving…" : post ? "Save changes" : "Add to calendar"}
          </button>
        </div>
      }
    >
      <div className="space-y-6 pb-2">
        {/* Client */}
        <div>
          <span className={label}>Client</span>
          <div className="flex flex-wrap gap-2">
            {clients.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={clientId === c.id}
                onClick={() => setClientId(c.id)}
                className={`inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition ${clientId === c.id ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-slate-200 hover:ring-ink"}`}
              >
                <span className="size-2.5 rounded-full" style={{ background: c.color }} />
                {c.name}
              </button>
            ))}
          </div>
          {approvers.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              {client?.name} posts need {approvers.join(" and ")} to approve before they&rsquo;re Approved.
            </p>
          )}
        </div>

        {/* Platforms */}
        <div>
          <span className={label}>Where it goes</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {POST_PLATFORMS.map((p) => {
              const on = platforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  onClick={() => togglePlatform(p)}
                  className={`flex h-12 items-center gap-2 rounded-2xl px-3 text-left text-[13px] font-semibold transition ${on ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-slate-200 hover:ring-ink"}`}
                >
                  <PlatformIcon service={p} className="size-6" />
                  <span className="min-w-0 flex-1 truncate">{p === "googlebusiness" ? "Google" : platformInfo(p).label}</span>
                  {on && <Check className="size-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* When */}
        <div>
          <span className={label}>When ({STUDIO_TZ_LABEL})</span>
          <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" className={field} />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" className={field} />
          </div>
        </div>

        {/* Caption */}
        <div>
          <span className="mb-2 flex items-baseline justify-between">
            <label htmlFor="kp-caption" className="text-[13px] font-semibold text-slate-600">
              Caption
            </label>
            <span className={`text-xs tabular-nums ${over ? "font-semibold text-decline" : "text-slate-400"}`}>
              {caption.length.toLocaleString()} / {limit.toLocaleString()}
            </span>
          </span>
          <textarea id="kp-caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={6} placeholder="Write the caption exactly as it should go out." className={`${field} min-h-36 resize-y leading-relaxed`} />
        </div>

        {/* Media */}
        <div>
          <span className={label}>Photos and videos</span>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {media.map((m, i) => (
              <div key={m.url} className="group relative aspect-square overflow-hidden rounded-2xl bg-slate-100">
                {m.isVideo ? <video src={m.url} muted playsInline preload="metadata" className="size-full object-cover" /> : <img src={m.thumb || m.url} alt="" className="size-full object-cover" />}
                {m.isVideo && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <Play className="size-6 fill-white text-white drop-shadow" />
                  </span>
                )}
                <span className="absolute left-1.5 top-1.5 rounded-full bg-black/55 px-1.5 text-[11px] font-bold text-white">{i + 1}</span>
                <button
                  type="button"
                  onClick={() => setMedia((cur) => cur.filter((x) => x.url !== m.url))}
                  aria-label={`Remove ${m.name ?? `file ${i + 1}`}`}
                  className="absolute right-1.5 top-1.5 inline-flex size-7 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
            {uploads.map((u) => (
              <div key={u.id} className="relative aspect-square overflow-hidden rounded-2xl bg-slate-100">
                {u.preview && <img src={u.preview} alt="" className="size-full object-cover opacity-50" />}
                <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-white/80">
                  <span className="block h-full rounded-full bg-ink transition-[width]" style={{ width: `${Math.round(u.progress * 100)}%` }} />
                </span>
                <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold text-slate-600">{Math.round(u.progress * 100)}%</span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-slate-300 bg-white text-xs font-semibold text-slate-500 hover:border-ink hover:text-ink"
            >
              <ImagePlus className="size-6" />
              Add
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
          <div className="relative mt-2">
            <Link2 className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={mediaLink} onChange={(e) => setMediaLink(e.target.value)} inputMode="url" placeholder="Or paste a Google Drive link" aria-label="Media link" className={`${field} pl-10`} />
          </div>
        </div>

        {/* Status */}
        <div>
          <span className={label}>Status</span>
          <div className="flex flex-wrap gap-1.5">
            {EDITOR_STATUSES.map((s) => {
              const blocked = s === "approved" && missing.length > 0 && status !== "approved";
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                  title={blocked ? `Needs ${missing.join(" and ")} to approve` : undefined}
                  className={`h-9 rounded-full px-3.5 text-[13px] font-semibold transition ${status === s ? "bg-ink text-white" : blocked ? "bg-white text-slate-400 ring-1 ring-slate-200" : "bg-white text-ink ring-1 ring-slate-200 hover:ring-ink"}`}
                >
                  {STATUS_LABEL[s]}
                </button>
              );
            })}
          </div>
          {status === "approved" && missing.length > 0 && (
            <p className="mt-2 rounded-xl bg-ochre-soft px-3 py-2 text-xs text-ochre">Still needs {missing.join(" and ")}. It will save as Waiting approval and move to Approved once they say yes.</p>
          )}
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="kp-notes" className={label}>
            Notes <span className="font-normal text-slate-400">(only the studio sees these)</span>
          </label>
          <textarea id="kp-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Shot list, music, who's posting it…" className={`${field} resize-y`} />
        </div>

        {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      </div>
    </Sheet>
  );
}
