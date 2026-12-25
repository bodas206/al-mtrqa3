// GET /api/updates?since=<ISO timestamp | epoch ms> — incremental change feed.
// Without `since` (or with an unparseable value) it answers full=true and the
// client should replace its catalog. With `since` it returns the subjects whose
// updatedAt is newer than `since` and the items added since then. Items are
// paginated; advance your stored cursor to `serverTime` only once nextCursor is null.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readSubjectsFile, readOverlay, buildSubjects, buildSubjectDetail,
  parsePage, pageInfo, slicePage,
} from "./_mobile.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(req, res, ["GET"]);
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  try {
    const serverTime = new Date().toISOString();
    const rawSince = req.query && req.query.since !== undefined ? String(req.query.since) : "";
    let sinceMs = NaN;
    if (rawSince) {
      sinceMs = /^\d+$/.test(rawSince) ? Number(rawSince) : Date.parse(rawSince);
    }
    const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
    const summaries = buildSubjects(content, subjectsFile, overlay);
    const since = Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : 0;
    const overlaysUpdatedAt = overlay.updated || null;
    const overlayChanged = !!overlaysUpdatedAt && Date.parse(overlaysUpdatedAt) > since;

    if (!since) {
      return ok(res, {
        serverTime,
        full: true,
        subjects: summaries,
        subjectsChanged: true,
        overlaysChanged: true,
        overlaysUpdatedAt,
        items: [],
        removedItemIds: [],
        page: { limit: 0, nextCursor: null },
      });
    }

    const changedSubjects = summaries.filter((s) => {
      const t = Date.parse(s.updatedAt || 0);
      return Number.isFinite(t) && t > since;
    });
    const changedIds = new Set(changedSubjects.map((s) => s.id));

    const newItems = [];
    const removedItemIds = [];
    for (const summary of summaries) {
      const detail = buildSubjectDetail(content, subjectsFile, overlay, summary.id);
      if (!detail) continue;
      for (const ch of detail.chapters) {
        for (const item of ch.items) {
          const added = Date.parse(item.addedAt || 0);
          if (Number.isFinite(added) && added > since) newItems.push(item);
        }
      }
    }
    if (overlayChanged) {
      // Hidden items disappear from the catalog: tell the client which ids vanished.
      for (const [itemId, flags] of Object.entries(overlay.items || {})) {
        if (flags && flags.hidden) removedItemIds.push(itemId);
      }
    }
    newItems.sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")));

    const { limit, offset } = parsePage(req, 100, 500);
    return ok(res, {
      serverTime,
      full: false,
      subjects: changedSubjects,
      subjectsChanged: changedIds.size > 0 || overlayChanged,
      overlaysChanged: overlayChanged,
      overlaysUpdatedAt,
      items: slicePage(newItems, limit, offset),
      removedItemIds,
      page: pageInfo(limit, offset, newItems.length),
    });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر التحقق من التحديثات الآن");
  }
}
