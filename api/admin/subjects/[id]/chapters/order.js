// PUT /api/admin/subjects/{id}/chapters/order — reorder one subject's chapters.
// Body: { "ids": ["ch00", "ch01", ...] } — must be a permutation of the chapter ids.
import {
  ok, fail, methodNotAllowed, currentUser, readBody,
  readContent, readOverlay, saveOverlay, chapterIdsOf, cleanText, invalidate,
} from "../../../../_mobile.js";

export default async function handler(req, res) {
  const me = await currentUser(req, ["admin"]);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "مطلوب صلاحية الإدارة");
  if (req.method !== "PUT") return methodNotAllowed(req, res, ["PUT"]);
  try {
    const id = cleanText(req.query && req.query.id, 40);
    const content = await readContent();
    const course = content.courses[id];
    if (!course) return fail(res, 404, "NOT_FOUND", "المادة غير موجودة");
    const all = chapterIdsOf(course);
    const body = (await readBody(req)) || {};
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : null;
    const valid = !!ids && ids.length === all.length && new Set(ids).size === ids.length && ids.every((c) => all.includes(c));
    if (!valid) return fail(res, 400, "BAD_REQUEST", "الترتيب لازم يشمل كل محاضرات المادة مرة واحدة");
    const overlay = await readOverlay({ fresh: true });
    overlay.chapterOrder = { ...(overlay.chapterOrder || {}), [id]: ids };
    await saveOverlay(overlay, `overlays: chapter order ${id}`);
    invalidate("overlay");
    return ok(res, { subjectId: id, order: ids, updatedAt: overlay.updated });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر حفظ الترتيب — حاول مرة أخرى");
  }
}
