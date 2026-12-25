// Al-Mtrqa3 / RA7 — student auth (login / me). Accounts are created by the admin.
// Every student logs in with a single activation code (role: student, code up to 32 chars).
import crypto from "node:crypto";
import {
  json, readBody, loadUsers, saveUsers, signToken, verifyToken, bearer,
  authUser, studentSafe, safeEqual,
} from "./_lib.js";
import { ok, fail, methodNotAllowed, expiresAtOf } from "./_mobile.js";

export function normCode(v) {
  return String(v ?? "").trim().toUpperCase();
}

export function codeOf(u) {
  return normCode(u.code ?? "") || normCode(u.username) || normCode(u.password);
}

// Legacy records carried a personal name / phone / email / password. The platform is
// code-only now, so strip that data the first time the record is touched.
export function stripPersonal(u) {
  let changed = false;
  for (const k of ["name", "phone", "email", "password", "username"]) {
    if (k in u) { delete u[k]; changed = true; }
  }
  if (!u.id) { u.id = "u_" + crypto.randomBytes(5).toString("hex"); changed = true; }
  if (!u.created) { u.created = new Date().toISOString(); changed = true; }
  if (u.last_login === undefined) { u.last_login = ""; changed = true; }
  if (u.active === undefined) { u.active = true; changed = true; }
  const c = codeOf(u);
  if (c && u.code !== c) { u.code = c; changed = true; }
  return changed;
}

// Returns the users array with legacy personal fields removed (and flags if data changed).
export function normalizeUsers(data) {
  let changed = false;
  for (const u of data.users) if (stripPersonal(u)) changed = true;
  return changed;
}

// Mobile login (POST /api/auth/login, rewritten here with ?mobileLogin=1).
// Same code check as the web login, plus the admin code and a versioned envelope
// that states the role explicitly — the client never guesses its role.
async function mobileLogin(req, res) {
  try {
    const b = (await readBody(req)) || {};
    const code = normCode(b.code);
    if (!code) return fail(res, 400, "BAD_REQUEST", "اكتب كود التفعيل");
    if (code.length > 32) return fail(res, 401, "INVALID_CODE", "كود التفعيل غير صحيح");

    const adminCode = normCode(process.env.ADMIN_CODE ?? process.env.ADMIN_PASSWORD ?? "");
    if (adminCode && safeEqual(code, adminCode)) {
      const token = signToken({ role: "admin", sub: "admin", name: "الإدارة" }, 7);
      return ok(res, { token, role: "admin", displayName: "الإدارة", code: null, expiresAt: expiresAtOf(token) });
    }

    let data;
    try {
      data = await loadUsers();
    } catch {
      return fail(res, 503, "UPSTREAM", "تعذّر تسجيل الدخول الآن، حاول مرة أخرى");
    }
    const u = data.users.find((x) => codeOf(x) === code);
    if (!u) return fail(res, 401, "INVALID_CODE", "كود التفعيل غير صحيح");
    if (!u.active) return fail(res, 403, "CODE_DISABLED", "الكود موقوف — تواصل مع الإدارة");
    stripPersonal(u);
    u.last_login = new Date().toISOString();
    try { await saveUsers(data); } catch { /* login still succeeds; last_login is non-critical */ }
    const token = signToken({ role: "student", sub: u.id }, 30);
    return ok(res, { token, role: "student", displayName: "طالب", code, expiresAt: expiresAtOf(token) });
  } catch {
    return fail(res, 500, "SERVER_ERROR", "خطأ في الخادم");
  }
}

export default async function handler(req, res) {
  const mobile = String((req.query && req.query.mobileLogin) || "") === "1";
  if (mobile) {
    if (req.method !== "POST") return methodNotAllowed(req, res, ["POST"]);
    return mobileLogin(req, res);
  }
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  try {
    const b = (await readBody(req)) || {};
    const action = String(b.action || "login");

    if (action === "login") {
      const code = normCode(b.code ?? b.username ?? "");
      if (!code) return json(res, 400, { error: "اكتب كود التفعيل" });
      if (code.length > 32) return json(res, 401, { error: "كود التفعيل غير صحيح" });
      try {
        const data = await loadUsers();
        const u = data.users.find((x) => codeOf(x) === code);
        if (!u) return json(res, 401, { error: "كود التفعيل غير صحيح" });
        if (!u.active) return json(res, 403, { error: "الكود موقوف — تواصل مع الإدارة" });
        stripPersonal(u);
        u.last_login = new Date().toISOString();
        try { await saveUsers(data); } catch { /* non-fatal */ }
        const token = signToken({ role: "student", sub: u.id }, 30);
        return json(res, 200, { ok: true, token, user: { ...studentSafe(u), code: formatCodeOf(u), username: formatCodeOf(u) } });
      } catch (e) {
        return json(res, 500, { error: "تعذّر تسجيل الدخول الآن، حاول مرة أخرى", detail: String(e.message || e).slice(0, 140) });
      }
    }

    if (action === "me") {
      const p = verifyToken(bearer(req));
      if (!p) return json(res, 401, { error: "انتهت الجلسة — سجّل الدخول من جديد" });
      if (p.role === "admin") return json(res, 200, { ok: true, user: { role: "admin", name: "الإدارة" } });
      const me = await authUser(req, ["student"]);
      if (!me) return json(res, 401, { error: "الحساب غير متاح" });
      const c = formatCodeOf(me.user);
      return json(res, 200, { ok: true, user: { ...studentSafe(me.user), code: c, username: c, role: "student" } });
    }

    return json(res, 400, { error: "unknown action" });
  } catch (e) {
    return json(res, 500, { error: "خطأ في الخادم" });
  }
}

function formatCodeOf(u) {
  return codeOf(u);
}
