#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""gen_subjects.py — يبني data/subjects.json لـ Al-Mtrqa3:
10 مواد تالتة (5 أونلاين + 5 أوفلاين) من بيانات FCES المسحوبة."""
import json, os

DET = r"C:\Users\boda\AppData\Local\Temp\opencode\fceswork"
OUT = r"C:\Users\boda\Desktop\Al-Mtrqa3\data\subjects.json"
os.makedirs(os.path.dirname(OUT), exist_ok=True)

AR = {
    "Cost Accounting": "المحاسبة التكاليفية",
    "Finance": "المالية",
    "Statistics": "الإحصاء",
    "Public finance": "المالية العامة",
    "Insurance": "التأمين",
}
PAIRS = [
    (2296, "Cost Accounting", "online"), (2293, "Cost Accounting", "offline"),
    (2297, "Finance", "online"),         (2294, "Finance", "offline"),
    (2298, "Statistics", "online"),      (2295, "Statistics", "offline"),
    (2307, "Public finance", "online"),  (2308, "Public finance", "offline"),
    (2309, "Insurance", "online"),       (2310, "Insurance", "offline"),
]

subjects = []
for cid, base, mode in PAIRS:
    p = os.path.join(DET, "fces_detail_%d.json" % cid)
    d = json.load(open(p, encoding="utf-8"))
    data = d.get("data", d)
    chs = data.get("files_chapters") or []
    files = sum(len(c.get("files") or []) for c in chs) + len(data.get("files_without_chapter") or [])
    title = str(data.get("title") or "")
    subj = {
        "id": cid,
        "en": title,
        "ar": AR.get(base, base),
        "base": base,
        "mode": mode,
        "teacher": (data.get("teacher") or {}).get("full_name") or "",
        "image": data.get("image") or "",
        "chapters": len(chs),
        "files": files,
        "year": 3,
        "term": "الترم الأول",
    }
    subjects.append(subj)
    print("%d %-8s %-22s %-24s chapters=%d files=%d" %
          (cid, mode, subj["ar"], title[:24], subj["chapters"], subj["files"]))

json.dump({"updated": "2026-12-23", "year": 3, "subjects": subjects},
          open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("saved", OUT, len(subjects), "subjects")
