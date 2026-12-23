// Al-Mtrqa3 — shared server helpers (GitHub data store, auth tokens, students)
import crypto from "node:crypto";

export const REPO = (process.env.DATA_REPO || "bodas206/al-mtrqa3-data").trim();
export const CODE_REPO = (process.env.CODE_REPO || "bodas206/al-mtrqa3").trim();
export const BRANCH = (process.env.DATA_BRANCH || "main").trim();
const GH = "https://api.github.com";

export function ghHeaders() {
  const t = (process.env.GITHUB_TOKEN || "").trim();
  return {
    Authorization: `Bearer ${t}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "al-mtrqa3",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

export async function ghGetFile(path) {
  const r = await fetch(`${GH}/repos/${REPO}/contents/${path}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: ghHeaders(),
    cache: "no-store",
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`github get ${path}: HTTP ${r.status}`);
  const j = await r.json();
  const content = Buffer.from(j.content || "", "base64").toString("utf8");
  return { content, sha: j.sha };
}

export async function ghPutFile(path, text, message) {
  let lastErr = null;
  for (let i = 0; i < 5; i++) {
    const cur = await ghGetFile(path);
    const body = {
      message,
      content: Buffer.from(text, "utf8").toString("base64"),
      branch: BRANCH,
    };
    if (cur && cur.sha) body.sha = cur.sha;
    const r = await fetch(`${GH}/repos/${REPO}/contents/${path}`, {
      method: "PUT",
      headers: ghHeaders(),
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (r.ok) return (await r.json()).content?.sha || "";
    const detail = (await r.text()).slice(0, 200);
    lastErr = new Error(`github put ${path}: HTTP ${r.status} ${detail}`);
    if (r.status !== 409 && r.status !== 422) break;
    await new Promise((res) => setTimeout(res, 350 * (i + 1)));
  }
  throw lastErr;
}

export function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

export async function readBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string" && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === "string" ? Buffer.from(c) : c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

// ---------------------------------------------------------------- tokens ----
function secret() {
  return (process.env.AUTH_SECRET || "").trim();
}

export function signToken(payload, days = 30) {
  const s = secret();
  if (!s) throw new Error("AUTH_SECRET is not configured");
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + days * 86400 };
  const data = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sig = crypto.createHmac("sha256", s).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifyToken(token) {
  const s = secret();
  if (!s || !token) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expect = crypto.createHmac("sha256", s).update(data).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (!p || typeof p !== "object") return null;
    if (!p.exp || p.exp < Math.floor(Date.now() / 1000)) return null;
    return p;
  } catch {
    return null;
  }
}

export function bearer(req) {
  const h = req.headers.authorization || req.headers.Authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(String(h));
  return m ? m[1].trim() : "";
}

// ---------------------------------------------------------------- students --
export const USERS_PATH = "data/users.json";

function normalize(data) {
  let changed = false;
  for (const u of data.users) {
    const c = String(u.code || u.username || u.password || "").trim().toUpperCase();
    if (u.username) { delete u.username; changed = true; }
    if (u.password) { delete u.password; changed = true; }
    if (c && u.code !== c) { u.code = c; changed = true; }
  }
  return changed;
}

export async function loadUsers() {
  const f = await ghGetFile(USERS_PATH);
  if (!f) return { updated: null, users: [] };
  try {
    const d = JSON.parse(f.content);
    if (!Array.isArray(d.users)) d.users = [];
    normalize(d);
    return d;
  } catch {
    return { updated: null, users: [] };
  }
}

export async function saveUsers(data) {
  data.updated = new Date().toISOString();
  await ghPutFile(USERS_PATH, JSON.stringify(data, null, 2) + "\n", "users: update [skip ci]");
}

export function studentSafe(u) {
  const code = u.code || u.username || "";
  return {
    id: u.id,
    code,
    username: code,
    active: !!u.active,
    created: u.created || "",
    last_login: u.last_login || "",
  };
}

export async function authUser(req, roles = null) {
  const p = verifyToken(bearer(req));
  if (!p) return null;
  if (roles && !roles.includes(p.role)) return null;
  if (p.role === "admin") return { role: "admin", sub: "admin", name: "الإدارة" };
  if (p.role === "student") {
    const data = await loadUsers();
    const u = data.users.find((x) => x.id === p.sub);
    if (!u || !u.active) return null;
    const c = u.code || u.username || "";
    return { role: "student", sub: u.id, name: "", username: c, user: { ...u, code: c } };
  }
  return null;
}

export function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hb = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}
