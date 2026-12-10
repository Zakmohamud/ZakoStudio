// Public: POST /api/live-buy { e, k, email } -> { url }  (Square checkout for one photo)
import { jsonResponse, liveOrdersStore, squareOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { addLead, eventPrice, eventTitle, fileName, isEventName, keyInEvent, newOrderRef } from "../lib/live.mjs";
import { createPaymentLink, squareEnabled } from "../lib/square.mjs";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  const { e: event, k: key } = body;
  const email = String(body.email || "").trim().toLowerCase();
  if (!isEventName(event) || !keyInEvent(event, key)) return jsonResponse(400, { message: "That photo isn't available." });
  if (!EMAIL.test(email)) return jsonResponse(400, { message: "Please enter a valid email so we can send you your photo." });
  if (!squareEnabled()) return jsonResponse(503, { message: "Checkout isn't available right now." });
  const cfg = eventsConfig();
  if (!cfg.enabled) return jsonResponse(503, { message: "Live events are not set up yet." });
  const head = await fetch(eventsObjectUrl(key, { cfg, expires: 60 }), { headers: { range: "bytes=0-0" } });
  if (!head.ok) return jsonResponse(404, { message: "That photo isn't available." });

  const ref = newOrderRef();
  const origin = process.env.URL || new URL(request.url).origin;
  const price = await eventPrice(event);
  if (price === 0) return jsonResponse(400, { message: "This photo is free. Please refresh the page." });
  let link;
  try {
    link = await createPaymentLink({
      name: `Photo ${fileName(key)} · ${eventTitle(event)}`,
      amount: price,
      note: `Live event photo ${key} for ${email}`,
      email,
      redirectUrl: `${origin}/live/${event}?order=${ref}`
    });
  } catch (e) {
    console.error("Square link failed", e);
    return jsonResponse(502, { message: "Checkout couldn't start. Please try again in a moment." });
  }
  const now = new Date().toISOString();
  await (await liveOrdersStore()).setJSON(ref, { ref, event, key, email, price, squareOrderId: link.orderId, paymentLinkId: link.id, createdAt: now });
  await (await squareOrdersStore()).setJSON(link.orderId, { kind: "live", ref, createdAt: now });
  await addLead({ event, email, key, kind: "paid checkout" });
  return jsonResponse(200, { url: link.url, ref });
}
