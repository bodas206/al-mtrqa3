// Al-Mtrqa3 (Account data lives in the private data repo.) — course content catalog (organization + Drive file ids)
import { json, authUser, ghGetFile } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return json(res, 405, { error: "method not allowed" });
  const me = await authUser(req, ["student", "admin"]);
  if (!me) return json(res, 401, { error: "unauthorized" });
  try {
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
