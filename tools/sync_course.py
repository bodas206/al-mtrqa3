#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Al-Mtrqa3 course puller (runs on GitHub Actions, triggered by the "شد" button).

Flow for one course:
  1. fetch fresh course detail from FCES (open path first; student account fallback)
  2. compare with data/content.json -> only NEW files (ids not seen before)
  3. download each new file, upload it to the Al-Mtrqa3 Drive folder (resumable),
     make it viewable by link, record it in data/content.json
  4. write per-course status in data/sync/{course}.json

Env:
  GH_TOKEN (repo contents: write)  -> GitHub REST API
  DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN
  FCES_EMAIL, FCES_PASSWORD (optional fallback when the open path closes)
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import tempfile
import time
from datetime import datetime, timezone

import requests

OWNER, REPO = (lambda r: (r.split("/", 1) if "/" in r else ("bodas206", r)))(
    (os.environ.get("DATA_REPO") or "bodas206/al-mtrqa3-data").strip())
BRANCH = (os.environ.get("DATA_BRANCH") or "main").strip()
GH_API = "https://api.github.com"
FCES_API = "https://fces.softk.online/api/development"
DRIVE_API = "https://www.googleapis.com/drive/v3/files"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

MIME_VIDEO = "video/mp4"
MIME_PDF = "application/pdf"
MIME_IMG_EXT = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".jfif": "image/jpeg",
                ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}
MIME_OTHER_EXT = {
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".zip": "application/zip", ".rar": "application/vnd.rar", ".txt": "text/plain",
    ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg",
}
KNOWN_EXT = set(MIME_IMG_EXT) | set(MIME_OTHER_EXT) | {".mp4", ".pdf"}

TOKEN = (os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or "").strip()
GH_H = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json",
        "User-Agent": "al-mtrqa3-sync", "Content-Type": "application/json"}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(msg: str) -> None:
    print(msg, flush=True)


# ------------------------------------------------------------------ github ---
def gh_get(path: str):
    r = requests.get(f"{GH_API}/repos/{OWNER}/{REPO}/contents/{path}",
                     params={"ref": BRANCH}, headers=GH_H, timeout=60)
    if r.status_code == 404:
        return None, None
    r.raise_for_status()
    j = r.json()
    return base64.b64decode(j["content"]).decode("utf-8"), j["sha"]


def gh_put(path: str, text: str, message: str, attempts: int = 5) -> None:
    url = f"{GH_API}/repos/{OWNER}/{REPO}/contents/{path}"
    last = ""
    for i in range(attempts):
        cur = requests.get(url, params={"ref": BRANCH}, headers=GH_H, timeout=60)
        body = {"message": message, "branch": BRANCH,
                "content": base64.b64encode(text.encode("utf-8")).decode("ascii")}
        if cur.status_code == 200:
            body["sha"] = cur.json()["sha"]
        p = requests.put(url, headers=GH_H, json=body, timeout=60)
        if p.status_code in (200, 201):
            return
        last = f"HTTP {p.status_code}: {p.text[:200]}"
        time.sleep(1.0 + i * 1.5)
    raise RuntimeError(f"gh_put {path} failed: {last}")


def save_status(cid: str, patch: dict) -> None:
    path = f"data/sync/{cid}.json"
    cur_text, _ = gh_get(path)
    cur = {}
    if cur_text:
        try:
            cur = json.loads(cur_text)
        except Exception:
            cur = {}
    cur.update(patch)
    cur["course"] = cid
    cur["updated_at"] = now_iso()
    gh_put(path, json.dumps(cur, ensure_ascii=False, indent=2) + "\n",
           f"sync({cid}): {cur.get('state', 'update')} [skip ci]")


