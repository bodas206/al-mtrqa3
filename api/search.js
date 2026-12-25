// GET /api/search?q= — subjects, chapters and items matching the query.
// Matching is Arabic-aware (diacritics, alef/ya/ta-marbuta variants collapse).
// Subjects and chapters are small bounded lists; items are paginated.
import {
  ok, fail, methodNotAllowed, currentUser,
  readContent, readSubjectsFile, readOverlay, buildSubjects, buildSubjectDetail,
  normalizeSearch, matchesQuery, parsePage, pageInfo, slicePage, cleanText,
} from "./_mobile.js";

const MAX_SUBJECTS = 20;
const MAX_CHAPTERS = 30;

export default async function handler(req, res) {
  if (req.method !== "GET") return methodNotAllowed(req, res, ["GET"]);
  const me = await currentUser(req);
  if (!me) return fail(res, 401, "UNAUTHORIZED", "انتهت الجلسة — سجّل الدخول من جديد");
  try {
    const query = cleanText(req.query && req.query.q, 80);
    const normalized = normalizeSearch(query);
    if (!normalized) {
      return ok(res, { query, subjects: [], chapters: [], items: [], page: { limit: 0, nextCursor: null } });
    }
    const [content, subjectsFile, overlay] = await Promise.all([readContent(), readSubjectsFile(), readOverlay()]);
    const summaries = buildSubjects(content, subjectsFile, overlay);
    const { limit, offset } = parsePage(req, 20, 50);

    const subjects = summaries
      .filter((s) => matchesQuery([s.title, s.titleEn, s.base, s.teacher, s.mode === "online" ? "اونلاين online" : "اوفلاين offline"].filter(Boolean).join(" "), normalized))
      .slice(0, MAX_SUBJECTS);

    const chapters = [];
    const items = [];
    for (const summary of summaries) {
      const detail = buildSubjectDetail(content, subjectsFile, overlay, summary.id);
      if (!detail) continue;
      for (const ch of detail.chapters) {
        if (chapters.length < MAX_CHAPTERS && matchesQuery(`${ch.title} ${detail.title} ${detail.base || ""}`, normalized)) {
          chapters.push({
            id: `${detail.id}:${ch.id}`,
            subjectId: detail.id,
            subjectTitle: detail.title,
            chapterId: ch.id,
            title: ch.title,
            order: ch.order,
            itemsCount: ch.itemsCount,
          });
        }
        for (const item of ch.items) {
          const hay = `${item.title} ${item.chapterTitle || ""} ${detail.title} ${detail.base || ""} ${labelFor(item.type)}`;
          if (matchesQuery(hay, normalized)) items.push(item);
        }
      }
    }

    return ok(res, {
      query,
      subjects,
      chapters,
      items: slicePage(items, limit, offset),
      page: pageInfo(limit, offset, items.length),
    });
  } catch (e) {
    return fail(res, 502, "UPSTREAM", "تعذّر البحث الآن — حاول مرة أخرى");
  }
}

function labelFor(type) {
  switch (type) {
    case "video": return "فيديو video";
    case "pdf": return "ملف pdf مذكرة محاضرة";
    case "audio": return "تسجيل صوتي ريكورد audio";
    case "image": return "صورة سبورة image";
    default: return "ملف file";
  }
}
