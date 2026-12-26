# -*- coding: utf-8 -*-
"""
One-off bulk pull: uploads ALL My Lecture Online content (7 courses) to Drive
in order — one folder per course, a sub-folder per section — makes every file
public, verifies it is served, and writes the Drive ids back into
data/mlo.json in the code repo. Runs on the GitHub Actions runner.

- skips anything that already has a drive_id (resumable / idempotent)
- commits data/mlo.json once per course (a few pushes, not 752)
- a leaf failure never aborts the run; it is listed in the per-course status
"""
from __future__ import annotations

import json
import os
import sys
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sync_mylecture as ml  # noqa: E402

COURSES = ["442", "443", "444", "490", "475", "476", "477"]


def run() -> int:
    started = ml.now_iso()
    log = ml.log
    text, _ = ml.gh_get(ml.MLO_PATH, repo=ml.CODE_REPO, branch=ml.C_BRANCH)
    if not text:
        raise RuntimeError("data/mlo.json missing in code repo")
    mlo = json.loads(text)

    ctext, _ = ml.gh_get("data/content.json")
    if not ctext:
        raise RuntimeError("data/content.json missing")
    root_id = json.loads(ctext).get("root_folder_id")
    if not root_id:
        raise RuntimeError("root_folder_id missing in data/content.json")

    access = ml.drive_access_token()
    mlo_root = ml.ensure_folder(access, "My Lecture Online", root_id)

    grand_added, grand_failed, grand_skipped = 0, 0, 0
    for cid in COURSES:
        c = (mlo.get("courses") or {}).get(cid)
        if not c:
            log(f"course {cid}: not in mlo.json, skip")
            continue
        ml.save_status(cid, {"state": "running", "started_at": started, "finished_at": None,
                             "error": None, "added": [], "failed": [], "total_lessons": 0})
        sections = c.get("sections") or []
        total = sum(len(s.get("lessons") or []) for s in sections)
        c_folder = ml.ensure_folder(access, f"{cid} - {ml.safe_name(c.get('title') or cid)}", mlo_root)
        added, failed, skipped = [], [], 0
        folders = {}
        log(f"=== course {cid} ({c.get('title')}): {total} lessons, {len(sections)} sections")
        n = 0
        for si, sec in enumerate(sections):
            sec_title = str(sec.get("title") or f"section {si + 1}").strip()
            s_folder = ml.ensure_folder(access, f"{si + 1:02d} - {ml.safe_name(sec_title)}"[:150], c_folder)
            folders[si] = s_folder
            for l in sec.get("lessons") or []:
                n += 1
                lid = str(l.get("id") or "")
                if not lid:
                    continue
                title = str(l.get("title") or lid)
                if l.get("unavailable"):
                    skipped += 1
                    continue
                if ml.MLO_DRIVE_ID_RE.match(str(l.get("drive_id") or "")):
                    skipped += 1
                    continue
                is_pdf = l.get("type") == "pdf"
                url = str(l.get("pdf") if is_pdf else l.get("video") or "")
                if not url:
                    failed.append({"id": lid, "title": title, "error": "no url"})
                    log(f"  [{n}/{total}] {lid}: no url, skip")
                    continue
                ext = ".pdf" if is_pdf else ".mp4"
                mime = ml.MIME_PDF if is_pdf else ml.MIME_VIDEO
                kind = "pdf" if is_pdf else "video"
                base = ml.safe_name(title)
                if base.lower().endswith(ext):
                    base = base[:-len(ext)].strip() or lid
                fname = f"{lid}-{base}{ext}"[:170]
                tmp = os.path.join(ml.tempfile.gettempdir(), f"mlo_{cid}_{lid}{ext}")
                log(f"  [{n}/{total}] {lid}: {kind} {base[:60]}{ext} -> downloading...")
                t0 = time.time()
                did = None
                try:
                    size = ml.download(url, tmp)
                    if size <= 0:
                        raise RuntimeError("empty file")
                    log(f"    downloaded {size / 1048576:.1f} MB in {int(time.time() - t0)}s; uploading...")
                    did = ml.upload_resumable(access, s_folder, fname, tmp, size, mime,
                                              {"mlo_lesson_id": lid, "course_id": cid,
                                               "section_id": str(sec.get("id") or "")})
                    ml.set_public(access, did)
                    ml.verify_public(did)
                except Exception as exc:
                    msg = f"{type(exc).__name__}: {str(exc)[:160]}"
                    failed.append({"id": lid, "title": title, "error": msg})
                    log(f"    FAILED: {msg}")
                    if did:
                        ml.delete_drive_file(access, did)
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
                l["added_at"] = ml.now_iso()
                added.append({"id": lid, "title": title, "kind": kind, "size": size, "drive_id": did})
                ml.save_status(cid, {"added": added, "failed": failed, "total_lessons": total})
                log(f"  [{n}/{total}] {lid}: done ({len(added)} new this run)")
        # one catalog commit per course (≈7 builds total for the whole bulk run)
        ml.save_mlo(mlo, f"mlo({cid}): bulk pull — {len(added)} lesson(s) on Drive [skip ci] [skip deploy]")
        state = "done" if (added or not failed) else "error"
        ml.save_status(cid, {"state": state, "finished_at": ml.now_iso(), "added": added,
                             "failed": failed, "total_lessons": total,
                             "error": None if state == "done" else f"تعذّر جلب {len(failed)} ملف"})
        log(f"course {cid}: {len(added)} added, {len(failed)} failed, {skipped} skipped")
        grand_added += len(added)
        grand_failed += len(failed)
        grand_skipped += skipped

    log(f"ALL DONE — added={grand_added} failed={grand_failed} skipped={grand_skipped}")
    return 0 if grand_failed == 0 else 1


if __name__ == "__main__":
    try:
        raise SystemExit(run())
    except SystemExit:
        raise
    except Exception:
        traceback.print_exc()
        raise SystemExit(1)
