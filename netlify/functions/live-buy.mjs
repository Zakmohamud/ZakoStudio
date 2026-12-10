// Public: POST /api/live-buy { e, keys:[...], email, consent } -> { url }  (one Square checkout for the chosen photos)
import { jsonResponse, liveOrdersStore, squareOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, listEventPhotos } from "../lib/r2.mjs";
import { EMAIL_RE, addLead, checkSelection, eventSettings, eventTitle, isEventName, newOrderRef, photosLabel, quote } from "../lib/live.mjs";
import { createPaymentLink, squareEnabled } from "../lib/square.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  const event = body.e;
  const keys = Array.isArray(body.keys) ? body.keys : body.k ? [body.k] : [];
  const email = String(body.email || "").trim().toLowerCase();
  if (!isEventName(event)) return jsonResponse(400, { message: "That event isn't available." });
  if (!EMAIL_RE.test(email)) return jsonResponse(400, { message: "Please enter a valid email so we can send you your photos." });
  if (!squareEnabled()) return jsonResponse(503, { message: "Checkout isn't available right now." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  const settings = await eventSettings(event);
  if (settings.price === 0) return jsonResponse(400, { message: "These photos are free. Please refresh the page." });
  const sel = await checkSelection(event, keys, settings, (ev) => listEventPhotos(ev, cfg));
  if (sel.error) return jsonResponse(400, { message: sel.error });

  const ref = newOrderRef();
  const origin = process.env.URL || new URL(request.url).origin;
  const amount = quote(settings, sel.keys.length);
  let link;
  try {
    link = await createPaymentLink({
      name: `${photosLabel(sel.keys.length)} · ${eventTitle(event)} · Zako Studio`,
      amount,
      note: `Live event photos for ${email}: ${sel.keys.join(", ")}`.slice(0, 500),
      email,
      redirectUrl: `${origin}/live/${event}?order=${ref}`
    });
  } catch (e) {
    console.error("Square link failed", e);
    return jsonResponse(502, { message: "Checkout couldn't start. Please try again in a moment." });
  }
  const now = new Date().toISOString();
  await (await liveOrdersStore()).setJSON(ref, { ref, event, keys: sel.keys, key: sel.keys[0], email, consent: Boolean(body.consent), price: amount, squareOrderId: link.orderId, paymentLinkId: link.id, createdAt: now });
  await (await squareOrdersStore()).setJSON(link.orderId, { kind: "live", ref, createdAt: now });
  await addLead({ event, email, keys: sel.keys, kind: "paid checkout", consent: body.consent });
  return jsonResponse(200, { url: link.url, ref });
}
