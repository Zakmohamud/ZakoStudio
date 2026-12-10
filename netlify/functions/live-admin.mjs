// Private (upload password): POST /api/live-admin { password, event, action, ... }
//   action "get"      -> settings, all photos (hidden ones marked), whether it's the live event
//   action "save"     { price, bundle }  -> saves prices (price 0 = free; bundle empty = none)
//   action "start"    -> makes the permanent QR code (/live/now) open this event
//   action "hide" / "show" { key } -> hides or brings back one photo
//   action "emails"   -> guest emails as a CSV file
import { jsonResponse } from "../lib/referrals.mjs";
import { eventsConfig, listEventPhotos } from "../lib/r2.mjs";
import { cleanPrice, currentEvent, eventSettings, isEventName, keyInEvent, leadsCsv, listLeads, passwordOk, saveEventSettings, setCurrentEvent } from "../lib/live.mjs";
import { previewSrc } from "./live.mjs";

export default async function handler(request) {
  if (request.method !== "POST") return jsonResponse(405, { message: "Use POST." });
  let body = {};
  try { body = await request.json(); } catch { return jsonResponse(400, { message: "Bad request." }); }
  if (!passwordOk(body.password)) return jsonResponse(401, { message: "Wrong password." });
  const event = String(body.event || "").trim().toLowerCase();
  if (!isEventName(event)) return jsonResponse(400, { message: "Event names use lowercase letters, numbers and dashes, like winter-market." });
  const action = body.action || (body.price !== undefined && body.price !== "" ? "save" : "get");

  if (action === "emails") {
    const rows = await listLeads(event);
    return new Response(leadsCsv(rows), { status: 200, headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${event}-emails.csv"`, "cache-control": "no-store", "x-count": String(rows.length) } });
  }
  if (action === "save") {
    const price = cleanPrice(body.price);
    if (price === null) return jsonResponse(400, { message: "Enter a price like 10, 7.50 or 0 for free." });
    let bundle = null;
    if (body.bundle !== undefined && String(body.bundle).trim() !== "") {
      bundle = cleanPrice(body.bundle);
      if (bundle === null) return jsonResponse(400, { message: "Enter the bundle price as a number, like 25, or leave it empty." });
      if (bundle === 0) bundle = null;
    }
    await saveEventSettings(event, { price, bundle });
  }
  if (action === "start") await setCurrentEvent(event);
  if (action === "hide" || action === "show") {
    if (!keyInEvent(event, body.key)) return jsonResponse(400, { message: "Unknown photo." });
    const { hidden } = await eventSettings(event);
    const set = new Set(hidden);
    action === "hide" ? set.add(body.key) : set.delete(body.key);
    await saveEventSettings(event, { hidden: [...set] });
  }

  const settings = await eventSettings(event);
  const hidden = new Set(settings.hidden);
  let photos = [];
  try { photos = await listEventPhotos(event, eventsConfig()); } catch (e) { console.error(e); }
  photos.sort((a, b) => (a.modified < b.modified ? 1 : -1));
  const cur = await currentEvent();
  return jsonResponse(200, {
    event, price: settings.price, bundle: settings.bundle, saved: action === "save", started: action === "start",
    live: cur?.event === event, liveEvent: cur?.event || null,
    photos: photos.slice(0, 500).map((x) => ({ key: x.key, name: x.key.split("/").pop(), src: previewSrc(event, x.key), hidden: hidden.has(x.key) }))
  });
}
