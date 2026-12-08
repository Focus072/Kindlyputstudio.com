"use client";

import { createPostUpload } from "@/app/admin/calendar/actions";
import type { CalMedia } from "@/lib/calendar";
import { uploadWithProgress } from "@/lib/media";

const RESUMABLE_OVER = 6 * 1024 * 1024;

async function resumable(file: File, t: { endpoint: string; apiKey: string; bucket: string; path: string; token: string }, onProgress: (f: number) => void) {
  const { Upload } = await import("tus-js-client");
  return new Promise<void>((resolve, reject) => {
    const up = new Upload(file, {
      endpoint: t.endpoint,
      retryDelays: [0, 2000, 5000, 10000, 20000],
      headers: { "x-signature": t.token, apikey: t.apiKey, "x-upsert": "false" },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: t.bucket, objectName: t.path, contentType: file.type || "application/octet-stream", cacheControl: "31536000" },
      chunkSize: 6 * 1024 * 1024,
      onError: reject,
      onProgress: (sent, total) => onProgress(total ? sent / total : 0),
      onSuccess: () => resolve(),
    });
    up.start();
  });
}

/** Uploads one photo or video for a post and returns how the post stores it. */
export async function uploadPostMedia(file: File, onProgress: (f: number) => void = () => {}): Promise<CalMedia> {
  const isVideo = file.type.startsWith("video/");
  if (!isVideo && !file.type.startsWith("image/")) throw new Error("Only photos and videos can be added.");
  const target = await createPostUpload(file.name, file.type);
  if ("error" in target) throw new Error(target.error);
  if (file.size > RESUMABLE_OVER) {
    try {
      await resumable(file, { ...target.resumable, bucket: target.bucket, path: target.path, token: target.token }, onProgress);
      return { url: target.publicUrl, name: file.name, isVideo };
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (/maximum allowed size|too large|413/i.test(m)) throw new Error(`${file.name} is too big to upload.`);
      onProgress(0);
    }
  }
  await uploadWithProgress(target.url, file, file.type, onProgress);
  return { url: target.publicUrl, name: file.name, isVideo };
}