def save_course(cid: str, course: dict, message: str) -> None:
    """Merge this course into the latest content.json (retry on SHA conflicts)."""
    path = "data/content.json"
    for i in range(6):
        text, sha = gh_get(path)
        full = json.loads(text) if text else {"courses": {}}
        full.setdefault("courses", {})
        full["courses"][cid] = course
        full["updated"] = now_iso()
        body = {"message": message, "branch": BRANCH,
                "content": base64.b64encode(
                    (json.dumps(full, ensure_ascii=False, indent=2) + "\n").encode("utf-8")).decode("ascii")}
        if sha:
            body["sha"] = sha
        p = requests.put(f"{GH_API}/repos/{OWNER}/{REPO}/contents/{path}", headers=GH_H, json=body, timeout=60)
        if p.status_code in (200, 201):
            return
        time.sleep(1.2 + i * 1.5)
    raise RuntimeError("content.json save failed after retries")


# ------------------------------------------------------------------- drive ---
def drive_access_token() -> str:
    r = requests.post("https://oauth2.googleapis.com/token", data={
        "client_id": os.environ["DRIVE_CLIENT_ID"],
        "client_secret": os.environ["DRIVE_CLIENT_SECRET"],
        "refresh_token": os.environ["DRIVE_REFRESH_TOKEN"],
        "grant_type": "refresh_token",
    }, timeout=60)
    if r.status_code != 200:
        raise RuntimeError(f"drive token refresh failed HTTP {r.status_code}: {r.text[:200]}")
    return r.json()["access_token"]


def drive_h(access: str) -> dict:
    return {"Authorization": "Bearer " + access}


def ensure_folder(access: str, name: str, parent: str) -> str:
    qname = name.replace("\\", "\\\\").replace("'", "\\'")
    q = (f"name = '{qname}' and mimeType = 'application/vnd.google-apps.folder' "
         f"and trashed = false and '{parent}' in parents")
    r = requests.get(DRIVE_API, params={"q": q, "fields": "files(id,name)", "supportsAllDrives": "true",
                                        "includeItemsFromAllDrives": "true"},
                     headers=drive_h(access), timeout=60)
    if r.status_code == 200:
        files = r.json().get("files") or []
        if files:
            return files[0]["id"]
    r = requests.post(DRIVE_API, params={"supportsAllDrives": "true", "fields": "id"},
                      headers={**drive_h(access), "Content-Type": "application/json"},
                      json={"name": name, "mimeType": "application/vnd.google-apps.folder", "parents": [parent]},
                      timeout=60)
    r.raise_for_status()
    return r.json()["id"]


def set_public(access: str, file_id: str) -> None:
    last = ""
    for i in range(4):
        r = requests.post(f"{DRIVE_API}/{file_id}/permissions",
                          params={"supportsAllDrives": "true", "fields": "id"},
                          headers={**drive_h(access), "Content-Type": "application/json"},
                          json={"role": "reader", "type": "anyone"}, timeout=60)
        if r.status_code in (200, 201):
            return
        last = f"HTTP {r.status_code}: {r.text[:200]}"
        time.sleep(1 + i)
    raise RuntimeError(f"set_public failed: {last}")


def verify_public(file_id: str) -> None:
    """Confirm the uploaded file is really served (streamable), not an HTML error page."""
    url = f"https://drive.usercontent.google.com/download?id={file_id}&export=download&confirm=t"
    last = ""
    for i in range(4):
        try:
            r = requests.get(url, headers={"User-Agent": UA, "Range": "bytes=0-1023"},
                             timeout=60, stream=True)
            code = r.status_code
            ct = (r.headers.get("content-type") or "").lower()
            r.close()
            if code in (200, 206) and "text/html" not in ct and "text/plain" not in ct:
                return
            last = f"HTTP {code} {ct[:40]}"
        except Exception as exc:
            last = f"{type(exc).__name__}: {str(exc)[:80]}"
        time.sleep(1.5 * (i + 1))
    raise RuntimeError(f"file not served: {last}")


def delete_drive_file(access: str, file_id: str) -> None:
    try:
        requests.delete(f"{DRIVE_API}/{file_id}", params={"supportsAllDrives": "true"},
                        headers=drive_h(access), timeout=60)
    except Exception:
        pass


