import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { TRPCError } from "@trpc/server";

const BUCKET = "story-images";
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

let client: SupabaseClient | null = null;
let bucketReady = false;

function storage() {
  if (!client) {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Image uploads aren't set up on this server" });
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client.storage;
}

async function ensureBucket() {
  if (bucketReady) return;
  const s = storage();
  const { error } = await s.getBucket(BUCKET);
  if (error) {
    const { error: createError } = await s.createBucket(BUCKET, { public: true, fileSizeLimit: MAX_BYTES, allowedMimeTypes: Object.keys(TYPES) });
    if (createError && !/already exists/i.test(createError.message)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't prepare image storage" });
  }
  bucketReady = true;
}

/** Store a story image sent as a data URL (the page shrinks it first). Returns its public URL. */
export async function uploadStoryImage(userId: string, dataUrl: string): Promise<string> {
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new TRPCError({ code: "BAD_REQUEST", message: "Send a JPEG, PNG or WebP image" });
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "Image is too large (3 MB max)" });
  await ensureBucket();
  const path = `${userId}/${Date.now()}-${randomUUID().slice(0, 8)}.${TYPES[m[1]]}`;
  const s = storage().from(BUCKET);
  const { error } = await s.upload(path, bytes, { contentType: m[1], cacheControl: "31536000", upsert: false });
  if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Upload failed, please try again" });
  return s.getPublicUrl(path).data.publicUrl;
}

// ── Private documents (employer verification evidence) ──────────────────────
// A PRIVATE bucket: files are never public. Admins view them through
// short-lived signed URLs (privateDocUrl).

const DOC_BUCKET = "employer-docs";
const DOC_MAX_BYTES = 5 * 1024 * 1024;
const DOC_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
let docBucketReady = false;

/** Check a data URL is a PDF/JPEG/PNG under 5 MB, by declared type AND file signature. Pure, for tests. */
export function parseDocDataUrl(dataUrl: string): { mime: string; ext: string; bytes: Buffer } {
  const m = dataUrl.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new TRPCError({ code: "BAD_REQUEST", message: "Upload a PDF, JPEG or PNG file" });
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > DOC_MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "File is too large (5 MB max)" });
  const sig = bytes.subarray(0, 4).toString("hex");
  const ok = (m[1] === "application/pdf" && bytes.subarray(0, 4).toString("latin1") === "%PDF") || (m[1] === "image/jpeg" && sig.startsWith("ffd8ff")) || (m[1] === "image/png" && sig === "89504e47");
  if (!ok) throw new TRPCError({ code: "BAD_REQUEST", message: "That file doesn't look like a real PDF, JPEG or PNG" });
  return { mime: m[1], ext: DOC_TYPES[m[1]], bytes };
}

