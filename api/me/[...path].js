// "Me" routes — one catch-all function.
//
//   GET /api/me/progress → the signed-in user's progress, newest first, paginated
//   PUT /api/me/progress → upsert one entry ({itemId, ...}) or a batch ({items:[...]})
//   GET /api/me/health   → liveness probe (also reachable as /api/health)
//
// Conflicts resolve to the furthest position; completion is sticky (reported,
// >= 95% watched, or reaching the last PDF page). Admins get their own file.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, findItem, loadProgress, saveProgress, mergeProgress, progressKeyFor,
  parsePage, pageInfo, slicePage, cleanText, readBody, routeSegments,
} from "../_mobile.js";
import { tokenPoolSummary } from "../_lib.js";

const MAX_BATCH = 100;
const segments = (req) => routeSegments(req, "api/me");

function entryView(e) {
  return {
    itemId: e.itemId,
    subjectId: e.subjectId || null,
    positionMs: Number(e.positionMs) || 0,
    durationMs: e.durationMs ? Number(e.durationMs) : null,
    maxWatchedMs: Number(e.maxWatchedMs) || 0,
    completed: !!e.completed,
    page: e.page ? Number(e.page) : null,
    pages: e.pages ? Number(e.pages) : null,
    playCount: Number(e.playCount) || 0,
    updatedAt: e.updatedAt || null,
  };
}

export default async function handler(req, res) {
  const seg = segments(req);
  if (seg.length === 1 && seg[0] === "health") {
    if (req.method !== "GET" && req.method !== "HEAD") return methodNotAllowed(req, res, ["GET", "HEAD"]);
    const gh = tokenPoolSummary();
    const healthy = gh.configured > 0 && gh.cooling < gh.configured && !!String(process.env.AUTH_SECRET || "").trim();
    return ok(res, {
      status: healthy ? "ok" : "degraded",
      time: new Date().toISOString(),
      githubTokens: gh.configured,
      githubTokensCooling: gh.cooling,
      authSecret: !!String(process.env.AUTH_SECRET || "").trim(),
    });
  }
  if (seg.length !== 1 || seg[0] !== "progress") return fail(res, 404, "NOT_FOUND", "المسار غير موجود");
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  if (req.method !== "GET" && req.method !== "PUT") return methodNotAllowed(req, res, ["GET", "PUT"]);

  const key = progressKeyFor(me);
  try {
    if (req.method === "GET") {
      const data = await loadProgress(key);
      const all = Object.values(data.items || {})
        .map(entryView)
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      const { limit, offset } = parsePage(req, 100, 200);
      return ok(res, {
        items: slicePage(all, limit, offset),
        page: pageInfo(limit, offset, all.length),
        updatedAt: data.updated || null,
      });
    }

    const body = (await readBody(req)) || {};
    const raw = Array.isArray(body.items) ? body.items : [body];
    if (raw.length === 0) return ok(res, { items: [] });
    if (raw.length > MAX_BATCH) return fail(res, 400, "BAD_REQUEST", `الحد الأقصى ${MAX_BATCH} عنصر في الطلب الواحد`);

    const content = await readContent();
    const validated = [];
    for (const r of raw) {
      if (!r || typeof r !== "object") return fail(res, 400, "BAD_REQUEST", "صيغة التقدم غير صحيحة");
      const itemId = cleanText(r.itemId, 40);
      if (!itemId) return fail(res, 400, "BAD_REQUEST", "معرّف الملف مطلوب");
      const found = findItem(content, itemId);
      if (!found) return fail(res, 404, "NOT_FOUND", `الملف ${itemId} غير موجود`);
      const n = (v) => {
        const x = Number(v);
        return Number.isFinite(x) && x > 0 ? Math.round(x) : 0;
      };
      validated.push({
        itemId,
        subjectId: found.courseId,
        positionMs: n(r.positionMs),
        durationMs: n(r.durationMs),
        maxWatchedMs: n(r.maxWatchedMs),
        completed: !!r.completed,
        page: n(r.page),
        pages: n(r.pages),
        playCount: n(r.playCount),
      });
    }
    if (!validated.length) return ok(res, { items: [] });

    const data = await loadProgress(key);
    const nowIso = new Date().toISOString();
    const merged = [];
    for (const incoming of validated) {
      const current = data.items[incoming.itemId] || null;
      const next = mergeProgress(current, incoming, nowIso);
      next.subjectId = incoming.subjectId;
      data.items[incoming.itemId] = next;
      merged.push(entryView(next));
    }
    await saveProgress(key, data);
    return ok(res, { items: merged });
  } catch {
    return fail(res, 502, "UPSTREAM", "تعذّر حفظ التقدم الآن — سيُعاد الإرسال تلقائيًا");
  }
}
