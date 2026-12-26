// GET/HEAD /api/media/{ticket} — signed, item-scoped proxy to the Drive file.
// Access control is the HMAC ticket minted by GET /api/items/{id}; no session
// bearer token is accepted or needed here, and none ever appears in the URL.
import { Readable } from "node:stream";
import { verifyTicket, readContent, readOverlay, findItem } from "../_mobile.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DRIVE_RE = /^[A-Za-z0-9_-]{10,}$/;
// Native players follow 302s on their own and do not enforce CORP. Sending them
// straight to Drive keeps video/PDF bytes off the Vercel function, so Fast
// Origin Transfer stays tiny (the Hobby fair-use limit that blocked the team).
const NATIVE_UA_RE = /RA7-Android|ExoPlayer|AndroidXMedia3|okhttp|CFNetwork|Dart|stagefright/i;

function fail(res, code, text) {
  res.statusCode = code;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(text);
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return fail(res, 405, "method not allowed");
  try {
    const ticket = String((req.query && req.query.ticket) || "");
    const t = verifyTicket(ticket);
    if (!t || !t.i) return fail(res, 401, "unauthorized");

    const [content, overlay] = await Promise.all([readContent(), readOverlay()]);
    const found = findItem(content, t.i);
    if (!found) return fail(res, 404, "not found");
    const flags = (overlay.items && overlay.items[t.i]) || {};
    if (flags.hidden && t.r !== "admin") return fail(res, 404, "not found");

    const driveId = String(found.file.drive_id || "");
    if (!DRIVE_RE.test(driveId)) return fail(res, 404, "not found");

    const driveUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;
    const ua = String((req.headers && req.headers["user-agent"]) || "");
    if (NATIVE_UA_RE.test(ua)) {
      res.statusCode = 302;
      res.setHeader("Location", driveUrl);
      res.setHeader("Cache-Control", "no-store");
      res.end();
      return;
    }

    const headers = { "User-Agent": UA };
    const range = req.headers && req.headers.range;
    if (range && /^bytes=\d*-\d*(,\s*\d*-\d*)?$/.test(String(range))) headers.Range = String(range);

    const up = await fetch(driveUrl, { headers, redirect: "follow", cache: "no-store" });
    const ct = up.headers.get("content-type") || "application/octet-stream";
    if (up.status >= 400 || /text\/html/i.test(ct) || !up.body) return fail(res, 502, "upstream unavailable");

    const mime = String(found.file.mime || ct || "application/octet-stream");
    res.statusCode = up.status === 206 ? 206 : 200;
    res.setHeader("Content-Type", /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : ct);
    const cl = up.headers.get("content-length");
    if (cl) res.setHeader("Content-Length", cl);
    const cr = up.headers.get("content-range");
    if (cr) res.setHeader("Content-Range", cr);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const disposition = t.d ? "attachment" : "inline";
    const safeName = encodeURIComponent(String(found.file.title || found.file.name || "file").slice(0, 120));
    res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${safeName}`);

    if (req.method === "HEAD") {
      res.end();
      return;
    }

    const node = Readable.fromWeb(up.body);
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      try { node.destroy(); } catch { /* ignore */ }
    };
    node.on("error", cleanup);
    res.on("close", cleanup);
    node.pipe(res);
  } catch (e) {
    if (!res.headersSent) return fail(res, 500, "stream error");
    try { res.end(); } catch { /* ignore */ }
  }
}
