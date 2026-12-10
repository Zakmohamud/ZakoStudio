// Minimal WebDAV, just enough for FolderSync to upload photos into the events bucket.
import { timingSafeEqual } from "node:crypto";

export const DAV_BASE = "/dav";
export const FOLDER_MARKER = ".folder";

// "/dav/test/DSC01.JPG" -> { key: "test/DSC01.JPG", isDirPath:false }. Returns null for anything unsafe.
export function pathToKey(pathname) {
  let p = decodeURIComponent(pathname);
  if (p.startsWith("/.netlify/functions/dav")) p = DAV_BASE + p.slice("/.netlify/functions/dav".length);
  if (!p.startsWith(DAV_BASE)) return null;
  p = p.slice(DAV_BASE.length);
  const isDirPath = p === "" || p.endsWith("/");
  const parts = p.split("/").filter(Boolean);
  if (parts.length > 4) return null;
  for (const part of parts) {
    if (part === "." || part === ".." || part.length > 120 || /[\\\u0000-\u001f]/.test(part)) return null;
  }
  return { key: parts.join("/"), parts, isDirPath };
}

export function checkAuth(header, password) {
  if (!password || !header || !header.startsWith("Basic ")) return false;
  let decoded = "";
  try { decoded = Buffer.from(header.slice(6), "base64").toString("utf8"); } catch { return false; }
  const given = decoded.slice(decoded.indexOf(":") + 1);
  const a = Buffer.from(given), b = Buffer.from(password);
  return a.length === b.length && timingSafeEqual(a, b);
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hrefOf = (key, dir) => DAV_BASE + "/" + key.split("/").filter(Boolean).map(encodeURIComponent).join("/") + (dir && key ? "/" : (dir ? "" : ""));
const httpDate = (iso) => new Date(iso || Date.now()).toUTCString();

export const isImageName = (name) => /\.(jpe?g|png|heic|heif|webp)$/i.test(name);

export function contentTypeFor(name) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif", webp: "image/webp" }[ext] || "application/octet-stream";
}

// entries: [{ key, dir:true } | { key, size, modified }]
export function multistatus(entries) {
  const rows = entries.map((e) => {
    const name = e.key.split("/").filter(Boolean).pop() || "";
    const href = e.dir ? (e.key ? hrefOf(e.key, true) : DAV_BASE + "/") : hrefOf(e.key, false);
    const props = e.dir
      ? `<D:resourcetype><D:collection/></D:resourcetype><D:displayname>${esc(name)}</D:displayname><D:getlastmodified>${httpDate(e.modified)}</D:getlastmodified>`
      : `<D:resourcetype/><D:displayname>${esc(name)}</D:displayname><D:getcontentlength>${e.size}</D:getcontentlength><D:getlastmodified>${httpDate(e.modified)}</D:getlastmodified><D:getcontenttype>${contentTypeFor(name)}</D:getcontenttype>`;
    return `<D:response><D:href>${esc(href)}</D:href><D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${rows.join("")}</D:multistatus>`;
}
