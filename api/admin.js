// Al-Mtrqa3 — admin console API (separate login from students).
// Admin can create / edit / deactivate / delete platform students and view their passwords.
import crypto from "node:crypto";
import {
  json, readBody, loadUsers, saveUsers, signToken, authUser, safeEqual, studentSafe,
} from "./_lib.js";

const USERNAME_RE = /^[A-Za-z0-9._-]{3,24}$/;

function clean(v) {
  return String(v ?? "").trim();
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  const b = await readBody(req);
  const action = String(b.action || "");

  // ------------------------------------------------------------- login ----
  if (action === "login") {
    const au = (process.env.ADMIN_USER || "").trim();
    const ap = (process.env.ADMIN_PASSWORD || "").trim();
    if (!au || !ap) return json(res, 503, { error: "ADMIN_USER / ADMIN_PASSWORD غير مضبوطين على الخادم" });
    const okUser = safeEqual(clean(b.username).toLowerCase(), au.toLowerCase());
    const okPass = safeEqual(String(b.password ?? ""), ap);
    if (!okUser || !okPass) return json(res, 401, { error: "بيانات دخول الإدارة غير صحيحة" });
    const token = signToken({ role: "admin", sub: "admin", name: "الإدارة" }, 7);
    return json(res, 200, { ok: true, token, admin: { name: "الإدارة", username: au } });
  }

  // ------------------------------------------------- everything else ------
  const me = await authUser(req, ["admin"]);
  if (!me) return json(res, 401, { error: "مطلوب تسجيل دخول الإدارة" });

  try {
    const data = await loadUsers();
    let users = data.users;

    if (action === "users") {
      const list = [...users].sort((a, b2) => String(b2.created || "").localeCompare(String(a.created || "")));
      return json(res, 200, {
        ok: true,
        updated: data.updated || null,
        users: list.map((u) => ({ ...studentSafe(u), password: u.password || "" })),
        stats: {
          total: users.length,
          active: users.filter((u) => u.active).length,
          inactive: users.filter((u) => !u.active).length,
        },
      });
    }

    if (action === "add") {
      const name = clean(b.name);
      const username = clean(b.username);
      const password = String(b.password ?? "");
      const phone = clean(b.phone);
      const email = clean(b.email);
      if (name.length < 2) return json(res, 400, { error: "اكتب اسم الطالب" });
      if (!USERNAME_RE.test(username)) return json(res, 400, { error: "اسم المستخدم 3–24 حرفًا إنجليزيًا أو أرقامًا أو . _ -" });
      if (password.length < 6) return json(res, 400, { error: "كلمة السر 6 أحرف على الأقل" });
      if (users.some((u) => String(u.username || "").toLowerCase() === username.toLowerCase())) {
        return json(res, 409, { error: "اسم المستخدم مستخدم بالفعل" });
      }
      if (email && users.some((u) => u.email && String(u.email).toLowerCase() === email.toLowerCase())) {
        return json(res, 409, { error: "البريد مستخدم بالفعل" });
      }
      const u = {
        id: "u_" + crypto.randomBytes(5).toString("hex"),
        name, username, password, phone, email,
        active: true,
        created: new Date().toISOString(),
        last_login: "",
      };
      users.push(u);
      await saveUsers(data);
      return json(res, 200, { ok: true, user: { ...studentSafe(u), password: u.password } });
    }

    if (action === "update") {
      const id = clean(b.id);
      const u = users.find((x) => x.id === id);
      if (!u) return json(res, 404, { error: "الطالب غير موجود" });
      if (b.username !== undefined) {
        const username = clean(b.username);
        if (!USERNAME_RE.test(username)) return json(res, 400, { error: "اسم المستخدم 3–24 حرفًا إنجليزيًا أو أرقامًا" });
        const dup = users.find((x) => x.id !== id && String(x.username || "").toLowerCase() === username.toLowerCase());
        if (dup) return json(res, 409, { error: "اسم المستخدم مستخدم بالفعل" });
        u.username = username;
      }
      if (b.name !== undefined) {
        const name = clean(b.name);
        if (name.length < 2) return json(res, 400, { error: "اكتب اسم الطالب" });
        u.name = name;
      }
      if (b.phone !== undefined) u.phone = clean(b.phone);
      if (b.email !== undefined) {
        const email = clean(b.email);
        if (email && email.toLowerCase() !== String(u.email || "").toLowerCase() &&
            users.some((x) => x.id !== id && x.email && String(x.email).toLowerCase() === email.toLowerCase())) {
          return json(res, 409, { error: "البريد مستخدم بالفعل" });
        }
        u.email = email;
      }
      if (b.active !== undefined) u.active = !!b.active;
      await saveUsers(data);
      return json(res, 200, { ok: true, user: { ...studentSafe(u), password: u.password } });
    }

    if (action === "password") {
      const id = clean(b.id);
      const password = String(b.password ?? "");
      if (password.length < 6) return json(res, 400, { error: "كلمة السر 6 أحرف على الأقل" });
      const u = users.find((x) => x.id === id);
      if (!u) return json(res, 404, { error: "الطالب غير موجود" });
      u.password = password;
      await saveUsers(data);
      return json(res, 200, { ok: true, user: { ...studentSafe(u), password: u.password } });
    }

    if (action === "delete") {
      const id = clean(b.id);
      const idx = users.findIndex((x) => x.id === id);
      if (idx < 0) return json(res, 404, { error: "الطالب غير موجود" });
      users.splice(idx, 1);
      await saveUsers(data);
      return json(res, 200, { ok: true });
    }

    return json(res, 400, { error: "unknown action" });
  } catch (e) {
    return json(res, 500, { error: "خطأ في الخادم", detail: String(e.message || e).slice(0, 160) });
  }
}
