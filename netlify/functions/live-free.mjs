// Public: POST /api/live-free { e, k, email } -> { download }
// For events set to $0: the guest leaves their email, gets the full-size photo right away, and the link by email.
import { jsonResponse, liveOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { EMAIL_RE, addLead, eventPrice, isEventName, keyInEvent, newOrderRef } from "../lib/live.mjs";
import { sendLivePhoto } from "../lib/live-mail.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  const { e: event, k: key } = body;
  const email = String(body.email || "").trim().toLowerCase();
  if (!isEventName(event) || !keyInEvent(event, key)) return jsonResponse(400, { message: "That photo isn't available." });
  if (!EMAIL_RE.test(email)) return jsonResponse(400, { message: "Please enter your email so we can send you your photo." });
  if ((await eventPrice(event)) !== 0) return jsonResponse(402, { message: "This photo isn't free. Please refresh the page." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  const head = await fetch(eventsObjectUrl(key, { cfg, expires: 60 }), { headers: { range: "bytes=0-0" } });
  if (!head.ok) return jsonResponse(404, { message: "That photo isn't available." });

  const ref = newOrderRef(), now = new Date().toISOString();
  const order = { ref, event, key, email, price: 0, free: true, createdAt: now, paidAt: now };
  const store = await liveOrdersStore();
  await store.setJSON(ref, order);
  await addLead({ event, email, key, kind: "free download" });
  await sendLivePhoto(order, process.env.URL || new URL(request.url).origin, store);
  return jsonResponse(200, { download: `/api/live-order?o=${ref}&dl=1` });
}
