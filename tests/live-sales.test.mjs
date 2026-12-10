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

test("bundle price caps the total", async () => {
  const { quote } = await import("../netlify/lib/live.mjs");
  assert.equal(quote({ price: 10, bundle: null }, 3), 30);
  assert.equal(quote({ price: 10, bundle: 25 }, 2), 20);
  assert.equal(quote({ price: 10, bundle: 25 }, 4), 25);
  assert.equal(quote({ price: 0, bundle: 25 }, 4), 0);
});

test("a selection must be real, in the event and not hidden", async () => {
  const { checkSelection } = await import("../netlify/lib/live.mjs");
  const list = async () => [{ key: "fair/a.jpg" }, { key: "fair/b.jpg" }, { key: "fair/c.jpg" }];
  const s = { hidden: ["fair/c.jpg"] };
  assert.deepEqual(await checkSelection("fair", ["fair/a.jpg", "fair/b.jpg", "fair/a.jpg"], s, list), { keys: ["fair/a.jpg", "fair/b.jpg"] });
  assert.ok((await checkSelection("fair", ["fair/c.jpg"], s, list)).error);
  assert.ok((await checkSelection("fair", ["fair/z.jpg"], s, list)).error);
  assert.ok((await checkSelection("fair", ["other/a.jpg"], s, list)).error);
  assert.ok((await checkSelection("fair", [], s, list)).error);
});

test("guest email list shows consent", async () => {
  const { leadsCsv } = await import("../netlify/lib/live.mjs");
  const csv = leadsCsv([{ email: "a@b.co", consent: true, photos: "x.jpg y.jpg", kind: "free download", at: "t" }, { email: "c@d.co", consent: false, photos: "z.jpg", kind: "paid checkout", at: "t" }]);
  assert.match(csv, /^email,ok to email,photos,type,time/);
  assert.match(csv, /"a@b.co","yes","x.jpg y.jpg"/);
  assert.match(csv, /"c@d.co","no"/);
});
