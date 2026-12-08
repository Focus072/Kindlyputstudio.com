// Shared calendar types and labels (safe for client components).

export type CalClient = { id: string; name: string; color: string; approvers?: string[] };

export type CalStatus = "idea" | "draft" | "waiting_approval" | "approved" | "posted" | "skipped";

export const STATUSES: CalStatus[] = ["idea", "draft", "waiting_approval", "approved", "posted", "skipped"];

export function isStatus(v: unknown): v is CalStatus {
  return typeof v === "string" && (STATUSES as string[]).includes(v);
}

/** The networks we post to by hand. */
export const POST_PLATFORMS = ["instagram", "facebook", "tiktok", "googlebusiness"] as const;
export type PostPlatform = (typeof POST_PLATFORMS)[number];

export function isPostPlatform(v: unknown): v is PostPlatform {
  return typeof v === "string" && (POST_PLATFORMS as readonly string[]).includes(v);
}

export type CalMedia = { url: string; name?: string | null; isVideo: boolean; thumb?: string | null };

export type CalApproval = {
  id: string;
  approver: string;
  decision: "approved" | "changes";
  note: string | null;
  via: "admin" | "link";
  at: string;
};

export type CalPost = {
  id: string;
  clientId: string | null;
  at: string;
  platforms: PostPlatform[];
  /** First platform, for single-icon spots. */
  platform: string;
  caption: string;
  status: CalStatus;
  notes: string | null;
  media: CalMedia[];
  mediaLink: string | null;
  /** First image (or video) for small previews. */
  thumb: string | null;
  isVideo: boolean;
  postedLinks: Partial<Record<PostPlatform, string>>;
  postedAt: string | null;
  approvals: CalApproval[];
};

/** Latest decision per approver, oldest first. */
export function latestDecisions(post: Pick<CalPost, "approvals">): Map<string, CalApproval> {
  const m = new Map<string, CalApproval>();
  for (const a of [...post.approvals].sort((x, y) => x.at.localeCompare(y.at))) m.set(a.approver.toLowerCase(), a);
  return m;
}

/** Approvers who still need to say yes. */
export function missingApprovals(post: Pick<CalPost, "approvals">, approvers: string[]): string[] {
  const latest = latestDecisions(post);
  return approvers.filter((name) => latest.get(name.toLowerCase())?.decision !== "approved");
}

/** Caption limits per network (characters). */
export const CAPTION_LIMIT: Record<string, number> = {
  instagram: 2200,
  tiktok: 2200,
  facebook: 63206,
  youtube: 5000,
  linkedin: 3000,
  threads: 500,
  twitter: 280,
  pinterest: 500,
  googlebusiness: 1500,
  bluesky: 300,
  mastodon: 500,
};

export const UNASSIGNED_COLOR = "#94a3b8";
export const UNASSIGNED = "__none";

export const PLATFORMS: { id: string; label: string; short: string; color: string }[] = [
  { id: "instagram", label: "Instagram", short: "IG", color: "#d62976" },
  { id: "tiktok", label: "TikTok", short: "TT", color: "#111111" },
  { id: "facebook", label: "Facebook", short: "FB", color: "#1877f2" },
  { id: "youtube", label: "YouTube", short: "YT", color: "#ff0000" },
  { id: "linkedin", label: "LinkedIn", short: "IN", color: "#0a66c2" },
  { id: "threads", label: "Threads", short: "TH", color: "#111111" },
  { id: "twitter", label: "X", short: "X", color: "#111111" },
  { id: "pinterest", label: "Pinterest", short: "PI", color: "#e60023" },
  { id: "googlebusiness", label: "Google Business", short: "GB", color: "#4285f4" },
  { id: "bluesky", label: "Bluesky", short: "BS", color: "#1185fe" },
  { id: "mastodon", label: "Mastodon", short: "MA", color: "#6364ff" },
  { id: "other", label: "Other", short: "•", color: "#64748b" },
];

export function platformInfo(id: string) {
  const key = (id || "").toLowerCase().replace(/[^a-z]/g, "");
  return PLATFORMS.find((p) => p.id === key) ?? { id: key || "other", label: id || "Other", short: (id || "•").slice(0, 2).toUpperCase(), color: "#64748b" };
}

export const STATUS_LABEL: Record<CalStatus, string> = {
  idea: "Idea",
  draft: "Draft",
  waiting_approval: "Waiting approval",
  approved: "Approved",
  posted: "Posted",
  skipped: "Skipped",
};

/** Muted status colors (brand kit tones only). */
export const STATUS_TONE: Record<CalStatus, string> = {
  idea: "border border-dashed border-slate-300 text-slate-500",
  draft: "border border-dashed border-slate-400 text-slate-600",
  waiting_approval: "bg-ochre-soft text-ochre",
  approved: "bg-steel/60 text-ink",
  posted: "bg-sage-soft text-sage",
  skipped: "bg-slate-100 text-slate-400 line-through",
};

export const STATUS_DOT: Record<CalStatus, string> = {
  idea: "border border-slate-400",
  draft: "border border-slate-500",
  waiting_approval: "bg-[#b8913f]",
  approved: "bg-slate-brand",
  posted: "bg-[#6f9a7b]",
  skipped: "bg-slate-300",
};

/** Instagram/Facebook post types in plain words. */
export const TYPE_LABEL: Record<string, string> = {
  post: "Post",
  reel: "Reel",
  story: "Story",
  carousel: "Carousel",
  short: "Short",
  whats_new: "Update",
  offer: "Offer",
  event: "Event",
};

/**
 * Client colors: muted, earthy tones that sit next to the Ink/Slate/Steel brand
 * kit and stay readable with white text. Order = the order new clients get them.
 */
export const SWATCHES = [
  "#4f6d8a", // slate blue
  "#6e8f72", // sage
  "#b86b4b", // terracotta
  "#7e5a86", // plum
  "#b8913f", // ochre
  "#3f7f7c", // teal
  "#b07583", // dusty rose
  "#34495e", // navy
  "#7c8048", // olive
  "#8c6a55", // walnut
  "#5a5f9e", // indigo
  "#8b3a4a", // wine
];

export function isHexColor(v: string) {
  return /^#[0-9a-fA-F]{6}$/.test(v);
}

/** Posts that can still be moved by drag and drop. */
export function isEditable(p: CalPost) {
  return p.status !== "posted" && p.status !== "skipped";
}
