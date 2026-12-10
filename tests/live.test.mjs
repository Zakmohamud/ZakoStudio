import test from "node:test";
import assert from "node:assert/strict";
import { eventsConfig, eventsListUrl, parseList } from "../netlify/lib/r2.mjs";
import { isEventName } from "../netlify/functions/live.mjs";

test("events never fall back to the client-gallery key", () => {
  const saved = { ...process.env };
  process.env.R2_ACCOUNT_ID = "acct"; process.env.R2_ACCESS_KEY_ID = "main"; process.env.R2_SECRET_ACCESS_KEY = "mainsecret";
  delete process.env.R2_EVENTS_ACCESS_KEY_ID; delete process.env.R2_EVENTS_SECRET_ACCESS_KEY;
  assert.equal(eventsConfig().enabled, false);
  process.env.R2_EVENTS_ACCESS_KEY_ID = "ev"; process.env.R2_EVENTS_SECRET_ACCESS_KEY = "evsecret";
  const c = eventsConfig();
  assert.equal(c.enabled, true); assert.equal(c.id, "ev"); assert.equal(c.bucket, "zako-events");
  process.env = saved;
});

test("list url is a signed ListObjectsV2 request on the events bucket", () => {
  const u = new URL(eventsListUrl("test/", { cfg: { id: "AK", secret: "S", account: "acct", bucket: "zako-events" }, now: new Date("2026-12-10T00:00:00Z") }));
  assert.equal(u.host, "acct.r2.cloudflarestorage.com");
  assert.equal(u.pathname, "/zako-events");
  assert.equal(u.searchParams.get("list-type"), "2");
  assert.equal(u.searchParams.get("prefix"), "test/");
  assert.match(u.searchParams.get("X-Amz-Signature"), /^[0-9a-f]{64}$/);
});

test("parses list results and pagination", () => {
  const xml = `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>abc</NextContinuationToken>
    <Contents><Key>test/DSC0001.JPG</Key><LastModified>2026-12-10T01:00:00.000Z</LastModified><Size>1200</Size></Contents>
    <Contents><Key>test/a &amp; b.jpg</Key><LastModified>2026-12-10T01:00:05.000Z</LastModified><Size>900</Size></Contents></ListBucketResult>`;
  const { items, next } = parseList(xml);
  assert.equal(next, "abc");
  assert.deepEqual(items.map((x) => x.key), ["test/DSC0001.JPG", "test/a & b.jpg"]);
  assert.equal(items[0].size, 1200);
});

test("event names are simple slugs", () => {
  assert.ok(isEventName("test")); assert.ok(isEventName("smith-wedding-2026"));
  assert.ok(!isEventName("../x")); assert.ok(!isEventName("Test")); assert.ok(!isEventName(""));
});
