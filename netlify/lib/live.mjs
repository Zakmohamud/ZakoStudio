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

// Per-event settings: price (0 = free), optional bundle cap, hidden photos.
export async function eventSettings(event) {
  let raw = {};
  try { raw = (await (await liveSettingsStore()).get(event, { type: "json" })) || {}; }
  catch (e) { console.error("Live settings read failed", e); }
  const price = cleanPrice(raw.price);
  const bundle = cleanPrice(raw.bundle);
  return { price: price === null ? photoPrice() : price, bundle: bundle && bundle > 0 ? bundle : null, hidden: Array.isArray(raw.hidden) ? raw.hidden : [] , raw };
}

export async function saveEventSettings(event, patch) {
  const store = await liveSettingsStore();
  const raw = (await store.get(event, { type: "json" }).catch(() => null)) || {};
  const next = { ...raw, ...patch, updatedAt: new Date().toISOString() };
  await store.setJSON(event, next);
  return next;
}

export async function eventPrice(event) { return (await eventSettings(event)).price; }
export async function setEventPrice(event, price) { await saveEventSettings(event, { price }); }

// What a guest pays for n photos: the per-photo price, capped at the bundle price when there is one.
export function quote({ price, bundle }, n) {
  if (!price || n < 1) return 0;
  const full = Math.round(price * n * 100) / 100;
  return bundle && bundle < full ? bundle : full;
}

// The event the permanent QR code (/live/now) opens, when set with "Start event".
const CURRENT = "_current";
export async function setCurrentEvent(event) {
  await (await liveSettingsStore()).setJSON(CURRENT, { event, at: new Date().toISOString() });
}
export async function currentEvent() {
  try { return await (await liveSettingsStore()).get(CURRENT, { type: "json" }); } catch { return null; }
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
export async function addLead({ event, email, keys, kind, consent }) {
  try {
    await (await liveLeadsStore()).setJSON(`${event}/${Date.now()}-${randomBytes(4).toString("hex")}`, { event, email, photos: keys.map(fileName).join(" "), kind, consent: Boolean(consent), at: new Date().toISOString() });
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
  return ["email,ok to email,photos,type,time", ...rows.map((r) => [r.email, r.consent ? "yes" : "no", r.photos || r.photo, r.kind, r.at].map(q).join(","))].join("\n");
}

export const orderKeys = (order) => (Array.isArray(order.keys) && order.keys.length ? order.keys : [order.key]);
export const photosLabel = (n) => (n === 1 ? "1 photo" : `${n} photos`);

// Checks a guest's chosen photos: real, in this event, not hidden. Returns the clean list or an error message.
export async function checkSelection(event, keys, settings, listPhotos) {
  if (!Array.isArray(keys) || !keys.length) return { error: "Pick at least one photo." };
  if (keys.length > 60) return { error: "Please pick 60 photos or fewer." };
  const unique = [...new Set(keys)];
  if (!unique.every((k) => keyInEvent(event, k))) return { error: "One of those photos isn't available." };
  const hidden = new Set(settings.hidden);
  const have = new Set((await listPhotos(event)).map((x) => x.key));
  if (!unique.every((k) => have.has(k) && !hidden.has(k))) return { error: "One of those photos isn't available any more. Please refresh." };
  return { keys: unique };
}
