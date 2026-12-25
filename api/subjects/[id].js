// GET /api/subjects/{id} — one subject with its chapters and items.
// Students never see hidden items; admins can pass ?includeHidden=1.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readSubjectsFile, readOverlay, buildSubjectDetail, cleanText,
} from "../_mobile.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(req, res, ["GET"]);
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  try {
    const id = cleanText(req.query && req.query.id, 40);
    const includeHidden = me.role === "admin" && String((req.query && req.query.includeHidden) || "") === "1";
    const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
    const subject = buildSubjectDetail(content, subjectsFile, overlay, id, { includeHidden });
    if (!subject) return fail(res, 404, "NOT_FOUND", "المادة غير موجودة");
    return ok(res, { subject });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر تحميل المادة — حاول مرة أخرى");
  }
}
