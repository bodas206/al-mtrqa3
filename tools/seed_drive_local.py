# -*- coding: utf-8 -*-
"""Seed Al-Mtrqa3 Drive root + data/content.json from existing online backup map."""
import base64, json, os, re, sys, time
from datetime import datetime, timezone
import requests

sys.stdout.reconfigure(encoding="utf-8")
HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = r"C:\Users\boda\Desktop\Al-Mtrqa3"
LIVE = os.path.join(HERE, "drive_backup_live.json")
SUBJ = os.path.join(PROJ, "data", "subjects.json")
OUT = os.path.join(PROJ, "data", "content.json")
RCLONE = r"C:\Users\boda\AppData\Local\Temp\opencode\rclone"

# --- credentials (read locally, never print) ---
src = open(os.path.join(RCLONE, "oauth_own.py"), encoding="utf-8").read()
CID = re.search(r'^CID\s*=\s*"([^"]+)"', src, re.M).group(1)
CSEC = re.search(r'^CSEC\s*=\s*"([^"]+)"', src, re.M).group(1)
tok = json.load(open(os.path.join(RCLONE, "token_own.json"), encoding="utf-8"))
RT = tok["refresh_token"]

r = requests.post("https://oauth2.googleapis.com/token", data={
    "client_id": CID, "client_secret": CSEC,
    "refresh_token": RT, "grant_type": "refresh_token"}, timeout=60)
r.raise_for_status()
ACC = r.json()["access_token"]
H = {"Authorization": "Bearer " + ACC}
DRIVE = "https://www.googleapis.com/drive/v3/files"


def safe_name(s):
    s = re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(s or "")).strip() or "file"
    return s[:120]


def create_folder(name, parent):
    r = requests.post(DRIVE, params={"fields": "id"}, headers={**H, "Content-Type": "application/json"},
                      json={"name": name, "mimeType": "application/vnd.google-apps.folder", "parents": [parent]}, timeout=60)
    r.raise_for_status()
    return r.json()["id"]


def move_and_rename(fid, name, new_parent, old_parent):
    meta = {"name": name}
    r = requests.patch(f"{DRIVE}/{fid}", params={
        "addParents": new_parent, "removeParents": old_parent,
        "fields": "id,name,parents"}, headers={**H, "Content-Type": "application/json"}, json=meta, timeout=60)
    if r.status_code not in (200, 201):
        raise RuntimeError(f"move {fid} failed {r.status_code}: {r.text[:200]}")
    return r.json()


def ensure_public(fid):
    r = requests.get(f"{DRIVE}/{fid}", params={"fields": "permissions(type,role)"}, headers=H, timeout=60)
    r.raise_for_status()
    perms = r.json().get("permissions") or []
    if any(p.get("type") == "anyone" and p.get("role") in ("reader", "writer", "owner") for p in perms):
        return False
    r = requests.post(f"{DRIVE}/{fid}/permissions", params={"fields": "id"},
                      headers={**H, "Content-Type": "application/json"},
                      json={"role": "reader", "type": "anyone"}, timeout=60)
    r.raise_for_status()
    return True


live = json.load(open(LIVE, encoding="utf-8"))
subjects = json.load(open(SUBJ, encoding="utf-8"))["subjects"]
MIME = {"video": "video/mp4", "pdf": "application/pdf", "image": "image/jpeg",
        "audio": "audio/mp4", "file": "application/octet-stream"}

# 1) new root folder under My Drive
root_id = create_folder("Al-Mtrqa3", "root") if False else None
r = requests.post(DRIVE, params={"fields": "id"}, headers={**H, "Content-Type": "application/json"},
                  json={"name": "Al-Mtrqa3", "mimeType": "application/vnd.google-apps.folder"}, timeout=60)
r.raise_for_status()
root_id = r.json()["id"]
print("new root:", root_id)

content = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "root_folder_id": root_id, "courses": {}}
subj_by_id = {str(s["id"]): s for s in subjects}

for subj in subjects:
    cid = str(subj["id"])
    mode_ar = "أونلاين" if subj["mode"] == "online" else "أوفلاين"
    folder_name = f"{subj['ar']} - {mode_ar}"
    if subj["mode"] == "online" and cid in live["courses"]:
        old = live["courses"][cid]
        old_course_folder = old["folder_id"]
        new_course_folder = create_folder(folder_name, root_id)
        chapters = {}
        for ch_key, ch in sorted(old.get("chapters", {}).items(), key=lambda kv: int(kv[1].get("order", 0))):
            order = int(ch.get("order", 0))
            new_name = f"{order + 1:02d} - {safe_name(ch.get('title') or ch_key)}"[:150]
            old_folder = ch["folder_id"]
            move_and_rename(old_folder, new_name, new_course_folder, old_course_folder)
            chapters[ch_key] = {"title": ch.get("title") or "", "order": order, "folder_id": old_folder}
        files = {}
        ch_title = {k: v["title"] for k, v in chapters.items()}
        need_pub = 0
        for fid, rec in old.get("files", {}).items():
            if ensure_public(rec["drive_id"]):
                need_pub += 1
            kind = rec.get("kind") or "file"
            files[fid] = {
                "drive_id": rec["drive_id"], "name": rec.get("name") or "", "size": int(rec.get("size") or 0),
                "title": rec.get("title") or "", "kind": kind, "mime": MIME.get(kind, "application/octet-stream"),
                "chapter": rec.get("chapter") or "", "chapter_title": ch_title.get(rec.get("chapter"), rec.get("chapter_title") or ""),
                "order": int(rec.get("order") or 0), "folder_id": rec.get("folder_id") or "",
            }
        content["courses"][cid] = {
            "id": int(cid), "title": old.get("title") or subj["en"], "ar": subj["ar"], "base": subj["base"],
            "mode": subj["mode"], "teacher": subj.get("teacher") or "",
            "folder_id": new_course_folder, "chapters": chapters, "files": files,
        }
        print(f"{cid} online moved: chapters={len(chapters)} files={len(files)} made_public={need_pub} folder={new_course_folder}")
    else:
        cf = create_folder(folder_name, root_id)
        content["courses"][cid] = {
            "id": int(cid), "title": subj["en"], "ar": subj["ar"], "base": subj["base"],
            "mode": subj["mode"], "teacher": subj.get("teacher") or "",
            "folder_id": cf, "chapters": {}, "files": {},
        }
        print(f"{cid} {subj['mode']}: folder created {cf}")

json.dump(content, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("saved", OUT)
print("files total:", sum(len(c["files"]) for c in content["courses"].values()))
