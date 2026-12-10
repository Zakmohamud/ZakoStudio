// Live events: photos the phone uploads during an event, shown to guests as watermarked previews,
// sold one at a time through Square, with the full-size file unlocked after payment.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { liveLeadsStore, liveSettingsStore } from "./referrals.mjs";

export const isEventName = (s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(s);
export const eventTitle = (e) => e === "test" ? "Live test" : e.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// A photo key belongs to an event when it sits in that event's folder (the "test" event shows everything).
export function keyInEvent(event, key) {
  if (typeof key !== "string" || key.length > 300 || key.includes("..")) return false;
  if (!/\.(jpe?g|png|heic|heif|webp)$/i.test(key)) return false;
  if (key.split("/").some((p) => !p || p.startsWith("_") || p.startsWith("."))) return false;
  return event === "test" ? true : key.startsWith(`${event}/`);
}

export function photoPrice() {
  const n = Number(String(process.env.LIVE_PHOTO_PRICE || "").trim());
  return n > 0 && n < 1000 ? Math.round(n * 100) / 100 : 10;
}

export function cleanPrice(v) {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) && n >= 0 && n < 1000 ? Math.round(n * 100) / 100 : null;
}

// Each event can have its own price (0 = free downloads); otherwise the default.
export async function eventPrice(event) {
  try {
    const s = await (await liveSettingsStore()).get(event, { type: "json" });
    const p = cleanPrice(s?.price);
    if (p !== null) return p;
  } catch (e) { console.error("Live settings read failed", e); }
  return photoPrice();
}

export async function setEventPrice(event, price) {
  await (await liveSettingsStore()).setJSON(event, { price, updatedAt: new Date().toISOString() });
}

export function passwordOk(given) {
  const want = String(process.env.LIVE_UPLOAD_PASSWORD || "").trim();
  if (!want || typeof given !== "string") return false;
  const a = createHash("sha256").update(given).digest(), b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

export const newOrderRef = () => randomBytes(18).toString("base64url");
export const isOrderRef = (s) => typeof s === "string" && /^[A-Za-z0-9_-]{20,40}$/.test(s);

export const fileName = (key) => key.split("/").pop();

// Original photo in, small watermarked JPEG out. No location or camera data is kept.
export async function makePreview(input, { long = 1400 } = {}) {
  const sharp = (await import("sharp")).default;
  const resized = await sharp(input, { failOn: "none" }).rotate().resize({ width: long, height: long, fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const { WATERMARK_TILE } = await import("./watermark-tile.mjs");
  return sharp(resized.data).composite([{ input: WATERMARK_TILE, tile: true, gravity: "northwest" }]).jpeg({ quality: 78, mozjpeg: true }).toBuffer();
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

// Every guest email (free downloads and purchases), kept per event for the studio's mailing list.
export async function addLead({ event, email, key, kind }) {
  try {
    await (await liveLeadsStore()).setJSON(`${event}/${Date.now()}-${randomBytes(4).toString("hex")}`, { event, email, photo: fileName(key), kind, at: new Date().toISOString() });
  } catch (e) { console.error("Lead save failed", e); }
}

export async function listLeads(event) {
  const store = await liveLeadsStore();
  const { blobs } = await store.list({ prefix: `${event}/` });
  const rows = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" }).catch(() => null)));
  return rows.filter(Boolean).sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function leadsCsv(rows) {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return ["email,photo,type,time", ...rows.map((r) => [r.email, r.photo, r.kind, r.at].map(q).join(","))].join("\n");
}
