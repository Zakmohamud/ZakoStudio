// Public: GET /api/live?e=<event>
// Lists an event's photos, newest first. Only watermarked previews are handed out; originals stay private.
import { jsonResponse } from "../lib/referrals.mjs";
import { eventsConfig, listEventPhotos } from "../lib/r2.mjs";
import { eventSettings, eventTitle, isEventName } from "../lib/live.mjs";

export { isEventName };

export const previewSrc = (event, key) => `/api/live-photo?e=${encodeURIComponent(event)}&k=${encodeURIComponent(key)}`;

export default async function handler(request) {
  const url = new URL(request.url);
  const event = url.searchParams.get("e");
  if (!isEventName(event)) return jsonResponse(400, { message: "Unknown event." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  const settings = await eventSettings(event);
  let items;
  try { items = await listEventPhotos(event, cfg); }
  catch (e) { return jsonResponse(502, { message: "Could not read the event photos.", detail: String(e.message || e) }); }
  const hidden = new Set(settings.hidden);
  items = items.filter((x) => !hidden.has(x.key)).sort((a, b) => (a.modified < b.modified ? 1 : -1));
  const photos = items.slice(0, 1000).map((x) => ({ key: x.key, name: x.key.split("/").pop(), modified: x.modified, src: previewSrc(event, x.key) }));
  return new Response(JSON.stringify({ event, title: eventTitle(event), price: settings.price, bundle: settings.bundle, currency: "CAD", count: items.length, photos, checkedAt: new Date().toISOString() }), {
    status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" }
  });
}
