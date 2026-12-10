// Public: GET /api/live-order?o=<ref>          -> { paid, name, download }
//         GET /api/live-order?o=<ref>&dl=1     -> redirects to the full-size file once paid
import { jsonResponse, liveOrdersStore } from "../lib/referrals.mjs";
import { eventsConfig, eventsObjectUrl } from "../lib/r2.mjs";
import { fileName, isOrderRef } from "../lib/live.mjs";
import { getOrder, orderPaid } from "../lib/square.mjs";
import { sendLivePhoto } from "../lib/live-mail.mjs";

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
        const origin = process.env.URL || url.origin;
        await sendLivePhoto(order, origin, store);
      }
    } catch (e) { console.error("Square order check failed", e); }
  }
  if (!order.paidAt) return jsonResponse(200, { paid: false, name: fileName(order.key) });

  if (url.searchParams.get("dl") === "1") {
    const cfg = eventsConfig();
    return new Response(null, { status: 302, headers: { location: eventsObjectUrl(order.key, { cfg, expires: 900, downloadName: `ZakoStudio-${fileName(order.key)}` }), "cache-control": "no-store" } });
  }
  return jsonResponse(200, { paid: true, name: fileName(order.key), download: `/api/live-order?o=${ref}&dl=1`, preview: `/api/live-photo?e=${encodeURIComponent(order.event)}&k=${encodeURIComponent(order.key)}` });
}
