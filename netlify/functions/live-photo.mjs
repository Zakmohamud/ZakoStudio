// Public: GET /api/live-photo?e=<event>&k=<photo key>
// Watermarked preview of one live-event photo. Made once from the original, then kept and reused.
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { isEventName, keyInEvent, makePreview } from "../lib/live.mjs";
import { jsonResponse, livePreviewsStore } from "../lib/referrals.mjs";

const headers = { "content-type": "image/jpeg", "cache-control": "public, max-age=86400, immutable", "x-robots-tag": "noindex" };

export default async function handler(request) {
  const url = new URL(request.url);
  const event = url.searchParams.get("e"), key = url.searchParams.get("k");
  if (!isEventName(event) || !keyInEvent(event, key)) return jsonResponse(400, { message: "Bad request." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });

  const store = await livePreviewsStore();
  const cached = await store.get(key, { type: "arrayBuffer" }).catch(() => null);
  if (cached) return new Response(cached, { status: 200, headers });

  const res = await fetch(eventsObjectUrl(key, { cfg, expires: 120 }));
  if (!res.ok) return jsonResponse(res.status === 404 ? 404 : 502, { message: "Photo not found." });
  let preview;
  try { preview = await makePreview(Buffer.from(await res.arrayBuffer())); }
  catch (e) { console.error("Preview failed", key, e); return jsonResponse(500, { message: "Could not make the preview." }); }
  await store.set(key, preview).catch((e) => console.error("Preview cache failed", e));
  return new Response(preview, { status: 200, headers });
}
