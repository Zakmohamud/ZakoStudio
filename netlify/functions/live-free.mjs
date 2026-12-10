// Public: GET /api/live-free?e=<event>&k=<photo key>
// For events set to $0: sends the full-size photo straight away, no checkout.
import { jsonResponse } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { eventPrice, fileName, isEventName, keyInEvent } from "../lib/live.mjs";

export default async function handler(request) {
  const url = new URL(request.url);
  const event = url.searchParams.get("e"), key = url.searchParams.get("k");
  if (!isEventName(event) || !keyInEvent(event, key)) return jsonResponse(400, { message: "That photo isn't available." });
  if ((await eventPrice(event)) !== 0) return jsonResponse(402, { message: "This photo isn't free." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  return new Response(null, { status: 302, headers: { location: eventsObjectUrl(key, { cfg, expires: 900, downloadName: `ZakoStudio-${fileName(key)}` }), "cache-control": "no-store" } });
}
