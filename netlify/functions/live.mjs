// Public: GET /api/live?e=<event>[&since=<iso>]
// Lists the photos the phone has uploaded into the events bucket under <event>/, newest first, with signed
// links that work for an hour. Test version: no watermark yet, so only use it with test photos.
import { jsonResponse } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl, listEventPhotos } from "../lib/r2.mjs";

export const isEventName = (s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(s);

export default async function handler(request) {
  const url = new URL(request.url);
  const event = url.searchParams.get("e");
  if (!isEventName(event)) return jsonResponse(400, { message: "Unknown event." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  let items;
  try { items = await listEventPhotos(event, cfg); }
  catch (e) { return jsonResponse(502, { message: "Could not read the event photos.", detail: String(e.message || e) }); }
  items.sort((a, b) => (a.modified < b.modified ? 1 : -1));
  const photos = items.slice(0, 500).map((x) => ({
    key: x.key, name: x.key.split("/").pop(), size: x.size, modified: x.modified, src: eventsObjectUrl(x.key, { cfg })
  }));
  return new Response(JSON.stringify({ event, count: items.length, photos, checkedAt: new Date().toISOString() }), {
    status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" }
  });
}
