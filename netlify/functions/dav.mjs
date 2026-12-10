// Private upload door for live events: https://zako-studio.netlify.app/dav/
// FolderSync (WebDAV account) logs in with LIVE_UPLOAD_PASSWORD and uploads photos; the site stores them in the
// zako-events bucket with its own key. The phone never holds Cloudflare keys. Uploads only: no deleting, no reading files back.
import { eventsConfig, eventsPutUrl, listEventsLevel } from "../lib/r2.mjs";
import { FOLDER_MARKER, checkAuth, contentTypeFor, isImageName, multistatus, pathToKey } from "../lib/dav.mjs";

export const config = { path: ["/dav", "/dav/*"] };

const DAV_HEADERS = { DAV: "1, 2", "MS-Author-Via": "DAV", Allow: "OPTIONS, PROPFIND, PUT, MKCOL, HEAD, GET, LOCK, UNLOCK", "x-robots-tag": "noindex" };
const reply = (status, body = "", extra = {}) => new Response(body, { status, headers: { ...DAV_HEADERS, ...extra } });
const xml = (body, status = 207) => reply(status, body, { "content-type": "application/xml; charset=utf-8" });

export default async function handler(request) {
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return reply(200);
  if (!checkAuth(request.headers.get("authorization"), String(process.env.LIVE_UPLOAD_PASSWORD || "").trim())) {
    return reply(401, "Login required.", { "WWW-Authenticate": 'Basic realm="Zako Studio uploads"' });
  }
  const cfg = eventsConfig();
  if (!cfg.enabled) return reply(503, "Live events are not set up yet.");
  const target = pathToKey(new URL(request.url).pathname);
  if (!target) return reply(400, "Bad path.");
  const { key } = target;

  try {
    if (method === "PROPFIND") {
      const depth = request.headers.get("depth") || "1";
      // Is it a file?
      if (key && !target.isDirPath) {
        const parent = key.includes("/") ? key.slice(0, key.lastIndexOf("/") + 1) : "";
        const level = await listEventsLevel(parent, cfg);
        const file = level.items.find((x) => x.key === key);
        if (file) return xml(multistatus([{ key: file.key, size: file.size, modified: file.modified }]));
        if (!level.folders.includes(key + "/")) return reply(404, "Not found.");
      }
      const prefix = key ? key + "/" : "";
      const level = await listEventsLevel(prefix, cfg);
      if (key && !level.items.length && !level.folders.length) return reply(404, "Not found.");
      const entries = [{ key, dir: true }];
      if (depth !== "0") {
        for (const f of level.folders) entries.push({ key: f.replace(/\/$/, ""), dir: true });
        for (const it of level.items) if (!it.key.endsWith("/" + FOLDER_MARKER) && it.key !== FOLDER_MARKER && !it.key.endsWith("/")) entries.push(it);
      }
      return xml(multistatus(entries));
    }

    if (method === "MKCOL") {
      if (!key) return reply(405, "Already exists.");
      const res = await fetch(eventsPutUrl(`${key}/${FOLDER_MARKER}`, { cfg }), { method: "PUT", body: "", headers: { "content-type": "text/plain" } });
      return reply(res.ok ? 201 : 502);
    }

    if (method === "PUT") {
      const name = target.parts[target.parts.length - 1] || "";
      if (!key || target.isDirPath) return reply(400, "Missing file name.");
      if (!isImageName(name)) return reply(415, "Photos only (JPEG, PNG, HEIC, WebP).");
      const body = await request.arrayBuffer();
      if (!body.byteLength) return reply(400, "Empty file.");
      const res = await fetch(eventsPutUrl(key, { cfg }), { method: "PUT", body, headers: { "content-type": contentTypeFor(name) } });
      if (!res.ok) return reply(502, `Storage refused the upload (${res.status}).`);
      return reply(201);
    }

    if (method === "HEAD" || method === "GET") {
      if (!key || target.isDirPath) return reply(200, method === "GET" ? "Zako Studio upload folder." : "");
      const parent = key.includes("/") ? key.slice(0, key.lastIndexOf("/") + 1) : "";
      const file = (await listEventsLevel(parent, cfg)).items.find((x) => x.key === key);
      if (!file) return reply(404);
      return reply(method === "GET" ? 403 : 200, "", { "content-length": String(file.size), "last-modified": new Date(file.modified).toUTCString(), "content-type": contentTypeFor(key) });
    }

    if (method === "LOCK") {
      const token = "opaquelocktoken:" + crypto.randomUUID();
      return xml(`<?xml version="1.0" encoding="utf-8"?><D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope><D:depth>0</D:depth><D:timeout>Second-600</D:timeout><D:locktoken><D:href>${token}</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>`, 200);
    }
    if (method === "UNLOCK") return reply(204);

    return reply(405, "Not allowed.");
  } catch (e) {
    return reply(502, "Storage error: " + String(e.message || e));
  }
}
