import test from "node:test";
import assert from "node:assert/strict";
import { keyInEvent, isOrderRef, newOrderRef, photoPrice, eventTitle } from "../netlify/lib/live.mjs";
import { orderPaid } from "../netlify/lib/square.mjs";

test("photo keys must sit inside the event and be images", () => {
  assert.equal(keyInEvent("wedding-a", "wedding-a/DSC1.JPG"), true);
  assert.equal(keyInEvent("wedding-a", "other/DSC1.jpg"), false);
  assert.equal(keyInEvent("wedding-a", "wedding-a/clip.mp4"), false);
  assert.equal(keyInEvent("wedding-a", "wedding-a/../x.jpg"), false);
  assert.equal(keyInEvent("wedding-a", "wedding-a/_previews/x.jpg"), false);
  assert.equal(keyInEvent("test", "anything/x.jpg"), true);
});

test("order refs are random and checked", () => {
  const r = newOrderRef();
  assert.ok(isOrderRef(r)); assert.notEqual(r, newOrderRef());
  assert.equal(isOrderRef("../../etc"), false);
});

test("price defaults to $10 and reads the env", () => {
  delete process.env.LIVE_PHOTO_PRICE; assert.equal(photoPrice(), 10);
  process.env.LIVE_PHOTO_PRICE = "7.5"; assert.equal(photoPrice(), 7.5);
  process.env.LIVE_PHOTO_PRICE = "abc"; assert.equal(photoPrice(), 10);
  delete process.env.LIVE_PHOTO_PRICE;
});

test("square order paid check", () => {
  assert.equal(orderPaid({ state: "OPEN" }), false);
  assert.equal(orderPaid({ state: "COMPLETED" }), true);
  assert.equal(orderPaid({ state: "OPEN", tenders: [{ id: "t" }] }), true);
  assert.equal(eventTitle("winter-market"), "Winter Market");
});

test("an unset event price is not free", async () => {
  const { cleanPrice } = await import("../netlify/lib/live.mjs");
  assert.equal(cleanPrice(undefined), null);
  assert.equal(cleanPrice(""), null);
  assert.equal(cleanPrice("0"), 0);
  assert.equal(cleanPrice(0), 0);
  assert.equal(cleanPrice("12.5"), 12.5);
});

test("the permanent link picks the folder with the newest photo", async () => {
  const { newestEvent } = await import("../netlify/functions/live-now.mjs");
  assert.deepEqual(newestEvent([
    { key: "winter-market/a.jpg", modified: "2026-12-10T01:00:00Z" },
    { key: "event-photos/b.jpg", modified: "2026-12-10T03:00:00Z" },
    { key: "loose.jpg", modified: "2026-12-10T05:00:00Z" }
  ]), { event: "event-photos", modified: "2026-12-10T03:00:00Z" });
  assert.equal(newestEvent([]), null);
});
