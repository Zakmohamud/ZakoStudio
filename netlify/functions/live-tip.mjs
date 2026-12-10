// Public: POST /api/live-tip { e, amount, ref? } -> { url }  (optional tip on a free event, through Square)
import { jsonResponse, squareOrdersStore } from "../lib/referrals.mjs";
import { cleanPrice, eventTitle, isEventName, isOrderRef } from "../lib/live.mjs";
import { createPaymentLink, squareEnabled } from "../lib/square.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  const event = body.e, amount = cleanPrice(body.amount);
  if (!isEventName(event)) return jsonResponse(400, { message: "Unknown event." });
  if (!amount || amount < 1 || amount > 500) return jsonResponse(400, { message: "Choose a tip between $1 and $500." });
  if (!squareEnabled()) return jsonResponse(503, { message: "Tips aren't available right now." });
  const origin = process.env.URL || new URL(request.url).origin;
  const back = isOrderRef(body.ref) ? `&order=${body.ref}` : "";
  let link;
  try {
    link = await createPaymentLink({ name: `Thank-you tip · ${eventTitle(event)} · Zako Studio`, amount, note: `Tip from the ${eventTitle(event)} live album`, redirectUrl: `${origin}/live/${event}?tip=thanks${back}` });
  } catch (e) {
    console.error("Square tip link failed", e);
    return jsonResponse(502, { message: "Couldn't open the tip page. Please try again." });
  }
  await (await squareOrdersStore()).setJSON(link.orderId, { kind: "tip", event, amount, createdAt: new Date().toISOString() });
  return jsonResponse(200, { url: link.url });
}
