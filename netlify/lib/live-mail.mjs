// Emails a guest the download link for a photo they bought, and tells the studio. Sent once per order.
import { livePhotoEmail, studioAlertEmail } from "./emails.mjs";
import { mailReady, sendMail } from "./mail.mjs";
import { eventTitle, fileName } from "./live.mjs";

export async function sendLivePhoto(order, origin, store) {
  if (order.emailedAt) return;
  try {
    if (!(await mailReady())) return;
    const link = `${origin}/api/live-order?o=${order.ref}&dl=1`;
    await sendMail({ to: order.email, ...livePhotoEmail({ link, event: eventTitle(order.event), name: fileName(order.key) }) });
    order.emailedAt = new Date().toISOString();
    await store.setJSON(order.ref, order);
    const to = process.env.PAYMENT_ALERT_EMAIL || process.env.GMAIL_USER;
    if (to && order.price > 0) {
      const mail = studioAlertEmail({
        subject: `💳 Live photo sold: $${order.price} · ${eventTitle(order.event)}`,
        kicker: "Photo sold · for you", title: "A photo <em>sold.</em>",
        intro: [`Someone bought ${fileName(order.key)} from ${eventTitle(order.event)}.`],
        items: [["Photo", fileName(order.key)], ["Event", eventTitle(order.event)], ["Buyer", order.email], ["Paid", `$${order.price} CAD · Square`]],
        link: `${origin}/live/${order.event}`, linkLabel: "Open the live album"
      });
      await sendMail({ to, ...mail, replyTo: order.email });
    }
  } catch (e) {
    console.error("Live photo email failed", e);
  }
}
