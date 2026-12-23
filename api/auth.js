// Al-Mtrqa3 / RA7 — student auth (login / me). Accounts are created by the admin.
// Every student logs in with a single activation code (role: student, code: "XXXX-XXXX-XXXX").
import {
  json, readBody, loadUsers, saveUsers, signToken, verifyToken, bearer,
  authUser, studentSafe,
} from "./_lib.js";

export function normCode(v) {
  return String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  const b = await readBody(req);
  const action = String(b.action || "login");

  if (action === "login") {
    const code = normCode(b.code ?? b.username ?? "");
    if (!code) return json(res, 400, { error: "أدخل كود التفعيل" });
    try {
      const data = await loadUsers();
      const u = data.users.find((x) => {
        const c = normCode(x.code ?? "");
        return c && (c === code || normCode(x.username) === code);
      });
      if (!u) return json(res, 401, { error: "كود التفعيل غير صحيح" });
      if (!u.active) return json(res, 403, { error: "الكود موقوف — تواصل مع الإدارة" });
      u.last_login = new Date().toISOString();
      try { await saveUsers(data); } catch { /* non-fatal */ }
      const token = signToken({ role: "student", sub: u.id }, 30);
      const safe = { ...studentSafe(u), code: u.code ? String(u.code) : code, username: code };
      return json(res, 200, { ok: true, token, user: safe });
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
    return json(res, 200, { ok: true, user: { ...studentSafe(me.user), role: "student" } });
  }

  return json(res, 400, { error: "unknown action" });
}
