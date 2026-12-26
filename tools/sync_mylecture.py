#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Al-Mtrqa3 — My Lecture Online puller (runs on GitHub Actions, triggered by the
"شد" button under a teacher card in the admin console).

For one My Lecture Online course (442, 443, 444, 490, 475, 476, 477):
  1. read data/mlo.json (code repo) -> lessons with upstream `video` / `pdf`
  2. compare with the already-backed-up lessons (lesson already has a drive_id)
  3. download each NEW video/PDF on the runner (never on the student's machine),
     upload it to the Al-Mtrqa3 Drive folder (resumable), make it public,
     verify it is served, then record `drive_id` back into data/mlo.json
  4. write per-course status in data/sync/{course}.json (same shape as FCES)

Drive layout (under root_folder_id of data/content.json):
  My Lecture Online / <course id> - <title> / <NN> - <section title> / files

Env:
  GH_TOKEN (contents: write) -> GitHub REST API (data repo + code repo)
  DRIVE_CLIENT_ID, DRIVE_CLIENT_SECRET, DRIVE_REFRESH_TOKEN
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import tempfile
import time
import unicodedata
from datetime import datetime, timezone

import requests

DATA_REPO = (os.environ.get("DATA_REPO") or "bodas206/al-mtrqa3-data").strip()
CODE_REPO = (os.environ.get("CODE_REPO") or "bodas206/al-mtrqa3").strip()
OWNER, REPO = (lambda r: (r.split("/", 1) if "/" in r else ("bodas206", r)))(DATA_REPO)
C_OWNER, C_REPO = (lambda r: (r.split("/", 1) if "/" in r else ("bodas206", r)))(CODE_REPO)
BRANCH = (os.environ.get("DATA_BRANCH") or "main").strip()
C_BRANCH = (os.environ.get("CODE_BRANCH") or "main").strip()
GH_API = "https://api.github.com"
DRIVE_API = "https://www.googleapis.com/drive/v3/files"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

MLO_PATH = "data/mlo.json"
MLO_DRIVE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{10,}$")
VIDEO_RE = re.compile(r"^https://lms915c22\.b-cdn\.net/.+\.mp4$")
PDF_RE = re.compile(r"^https://www\.mylectureonline\.com/uploads/lesson_files/")

MIME_VIDEO = "video/mp4"
MIME_PDF = "application/pdf"

TOKEN = (os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN") or "").strip()
GH_H = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json",
        "User-Agent": "al-mtrqa3-sync", "Content-Type": "application/json"}


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(msg: str) -> None:
    print(msg, flush=True)


# ------------------------------------------------------------------ github ---
def gh_get(path: str, repo: str = None, branch: str = None):
    r = requests.get(f"{GH_API}/repos/{repo or DATA_REPO}/contents/{path}",
                     params={"ref": branch or BRANCH}, headers=GH_H, timeout=60)
    if r.status_code == 404:
        return None, None
    r.raise_for_status()
    j = r.json()
    return base64.b64decode(j["content"]).decode("utf-8"), j["sha"]


def save_status(cid: str, patch: dict) -> None:
    path = f"data/sync/{cid}.json"
    url = f"{GH_API}/repos/{DATA_REPO}/contents/{path}"
    for i in range(5):
        cur_text, sha = gh_get(path)
        cur = {}
        if cur_text:
            try:
                cur = json.loads(cur_text)
            except Exception:
                cur = {}
        cur.update(patch)
        cur["course"] = cid
        cur["platform"] = "mlo"
        cur["updated_at"] = now_iso()
        body = {"message": f"sync({cid}): {cur.get('state', 'update')} [skip ci] [skip deploy]",
                "branch": BRANCH,
                "content": base64.b64encode(
                    (json.dumps(cur, ensure_ascii=False, indent=2) + "\n").encode("utf-8")).decode("ascii")}
        if sha:
            body["sha"] = sha
        p = requests.put(url, headers=GH_H, json=body, timeout=60)
        if p.status_code in (200, 201):
            return
        time.sleep(1.0 + i * 1.5)
    raise RuntimeError("status save failed after retries")


def save_mlo(mlo: dict, message: str) -> None:
    """Write data/mlo.json back to the code repo (retry on SHA conflicts)."""
    path = MLO_PATH
    url = f"{GH_API}/repos/{CODE_REPO}/contents/{path}"
    text = json.dumps(mlo, ensure_ascii=False, indent=2) + "\n"
    for i in range(6):
        cur = requests.get(url, params={"ref": C_BRANCH}, headers=GH_H, timeout=60)
        body = {"message": message, "branch": C_BRANCH,
                "content": base64.b64encode(text.encode("utf-8")).decode("ascii")}
        if cur.status_code == 200:
            body["sha"] = cur.json()["sha"]
        p = requests.put(url, headers=GH_H, json=body, timeout=60)
        if p.status_code in (200, 201):
            return
        time.sleep(1.2 + i * 1.5)
    raise RuntimeError("mlo.json save failed after retries")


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


# ----------------------------------------------------------------- download ---
def safe_name(s: str) -> str:
    s = re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(s or "")).strip() or "file"
    return s[:120]


