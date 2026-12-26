// Al-Mtrqa3 — shared server helpers (GitHub data store, auth tokens, students)
import crypto from "node:crypto";

export const REPO = (process.env.DATA_REPO || "bodas206/al-mtrqa3-data").trim();
export const CODE_REPO = (process.env.CODE_REPO || "bodas206/al-mtrqa3").trim();
export const BRANCH = (process.env.DATA_BRANCH || "main").trim();
export const MLO_REPO = (process.env.MLO_REPO || "bodas206/al-mtrqa3").trim();
export const MLO_BRANCH = (process.env.MLO_BRANCH || "main").trim();
const GH = "https://api.github.com";

// ------------------------------------------------------------------ tokens ---
// Token pool: every GitHub credential configured in Vercel is tried in order.
// GITHUB_TOKEN is the primary; GITHUB_TOKEN_2 / GITHUB_TOKEN_3 / DATA_TOKEN are
// hot spares. If the primary expires or is revoked, reads seamlessly fall back
// to the next valid token and, when the primary is the one failing, writes are
// steered to a working token. A rejected token is quarantined for a short while
// so a dead primary does not add latency to every request.
const TOKEN_VARS = ["GITHUB_TOKEN", "GITHUB_TOKEN_2", "GITHUB_TOKEN_3", "DATA_TOKEN"];
const TOKEN_COOLDOWN_MS = 5 * 60 * 1000;
const _tokenState = new Map(); // token -> { badUntil: number }

