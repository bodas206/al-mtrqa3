# Al-Mtrqa3

منصة الفرقة الثالثة — 10 مواد (5 أونلاين + 5 أوفلاين).

- **الطالب**: `/` — تسجيل دخول بالحساب الذي تنشئه الإدارة، ثم أقسام أونلاين / أوفلاين، وكل مادة بها زر **شد** يجلب الجديد فقط إلى Google Drive.
- **الإدارة**: `/admin` — دخول منفصل، إنشاء وإيقاف وحذف حسابات الطلاب، وعرض كلمات السر.
- **السيرفر**: Vercel Functions (`api/`) + تخزين البيانات في GitHub (`data/`)، والشد يعمل عبر GitHub Actions (`tools/sync_course.py`).

## متغيرات Vercel المطلوبة
`GITHUB_TOKEN` (contents: read/write على المستودع) · `AUTH_SECRET` · `ADMIN_USER` · `ADMIN_PASSWORD`

## أسرار GitHub Actions المطلوبة
`DRIVE_CLIENT_ID` · `DRIVE_CLIENT_SECRET` · `DRIVE_REFRESH_TOKEN` · `FCES_EMAIL` · `FCES_PASSWORD` (احتياطي عند إغلاق مسار الدخول المفتوح)