export async function uploadPrivateDoc(ownerKey: string, dataUrl: string): Promise<string> {
  const { mime, ext, bytes } = parseDocDataUrl(dataUrl);
  const s = storage();
  if (!docBucketReady) {
    const { error } = await s.getBucket(DOC_BUCKET);
    if (error) {
      const { error: createError } = await s.createBucket(DOC_BUCKET, { public: false, fileSizeLimit: DOC_MAX_BYTES, allowedMimeTypes: Object.keys(DOC_TYPES) });
      if (createError && !/already exists/i.test(createError.message)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't prepare document storage" });
    }
    docBucketReady = true;
  }
  const path = `${ownerKey}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await s.from(DOC_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Upload failed, please try again" });
  return path;
}

/** A link to a private document that works for 10 minutes. */
export async function privateDocUrl(path: string): Promise<string> {
  const { data, error } = await storage().from(DOC_BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new TRPCError({ code: "NOT_FOUND", message: "Document not found" });
  return data.signedUrl;
}

// ── Suppliers Hub ────────────────────────────────────────────────────────────

/** Store a wholesale product photo (public, like story images). Returns its public URL. */
export async function uploadProductImage(supplierId: number, dataUrl: string): Promise<string> {
  return uploadStoryImage(`suppliers/${supplierId}`, dataUrl);
}

// Deal-room media (voice notes, inspection photos and short videos) is
// PRIVATE: only the buyer and supplier in a thread get short-lived signed URLs.
// The 3 MB cap keeps a base64 upload under Vercel's 4.5 MB request limit.
const MEDIA_BUCKET = "deal-media";
const MEDIA_MAX_BYTES = 3 * 1024 * 1024;
export const DEAL_MEDIA_TYPES: Record<string, { ext: string; kind: "voice" | "image" | "video" }> = {
  "audio/webm": { ext: "webm", kind: "voice" }, "audio/ogg": { ext: "ogg", kind: "voice" }, "audio/mp4": { ext: "m4a", kind: "voice" }, "audio/mpeg": { ext: "mp3", kind: "voice" },
  "image/jpeg": { ext: "jpg", kind: "image" }, "image/png": { ext: "png", kind: "image" }, "image/webp": { ext: "webp", kind: "image" },
  "video/mp4": { ext: "mp4", kind: "video" }, "video/webm": { ext: "webm", kind: "video" },
};
let mediaBucketReady = false;

/** Check a deal-room upload by declared type AND file signature. Pure, for tests. */
export function parseDealMediaDataUrl(dataUrl: string): { mime: string; ext: string; kind: "voice" | "image" | "video"; bytes: Buffer } {
  const m = dataUrl.match(/^data:([a-z]+\/[a-z0-9.+-]+)(?:;codecs=[^;,]+)?;base64,([A-Za-z0-9+/=]+)$/);
  const type = m ? DEAL_MEDIA_TYPES[m[1]] : undefined;
  if (!m || !type) throw new TRPCError({ code: "BAD_REQUEST", message: "Send a voice note, photo (JPEG, PNG, WebP) or video (MP4, WebM)" });
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > MEDIA_MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "File is too large (3 MB max). Send a shorter clip or a smaller photo." });
  const hex = bytes.subarray(0, 4).toString("hex"), at4 = bytes.subarray(4, 8).toString("latin1");
  const ok =
    (m[1] === "image/jpeg" && hex.startsWith("ffd8ff")) ||
    (m[1] === "image/png" && hex === "89504e47") ||
    (m[1] === "image/webp" && bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") ||
    ((m[1] === "audio/webm" || m[1] === "video/webm") && hex === "1a45dfa3") ||
    (m[1] === "audio/ogg" && bytes.subarray(0, 4).toString("latin1") === "OggS") ||
    ((m[1] === "audio/mp4" || m[1] === "video/mp4") && at4 === "ftyp") ||
    (m[1] === "audio/mpeg" && (bytes.subarray(0, 3).toString("latin1") === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)));
  if (!ok) throw new TRPCError({ code: "BAD_REQUEST", message: "That file doesn't match its type" });
  return { mime: m[1], ext: type.ext, kind: type.kind, bytes };
}

export async function uploadDealMedia(threadId: number, dataUrl: string): Promise<{ path: string; mime: string; kind: "voice" | "image" | "video" }> {
  const { mime, ext, kind, bytes } = parseDealMediaDataUrl(dataUrl);
  const s = storage();
  if (!mediaBucketReady) {
    const { error } = await s.getBucket(MEDIA_BUCKET);
    if (error) {
      const { error: createError } = await s.createBucket(MEDIA_BUCKET, { public: false, fileSizeLimit: MEDIA_MAX_BYTES, allowedMimeTypes: Object.keys(DEAL_MEDIA_TYPES) });
      if (createError && !/already exists/i.test(createError.message)) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Couldn't prepare media storage" });
    }
    mediaBucketReady = true;
  }
  const path = `thread-${threadId}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await s.from(MEDIA_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Upload failed, please try again" });
  return { path, mime, kind };
}

/** Signed URLs (1 hour) for a page of deal-room media. Missing files map to null; never throws. */
export async function dealMediaUrls(paths: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  if (!paths.length) return out;
  try {
    const { data } = await storage().from(MEDIA_BUCKET).createSignedUrls(paths, 3600);
    for (const p of paths) out[p] = data?.find((d) => d.path === p)?.signedUrl ?? null;
  } catch {
    for (const p of paths) out[p] = null;
  }
  return out;
}
