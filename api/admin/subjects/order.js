// PUT /api/admin/subjects/order — reorder the subject list (admin only).
// Body: { "ids": ["2296", "2297", ...] } — must be a permutation of every subject id.
import {
  ok, fail, methodNotAllowed, currentUser, readBody,
  readContent, readOverlay, saveOverlay, invalidate,
} from "../../_mobile.js";

export default async function handler(req, res) {
  const me = await currentUser(req, ["admin"]);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "مطلوب صلاحية الإدارة");
  if (req.method !== "PUT") return methodNotAllowed(req, res, ["PUT"]);
  try {
    const content = await readContent();
    const all = Object.keys(content.courses || {});
    const body = (await readBody(req)) || {};
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : null;
    const valid = !!ids && ids.length === all.length && new Set(ids).size === ids.length && ids.every((id) => all.includes(id));
    if (!valid) return fail(res, 400, "BAD_REQUEST", "الترتيب لازم يشمل كل المواد مرة واحدة");
    const overlay = await readOverlay({ fresh: true });
    overlay.subjectOrder = ids;
    await saveOverlay(overlay, "overlays: subject order");
    invalidate("overlay");
    return ok(res, { order: ids, updatedAt: overlay.updated });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر حفظ الترتيب — حاول مرة أخرى");
  }
}
