// Public: POST /api/live-free { e, keys:[...], email, consent } -> { ref }
// For events set to $0: the guest leaves their email and gets the full-size photos right away (and the link by email).
import { jsonResponse, liveOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, listEventPhotos } from "../lib/r2.mjs";
import { EMAIL_RE, addLead, checkSelection, eventSettings, isEventName, newOrderRef } from "../lib/live.mjs";
import { sendLivePhoto } from "../lib/live-mail.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  const event = body.e;
  const keys = Array.isArray(body.keys) ? body.keys : body.k ? [body.k] : [];
  const email = String(body.email || "").trim().toLowerCase();
  if (!isEventName(event)) return jsonResponse(400, { message: "That event isn't available." });
  if (!EMAIL_RE.test(email)) return jsonResponse(400, { message: "Please enter your email so we can send you your photos." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  const settings = await eventSettings(event);
  if (settings.price !== 0) return jsonResponse(402, { message: "These photos aren't free. Please refresh the page." });
  const sel = await checkSelection(event, keys, settings, (ev) => listEventPhotos(ev, cfg));
  if (sel.error) return jsonResponse(400, { message: sel.error });

  const ref = newOrderRef(), now = new Date().toISOString();
  const order = { ref, event, keys: sel.keys, key: sel.keys[0], email, consent: Boolean(body.consent), price: 0, free: true, createdAt: now, paidAt: now };
  const store = await liveOrdersStore();
  await store.setJSON(ref, order);
  await addLead({ event, email, keys: sel.keys, kind: "free download", consent: body.consent });
  await sendLivePhoto(order, process.env.URL || new URL(request.url).origin, store);
  return jsonResponse(200, { ref });
}
