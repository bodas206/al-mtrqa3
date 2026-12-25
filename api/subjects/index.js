// GET /api/subjects — paginated list of visible subjects, in admin-defined order.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readSubjectsFile, readOverlay, buildSubjects, parsePage, pageInfo, slicePage,
} from "../_mobile.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(req, res, ["GET"]);
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  try {
    const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
    const all = buildSubjects(content, subjectsFile, overlay);
    const { limit, offset } = parsePage(req, 50, 100);
    return ok(res, {
      items: slicePage(all, limit, offset),
      page: pageInfo(limit, offset, all.length),
      syncedAt: content.updated || null,
    });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر تحميل المواد — حاول مرة أخرى");
  }
}
