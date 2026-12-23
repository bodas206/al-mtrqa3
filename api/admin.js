// Al-Mtrqa3 / RA7 — admin console API (separate login from students).
// Admin logs in with a code; every student is just an activation code (no personal data).
import crypto from "node:crypto";
import {
  json, readBody, loadUsers, saveUsers, signToken, authUser, safeEqual, studentSafe,
} from "./_lib.js";

// Codes: 12 chars from an unambiguous alphabet (no 0/O/1/I) -> A7K9-M2QX-4RTB
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const SUPER_CODE = CODE_CHARS;

function clean(v) {
  return String(v ?? "").trim();
}

export function normCode(v) {
  return String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatCode(v) {
  const c = normCode(v);
  return c.length === 12 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}` : c;
}

function validCode(v) {
  const c = normCode(v);
  return c.length === 12 && [...c].every((ch) => SUPER_CODE.includes(ch));
}

function genCode(taken = new Set()) {
  for (let tries = 0; tries < 40; tries++) {
    const bytes = crypto.randomBytes(12);
    let s = "";
    for (let i = 0; i < 12; i++) s += CODE_ALPHA[bytes[i] % CODE_ALPHA.length];
    const f = formatCode(s);
    if (!taken.has(normCode(f))) return f;
  }
  throw new Error("code generation failed");
}

// The meaningful code of a record (legacy rows may only have username/password).
function identOf(u) {
  return normCode(u.code ?? "") || normCode(u.username) || normCode(u.password);
}

function codeOnly(u) {
  const c = identOf(u);
  return { ...studentSafe(u), code: u.code ? formatCode(u.code) : formatCode(c), username: formatCode(c) };
}

// Drop personal data (name / phone / email / password) left over in legacy records.
function stripPersonal(u) {
  let changed = false;
  const id = identOf(u);
  for (const k of ["name", "phone", "email", "password", "username"]) {
    if (k in u) { delete u[k]; changed = true; }
  }
  if (!u.code && id) { u.code = formatCode(id); changed = true; }
  if (!u.id) { u.id = "u_" + crypto.randomBytes(5).toString("hex"); changed = true; }
  if (!u.created) { u.created = new Date().toISOString(); changed = true; }
  if (u.last_login === undefined) { u.last_login = ""; changed = true; }
  if (u.active === undefined) { u.active = true; changed = true; }
  return changed;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
  const b = await readBody(req);
  const action = String(b.action || "");

  // ------------------------------------------------------------- login ----
  if (action === "login") {
    const ac = normCode(process.env.ADMIN_CODE ?? process.env.ADMIN_PASSWORD ?? "");
    if (!ac) return json(res, 503, { error: "ADMIN_CODE غير مضبوط على الخادم" });
    const given = normCode(b.code ?? b.password ?? "");
    if (!given || !safeEqual(given, ac)) {
      return json(res, 401, { error: "كود الإدارة غير صحيح" });
    }
    const token = signToken({ role: "admin", sub: "admin", name: "الإدارة" }, 7);
    return json(res, 200, { ok: true, token, admin: { name: "الإدارة" } });
  }

  // ------------------------------------------------- everything else ------
  const me = await authUser(req, ["admin"]);
  if (!me) return json(res, 401, { error: "مطلوب كود الإدارة" });

  try {
    const data = await loadUsers();
    const users = data.users;
    let dirty = false;
    for (const u of users) if (stripPersonal(u)) dirty = true;

    if (action === "users") {
      if (dirty) { try { await saveUsers(data); } catch { /* non-fatal */ } }
      const list = [...users].sort((a, b2) => String(b2.created || "").localeCompare(String(a.created || "")));
      return json(res, 200, {
        ok: true,
        updated: data.updated || null,
        users: list.map(codeOnly),
        stats: {
          total: users.length,
          active: users.filter((u) => u.active).length,
          inactive: users.filter((u) => !u.active).length,
        },
      });
    }

    if (action === "add") {
      const raw = clean(b.code ?? "");
      let code;
      if (raw) {
        if (!validCode(raw)) return json(res, 400, { error: "الكود لازم يكون 12 حرف/رقم (مثال: A7K9-M2QX-4RTB)" });
        code = formatCode(raw);
        if (users.some((u) => identOf(u) === normCode(code))) {
          return json(res, 409, { error: "الكود مستخدم بالفعل" });
        }
      } else if (b.generate === false) {
        return json(res, 400, { error: "اكتب الكود أو اطلب توليده تلقائيًا" });
      } else {
        code = genCode(new Set(users.map((u) => identOf(u))));
      }
      const count = b.count !== undefined ? Math.max(1, Math.min(50, Number(b.count) || 1)) : 1;
      if (count > 1 && !raw) {
        const taken = new Set(users.map((u) => identOf(u)));
        const created = [];
        for (let i = 0; i < count; i++) {
          const c = genCode(taken);
          taken.add(normCode(c));
          const u = {
            id: "u_" + crypto.randomBytes(5).toString("hex"),
            code: c,
            active: true,
            created: new Date().toISOString(),
            last_login: "",
          };
          users.push(u);
          created.push({ ...studentSafe(u), code: c });
        }
        await saveUsers(data);
        return json(res, 200, { ok: true, users: created, user: created[0] });
      }
      const u = {
        id: "u_" + crypto.randomBytes(5).toString("hex"),
        code,
        active: true,
        created: new Date().toISOString(),
        last_login: "",
      };
      users.push(u);
      await saveUsers(data);
      return json(res, 200, { ok: true, user: { ...studentSafe(u), code } });
    }

    if (action === "update") {
      const id = clean(b.id);
      const u = users.find((x) => x.id === id);
      if (!u) return json(res, 404, { error: "الكود غير موجود" });
      if (b.code !== undefined) {
        const raw = clean(b.code);
        if (!validCode(raw)) return json(res, 400, { error: "الكود لازم يكون 12 حرف/رقم (مثال: A7K9-M2QX-4RTB)" });
        const code = formatCode(raw);
        const dup = users.find((x) => x.id !== id && identOf(x) === normCode(code));
        if (dup) return json(res, 409, { error: "الكود مستخدم بالفعل" });
        u.code = code;
      }
      if (b.active !== undefined) u.active = !!b.active;
      stripPersonal(u);
      await saveUsers(data);
      return json(res, 200, { ok: true, user: codeOnly(u) });
    }

    if (action === "delete") {
      const id = clean(b.id);
      const idx = users.findIndex((x) => x.id === id);
      if (idx < 0) return json(res, 404, { error: "الكود غير موجود" });
      users.splice(idx, 1);
      await saveUsers(data);
      return json(res, 200, { ok: true });
    }

    return json(res, 400, { error: "unknown action" });
  } catch (e) {
    return json(res, 500, { error: "خطأ في الخادم", detail: String(e.message || e).slice(0, 160) });
  }
}