def upload_resumable(access: str, folder_id: str, name: str, path: str,
                     size: int, mime: str, props: dict) -> str:
    r = requests.post("https://www.googleapis.com/upload/drive/v3/files",
                      params={"uploadType": "resumable", "supportsAllDrives": "true",
                              "fields": "id,name,size"},
                      headers={**drive_h(access), "Content-Type": "application/json; charset=UTF-8"},
                      json={"name": name, "parents": [folder_id], "mimeType": mime, "appProperties": props},
                      timeout=60)
    if r.status_code not in (200, 201):
        raise RuntimeError(f"resumable init HTTP {r.status_code}: {r.text[:200]}")
    loc = r.headers.get("Location")
    if not loc:
        raise RuntimeError("no resumable Location header")
    with open(path, "rb") as fh:
        rr = requests.put(loc, headers={"Content-Type": mime, "Content-Length": str(size)},
                          data=fh, timeout=3600)
    if rr.status_code not in (200, 201):
        raise RuntimeError(f"upload failed HTTP {rr.status_code}: {rr.text[:200]}")
    return rr.json()["id"]


# -------------------------------------------------------------------- fces ---
def parse_detail(r) -> dict | None:
    if r.status_code != 200:
        return None
    try:
        j = r.json()
    except Exception:
        return None
    d = j.get("data") if isinstance(j, dict) else None
    if not isinstance(d, dict):
        return None
    if "files_chapters" not in d and "files_without_chapter" not in d:
        return None
    return d


def fetch_detail(cid: str) -> tuple[dict, str]:
    s = requests.Session()
    s.headers.update({"User-Agent": UA, "Accept": "application/json, text/plain, */*",
                      "Origin": "https://fces.softk.online", "Referer": "https://fces.softk.online/"})
    last = ""
    # 1) open path (no account) — this is the current bug route
    try:
        r = s.get(f"{FCES_API}/courses/{cid}", timeout=90)
        d = parse_detail(r)
        if d:
            return d, "open"
        last = f"open HTTP {r.status_code}"
    except Exception as exc:
        last = f"open error {type(exc).__name__}"
    # 2) fallback: real FCES student account
    email = (os.environ.get("FCES_EMAIL") or "").strip()
    password = (os.environ.get("FCES_PASSWORD") or "").strip()
    if not email or not password:
        raise RuntimeError(f"course detail failed ({last}) and no FCES account secret is set")
    lr = s.post(f"{FCES_API}/login", json={"username": email, "password": password}, timeout=60)
    if lr.status_code != 200:
        raise RuntimeError(f"FCES login failed HTTP {lr.status_code}: {lr.text[:160]}")
    lj = lr.json()
    tok = None
    if isinstance(lj.get("data"), dict):
        tok = lj["data"].get("token")
    tok = tok or lj.get("token")
    if not tok:
        raise RuntimeError("FCES login returned no token")
    r = s.get(f"{FCES_API}/courses/{cid}", headers={"Authorization": f"Bearer {tok}"}, timeout=90)
    d = parse_detail(r)
    if not d:
        raise RuntimeError(f"course detail failed with account: HTTP {r.status_code} {r.text[:160]}")
    return d, "account"


def is_r2(u: str) -> bool:
    return bool(u) and "r2.cloudflarestorage.com" in u


def safe_name(s: str) -> str:
    s = re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(s or "")).strip() or "file"
    return s[:120]


def classify(f: dict, url: str) -> tuple[str, str, str]:
    low = url.split("?")[0].lower()
    ft = str(f.get("file_type") or "").lower()
    ext = os.path.splitext(low)[1]
    if ext not in KNOWN_EXT:
        ext = ""
    if is_r2(url) or ft == "video" or f.get("is_video") is True or ext == ".mp4":
        return ("video", MIME_VIDEO, ".mp4")
    if ft == "pdf" or ext == ".pdf":
        return ("pdf", MIME_PDF, ".pdf")
    if ft == "image" or ext in MIME_IMG_EXT:
        return ("image", MIME_IMG_EXT.get(ext, "image/jpeg"), ext or ".jpg")
    if ft == "sound" or ext in (".mp3", ".m4a", ".wav", ".ogg"):
        return ("audio", MIME_OTHER_EXT.get(ext, "audio/mpeg"), ext or ".mp3")
    if ft in ("word", "document", "doc") and not ext:
        return ("file", MIME_OTHER_EXT[".docx"], ".docx")
    if ft in ("excel", "sheet") and not ext:
        return ("file", MIME_OTHER_EXT[".xlsx"], ".xlsx")
    return ("file", MIME_OTHER_EXT.get(ext, "application/octet-stream"), ext or ".bin")


