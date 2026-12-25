// POST /api/auth/login — one code, two roles.
// The admin code (ADMIN_CODE env) signs in as admin; any active student
// activation code from data/users.json signs in as student. The role always
// comes from the server's own decision about the code, never from the client.
import { loadUsers, saveUsers, signToken, safeEqual } from "../_lib.js";
import { ok, fail, methodNotAllowed, readBody, expiresAtOf } from "../_mobile.js";

const normCode = (v) => String(v ?? "").trim().toUpperCase();

export default async function handler(req, res) {
  if (req.method !== "POST") return methodNotAllowed(req, res, ["POST"]);
  try {
    const body = (await readBody(req)) || {};
    const code = normCode(body.code);
    if (!code) return fail(res, 400, "BAD_REQUEST", "اكتب كود التفعيل");
    if (code.length > 32) return fail(res, 401, "INVALID_CODE", "كود التفعيل غير صحيح");

    // 1) Admin code → admin session (7 days).
    const adminCode = normCode(process.env.ADMIN_CODE ?? process.env.ADMIN_PASSWORD ?? "");
    if (adminCode && safeEqual(code, adminCode)) {
      const token = signToken({ role: "admin", sub: "admin", name: "الإدارة" }, 7);
      return ok(res, {
        token,
        role: "admin",
        displayName: "الإدارة",
        code: null,
        expiresAt: expiresAtOf(token),
      });
    }

    // 2) Student activation code → student session (30 days).
    let data;
    try {
      data = await loadUsers();
    } catch {
      return fail(res, 503, "UPSTREAM", "تعذّر تسجيل الدخول الآن، حاول مرة أخرى");
    }
    const user = data.users.find((u) => normCode(u.code ?? u.username ?? u.password) === code);
    if (!user) return fail(res, 401, "INVALID_CODE", "كود التفعيل غير صحيح");
    if (!user.active) return fail(res, 403, "CODE_DISABLED", "الكود موقوف — تواصل مع الإدارة");

    // Keep the user record code-only, exactly like the web login does.
    for (const k of ["name", "phone", "email", "password", "username"]) delete user[k];
    user.code = code;
    user.last_login = new Date().toISOString();
    try {
      await saveUsers(data);
    } catch {
      /* login still succeeds; last_login is non-critical */
    }

    const token = signToken({ role: "student", sub: user.id }, 30);
    return ok(res, {
      token,
      role: "student",
      displayName: "طالب",
      code,
      expiresAt: expiresAtOf(token),
    });
  } catch (e) {
    return fail(res, 500, "SERVER_ERROR", "خطأ في الخادم");
  }
}
