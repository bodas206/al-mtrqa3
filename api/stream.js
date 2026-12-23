// Al-Mtrqa3 - same-origin media streaming proxy for Google Drive files.
// Google's drive.usercontent responses carry Cross-Origin-Resource-Policy: same-site,
// which makes <video>/<audio> fail cross-origin in the browser; proxying here fixes
// playback while keeping the file ids hidden from direct scraping.
import { Readable } from "node:stream";
import { verifyToken, ghGetFile } from "./_lib.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ID_RE = /^[A-Za-z0-9_-]{10,}$/;

let idsCache = { at: 0, ids: null };

async function allowedIds() {
  const now = Date.now();
  if (idsCache.ids && now - idsCache.at < 180000) return idsCache.ids;
  const set = new Set();
  try {
    const f = await ghGetFile("data/content.json");
    if (f) {
      const c = JSON.parse(f.content);
      for (const cc of Object.values(c.courses || {})) {
        for (const file of Object.values((cc && cc.files) || {})) {
          if (file && file.drive_id) set.add(String(file.drive_id));
        }
      }
    }
  } catch { /* keep whatever we got */ }
  if (set.size) idsCache = { at: now, ids: set };
  return set;
}

function fail(res, code, text) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(text);
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "method not allowed");
  try {
    const id = String(req.query.id || "").trim();
    const tok = String(req.query.t || "").trim();
    const p = verifyToken(tok);
    if (!p || (p.role !== "student" && p.role !== "admin")) return fail(res, 401, "unauthorized");
    if (!ID_RE.test(id)) return fail(res, 400, "bad id");

    const ids = await allowedIds();
    if (!ids.has(id)) return fail(res, 404, "not found");

    const headers = { "User-Agent": UA };
    const range = req.headers.range;
    if (range) headers.Range = String(range);

    const up = await fetch(
      `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`,
      { headers, redirect: "follow", cache: "no-store" }
    );
    const ct = up.headers.get("content-type") || "application/octet-stream";
    if (up.status >= 400 || /text\/html/i.test(ct) || !up.body) return fail(res, 502, "upstream unavailable");

    res.statusCode = up.status === 206 ? 206 : 200;
    res.setHeader("Content-Type", ct);
    const cl = up.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);
    const cr = up.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Content-Disposition", "inline");

    if (req.method === "HEAD") { res.end(); return; }

    const node = Readable.fromWeb(up.body);
    let done = false;
    const cleanup = () => { if (!done) { done = true; try { node.destroy(); } catch { /* ignore */ } } };
    node.on("error", cleanup);
    res.on("close", cleanup);
    node.pipe(res);
  } catch (e) {
    if (!res.headersSent) return fail(res, 500, "stream error");
    try { res.end(); } catch { /* ignore */ }
  }
}