def download(url: str, dest: str) -> int:
    headers = {"User-Agent": UA, "Accept": "*/*"}
    if "mylectureonline.com" in url:
        headers["Referer"] = "https://www.mylectureonline.com/"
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
    log(f"mlo course {cid}: reading data/mlo.json ...")
    text, _ = gh_get(MLO_PATH, repo=CODE_REPO, branch=C_BRANCH)
    if not text:
        raise RuntimeError("data/mlo.json missing in code repo")
    mlo = json.loads(text)
    c = (mlo.get("courses") or {}).get(cid)
    if not c:
        raise RuntimeError(f"course {cid} not present in mlo.json")

    # content.json gives the shared Drive root folder id
    ctext, _ = gh_get("data/content.json")
    if not ctext:
        raise RuntimeError("data/content.json missing")
    full = json.loads(ctext)
    root_id = full.get("root_folder_id")
    if not root_id:
        raise RuntimeError("root_folder_id missing in data/content.json")

    access = drive_access_token()
    mlo_root = ensure_folder(access, "My Lecture Online", root_id)
    c_folder = ensure_folder(access, f"{cid} - {safe_name(c.get('title') or cid)}", mlo_root)

    sections = c.get("sections") or []
    entries = []
    for si, sec in enumerate(sections):
        sec_title = str(sec.get("title") or f"section {si + 1}").strip()
        s_folder = None
        for li, l in enumerate(sec.get("lessons") or []):
            if not l.get("id"):
                continue
            entries.append({"si": si, "sec": sec, "sec_title": sec_title, "li": li, "lesson": l,
                            "folder_holder": [None], "s_folder": None})

    log(f"mlo course {cid}: {len(entries)} lesson(s), {len(sections)} section(s)")
    added, failed = [], []
    total_new = 0
    for i, ent in enumerate(entries, 1):
        l = ent["lesson"]
        lid = str(l["id"])
        title = str(l.get("title") or lid)
        if l.get("unavailable"):
            continue
        existing = str(l.get("drive_id") or "")
        if MLO_DRIVE_ID_RE.match(existing):
            continue
        is_pdf = l.get("type") == "pdf"
        url = str(l.get("pdf") if is_pdf else l.get("video") or "")
        if is_pdf and url and not PDF_RE.match(url):
            failed.append({"id": lid, "title": title, "error": "bad pdf url"})
            continue
        if not is_pdf and url and not VIDEO_RE.match(url):
            failed.append({"id": lid, "title": title, "error": "bad video url"})
            continue
        if not url:
            failed.append({"id": lid, "title": title, "error": "no url"})
            continue

        # Drive folder for the section (created lazily, only when it has something to pull)
        s_folder = ent["sec"].get("_folder_id") if isinstance(ent["sec"], dict) else None
        if not s_folder:
            s_folder = ensure_folder(access, f"{ent['si'] + 1:02d} - {safe_name(ent['sec_title'])}"[:150], c_folder)
            try:
                ent["sec"]["_folder_id"] = s_folder
            except Exception:
                pass
        ext = ".pdf" if is_pdf else ".mp4"
        mime = MIME_PDF if is_pdf else MIME_VIDEO
        kind = "pdf" if is_pdf else "video"
        base = safe_name(title)
        if base.lower().endswith(ext):
            base = base[:-len(ext)].strip() or lid
        fname = f"{lid}-{base}{ext}"[:170]
        tmp = os.path.join(tempfile.gettempdir(), f"mlo_{cid}_{lid}{ext}")
        log(f"  [{i}/{len(entries)}] {lid}: {kind} {base[:60]}{ext} -> downloading...")
        t0 = time.time()
        did = None
        try:
            size = download(url, tmp)
            if size <= 0:
                raise RuntimeError("empty file")
            log(f"    downloaded {size / 1048576:.1f} MB in {int(time.time() - t0)}s; uploading...")
            did = upload_resumable(access, s_folder, fname, tmp, size, mime,
                                   {"mlo_lesson_id": lid, "course_id": cid, "section_id": str(ent['sec'].get('id') or '')})
            set_public(access, did)
            verify_public(did)
        except Exception as exc:
            msg = f"{type(exc).__name__}: {str(exc)[:160]}"
            failed.append({"id": lid, "title": title, "error": msg})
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

        l["drive_id"] = did
        l["drive_folder_id"] = s_folder
        l["drive_name"] = fname
        l["size"] = size
        l["added_at"] = now_iso()
        added.append({"id": lid, "title": title, "kind": kind, "size": size, "drive_id": did})
        total_new += 1
        # Commit the catalog every 5 new lessons and at the end (each push is a
        # Vercel build); status in the data repo updates every lesson (no deploy).
        if total_new % 5 == 0:
            for sec in sections:
                if isinstance(sec, dict):
                    sec.pop("_folder_id", None)
            save_mlo(mlo, f"mlo({cid}): checkpoint (+{total_new}) [skip ci] [skip deploy]")
            for si2, sec in enumerate(sections):
                if isinstance(sec, dict) and sec.get("_folder_id") is None:
                    sec["_folder_id"] = ensure_folder(
                        access, f"{si2 + 1:02d} - {safe_name(str(sec.get('title') or ''))}"[:150], c_folder)
        save_status(cid, {"added": added, "failed": failed, "total_lessons": len(entries)})
        log(f"  [{i}/{len(entries)}] {lid}: done ({len(added)} new this run)")

    # strip transient folder hints before the final write
    for sec in sections:
        if isinstance(sec, dict):
            sec.pop("_folder_id", None)
    save_mlo(mlo, f"mlo({cid}): refresh metadata [skip ci] [skip deploy]")

    if failed and not added:
        save_status(cid, {"state": "error", "finished_at": now_iso(),
                          "added": added, "failed": failed, "total_lessons": len(entries),
                          "error": f"تعذّر جلب {len(failed)} ملف"})
        return
    save_status(cid, {"state": "done", "finished_at": now_iso(),
                      "added": added, "failed": failed, "total_lessons": len(entries),
                      "error": None})
    log(f"mlo course {cid}: DONE — {len(added)} new, {len(failed)} failed")


def main() -> int:
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print("usage: sync_mylecture.py <course_id>", file=sys.stderr)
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
