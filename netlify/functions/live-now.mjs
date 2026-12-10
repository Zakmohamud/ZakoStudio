// Public: GET /api/live-now -> { event }
// The event whose folder got the newest photo. Powers the one permanent QR code at /live/now.
import { jsonResponse } from "../lib/referrals.mjs";
import { eventsConfig, listEventPhotos } from "../lib/r2.mjs";
import { currentEvent, isEventName } from "../lib/live.mjs";

export function newestEvent(items) {
  let best = null;
  for (const x of items) {
    const parts = x.key.split("/");
    if (parts.length < 2 || !isEventName(parts[0])) continue;
    if (!best || x.modified > best.modified) best = { event: parts[0], modified: x.modified };
  }
  return best;
}

export default async function handler() {
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  try {
    let best = newestEvent(await listEventPhotos("test", cfg));
    // "Start event" wins until a photo lands in some other folder after it.
    const cur = await currentEvent();
    if (cur?.event && isEventName(cur.event) && (!best || cur.at >= best.modified)) best = { event: cur.event, modified: cur.at };
    if (!best) return jsonResponse(404, { message: "No photos yet." });
    return new Response(JSON.stringify(best), { status: 200, headers: { "content-type": "application/json", "cache-control": "public, max-age=10" } });
  } catch (e) {
    return jsonResponse(502, { message: "Could not find the current event." });
  }
}