def download(url: str, dest: str) -> int:
    headers = {"User-Agent": UA, "Accept": "*/*"}
    if "fces.softk.online" in url:
        headers["Referer"] = "https://fces.softk.online/"
    with requests.get(url, headers=headers, stream=True, timeout=(30, 300)) as r:
        r.raise_for_status()
        size = 0
        with open(dest, "wb") as out:
            for chunk in r.iter_content(1024 * 1024):
                if chunk:
                    out.write(chunk)
                    size += len(chunk)
    return size


# -------------------------------------------------------------------- main ---
def sync(cid: str) -> None:
    started = now_iso()
    save_status(cid, {"state": "running", "started_at": started, "finished_at": None,
                      "error": None, "added": [], "failed": []})
    log(f"course {cid}: fetching detail...")
    detail, route = fetch_detail(cid)
    log(f"course {cid}: detail ok via {route}")

    text, _ = gh_get("data/content.json")
    if not text:
        raise RuntimeError("data/content.json missing")
    full = json.loads(text)
    c = (full.get("courses") or {}).get(cid)
    if not c:
        raise RuntimeError(f"course {cid} not present in content.json")
    c.setdefault("chapters", {})
    c.setdefault("files", {})
    c["updated"] = now_iso()

    access = drive_access_token()
    root_id = full.get("root_folder_id")
    course_folder = c.get("folder_id")
    if not course_folder:
        course_folder = ensure_folder(access, f"{c.get('ar') or cid} - {'أونلاين' if c.get('mode') == 'online' else 'أوفلاين'}", root_id)
        c["folder_id"] = course_folder

    chapters = detail.get("files_chapters") or []
    loose = detail.get("files_without_chapter") or []

    def ensure_chapter(key: str, title: str, order: int, folder_name: str) -> str:
        cur = c["chapters"].get(key)
        if cur and cur.get("folder_id"):
            cur["title"] = title
            cur["order"] = order
            return cur["folder_id"]
        fid = ensure_folder(access, folder_name, course_folder)
        c["chapters"][key] = {"title": title, "order": order, "folder_id": fid}
        return fid

    # 1) make sure every chapter has its Drive folder
    for ci, ch in enumerate(chapters):
        ch_title = str(ch.get("title") or ch.get("name") or f"chapter {ci + 1}").strip()
        ensure_chapter(f"ch{ci:02d}", ch_title, ci, f"{ci + 1:02d} - {safe_name(ch_title)}"[:150])
    if loose:
        ensure_chapter("loose", "ملفات بدون قسم", len(chapters), "99 - ملفات بدون قسم")

    # 2) ordered flat list of files as FCES shows them
    entries = []
    for ci, ch in enumerate(chapters):
        key = f"ch{ci:02d}"
        for fi, f in enumerate(ch.get("files") or []):
            if isinstance(f, dict):
                entries.append({"chapter": key, "chapter_title": c["chapters"][key]["title"],
                                "folder_id": c["chapters"][key]["folder_id"],
                                "file_index": fi, "order": len(entries), "file": f})
    for fi, f in enumerate(loose):
        if isinstance(f, dict):
            entries.append({"chapter": "loose", "chapter_title": c["chapters"]["loose"]["title"],
                            "folder_id": c["chapters"]["loose"]["folder_id"],
                            "file_index": fi, "order": len(entries), "file": f})

    log(f"course {cid}: {len(entries)} file(s), {len(chapters)} chapter(s); "
        f"known {len(c['files'])}")
    added, failed = [], []
    for i, ent in enumerate(entries, 1):
        f = ent["file"]
        fid = str(f.get("id") or f.get("file") or i)
        url = str(f.get("file") or "")
        kind, mime, ext = classify(f, url)
        rec = c["files"].get(fid)
        if rec and rec.get("drive_id"):
            # already pulled — only keep ordering/chapter metadata fresh
            rec["chapter"] = ent["chapter"]
            rec["chapter_title"] = ent["chapter_title"]
            rec["order"] = ent["order"]
            rec["folder_id"] = ent["folder_id"]
            continue
        if not url:
            failed.append({"id": fid, "title": str(f.get("title") or ""), "error": "no url"})
            log(f"  [{i}/{len(entries)}] {fid}: no url, skip")
            continue
        title = str(f.get("title") or f.get("name") or fid)
        base = safe_name(title)
        if base.lower().endswith(ext):
            base = base[:-len(ext)].strip() or fid
        fname = f"{fid}-{base}{ext}"[:170]
        tmp = os.path.join(tempfile.gettempdir(), f"mtrqa3_{cid}_{fid}{ext}")
        log(f"  [{i}/{len(entries)}] {fid}: {kind} {base[:60]}{ext} -> downloading...")
        t0 = time.time()
        did = None
        try:
            size = download(url, tmp)
            if size <= 0:
                raise RuntimeError("empty file")
            log(f"    downloaded {size / 1048576:.1f} MB in {int(time.time() - t0)}s; uploading...")
            did = upload_resumable(access, ent["folder_id"], fname, tmp, size, mime,
                                   {"fces_file_id": fid, "course_id": cid, "chapter": ent["chapter"]})
            set_public(access, did)
            verify_public(did)
        except Exception as exc:
            msg = f"{type(exc).__name__}: {str(exc)[:160]}"
            failed.append({"id": fid, "title": title, "error": msg})
            log(f"    FAILED: {msg}")
            if did:
                delete_drive_file(access, did)
            try:
                os.remove(tmp)
            except OSError:
                pass
            continue
        try:
            os.remove(tmp)
        except OSError:
            pass
        c["files"][fid] = {
            "drive_id": did, "name": fname, "size": size, "title": title, "kind": kind,
            "mime": mime, "chapter": ent["chapter"], "chapter_title": ent["chapter_title"],
            "order": ent["order"], "folder_id": ent["folder_id"], "added_at": now_iso(),
        }
        added.append({"id": fid, "title": title, "kind": kind, "size": size, "drive_id": did})
        save_course(cid, c, f"content({cid}): + {fid} {safe_name(title)[:40]} [skip ci]")
        save_status(cid, {"added": added, "failed": failed, "total_files": len(entries)})
        log(f"  [{i}/{len(entries)}] {fid}: done ({len(added)} new this run)")

    # persist chapter/order metadata refresh even when nothing new
    save_course(cid, c, f"content({cid}): refresh metadata [skip ci]")
    if failed and not added:
        save_status(cid, {"state": "error", "finished_at": now_iso(),
                          "added": added, "failed": failed, "total_files": len(entries),
                          "error": f"تعذّر جلب {len(failed)} ملف"})
        return
    save_status(cid, {"state": "done", "finished_at": now_iso(),
                      "added": added, "failed": failed, "total_files": len(entries),
                      "error": None})
    log(f"course {cid}: DONE — {len(added)} new, {len(failed)} failed")


def main() -> int:
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print("usage: sync_course.py <course_id>", file=sys.stderr)
        return 2
    cid = sys.argv[1].strip()
    if not re.fullmatch(r"\d{3,6}", cid):
        print("bad course id", file=sys.stderr)
        return 2
    try:
        sync(cid)
        return 0
    except Exception as exc:
        msg = f"{type(exc).__name__}: {str(exc)[:300]}"
        log("ERROR: " + msg)
        try:
            save_status(cid, {"state": "error", "finished_at": now_iso(), "error": msg})
        except Exception as exc2:
            log("status save failed: " + str(exc2)[:200])
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
