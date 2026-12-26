// RA7 — shared helpers for the versioned mobile REST API (apiVersion 1).
// Every route under /api/auth/login, /api/subjects, /api/items, /api/search,
// /api/me/progress, /api/updates, /api/media and /api/admin/* is built on this file.
// The contract is documented in the Android repository at docs/api.md.
import crypto from "node:crypto";
import { json, readBody, authUser, ghGetFile, ghPutFile, MLO_REPO, MLO_BRANCH } from "./_lib.js";

export const API_VERSION = 1;
export { readBody };

const CONTENT_PATH = "data/content.json";
const SUBJECTS_PATH = "data/subjects.json";
const OVERLAY_PATH = "data/overlays.json";
const MLO_PATH = "data/mlo.json";
// My Lecture Online course ids (kept separate from the FCES subjects).
export const MLO_COURSE_IDS = new Set(["442", "443", "444", "490", "475", "476", "477"]);

// --------------------------------------------------------------- responses --
export function ok(res, payload = {}, status = 200) {
  return json(res, status, { apiVersion: API_VERSION, ...payload });
}

export function fail(res, status, code, message) {
  return json(res, status, { apiVersion: API_VERSION, error: { code, message } });
}

export function methodNotAllowed(req, res, allowed) {
  res.setHeader("Allow", allowed.join(", "));
  return fail(res, 405, "METHOD_NOT_ALLOWED", "طريقة الطلب غير مدعومة");
}

// ------------------------------------------------------- tiny read cache -----
// Serverless instances stay warm between requests; a short TTL removes most of
// the GitHub Contents API round trips without making admin edits feel stale.
const _cache = new Map();

// Stale-while-error: if GitHub is unreachable or throttled, serve the last good
// copy this warm instance saw rather than failing the whole request.
async function cached(key, ttlMs, loader) {
  const hit = _cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  try {
    const data = await loader();
    _cache.set(key, { at: Date.now(), data });
    return data;
  } catch (err) {
    if (hit) return hit.data;
    throw err;
  }
}

export function invalidate(key) {
  if (key) _cache.delete(key);
  else _cache.clear();
}

// ------------------------------------------------------------- auth roles ----
export async function currentUser(req, roles = ["student", "admin"]) {
  return authUser(req, roles);
}

function ticketSecret() {
  return (process.env.AUTH_SECRET || "").trim();
}

