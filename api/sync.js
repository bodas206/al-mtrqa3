// Al-Mtrqa3 — "شد" : trigger a course pull (GitHub Actions) and report its status.
// POST {course} -> queue pull + dispatch workflow
// GET  ?course=ID -> current status from data/sync/{course}.json
// My Lecture Online (platform=mlo): POST/GET {platform:"mlo", course:"490"} -> MLO teacher pull
import {
  json, readBody, authUser, ghGetFile, ghPutFile, ghHeaders, REPO, CODE_REPO,
} from "./_lib.js";

const COURSES = new Set(["2293", "2294", "2295", "2296", "2297", "2298", "2307", "2308", "2309", "2310"]);
// My Lecture Online: one pull per course (442..477 + 490) backed by its instructor card.
const MLO_COURSES = new Set(["442", "443", "444", "490", "475", "476", "477"]);
const STALE_MS = 20 * 60 * 1000;
const STATUS_PATH = (cid) => `data/sync/${cid}.json`;

function isFresh(st) {
  if (!st || (st.state !== "queued" && st.state !== "running")) return false;
  const t = Date.parse(st.updated_at || st.started_at || st.queued_at || 0);
  return !!t && Date.now() - t < STALE_MS;
}

async function readStatus(cid) {
  const f = await ghGetFile(STATUS_PATH(cid));
  if (!f) return { state: "idle" };
  try { return JSON.parse(f.content); } catch { return { state: "idle" }; }
}

export default async function handler(req, res) {
  const me = await authUser(req, ["admin"]);
  if (!me) return json(res, 401, { error: "unauthorized" });
  try {
    const platform = String((req.query && req.query.platform) || "").trim().toLowerCase();
    const isMlo = platform === "mlo";
    if (req.method === "GET") {
      const cid = String(req.query.course || "");
      const known = isMlo ? MLO_COURSES : COURSES;
      if (!known.has(cid)) return json(res, 400, { error: "bad course" });
      const st = await readStatus(cid);
      if ((st.state === "queued" || st.state === "running") && !isFresh(st)) {
        return json(res, 200, {
          ok: true, ...st, stale: true, state: "error",
          error: "انتهت المهلة — اضغط شد مرة أخرى",
        });
      }
      return json(res, 200, { ok: true, ...st });
    }

    if (req.method === "POST") {
      const b = await readBody(req);
      const cid = String((b && b.course) || "");
      const bMlo = isMlo || (b && b.platform === "mlo");
      const known = bMlo ? MLO_COURSES : COURSES;
      if (!known.has(cid)) return json(res, 400, { error: "bad course" });
      const cur = await readStatus(cid);
      if (isFresh(cur)) {
        return json(res, 200, { ok: true, already: true, state: cur.state, status: cur });
      }
      const now = new Date().toISOString();
      const status = {
        course: cid, platform: bMlo ? "mlo" : "fces", state: "queued",
        queued_at: now, started_at: now, updated_at: now,
        requested_by: me.name || me.role, added: [], failed: [], error: null,
      };
      await ghPutFile(STATUS_PATH(cid), JSON.stringify(status, null, 2) + "\n", `sync(${cid}): queued [skip ci]`);

      const eventType = bMlo ? "sync-mlo" : "sync-course";
      const r = await fetch(`https://api.github.com/repos/${CODE_REPO}/dispatches`, {
        method: "POST",
        headers: ghHeaders(),
        body: JSON.stringify({ event_type: eventType, client_payload: { course: cid, requested_at: now } }),
        cache: "no-store",
      });
      if (!r.ok) {
        const detail = (await r.text()).slice(0, 160);
        status.state = "error";
        status.error = "تعذّر بدء عملية الشد";
        status.updated_at = new Date().toISOString();
        status.finished_at = status.updated_at;
        try { await ghPutFile(STATUS_PATH(cid), JSON.stringify(status, null, 2) + "\n", `sync(${cid}): dispatch error [skip ci]`); } catch {}
        return json(res, 502, { ok: false, error: "تعذّر بدء عملية الشد", detail });
      }
      return json(res, 200, { ok: true, state: "queued" });
    }

    return json(res, 405, { error: "method not allowed" });
  } catch (e) {
    return json(res, 500, { error: "خطأ في خدمة الشد", detail: String(e.message || e).slice(0, 160) });
  }
}
