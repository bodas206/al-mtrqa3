// Al-Mtrqa3 — student auth (login / me). Accounts are created by the admin.
import {
  json, readBody, loadUsers, saveUsers, signToken, verifyToken, bearer,
  authUser, studentSafe,
} from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  const b = await readBody(req);
  const action = String(b.action || "login");

  if (action === "login") {
    const ident = String(b.username || "").trim().toLowerCase();
    const password = String(b.password || "");
    if (!ident || !password) return json(res, 400, { error: "أدخل اسم المستخدم وكلمة السر" });
    try {
      const data = await loadUsers();
      const u = data.users.find(
        (x) => String(x.username || "").toLowerCase() === ident ||
               (x.email && String(x.email).toLowerCase() === ident)
      );
      if (!u || String(u.password) !== password) {
        return json(res, 401, { error: "اسم المستخدم أو كلمة السر غير صحيحة" });
      }
      if (!u.active) return json(res, 403, { error: "الحساب موقوف — تواصل مع الإدارة" });
      u.last_login = new Date().toISOString();
      try { await saveUsers(data); } catch { /* non-fatal */ }
      const token = signToken({ role: "student", sub: u.id, name: u.name, username: u.username }, 30);
      return json(res, 200, { ok: true, token, user: studentSafe(u) });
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
