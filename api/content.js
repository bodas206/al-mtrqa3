// Al-Mtrqa3 (Account data lives in the private data repo.) — course content catalog (organization + Drive file ids)
// GET /api/content            -> FCES catalog (data/content.json)
// GET /api/content?platform=mlo -> My Lecture Online catalog (public projection)
import { json, authUser, ghGetFile } from "./_lib.js";
import { readMloRaw, mloSummary, mloCoursePublic, MLO_COURSE_IDS } from "./_mobile.js";

async function mloPayload(query) {
  const raw = await readMloRaw();
  if (!raw) return null;
  const courseId = String((query && query.course) || "").trim();
  if (courseId) {
    if (!MLO_COURSE_IDS.has(courseId)) return { ok: false, error: "bad course" };
    const pub = mloCoursePublic(raw, courseId);
    if (!pub) return { ok: false, error: "course not found" };
    return { ok: true, updated: raw.updated || null, course: pub };
  }
  return { ok: true, ...mloSummary(raw) };
}

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
  const me = await authUser(req, ["student", "admin"]);
  if (!me) return json(res, 401, { error: "unauthorized" });
  try {
    const platform = String((req.query && req.query.platform) || "").trim().toLowerCase();
    if (platform === "mlo") {
      const payload = await mloPayload(req.query || {});
      if (!payload) return json(res, 404, { error: "mlo content missing" });
      if (payload.ok === false) return json(res, payload.error === "bad course" ? 400 : 404, { error: payload.error });
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(payload));
      return;
    }
    const f = await ghGetFile("data/content.json");
    if (!f) return json(res, 404, { error: "content missing" });
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(f.content);
  } catch (e) {
    return json(res, 500, { error: "تعذّر تحميل المحتوى", detail: String(e.message || e).slice(0, 140) });
  }
}
