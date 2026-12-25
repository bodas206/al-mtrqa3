// PATCH /api/admin/items/{id} — hide/unhide or feature/unfeature an item (admin only).
// Body: { "hidden"?: boolean, "featured"?: boolean }. Flags live in data/overlays.json
// and never modify the synced content.json, so the next content sync keeps them.
import {
  ok, fail, methodNotAllowed, currentUser, readBody,
  readContent, readOverlay, saveOverlay, findItem, mapItem, cleanText, invalidate,
} from "../../_mobile.js";

export default async function handler(req, res) {
  const me = await currentUser(req, ["admin"]);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "مطلوب صلاحية الإدارة");
  if (req.method !== "PATCH") return methodNotAllowed(req, res, ["PATCH"]);
  try {
    const id = cleanText(req.query && req.query.id, 40);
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
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر حفظ التغيير — حاول مرة أخرى");
  }
}
