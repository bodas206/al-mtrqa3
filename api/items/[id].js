// GET /api/items/{id} — item metadata plus short-lived signed playback URLs.
// The URLs point at /api/media/{ticket}; the ticket is scoped to this item and
// this user, expires after 6 hours and is never the session bearer token.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readOverlay, findItem, mapItem, signTicket, originOf, cleanText,
} from "../_mobile.js";

const TICKET_TTL_SECONDS = 6 * 3600;

export default async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(req, res, ["GET"]);
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  try {
    const id = cleanText(req.query && req.query.id, 40);
    const [content, overlay] = await Promise.all([readContent(), readOverlay()]);
    const found = findItem(content, id);
    if (!found) return fail(res, 404, "NOT_FOUND", "الملف غير موجود");
    const summary = mapItem(found.course, found.fid, found.file, overlay);
    if (summary.hidden && me.role !== "admin") return fail(res, 404, "NOT_FOUND", "الملف غير متاح حاليًا");

    const ticketPayload = { i: found.fid, s: String(me.sub || me.role), r: me.role };
    const d = String(found.file.drive_id || "");
    let streamUrl = null;
    let downloadUrl = null;
    let expiresAt = null;
    if (d && /^[A-Za-z0-9_-]{10,}$/.test(d)) {
      const streamTicket = signTicket({ ...ticketPayload, d: 0 }, TICKET_TTL_SECONDS);
      const downloadTicket = signTicket({ ...ticketPayload, d: 1 }, TICKET_TTL_SECONDS);
      const origin = originOf(req);
      streamUrl = `${origin}/api/media/${streamTicket}`;
      downloadUrl = `${origin}/api/media/${downloadTicket}`;
      expiresAt = new Date((Math.floor(Date.now() / 1000) + TICKET_TTL_SECONDS) * 1000).toISOString();
    }

    const detail = {
      ...summary,
      description: null,
      // One source file today, so the selector has a single honest entry. If the
      // platform later transcodes, extra entries appear here without an app update.
      qualities: streamUrl ? [{ id: "original", label: "الأصلي", url: streamUrl, height: null }] : [],
      streamUrl,
      downloadUrl,
      streamExpiresAt: expiresAt,
    };
    return ok(res, { item: detail });
  } catch (e) {
    return fail(res, 500, "SERVER_ERROR", "تعذّر تجهيز الملف — حاول مرة أخرى");
  }
}