function configuredTokens() {
  const out = [];
  for (const name of TOKEN_VARS) {
    const t = (process.env[name] || "").trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

export function hasGithubToken() {
  return configuredTokens().length > 0;
}

export function tokenPoolStatus() {
  const now = Date.now();
  return configuredTokens().map((t) => ({
    hint: t.slice(0, 4) + "…" + t.slice(-4),
    cooling: (_tokenState.get(t)?.badUntil || 0) > now,
  }));
}

function isCooling(token) {
  const s = _tokenState.get(token);
  return !!s && s.badUntil > Date.now();
}

function markBad(token, cooldownMs = TOKEN_COOLDOWN_MS) {
  _tokenState.set(token, { badUntil: Date.now() + cooldownMs });
}

// A failed GitHub response that is about rate limiting (primary or secondary)
// states exactly how long the token is unusable. Rotating straight to the next
// token keeps reads/writes alive instead of parking the token for 5 minutes.
function rateLimitCooldownMs(r) {
  const remaining = r.headers.get("x-ratelimit-remaining");
  const reset = Number(r.headers.get("x-ratelimit-reset"));
  const retryAfter = Number(r.headers.get("retry-after"));
  if (r.status !== 429 && !(r.status === 403 && (remaining === "0" || retryAfter > 0))) return 0;
  let ms = 0;
  if (retryAfter > 0) ms = retryAfter * 1000;
  else if (remaining === "0" && Number.isFinite(reset) && reset > 0) ms = reset * 1000 - Date.now();
  if (!(ms > 0)) return 0;
  return Math.min(ms + 3000, 60 * 60 * 1000);
}

export function tokenPoolSummary() {
  const now = Date.now();
  const all = configuredTokens();
  return {
    configured: all.length,
    cooling: all.filter((t) => (_tokenState.get(t)?.badUntil || 0) > now).length,
  };
}

function markGood(token) {
  _tokenState.delete(token);
}

/** Tokens available right now, non-cooling first, insertion order preserved. */
function orderedTokens() {
  const all = configuredTokens();
  return [...all.filter((t) => !isCooling(t)), ...all.filter(isCooling)];
}

export function ghHeaders(token) {
  const t = (token !== undefined ? String(token) : orderedTokens()[0] || "").trim();
  return {
    Authorization: `Bearer ${t}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "al-mtrqa3",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

const AUTH_FAIL_STATUSES = new Set([401, 403]);

// ETag cache: GitHub answers 304 Not Modified without charging the rate limit,
// so warm instances revalidate cheaply instead of re-downloading whole files.
const _etagCache = new Map(); // repo|branch|path -> { etag, content, sha }

export async function ghGetFile(path, { repo = REPO, branch = BRANCH } = {}) {
  const tokens = orderedTokens();
  if (tokens.length === 0) throw new Error("github get: no GITHUB_TOKEN configured");
  const cacheKey = `${repo}|${branch}|${path}`;
  const cached = _etagCache.get(cacheKey);
  let lastStatus = 0;
  for (const token of tokens) {
    const headers = ghHeaders(token);
    if (cached && cached.etag) headers["If-None-Match"] = cached.etag;
    const r = await fetch(`${GH}/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`, {
      headers,
      cache: "no-store",
    });
    if (r.status === 304 && cached) {
      markGood(token);
      return { content: cached.content, sha: cached.sha };
    }
    if (r.status === 404) { markGood(token); _etagCache.delete(cacheKey); return null; }
    if (r.ok) {
      markGood(token);
      const j = await r.json();
      const content = Buffer.from(j.content || "", "base64").toString("utf8");
      const etag = r.headers.get("etag");
      if (etag && j.sha) _etagCache.set(cacheKey, { etag, content, sha: j.sha });
      return { content, sha: j.sha };
    }
    lastStatus = r.status;
    const wait = rateLimitCooldownMs(r);
    if (wait > 0 || r.status === 429) {
      markBad(token, wait || undefined);
      continue;
    }
    if (!AUTH_FAIL_STATUSES.has(r.status)) {
      throw new Error(`github get ${path}: HTTP ${r.status}`);
    }
    markBad(token);
  }
  throw new Error(`github get ${path}: HTTP ${lastStatus} (all tokens rejected)`);
}

export async function ghPutFile(path, text, message) {
  const all = orderedTokens();
  if (all.length === 0) throw new Error("github put: no GITHUB_TOKEN configured");
  // Prefer tokens that are not cooling down; when every token is cooling, try
  // them anyway instead of failing the write outright.
  const fresh = all.filter((t) => !isCooling(t));
  const tokens = fresh.length ? fresh : all;
  let lastErr = null;
  for (const token of tokens) {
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
        headers: ghHeaders(token),
        body: JSON.stringify(body),
        cache: "no-store",
      });
      if (r.ok) {
        markGood(token);
        _etagCache.delete(path);
        return (await r.json()).content?.sha || "";
      }
      const detail = (await r.text()).slice(0, 200);
      lastErr = new Error(`github put ${path}: HTTP ${r.status} ${detail}`);
      const wait = rateLimitCooldownMs(r);
      if (wait > 0 || r.status === 429) {
        markBad(token, wait || undefined);
        break; // try next token
      }
      if (AUTH_FAIL_STATUSES.has(r.status)) {
        markBad(token);
        break; // try next token
      }
      if (r.status !== 409 && r.status !== 422) break;
      await new Promise((res) => setTimeout(res, 350 * (i + 1)));
    }
  }
  throw lastErr || new Error(`github put ${path}: all tokens rejected`);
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

// Every authenticated request resolves the caller against users.json; a short
// per-instance cache keeps that off GitHub's 5,000 req/h limit without making
// admin edits feel stale.
let _usersCache = { at: 0, data: null };
const USERS_CACHE_MS = 30 * 1000;

export async function loadUsers() {
  const now = Date.now();
  if (_usersCache.data && now - _usersCache.at < USERS_CACHE_MS) return _usersCache.data;
  const f = await ghGetFile(USERS_PATH);
  if (!f) {
    const empty = { updated: null, users: [] };
    _usersCache = { at: Date.now(), data: empty };
    return empty;
  }
  try {
    const d = JSON.parse(f.content);
    if (!Array.isArray(d.users)) d.users = [];
    normalize(d);
    _usersCache = { at: Date.now(), data: d };
    return d;
  } catch {
    return { updated: null, users: [] };
  }
}

export async function saveUsers(data) {
  data.updated = new Date().toISOString();
  await ghPutFile(USERS_PATH, JSON.stringify(data, null, 2) + "\n", "users: update [skip ci]");
  _usersCache = { at: Date.now(), data };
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
