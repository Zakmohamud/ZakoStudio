import test from "node:test";
import assert from "node:assert/strict";
import { checkAuth, multistatus, pathToKey, isImageName } from "../netlify/lib/dav.mjs";
import { parseList } from "../netlify/lib/r2.mjs";

test("paths map to bucket keys and unsafe paths are refused", () => {
  assert.deepEqual(pathToKey("/dav/").key, "");
  assert.equal(pathToKey("/dav").key, "");
  assert.equal(pathToKey("/dav/test/DSC01.JPG").key, "test/DSC01.JPG");
  assert.equal(pathToKey("/dav/test/").isDirPath, true);
  assert.equal(pathToKey("/dav/test/%2e%2e/x.jpg"), null);
  assert.equal(pathToKey("/other/x.jpg"), null);
});

test("basic auth checks the password", () => {
  const h = "Basic " + Buffer.from("zako:s3cret-pass").toString("base64");
  assert.ok(checkAuth(h, "s3cret-pass"));
  assert.ok(!checkAuth(h, "other"));
  assert.ok(!checkAuth(h, ""));
  assert.ok(!checkAuth(null, "s3cret-pass"));
});

test("multistatus lists folders and files", () => {
  const out = multistatus([{ key: "", dir: true }, { key: "test", dir: true }, { key: "test/a b.jpg", size: 10, modified: "2026-12-10T01:00:00Z" }]);
  assert.match(out, /<D:href>\/dav\/<\/D:href>/);
  assert.match(out, /<D:href>\/dav\/test\/<\/D:href><D:propstat><D:prop><D:resourcetype><D:collection\/>/);
  assert.match(out, /<D:href>\/dav\/test\/a%20b\.jpg<\/D:href>/);
  assert.match(out, /<D:getcontentlength>10<\/D:getcontentlength>/);
});

test("only photos are accepted", () => {
  assert.ok(isImageName("DSC01.JPG")); assert.ok(!isImageName("clip.MP4")); assert.ok(!isImageName("x.ARW"));
});

test("list parsing returns sub-folders", () => {
  const r = parseList("<ListBucketResult><CommonPrefixes><Prefix>test/</Prefix></CommonPrefixes><Contents><Key>a.jpg</Key><Size>3</Size><LastModified>2026-12-10T00:00:00Z</LastModified></Contents></ListBucketResult>");
  assert.deepEqual(r.folders, ["test/"]); assert.equal(r.items[0].key, "a.jpg");
});

test("function paths map the same as /dav paths", () => {
  assert.equal(pathToKey("/.netlify/functions/dav/test/a.jpg").key, "test/a.jpg");
  assert.equal(pathToKey("/.netlify/functions/dav").key, "");
});
