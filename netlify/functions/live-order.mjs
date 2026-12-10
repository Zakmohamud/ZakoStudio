// Public: GET /api/live-order?o=<ref>              -> { paid, event, free, photos:[{ name, preview, download }] }
//         GET /api/live-order?o=<ref>&dl=1&i=<n>   -> redirects to photo n's full-size file once paid
import { jsonResponse, liveOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { fileName, isOrderRef, orderKeys } from "../lib/live.mjs";
import { getOrder, orderPaid } from "../lib/square.mjs";
import { sendLivePhoto } from "../lib/live-mail.mjs";
import { previewSrc } from "./live.mjs";

export default async function handler(request) {
  const url = new URL(request.url);
  const ref = url.searchParams.get("o");
  if (!isOrderRef(ref)) return jsonResponse(400, { message: "Unknown order." });
  const store = await liveOrdersStore();
  const order = await store.get(ref, { type: "json" });
  if (!order) return jsonResponse(404, { message: "Unknown order." });

  // The webhook normally marks it paid; if the guest gets back first, ask Square directly.
  if (!order.paidAt && order.squareOrderId) {
    try {
      const sq = await getOrder(order.squareOrderId);
      if (orderPaid(sq)) {
        order.paidAt = new Date().toISOString();
        await store.setJSON(ref, order);
        await sendLivePhoto(order, process.env.URL || url.origin, store);
      }
    } catch (e) { console.error("Square order check failed", e); }
  }
  const keys = orderKeys(order);
  if (!order.paidAt) return jsonResponse(200, { paid: false, event: order.event, count: keys.length });

  if (url.searchParams.get("dl") === "1") {
    const i = Math.max(0, Math.min(keys.length - 1, Number(url.searchParams.get("i") || 0) | 0));
    const cfg = eventsConfig();
    return new Response(null, { status: 302, headers: { location: eventsObjectUrl(keys[i], { cfg, expires: 900, downloadName: `ZakoStudio-${fileName(keys[i])}` }), "cache-control": "no-store" } });
  }
  return jsonResponse(200, {
    paid: true, event: order.event, free: Boolean(order.free),
    photos: keys.map((k, i) => ({ name: fileName(k), preview: previewSrc(order.event, k), download: `/api/live-order?o=${ref}&dl=1&i=${i}` }))
  });
}
