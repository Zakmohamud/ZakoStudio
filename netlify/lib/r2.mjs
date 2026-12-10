// Minimal Cloudflare R2 (S3-compatible) client: presigned URLs (AWS Signature V4) and signed DELETE.
// Turned on by four Netlify environment variables: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
import { createHash, createHmac } from "node:crypto";

export const r2Enabled = () =>
  Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);

const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
const encPath = (key) => key.split("/").map(enc).join("/");

// Generic SigV4 query-string presign. Exported (with explicit options) so it can be checked against AWS's published example.
export function presign({ method, host, path, accessKey, secretKey, region = "auto", service = "s3", expires = 900, now = new Date(), extraQuery = {} }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const q = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": "host",
    ...extraQuery
  };
  const query = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join("&");
  const canonical = [method, path, query, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256(canonical)].join("\n");
  const kSign = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, day), region), service), "aws4_request");
  const sig = createHmac("sha256", kSign).update(toSign).digest("hex");
  return `https://${host}${path}?${query}&X-Amz-Signature=${sig}`;
}

const env = (k) => String(process.env[k] || "").trim();

// Describes the configured keys without revealing them (length and character set only).
export function keyShape() {
  const id = env("R2_ACCESS_KEY_ID"), secret = env("R2_SECRET_ACCESS_KEY");
  return {
    accessKeyId: { length: id.length, hex: /^[0-9a-f]+$/i.test(id), hadSpaces: id !== String(process.env.R2_ACCESS_KEY_ID || "") },
    secret: { length: secret.length, hex: /^[0-9a-f]+$/i.test(secret), hadSpaces: secret !== String(process.env.R2_SECRET_ACCESS_KEY || "") }
  };
}

function target(key) {
  const host = `${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`;
  return { host, path: `/${enc(env("R2_BUCKET"))}/${encPath(key)}` };
}

export function r2Url(method, key, { expires = 900, downloadName } = {}) {
  const { host, path } = target(key);
  const extraQuery = downloadName ? { "response-content-disposition": `attachment; filename="${downloadName.replace(/"/g, "")}"` } : {};
  return presign({ method, host, path, accessKey: env("R2_ACCESS_KEY_ID"), secretKey: env("R2_SECRET_ACCESS_KEY"), expires, extraQuery });
}

export async function r2Delete(key) {
  const res = await fetch(r2Url("DELETE", key, { expires: 120 }), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`R2 delete failed (${res.status})`);
}

// ---- Live events: a separate bucket (R2_EVENTS_BUCKET, default "zako-events") that the phone uploads into.
// It always uses its own key (R2_EVENTS_ACCESS_KEY_ID / R2_EVENTS_SECRET_ACCESS_KEY), scoped to that bucket only,
// so neither the phone nor this code path can ever reach the client-gallery bucket. No fallback to the main key.
export function eventsConfig() {
  const id = env("R2_EVENTS_ACCESS_KEY_ID");
  const secret = env("R2_EVENTS_SECRET_ACCESS_KEY");
  const account = env("R2_EVENTS_ACCOUNT_ID") || env("R2_ACCOUNT_ID");
  const bucket = env("R2_EVENTS_BUCKET") || "zako-events";
  return { id, secret, account, bucket, enabled: Boolean(id && secret && account) };
}

const evHost = (c) => `${c.account}.r2.cloudflarestorage.com`;

export function eventsObjectUrl(key, { expires = 3600, cfg = eventsConfig(), downloadName } = {}) {
  const extraQuery = downloadName ? { "response-content-disposition": `attachment; filename="${downloadName.replace(/"/g, "")}"` } : {};
  return presign({ method: "GET", host: evHost(cfg), path: `/${enc(cfg.bucket)}/${encPath(key)}`, accessKey: cfg.id, secretKey: cfg.secret, expires, extraQuery });
}

export function eventsListUrl(prefix, { token, cfg = eventsConfig(), now, delimiter } = {}) {
  const extraQuery = { "list-type": "2", prefix, "max-keys": "1000", ...(delimiter ? { delimiter } : {}), ...(token ? { "continuation-token": token } : {}) };
  return presign({ method: "GET", host: evHost(cfg), path: `/${enc(cfg.bucket)}`, accessKey: cfg.id, secretKey: cfg.secret, expires: 120, extraQuery, now });
}

// Parses an S3 ListObjectsV2 XML reply into [{ key, size, modified }] plus the next continuation token.
export function parseList(xml) {
  const items = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, c]) => ({
    key: (c.match(/<Key>([\s\S]*?)<\/Key>/) || [])[1]?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'"),
    size: Number((c.match(/<Size>(\d+)<\/Size>/) || [])[1] || 0),
    modified: (c.match(/<LastModified>([^<]+)<\/LastModified>/) || [])[1] || ""
  })).filter((x) => x.key);
  const folders = [...xml.matchAll(/<CommonPrefixes>\s*<Prefix>([\s\S]*?)<\/Prefix>/g)].map(([, p]) => p.replace(/&amp;/g, "&"));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const next = truncated ? (xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/) || [])[1] : null;
  return { items, folders, next };
}

// The "test" event shows every photo in the events bucket, wherever the phone put it, for phone tests.
export async function listEventPhotos(event, cfg = eventsConfig()) {
  const out = [];
  let token = null;
  const prefix = event === "test" ? "" : `${event}/`;
  for (let page = 0; page < 10; page++) {
    const res = await fetch(eventsListUrl(prefix, { token, cfg }));
    if (!res.ok) throw new Error(`R2 list failed (${res.status})`);
    const { items, next } = parseList(await res.text());
    out.push(...items);
    if (!next) break;
    token = next;
  }
  return out.filter((x) => /\.(jpe?g|png|heic|heif|webp)$/i.test(x.key) && x.size > 0 && !x.key.split("/").some((p) => p.startsWith("_") || p.startsWith(".")));
}

export function eventsPutUrl(key, { cfg = eventsConfig() } = {}) {
  return presign({ method: "PUT", host: evHost(cfg), path: `/${enc(cfg.bucket)}/${encPath(key)}`, accessKey: cfg.id, secretKey: cfg.secret, expires: 300 });
}

// One folder level: files and sub-folders directly under `prefix` ("" for the top of the bucket).
export async function listEventsLevel(prefix, cfg = eventsConfig()) {
  const items = [], folders = [];
  let token = null;
  for (let page = 0; page < 10; page++) {
    const res = await fetch(eventsListUrl(prefix, { token, cfg, delimiter: "/" }));
    if (!res.ok) throw new Error(`R2 list failed (${res.status})`);
    const r = parseList(await res.text());
    items.push(...r.items); folders.push(...r.folders);
    if (!r.next) break;
    token = r.next;
  }
  return { items, folders };
}
