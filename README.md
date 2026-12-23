# RA7

Powered By RA7 — مواد تجارة إنجليزي للفرقة الثالثة الترم الأول (10 مواد: 5 أونلاين + 5 أوفلاين).

- **الطلاب**: `/` — تسجيل دخول بحساب أُنشئ من لوحة الإدارة، ثم مواد أونلاين / أوفلاين وكل ملف بيتفتح من Google Drive مباشرة. مفيش زر شد للطلاب.
- **الإدارة**: `/admin` — إنشاء وتعديل وإيقاف وحذف حسابات الطلاب وعرض كلمات السر، وزر **شد** لكل مادة (للإدارة فقط) بيجيب الجديد فقط من المصدر ويرفعه على Drive.
- **البث**: `/api/stream` — بروكسي داخلي لملفات Drive عشان الفيديو والصوت والـ PDF يشتغلوا من غير أي روابط مؤقتة.
- **التقنيات**: Vercel Functions (`api/`) + مستودع بيانات خاص على GitHub (`bodas206/al-mtrqa3-data`) + GitHub Actions (`tools/sync_course.py`).

## متغيرات Vercel المطلوبة
`GITHUB_TOKEN` (contents: read/write على مستودع البيانات) · `AUTH_SECRET` · `ADMIN_USER` · `ADMIN_PASSWORD` · `DATA_REPO` (`bodas206/al-mtrqa3-data`) · `CODE_REPO` (`bodas206/al-mtrqa3`)

## أسرار GitHub Actions المطلوبة
`DATA_TOKEN` (وصول كتابة لمستودع البيانات) · `DRIVE_CLIENT_ID` · `DRIVE_CLIENT_SECRET` · `DRIVE_REFRESH_TOKEN` · `FCES_EMAIL` · `FCES_PASSWORD` (اختياريان للرجوع لحساب الطالب)
