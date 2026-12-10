// Private: POST /api/live-admin { password, event, price }  -> sets that event's price (0 = free)
import { jsonResponse } from "../lib/referrals.mjs";
import { cleanPrice, eventPrice, isEventName, leadsCsv, listLeads, passwordOk, setEventPrice } from "../lib/live.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  if (!passwordOk(body.password)) return jsonResponse(401, { message: "Wrong password." });
  const event = String(body.event || "").trim().toLowerCase();
  if (!isEventName(event)) return jsonResponse(400, { message: "Event names use lowercase letters, numbers and dashes, like winter-market." });
  if (body.action === "emails") {
    const rows = await listLeads(event);
    return new Response(leadsCsv(rows), { status: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${event}-emails.csv"`, "cache-control": "no-store", "x-count": String(rows.length) } });
  }
  if (body.price === undefined || body.price === "") return jsonResponse(200, { event, price: await eventPrice(event) });
  const price = cleanPrice(body.price);
  if (price === null) return jsonResponse(400, { message: "Enter a price like 10, 7.50 or 0 for free." });
  await setEventPrice(event, price);
  return jsonResponse(200, { event, price, saved: true });
}
