// Emails a guest the download link for a photo they bought, and tells the studio. Sent once per order.
import { livePhotoEmail, studioAlertEmail } from "./emails.mjs";
import { mailReady, sendMail } from "./mail.mjs";
import { eventTitle, orderKeys, photosLabel } from "./live.mjs";

export async function sendLivePhoto(order, origin, store) {
  if (order.emailedAt) return;
  try {
    if (!(await mailReady())) return;
    const n = orderKeys(order).length;
    const link = `${origin}/live/${order.event}?order=${order.ref}`;
    await sendMail({ to: order.email, ...livePhotoEmail({ link, event: eventTitle(order.event), name: photosLabel(n), count: n }) });
    order.emailedAt = new Date().toISOString();
    await store.setJSON(order.ref, order);
    const to = process.env.PAYMENT_ALERT_EMAIL || process.env.GMAIL_USER;
    if (to && order.price > 0) {
      const mail = studioAlertEmail({
        subject: `💳 Live photo sold: $${order.price} · ${eventTitle(order.event)}`,
        kicker: "Photo sold · for you", title: `${orderKeys(order).length > 1 ? "Photos" : "A photo"} <em>sold.</em>`,
        intro: [`Someone bought ${photosLabel(orderKeys(order).length)} from ${eventTitle(order.event)}.`],
        items: [["Photo", photosLabel(orderKeys(order).length)], ["Event", eventTitle(order.event)], ["Buyer", order.email], ["Paid", `$${order.price} CAD · Square`]],
        link: `${origin}/live/${order.event}`, linkLabel: "Open the live album"
      });
      await sendMail({ to, ...mail, replyTo: order.email });
    }
  } catch (e) {
    console.error("Live photo email failed", e);
  }
}
