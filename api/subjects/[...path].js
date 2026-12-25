// Subject routes — one catch-all function keeps the deployment inside the
// Vercel Hobby function budget (12 per deployment).
//
//   GET  /api/subjects                               → paginated subject list
//   GET  /api/subjects/{id}                          → subject + chapters + items
//   PUT  /api/subjects/order                         → admin: reorder subjects { ids }
//   PUT  /api/subjects/{id}/chapters/order           → admin: reorder chapters { ids }
//
// Students never see hidden items; admins can pass ?includeHidden=1 on the detail.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readSubjectsFile, readOverlay, saveOverlay,
  buildSubjects, buildSubjectDetail, chapterIdsOf, cleanText,
  parsePage, pageInfo, slicePage, readBody, invalidate,
} from "../_mobile.js";

function segments(req) {
  const p = req.query && req.query.path;
  let list;
  if (Array.isArray(p)) list = p;
  else if (p === undefined || p === null || p === "") list = [];
  else list = String(p).split("/");
  list = list.map((s) => String(s)).filter(Boolean);
  // `/api/subjects` is rewritten to `/api/subjects/index`
  if (list.length === 1 && list[0] === "index") return [];
  return list;
}

const unauthorized = (res) => fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");

export default async function handler(req, res) {
  const seg = segments(req);
  const method = req.method;

  // ---------------------------------------------------------- admin routes --
  if (seg.length === 1 && seg[0] === "order") {
    const me = await currentUser(req);
    if (!me) return unauthorized(res);
    if (me.role !== "admin") return fail(res, 403, "FORBIDDEN", "مطلوب صلاحية الإدارة");
    if (method !== "PUT") return methodNotAllowed(req, res, ["PUT"]);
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
    } catch {
      return fail(res, 502, "UPSTREAM", "تعذّر حفظ الترتيب — حاول مرة أخرى");
    }
  }

  if (seg.length === 3 && seg[1] === "chapters" && seg[2] === "order") {
    const me = await currentUser(req);
    if (!me) return unauthorized(res);
    if (me.role !== "admin") return fail(res, 403, "FORBIDDEN", "مطلوب صلاحية الإدارة");
    if (method !== "PUT") return methodNotAllowed(req, res, ["PUT"]);
    try {
      const id = cleanText(seg[0], 40);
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
    } catch {
      return fail(res, 502, "UPSTREAM", "تعذّر حفظ الترتيب — حاول مرة أخرى");
    }
  }

  // ------------------------------------------------------------ list route --
  if (seg.length === 0) {
    if (method !== "GET") return methodNotAllowed(req, res, ["GET"]);
    const me = await currentUser(req);
    if (!me) return unauthorized(res);
    try {
      const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
      const all = buildSubjects(content, subjectsFile, overlay);
      const { limit, offset } = parsePage(req, 50, 100);
      return ok(res, {
        items: slicePage(all, limit, offset),
        page: pageInfo(limit, offset, all.length),
        syncedAt: content.updated || null,
      });
    } catch {
      return fail(res, 502, "UPSTREAM", "تعذّر تحميل المواد — حاول مرة أخرى");
    }
  }

  // ---------------------------------------------------------- detail route --
  if (seg.length === 1) {
    if (method !== "GET") return methodNotAllowed(req, res, ["GET"]);
    const me = await currentUser(req);
    if (!me) return unauthorized(res);
    try {
      const id = cleanText(seg[0], 40);
      const includeHidden = me.role === "admin" && String((req.query && req.query.includeHidden) || "") === "1";
      const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
      const subject = buildSubjectDetail(content, subjectsFile, overlay, id, { includeHidden });
      if (!subject) return fail(res, 404, "NOT_FOUND", "المادة غير موجودة");
      return ok(res, { subject });
    } catch {
      return fail(res, 502, "UPSTREAM", "تعذّر تحميل المادة — حاول مرة أخرى");
    }
  }

  return fail(res, 404, "NOT_FOUND", "المسار غير موجود");
}
