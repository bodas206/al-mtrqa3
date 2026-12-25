// Item routes — one catch-all function.
//
//   GET   /api/items/{id}   → item metadata plus short-lived signed playback URLs
//                             (URLs point at /api/media/{ticket}; the ticket is
//                             scoped to this item and user, expires after 6h,
//                             and is never the session bearer token)
//   PATCH /api/items/{id}   → admin: { hidden?, featured? } flags in overlays.json
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readOverlay, saveOverlay, findItem, mapItem, signTicket, originOf,
  cleanText, readBody, invalidate,
} from "../_mobile.js";

const TICKET_TTL_SECONDS = 6 * 3600;

function segments(req) {
  const p = req.query && req.query.path;
  if (Array.isArray(p)) return p.map(String).filter(Boolean);
  if (p === undefined || p === null || p === "") return [];
  return String(p).split("/").filter(Boolean);
}

export default async function handler(req, res) {
  const seg = segments(req);
  const method = req.method;
  if (seg.length !== 1) return fail(res, 404, "NOT_FOUND", "المسار غير موجود");
  const id = cleanText(seg[0], 40);

  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");

  if (method === "PATCH") {
    if (me.role !== "admin") return fail(res, 403, "FORBIDDEN", "مطلوب صلاحية الإدارة");
    try {
      const content = await readContent();
      const found = findItem(content, id);
      if (!found) return fail(res, 404, "NOT_FOUND", "الملف غير موجود");
      const body = (await readBody(req)) || {};
      const hasHidden = typeof body.hidden === "boolean";
      const hasFeatured = typeof body.featured === "boolean";
      if (!hasHidden && !hasFeatured) return fail(res, 400, "BAD_REQUEST", "حدّد hidden أو featured");
      const overlay = await readOverlay({ fresh: true });
      const current = { ...((overlay.items || {})[id] || {}) };
      if (hasHidden) current.hidden = body.hidden;
      if (hasFeatured) current.featured = body.featured;
      if (!current.hidden && !current.featured) delete overlay.items[id];
      else overlay.items[id] = current;
      await saveOverlay(overlay, `overlays: item ${id} flags`);
      invalidate("overlay");
      return ok(res, { item: mapItem(found.course, found.fid, found.file, overlay), updatedAt: overlay.updated });
    } catch {
      return fail(res, 502, "UPSTREAM", "تعذّر حفظ التغيير — حاول مرة أخرى");
    }
  }

  if (method !== "GET") return methodNotAllowed(req, res, ["GET", "PATCH"]);
  try {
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
  } catch {
    return fail(res, 500, "SERVER_ERROR", "تعذّر تجهيز الملف — حاول مرة أخرى");
  }
}
