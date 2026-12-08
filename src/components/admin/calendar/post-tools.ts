"use client";

import type { CalMedia } from "@/lib/calendar";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older Safari: fall back to a hidden textarea.
    const t = document.createElement("textarea");
    t.value = text;
    t.setAttribute("readonly", "");
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  }
}

function fileName(m: CalMedia, i: number) {
  if (m.name) return m.name;
  const ext = m.url.split("?")[0].split(".").pop() || (m.isVideo ? "mp4" : "jpg");
  return `post-${i + 1}.${ext}`;
}

/** Supabase storage sends a download header when ?download=name is set. */
export function downloadHref(m: CalMedia, i = 0) {
  const sep = m.url.includes("?") ? "&" : "?";
  return /\/storage\/v1\/object\/public\//.test(m.url) ? `${m.url}${sep}download=${encodeURIComponent(fileName(m, i))}` : m.url;
}

/**
 * Phones: hand the files to the share sheet so they can go straight to Photos.
 * Computers: download each file.
 */
export async function downloadMedia(media: CalMedia[], onStatus?: (s: string) => void): Promise<void> {
  if (!media.length) return;
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  if (touch && typeof navigator.canShare === "function") {
    try {
      onStatus?.("Getting files…");
      const files = await Promise.all(
        media.map(async (m, i) => {
          const r = await fetch(m.url);
          const b = await r.blob();
          return new File([b], fileName(m, i), { type: b.type || (m.isVideo ? "video/mp4" : "image/jpeg") });
        }),
      );
      if (navigator.canShare({ files })) {
        onStatus?.("");
        await navigator.share({ files });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
  }
  media.forEach((m, i) => {
    setTimeout(() => {
      const a = document.createElement("a");
      a.href = downloadHref(m, i);
      a.download = fileName(m, i);
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }, i * 350);
  });
  onStatus?.("");
}