export function expiresAtOf(token) {
  try {
    const p = JSON.parse(Buffer.from(String(token).split(".")[0], "base64url").toString("utf8"));
    return new Date(p.exp * 1000).toISOString();
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- media tickets --
// Media URLs must be playable by ExoPlayer (which cannot send an Authorization
// header on every range request in every mode), so the endpoint hands out a
// short-lived HMAC ticket that is scoped to one item and one user id. The
// session bearer token itself never appears in a URL.
export function signTicket(payload, ttlSeconds = 6 * 3600) {
  const s = ticketSecret();
  if (!s) throw new Error("AUTH_SECRET is not configured");
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const data = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sig = crypto.createHmac("sha256", s).update(`media.${data}`).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyTicket(ticket) {
  const s = ticketSecret();
  if (!s || !ticket) return null;
  const parts = String(ticket).split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expect = crypto.createHmac("sha256", s).update(`media.${data}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (!p || typeof p !== "object" || !p.exp || p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}

export function originOf(req) {
  const configured = (process.env.PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  const h = req.headers || {};
  const proto = String(h["x-forwarded-proto"] || "https").split(",")[0].trim();
  const host = String(h["x-forwarded-host"] || h.host || "ra7-bsu.vercel.app").split(",")[0].trim();
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------- catalog ----
export async function readContent() {
  return cached("content", 30_000, async () => {
    const f = await ghGetFile(CONTENT_PATH);
    if (!f) return { updated: null, courses: {} };
    const j = JSON.parse(f.content);
    if (!j.courses || typeof j.courses !== "object") j.courses = {};
    return j;
  });
}

// ------------------------------------------------------- My Lecture Online ----
// One catalog file (data/mlo.json) in the code repo: built by tools/myl_fetch.py
// from the My Lecture Online collector snapshot and refreshed by tools/myl_pull.py
// (the "شد" button, which copies new videos/PDFs into Drive). The full file keeps
// upstream CDN/PDF urls for the puller; mloCoursePublic() is the web-safe view.
export async function readMloRaw() {
  return cached("mlo", 30_000, async () => {
    const f = await ghGetFile(MLO_PATH, { repo: MLO_REPO, branch: MLO_BRANCH });
    if (!f) return null;
    try {
      const j = JSON.parse(f.content);
      if (!j || typeof j !== "object" || !j.courses || typeof j.courses !== "object") return null;
      return j;
    } catch {
      return null;
    }
  });
}

function cleanMloTitle(v) {
  return String(v || "").trim() || "محاضرة";
}

const MLO_DRIVE_ID_RE = /^[A-Za-z0-9_-]{10,}$/;
const MLO_CDN_VIDEO_RE = /^https:\/\/lms915c22\.b-cdn\.net\/.+\.mp4$/;
const MLO_PDF_HOST_RE = /^https:\/\/www\.mylectureonline\.com\/uploads\/lesson_files\//;

/** Web-safe projection of one My Lecture Online course. Raw upstream urls are
 *  only exposed when the lesson has not been copied to Drive yet. */
export function mloCoursePublic(raw, cid) {
  const c = raw && raw.courses ? raw.courses[String(cid)] : null;
  if (!c) return null;
  const sections = [];
  for (const sec of c.sections || []) {
    const items = [];
    for (const l of sec.lessons || []) {
      const isPdf = l.type === "pdf";
      const base = {
        id: String(l.id || ""),
        title: cleanMloTitle(l.title),
        type: isPdf ? "pdf" : "video",
        duration: String(l.duration || ""),
        order: Number.isFinite(Number(l.order)) ? Number(l.order) : 0,
        mime: isPdf ? "application/pdf" : "video/mp4",
      };
      if (l.unavailable) { items.push({ ...base, hidden: true, unavailable: true }); continue; }
      const driveId = String(l.drive_id || "");
      const driveOk = MLO_DRIVE_ID_RE.test(driveId);
      let src = "";
      if (!driveOk) {
        if (isPdf && MLO_PDF_HOST_RE.test(String(l.pdf || ""))) src = l.pdf;
        else if (!isPdf && MLO_CDN_VIDEO_RE.test(String(l.video || ""))) src = l.video;
      }
      if (!driveOk && !src) continue;
      items.push({ ...base, drive_id: driveOk ? driveId : "", src });
    }
    if (!items.length) continue;
    sections.push({
      id: String(sec.id || ""),
      title: String(sec.title || "").trim() || "قسم",
      order: Number.isFinite(Number(sec.order)) ? Number(sec.order) : 0,
      lessonsCount: items.filter((i) => !i.hidden).length,
      items,
    });
  }
  sections.sort((a, b) => a.order - b.order);
  sections.forEach((s, i) => { s.order = i; s.items.sort((a, b) => a.order - b.order); });
  const lessons = sections.flatMap((s) => s.items).filter((i) => !i.hidden);
  const driveCount = lessons.filter((i) => i.drive_id).length;
  return {
    id: String(c.id || cid),
    title: String(c.title || "").trim() || `مادة ${cid}`,
    instructor: String(c.instructorAr || c.instructor || "").trim(),
    thumbnail: String(c.thumbnail || ""),
    lessonsCount: lessons.length,
    driveCount,
    sectionsCount: sections.length,
    updatedAt: raw.updated || null,
    sections,
  };
}

/** Compact per-teacher metadata for the home section (no section bodies). */
export function mloSummary(raw) {
  if (!raw) return { updated: null, teachers: [] };
  const teachers = [];
  for (const t of raw.teachers || []) {
    const courses = [];
    for (const cid of t.courses || []) {
      const pub = mloCoursePublic(raw, cid);
      if (!pub) continue;
      // Home cards only need counts; raw lesson urls/sections stay in the course detail call.
      const { sections, ...rest } = pub;
      courses.push(rest);
    }
    if (courses.length) teachers.push({ id: t.id, name: t.name, en: t.en || "", tone: t.tone || "", courses });
  }
  return { updated: raw.updated || null, teachers };
}

/** All MLO lesson items indexed by lesson id (for /api/media tickets). */
export function mloItemMap(raw) {
  const map = new Map();
  if (!raw) return map;
  for (const cid of Object.keys(raw.courses || {})) {
    const pub = mloCoursePublic(raw, cid);
    if (!pub) continue;
    for (const sec of pub.sections) {
      for (const it of sec.items) {
        if (!it.hidden && it.id) map.set(it.id, { courseId: pub.id, course: pub, item: it, sectionId: sec.id, sectionTitle: sec.title });
      }
    }
  }
  return map;
}

export async function readSubjectsFile() {
  return cached("subjectsFile", 60_000, async () => {
    const f = await ghGetFile(SUBJECTS_PATH);
    if (!f) return { updated: null, subjects: [] };
    try {
      const j = JSON.parse(f.content);
      if (!Array.isArray(j.subjects)) j.subjects = [];
      return j;
    } catch {
      return { updated: null, subjects: [] };
    }
  });
}

function normalizeOverlay(raw) {
  const o = raw && typeof raw === "object" ? raw : {};
  return {
    updated: o.updated || null,
    subjectOrder: Array.isArray(o.subjectOrder) ? o.subjectOrder.map(String) : [],
    chapterOrder: o.chapterOrder && typeof o.chapterOrder === "object" ? o.chapterOrder : {},
    items: o.items && typeof o.items === "object" ? o.items : {},
  };
}

export async function readOverlay({ fresh = false } = {}) {
  if (fresh) invalidate("overlay");
  return cached("overlay", 15_000, async () => {
    const f = await ghGetFile(OVERLAY_PATH);
    if (!f) return normalizeOverlay(null);
    try {
      return normalizeOverlay(JSON.parse(f.content));
    } catch {
      return normalizeOverlay(null);
    }
  });
}

export async function saveOverlay(overlay, message) {
  overlay.updated = new Date().toISOString();
  await ghPutFile(OVERLAY_PATH, JSON.stringify(overlay, null, 2) + "\n", `${message} [skip ci]`);
  invalidate("overlay");
  return overlay;
}

const KINDS = new Set(["video", "pdf", "audio", "image", "file"]);
export function normalizeKind(kind) {
  const k = String(kind || "").toLowerCase();
  return KINDS.has(k) ? k : "file";
}

export function mapItem(course, fid, f, overlay) {
  const flags = (overlay.items && overlay.items[fid]) || {};
  const size = Number(f.size);
  const order = Number(f.order);
  const chapterId = f.chapter ? String(f.chapter) : null;
  const chapterTitle = f.chapter_title || (chapterId && course.chapters && course.chapters[chapterId] ? course.chapters[chapterId].title : null) || null;
  return {
    id: String(fid),
    subjectId: String(course.id),
    chapterId,
    chapterTitle,
    title: String(f.title || f.name || "ملف"),
    type: normalizeKind(f.kind),
    mime: f.mime ? String(f.mime) : null,
    sizeBytes: Number.isFinite(size) && size > 0 ? size : null,
    // The source catalog (Drive folders) does not carry media duration; the app
    // fills this in after the first playback and reports it back with progress.
    durationMs: null,
    order: Number.isFinite(order) ? order : 0,
    addedAt: f.added_at || course.updated || null,
    updatedAt: f.added_at || course.updated || null,
    featured: !!flags.featured,
    hidden: !!flags.hidden,
  };
}

function subjectMeta(subjectsFile, id) {
  const list = (subjectsFile && subjectsFile.subjects) || [];
  return list.find((s) => String(s.id) === String(id)) || {};
}

export function chapterIdsOf(course) {
  const ids = [];
  const seen = new Set();
  const add = (k) => {
    if (k && !seen.has(k)) { seen.add(k); ids.push(k); }
  };
  for (const k of Object.keys(course.chapters || {})) add(k);
  for (const f of Object.values(course.files || {})) if (f && f.chapter) add(String(f.chapter));
  return ids;
}

export function subjectSummary(content, subjectsFile, overlay, id) {
  const course = content.courses[id];
  if (!course) return null;
  const meta = subjectMeta(subjectsFile, id);
  const visibleFiles = Object.entries(course.files || {}).filter(([fid]) => !(overlay.items[fid] && overlay.items[fid].hidden));
  const chapters = new Set(visibleFiles.map(([, f]) => f.chapter).filter(Boolean));
  return {
    id: String(id),
    title: course.ar || meta.ar || course.base || meta.base || `مادة ${id}`,
    titleEn: meta.en || course.title || course.base || meta.base || null,
    base: course.base || meta.base || null,
    mode: course.mode || meta.mode || "online",
    teacher: course.teacher || meta.teacher || null,
    image: meta.image || null,
    year: meta.year !== undefined ? meta.year : null,
    term: meta.term || null,
    chaptersCount: chapters.size,
    itemsCount: visibleFiles.length,
    updatedAt: course.updated || content.updated || null,
  };
}

export function buildSubjects(content, subjectsFile, overlay) {
  const ids = Object.keys(content.courses || {});
  const fileOrder = ((subjectsFile && subjectsFile.subjects) || []).map((s) => String(s.id)).filter((id) => ids.includes(id));
  const baseOrder = [...fileOrder, ...ids.filter((id) => !fileOrder.includes(id))];
  // Default presentation: online subjects first, then offline, keeping file order inside each group.
  const defaultSorted = [
    ...baseOrder.filter((id) => (content.courses[id].mode || subjectMeta(subjectsFile, id).mode) === "online"),
    ...baseOrder.filter((id) => (content.courses[id].mode || subjectMeta(subjectsFile, id).mode) !== "online"),
  ];
  const override = (overlay.subjectOrder || []).filter((id) => ids.includes(id));
  const order = [...override, ...defaultSorted.filter((id) => !override.includes(id))];
  return order.map((id) => subjectSummary(content, subjectsFile, overlay, id)).filter(Boolean);
}

export function buildSubjectDetail(content, subjectsFile, overlay, id, { includeHidden = false } = {}) {
  const course = content.courses[id];
  if (!course) return null;
  const summary = subjectSummary(content, subjectsFile, overlay, id);
  const allItems = Object.entries(course.files || {}).map(([fid, f]) => mapItem(course, fid, f, overlay));
  const items = includeHidden ? allItems : allItems.filter((i) => !i.hidden);
  const override = Array.isArray(overlay.chapterOrder[id]) ? overlay.chapterOrder[id].map(String) : [];
  const baseOrder = chapterIdsOf(course);
  const orderedIds = [...override.filter((k) => baseOrder.includes(k)), ...baseOrder.filter((k) => !override.includes(k))];

  const chapters = [];
  const byId = new Map();
  const ensure = (cid, title, order) => {
    if (byId.has(cid)) return byId.get(cid);
    const ch = { id: cid, title: title || "محاضرات", order: order, items: [] };
    byId.set(cid, ch);
    chapters.push(ch);
    return ch;
  };
  for (const cid of orderedIds) {
    const def = (course.chapters || {})[cid] || {};
    const title = def.title || (items.find((i) => i.chapterId === cid) || {}).chapterTitle || "محاضرات";
    const ord = Number.isFinite(Number(def.order)) ? Number(def.order) : 0;
    ensure(cid, title, ord);
  }
  for (const item of items) {
    if (item.chapterId && byId.has(item.chapterId)) {
      byId.get(item.chapterId).items.push(item);
    } else {
      ensure("__other", "ملفات أخرى", 100000).items.push(item);
    }
  }
  const rank = (ch) => {
    const i = orderedIds.indexOf(ch.id);
    return i >= 0 ? i : 10000 + (ch.order || 0);
  };
  chapters.sort((a, b) => rank(a) - rank(b));
  for (const ch of chapters) {
    ch.items.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "ar"));
  }
  const chaptersOut = chapters.map((ch, index) => ({
    id: ch.id,
    title: ch.title,
    order: index,
    itemsCount: ch.items.length,
    items: ch.items,
  }));
  return {
    ...summary,
    featuredItems: items.filter((i) => i.featured).map((i) => i.id),
    chapters: chaptersOut,
  };
}

export function findItem(content, itemId) {
  const id = String(itemId || "");
  if (!id) return null;
  for (const [cid, course] of Object.entries(content.courses || {})) {
    const file = course && course.files ? course.files[id] : null;
    if (file) return { courseId: String(cid), course, fid: id, file };
  }
  return null;
}

// ---------------------------------------------------------------- search -----
// Arabic-aware normalisation: diacritics and tatweel are dropped, alef/ya/ta
// marbuta variants collapse to one form so "إحصاء" and "احصاء" match.
export function normalizeSearch(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesQuery(haystack, normalizedQuery) {
  if (!normalizedQuery) return false;
  const hay = normalizeSearch(haystack);
  if (hay.includes(normalizedQuery)) return true;
  return normalizedQuery.split(" ").every((token) => hay.includes(token));
}

// --------------------------------------------------------------- progress ----
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Merge an incoming progress report into the stored entry. Conflicts always
 * resolve to the furthest position; completion is sticky once reached (either
 * reported, or derived from >= 95% watched, or reaching the last PDF page).
 */
export function mergeProgress(existing, incoming, nowIso) {
  const e = existing || {};
  const i = incoming || {};
  const durationMs = num(i.durationMs) || num(e.durationMs) || 0;
  const pages = Math.max(num(e.pages), num(i.pages));
  const page = Math.max(num(e.page), num(i.page));
  const positionMs = Math.max(num(e.positionMs), num(i.positionMs));
  const maxWatchedMs = Math.max(num(e.maxWatchedMs), num(e.positionMs), num(i.maxWatchedMs), num(i.positionMs));
  const reachedEnd = (durationMs > 0 && maxWatchedMs >= durationMs * 0.95) || (pages > 0 && page >= pages);
  const completed = !!(e.completed || i.completed || reachedEnd);
  return {
    itemId: String(e.itemId || i.itemId),
    subjectId: e.subjectId || i.subjectId || null,
    positionMs,
    durationMs: durationMs || null,
    maxWatchedMs,
    completed,
    page: page || null,
    pages: pages || null,
    playCount: Math.max(num(e.playCount), num(i.playCount)),
    updatedAt: nowIso,
  };
}

function progressPath(sub) {
  const safe = String(sub || "").replace(/[^A-Za-z0-9_-]/g, "");
  return `data/progress/${safe || "unknown"}.json`;
}

export function progressKeyFor(me) {
  return me.role === "admin" ? "admin" : String(me.sub || "");
}

export async function loadProgress(sub) {
  const f = await ghGetFile(progressPath(sub));
  if (!f) return { updated: null, items: {} };
  try {
    const j = JSON.parse(f.content);
    if (!j.items || typeof j.items !== "object") j.items = {};
    return j;
  } catch {
    return { updated: null, items: {} };
  }
}

export async function saveProgress(sub, data) {
  data.updated = new Date().toISOString();
  await ghPutFile(progressPath(sub), JSON.stringify(data, null, 2) + "\n", "progress: sync [skip ci]");
  return data;
}

// ------------------------------------------------------------- pagination ----
export function parsePage(req, defaultLimit = 50, maxLimit = 100) {
  const q = req.query || {};
  const rawLimit = Number(q.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), maxLimit) : defaultLimit;
  const rawCursor = Number(q.cursor);
  const offset = Number.isFinite(rawCursor) && rawCursor >= 0 ? Math.floor(rawCursor) : 0;
  return { limit, offset };
}

export function pageInfo(limit, offset, total) {
  const next = offset + limit < total ? String(offset + limit) : null;
  return { limit, nextCursor: next };
}

export function slicePage(list, limit, offset) {
  return list.slice(offset, offset + limit);
}

export function cleanText(v, max = 200) {
  return String(v ?? "").trim().slice(0, max);
}

/**
 * Path segments for catch-all routes like `api/subjects/[...path].js`.
 * Prefers the platform-provided `req.query.path` param and falls back to
 * parsing `req.url` — Vercel's Node runtime does not always populate catch-all
 * params, so the URL is the dependable source.
 */
export function routeSegments(req, base) {
  const fromParam = req && req.query && req.query.path;
  if (fromParam !== undefined && fromParam !== null && fromParam !== "") {
    const arr = Array.isArray(fromParam) ? fromParam : String(fromParam).split("/");
    return arr.map(String).filter(Boolean).map(safeDecode);
  }
  const raw = String((req && req.url) || "").split("?")[0].split("#")[0];
  const group = String(base || "").replace(/^\/+|\/+$/g, "").split("/").pop();
  const marker = `/${String(base || "").replace(/^\/+|\/+$/g, "")}/`;
  if (group && raw.includes(marker)) {
    return raw.slice(raw.indexOf(marker) + marker.length).split("/").filter(Boolean).map(safeDecode);
  }
  if (group && (raw === `/${group}` || raw.endsWith(`/${group}`) || raw.endsWith(`/api/${group}`))) return [];
  // req.url relative to the function's mount point (e.g. "/2296")
  const parts = raw.replace(/^\/+/, "").split("/").filter(Boolean);
  if (parts[0] === "api") parts.shift();
  if (group && parts[0] === group) parts.shift();
  return parts.map(safeDecode);
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

// Request bodies are read by _lib.readBody; re-exported above as readBody.
