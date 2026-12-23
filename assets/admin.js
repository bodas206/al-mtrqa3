/* ============================================================
   Al-Mtrqa3 — admin console
   ============================================================ */
(() => {
  'use strict';

  const TOKEN_KEY = 'mtrqa3_admin_token';
  const USERNAME_RE = /^[A-Za-z0-9._-]{3,24}$/;
  const GEN_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const svg = (inner) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

  const SUBJECTS = [
    { id: '2296', ar: 'المحاسبة التكاليفية', base: 'Cost Accounting', mode: 'online', icon: 'cost' },
    { id: '2297', ar: 'المالية', base: 'Finance', mode: 'online', icon: 'finance' },
    { id: '2298', ar: 'الإحصاء', base: 'Statistics', mode: 'online', icon: 'stats' },
    { id: '2307', ar: 'المالية العامة', base: 'Public Finance', mode: 'online', icon: 'public' },
    { id: '2309', ar: 'التأمين', base: 'Insurance', mode: 'online', icon: 'insurance' },
    { id: '2293', ar: 'المحاسبة التكاليفية', base: 'Cost Accounting', mode: 'offline', icon: 'cost' },
    { id: '2294', ar: 'المالية', base: 'Finance', mode: 'offline', icon: 'finance' },
    { id: '2295', ar: 'الإحصاء', base: 'Statistics', mode: 'offline', icon: 'stats' },
    { id: '2308', ar: 'المالية العامة', base: 'Public Finance', mode: 'offline', icon: 'public' },
    { id: '2310', ar: 'التأمين', base: 'Insurance', mode: 'offline', icon: 'insurance' },
  ];
  const SUBJECT_ICONS = {
    cost: svg('<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M8.5 8h7"/><path d="M8.5 12h2"/><path d="M13.5 12h2"/><path d="M8.5 15.8h2"/><path d="M13.5 15.8h2"/>'),
    finance: svg('<path d="M4 19V5"/><path d="M4 19h16"/><path d="M7.5 15.5l3.5-4 3 2.6L19 8"/><path d="M15.5 8H19v3.5"/>'),
    stats: svg('<path d="M5 19V5"/><path d="M5 19h14"/><rect x="8.2" y="13" width="2.6" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="12.6" y="10" width="2.6" height="7" rx="1" fill="currentColor" stroke="none"/><rect x="17" y="7" width="2.6" height="10" rx="1" fill="currentColor" stroke="none"/>'),
    public: svg('<path d="M3.5 9.5L12 4l8.5 5.5"/><path d="M5 10.5h14"/><path d="M6.5 10.5v7"/><path d="M12 10.5v7"/><path d="M17.5 10.5v7"/><path d="M4 19.5h16"/>'),
    insurance: svg('<path d="M12 3.5l7 2.8v5.4c0 4.3-2.8 7.3-7 8.8-4.2-1.5-7-4.5-7-8.8V6.3l7-2.8Z"/><path d="M9 12l2.2 2.2L15.2 10"/>'),
  };
  const ICON_PULL = svg('<path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M5 19h14"/>');
  const ICON = {
    total: svg('<circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c.5-3.5 3-5.6 6.5-5.6s6 2.1 6.5 5.6"/><circle cx="17.5" cy="9" r="2.6"/><path d="M16.5 14.4c2.8.2 4.6 1.9 5 4.6"/>'),
    active: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16.2 9.5"/>'),
    inactive: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7"/><path d="M15.5 8.5l-7 7"/>'),
    copy: svg('<rect x="8" y="8" width="11" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-6A2.5 2.5 0 0 0 5 6.5v8A2.5 2.5 0 0 0 7.5 17H8"/>'),
    edit: svg('<path d="M4 20l1-4.2L16.4 4.4a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20Z"/><path d="M14.5 6.5l3 3"/>'),
    key: svg('<circle cx="8" cy="15.5" r="4"/><path d="M11 12.5L19.5 4"/><path d="M16.5 7l2.4 2.4"/><path d="M14 9.5l2 2"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M10 11v5.5"/><path d="M14 11v5.5"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.2" r=".9" fill="currentColor" stroke="none"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>'),
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  let token = localStorage.getItem(TOKEN_KEY) || '';
  let users = [];
  let busy = false;
  let content = null;
  let contentLoading = false;
  const syncState = {};
  const pollers = {};
  const pollFails = {};

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg, type = 'info', ms = 3800) {
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const ic = type === 'success' ? ICON.check : type === 'error' ? ICON.alert : ICON.info;
    el.innerHTML = `${ic}<span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 280); }, ms);
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    try {
      return d.toLocaleString('ar-EG', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return d.toLocaleString();
    }
  }

  function genPassword() {
    const arr = new Uint32Array(10);
    crypto.getRandomValues(arr);
    let s = '';
    for (let i = 0; i < arr.length; i++) s += GEN_CHARS[arr[i] % GEN_CHARS.length];
    // make sure it always has a letter and a digit
    if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return genPassword();
    return s;
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch { return false; }
    }
  }

  async function adminApi(body) {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'حدث خطأ غير متوقع');
      err.status = res.status;
      if (res.status === 401 && body.action !== 'login') {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
        showLogin('انتهت جلسة الإدارة — سجّل الدخول من جديد');
      }
      throw err;
    }
    return data;
  }

  async function getJson(path, opts = {}) {
    const { method = 'GET', body } = opts;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(path, {
      method, headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'حدث خطأ غير متوقع');
      err.status = res.status;
      if (res.status === 401) {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
        showLogin('انتهت جلسة الإدارة — سجّل الدخول من جديد');
      }
      throw err;
    }
    return data;
  }

  /* ---------------------------------------------------------- courses -- */
  function courseStats(id) {
    const cc = content && content.courses && content.courses[id];
    if (!cc) return { files: 0, chapters: 0 };
    const files = Object.values(cc.files || {});
    const chKeys = new Set(files.map((f) => f.chapter).filter(Boolean));
    return { files: files.length, chapters: chKeys.size };
  }

  function courseRowHTML(s) {
    const st = syncState[s.id] || {};
    const busy = !!st.busy;
    const stats = courseStats(s.id);
    const modeAr = s.mode === 'online' ? 'أونلاين' : 'أوفلاين';
    const msg = st.message || '';
    return `
      <div class="course-row mode-${s.mode}" data-course="${s.id}">
        <span class="course-row-ic">${SUBJECT_ICONS[s.icon] || SUBJECT_ICONS.cost}</span>
        <div class="course-row-main">
          <strong>${esc(s.ar)}</strong>
          <small>
            <span class="${s.mode === 'online' ? 'tag-on' : 'tag-off'}">${modeAr}</span>
            <span>${esc(s.base)}</span>
            <span>${stats.chapters} محاضرة · ${stats.files} ملف</span>
          </small>
        </div>
        <div class="course-row-side">
          <button type="button" class="btn btn-pull course-pull ${busy ? 'is-loading' : ''}" data-pull="${s.id}" ${busy ? 'disabled' : ''}>
            ${busy ? `<span>${st.state === 'queued' ? 'في الانتظار…' : 'جاري الشد…'}</span>` : `${ICON_PULL}<span>شد</span>`}
          </button>
          <span class="course-status ${st.state === 'error' ? 'is-error' : st.state === 'done' ? 'is-done' : ''} ${msg ? '' : 'hidden'}" data-course-status="${s.id}">${esc(msg)}</span>
        </div>
      </div>`;
  }

  function renderCourses() {
    const box = $('#courses-list');
    if (!box) return;
    box.innerHTML = SUBJECTS.map(courseRowHTML).join('');
  }

  function updateCourseUI(id) {
    const st = syncState[id] || {};
    const row = $(`.course-row[data-course="${id}"]`);
    if (!row) return;
    const btn = $('[data-pull]', row);
    const busy = !!st.busy;
    if (btn) {
      btn.disabled = busy;
      btn.classList.toggle('is-loading', busy);
      btn.innerHTML = busy
        ? `<span>${st.state === 'queued' ? 'في الانتظار…' : 'جاري الشد…'}</span>`
        : `${ICON_PULL}<span>شد</span>`;
    }
    const status = $('[data-course-status]', row);
    if (status) {
      status.textContent = st.message || '';
      status.classList.toggle('hidden', !st.message);
      status.classList.toggle('is-error', st.state === 'error');
      status.classList.toggle('is-done', st.state === 'done');
    }
  }

  function setSync(id, patch) {
    syncState[id] = { ...(syncState[id] || {}), ...patch };
    updateCourseUI(id);
  }

  function stopPolling(id) {
    if (pollers[id]) { clearInterval(pollers[id]); delete pollers[id]; }
    pollFails[id] = 0;
  }

  function stopAllPolling() { Object.keys(pollers).forEach(stopPolling); }

  async function loadContent(silent = false) {
    try {
      content = await getJson('/api/content');
    } catch (e) {
      if (!silent && e.status !== 401) toast('تعذّر تحميل بيانات المواد', 'error');
    }
    renderCourses();
  }

  function startPolling(id) {
    stopPolling(id);
    const tick = async () => {
      try {
        const r = await getJson(`/api/sync?course=${encodeURIComponent(id)}`);
        pollFails[id] = 0;
        if (r.state === 'queued' || r.state === 'running') {
          setSync(id, {
            busy: true, state: r.state,
            message: r.state === 'queued' ? 'في انتظار بدء العملية…' : 'جاري جلب الجديد وحفظه على Drive…',
          });
          return;
        }
        if (r.state === 'done') {
          stopPolling(id);
          const added = Array.isArray(r.added) ? r.added : [];
          const failed = Array.isArray(r.failed) ? r.failed : [];
          const subj = SUBJECTS.find((s) => s.id === id);
          if (added.length) {
            setSync(id, { busy: false, state: 'done', message: `تم جلب ${added.length} عنصر جديد ✓` });
            toast(`تم جلب ${added.length} عنصر جديد — ${subj ? subj.ar : id}`, 'success', 5000);
            await loadContent(true);
          } else {
            setSync(id, { busy: false, state: 'done', message: 'مفيش جديد — كل المحتوى موجود ✓' });
            toast('مفيش جديد — كل المحتوى موجود', failed.length ? 'error' : 'info', 4200);
          }
          if (failed.length) toast(`${failed.length} ملف فشل جلبه — جرّب شد تاني`, 'error', 5200);
          return;
        }
        if (r.state === 'error') {
          stopPolling(id);
          setSync(id, { busy: false, state: 'error', message: r.error || 'فشل الشد — جرّب مرة أخرى' });
          toast(r.error || 'فشل الشد — جرّب مرة أخرى', 'error', 5000);
          return;
        }
      } catch (e) {
        if (e.status === 401) { stopPolling(id); return; }
        pollFails[id] = (pollFails[id] || 0) + 1;
        if (pollFails[id] >= 6) {
          stopPolling(id);
          setSync(id, { busy: false, state: 'error', message: 'تعذّر متابعة حالة الشد — حاول تاني' });
        }
      }
    };
    pollers[id] = setInterval(tick, 4000);
    setTimeout(tick, 1000);
  }

  async function startPull(id) {
    const cur = syncState[id];
    if (cur && cur.busy) return;
    setSync(id, { busy: true, state: 'queued', message: 'جاري بدء الشد…' });
    try {
      const r = await getJson('/api/sync', { method: 'POST', body: { course: id } });
      setSync(id, {
        busy: true,
        state: r.already ? (r.state || 'running') : 'queued',
        message: r.already ? 'الشد شغال بالفعل — في انتظار النتيجة…' : 'في انتظار بدء العملية…',
      });
      startPolling(id);
    } catch (e) {
      if (e.status === 401) return;
      setSync(id, { busy: false, state: 'error', message: e.message || 'تعذّر بدء الشد' });
      toast(e.message || 'تعذّر بدء الشد', 'error');
    }
  }

  function hideBoot() {
    const b = $('#admin-boot');
    if (!b) return;
    b.classList.add('done');
    setTimeout(() => b.remove(), 380);
  }

  function showLogin(message) {
    stopAllPolling();
    $('#admin-app').classList.add('hidden');
    $('#admin-login').classList.remove('hidden');
    hideBoot();
    const err = $('#admin-login-error');
    if (message) { err.textContent = message; err.classList.remove('hidden'); }
    else err.classList.add('hidden');
    setTimeout(() => { const u = $('#admin-username'); if (u) u.focus(); }, 60);
  }

  function showApp() {
    $('#admin-login').classList.add('hidden');
    $('#admin-app').classList.remove('hidden');
    hideBoot();
  }

  function closeAllDialogs() {
    $$('dialog[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
  }

  function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

  async function refreshUsers(showErr = true) {
    try {
      const data = await adminApi({ action: 'users' });
      users = data.users || [];
      render();
      return true;
    } catch (e) {
      if (showErr && e.status !== 401) toast(e.message || 'تعذّر تحميل الطلاب', 'error');
      return false;
    }
  }

  function render() {
    const total = users.length;
    const active = users.filter((u) => u.active).length;
    $('#stat-total').textContent = total;
    $('#stat-active').textContent = active;
    $('#stat-inactive').textContent = total - active;

    const updated = $('#users-updated');
    const stamps = users.map((u) => u.last_login || u.created).filter(Boolean).sort();
    updated.textContent = total ? `عدد الطلاب: ${total} · آخر تحديث للقائمة: ${fmtDate(stamps[stamps.length - 1])}` : 'مفيش طلاب مسجلين';

    const tbody = $('#users-body');
    const empty = $('#users-empty');
    if (!total) {
      tbody.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    tbody.innerHTML = users.map((u) => {
      const initial = String(u.name || u.username || 'ط').trim().charAt(0) || 'ط';
      const contacts = [
        u.phone ? `<span dir="ltr">${esc(u.phone)}</span>` : '',
        u.email ? `<span dir="ltr">${esc(u.email)}</span>` : '',
      ].join('') || '—';
      return `
        <tr data-id="${esc(u.id)}">
          <td>
            <div class="stu-cell">
              <span class="stu-av">${esc(initial)}</span>
              <div><strong>${esc(u.name)}</strong><small>@${esc(u.username)}</small></div>
            </div>
          </td>
          <td>
            <div class="pw-cell">
              <code class="pw-code" title="${esc(u.password)}">${esc(u.password)}</code>
              <button type="button" class="mini-btn" data-act="copy" title="نسخ كلمة السر" aria-label="نسخ كلمة السر">${ICON.copy}</button>
            </div>
          </td>
          <td><div class="contact-cell">${contacts}</div></td>
          <td>
            <label class="switch" title="${u.active ? 'الحساب نشط — اضغط للإيقاف' : 'الحساب موقوف — اضغط للتنشيط'}">
              <input type="checkbox" data-act="toggle" ${u.active ? 'checked' : ''}>
              <span class="switch-track"></span>
              <span class="switch-label">${u.active ? 'نشط' : 'موقوف'}</span>
            </label>
          </td>
          <td style="white-space:nowrap;color:var(--muted);font-size:.76rem">${esc(fmtDate(u.last_login))}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="mini-btn" data-act="edit" title="تعديل البيانات" aria-label="تعديل البيانات">${ICON.edit}</button>
              <button type="button" class="mini-btn" data-act="pw" title="تغيير كلمة السر" aria-label="تغيير كلمة السر">${ICON.key}</button>
              <button type="button" class="mini-btn danger" data-act="delete" title="حذف الطالب" aria-label="حذف الطالب">${ICON.trash}</button>
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  function findUser(id) { return users.find((u) => u.id === id); }

  /* ------------------------------------------------------------ login -- */
  async function doLogin(e) {
    e.preventDefault();
    const err = $('#admin-login-error');
    const btn = $('#admin-login-btn');
    const username = $('#admin-username').value.trim();
    const password = $('#admin-password').value;
    err.classList.add('hidden');
    if (!username || !password) {
      err.textContent = 'اكتب اسم المستخدم وكلمة السر';
      err.classList.remove('hidden');
      return;
    }
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الدخول…</span>';
    try {
      const r = await adminApi({ action: 'login', username, password });
      token = r.token;
      localStorage.setItem(TOKEN_KEY, token);
      $('#admin-password').value = '';
      showApp();
      await Promise.all([refreshUsers(false), loadContent(true)]);
    } catch (ex) {
      err.textContent = ex.message || 'تعذّر تسجيل الدخول';
      err.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function logout() {
    token = '';
    users = [];
    content = null;
    stopAllPolling();
    Object.keys(syncState).forEach((k) => delete syncState[k]);
    localStorage.removeItem(TOKEN_KEY);
    closeAllDialogs();
    $('#admin-login-form').reset();
    showLogin();
  }

  /* -------------------------------------------------------------- add -- */
  async function doAdd(e) {
    e.preventDefault();
    if (busy) return;
    const name = $('#add-name').value.trim();
    const username = $('#add-username').value.trim();
    const password = $('#add-password').value;
    const phone = $('#add-phone').value.trim();
    const email = $('#add-email').value.trim();
    if (name.length < 2) return toast('اكتب اسم الطالب', 'error');
    if (!USERNAME_RE.test(username)) return toast('اسم المستخدم 3–24 حرفًا إنجليزيًا أو أرقامًا أو . _ -', 'error');
    if (password.length < 6) return toast('كلمة السر 6 أحرف على الأقل', 'error');
    busy = true;
    const btn = $('#add-btn');
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الإضافة…</span>';
    try {
      const r = await adminApi({ action: 'add', name, username, password, phone, email });
      $('#add-form').reset();
      toast(`تمت إضافة ${r.user.name} — اسم المستخدم: ${r.user.username}`, 'success', 4600);
      await refreshUsers();
    } catch (ex) {
      if (ex.status !== 401) toast(ex.message || 'تعذّرت الإضافة', 'error');
    } finally {
      busy = false;
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  /* ------------------------------------------------------------ table -- */
  function openEdit(u) {
    $('#edit-id').value = u.id;
    $('#edit-name').value = u.name || '';
    $('#edit-username').value = u.username || '';
    $('#edit-phone').value = u.phone || '';
    $('#edit-email').value = u.email || '';
    $('#edit-error').classList.add('hidden');
    $('#edit-dialog').showModal();
  }

  async function doEdit(e) {
    e.preventDefault();
    const err = $('#edit-error');
    err.classList.add('hidden');
    const id = $('#edit-id').value;
    const name = $('#edit-name').value.trim();
    const username = $('#edit-username').value.trim();
    const phone = $('#edit-phone').value.trim();
    const email = $('#edit-email').value.trim();
    if (name.length < 2) { err.textContent = 'اكتب اسم الطالب'; err.classList.remove('hidden'); return; }
    if (!USERNAME_RE.test(username)) { err.textContent = 'اسم المستخدم 3–24 حرفًا إنجليزيًا أو أرقامًا أو . _ -'; err.classList.remove('hidden'); return; }
    const btn = $('#edit-save');
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الحفظ…</span>';
    try {
      await adminApi({ action: 'update', id, name, username, phone, email });
      $('#edit-dialog').close();
      toast('تم حفظ التعديلات', 'success');
      await refreshUsers();
    } catch (ex) {
      if (ex.status !== 401) { err.textContent = ex.message || 'تعذّر الحفظ'; err.classList.remove('hidden'); }
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function openPw(u) {
    $('#pw-id').value = u.id;
    $('#pw-note').textContent = `كلمة سر جديدة للطالب: ${u.name} (@${u.username})`;
    $('#pw-input').value = genPassword();
    $('#pw-error').classList.add('hidden');
    $('#pw-dialog').showModal();
    setTimeout(() => { const i = $('#pw-input'); if (i) { i.focus(); i.select(); } }, 50);
  }

  async function doPw(e) {
    e.preventDefault();
    const err = $('#pw-error');
    err.classList.add('hidden');
    const id = $('#pw-id').value;
    const password = $('#pw-input').value;
    if (password.length < 6) { err.textContent = 'كلمة السر 6 أحرف على الأقل'; err.classList.remove('hidden'); return; }
    const btn = $('#pw-save');
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الحفظ…</span>';
    try {
      await adminApi({ action: 'password', id, password });
      $('#pw-dialog').close();
      toast('تم تغيير كلمة السر', 'success');
      await refreshUsers();
    } catch (ex) {
      if (ex.status !== 401) { err.textContent = ex.message || 'تعذّر الحفظ'; err.classList.remove('hidden'); }
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function openDel(u) {
    $('#del-dialog').dataset.id = u.id;
    $('#del-note').textContent = `هل أنت متأكد من حذف الطالب «${u.name}» (@${u.username})؟ مش هيتقدر يدخل المنصة تاني.`;
    $('#del-dialog').showModal();
  }

  async function doDel() {
    const dlg = $('#del-dialog');
    const id = dlg.dataset.id;
    const btn = $('#del-confirm');
    if (!id || btn.disabled) return;
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = 'جاري الحذف…';
    try {
      await adminApi({ action: 'delete', id });
      dlg.close();
      toast('تم حذف الطالب', 'success');
      await refreshUsers();
    } catch (ex) {
      if (ex.status !== 401) toast(ex.message || 'تعذّر الحذف', 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  async function toggleUser(id, active, checkbox) {
    try {
      await adminApi({ action: 'update', id, active });
      const u = findUser(id);
      if (u) u.active = active;
      const row = checkbox.closest('tr');
      if (row) {
        const lbl = row.querySelector('.switch-label');
        if (lbl) lbl.textContent = active ? 'نشط' : 'موقوف';
        const sw = row.querySelector('.switch');
        if (sw) sw.title = active ? 'الحساب نشط — اضغط للإيقاف' : 'الحساب موقوف — اضغط للتنشيط';
      }
      const activeCount = users.filter((x) => x.active).length;
      $('#stat-active').textContent = activeCount;
      $('#stat-inactive').textContent = users.length - activeCount;
      toast(active ? 'تم تنشيط الحساب' : 'تم إيقاف الحساب', 'success', 2600);
    } catch (ex) {
      checkbox.checked = !active;
      if (ex.status !== 401) toast(ex.message || 'تعذّر تحديث الحالة', 'error');
    }
  }

  /* ------------------------------------------------------------- bind -- */
  function bind() {
    // fill stat icons
    const ics = $$('.astat-ic');
    if (ics[0]) ics[0].innerHTML = ICON.total;
    if (ics[1]) ics[1].innerHTML = ICON.active;
    if (ics[2]) ics[2].innerHTML = ICON.inactive;

    $('#admin-login-form').addEventListener('submit', doLogin);
    $('#admin-eye').addEventListener('click', () => {
      const inp = $('#admin-password');
      const btn = $('#admin-eye');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.classList.toggle('on', show);
    });
    $('#admin-logout').addEventListener('click', logout);
    $('#add-form').addEventListener('submit', doAdd);
    $('#add-gen').addEventListener('click', () => {
      $('#add-password').value = genPassword();
      $('#add-password').focus();
    });
    $('#refresh-users').addEventListener('click', async () => {
      const btn = $('#refresh-users');
      btn.disabled = true;
      await Promise.all([refreshUsers(), loadContent(true)]);
      btn.disabled = false;
    });

    $('#courses-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pull]');
      if (!btn) return;
      startPull(btn.getAttribute('data-pull'));
    });

    $('#users-body').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.tagName === 'INPUT') return;
      const row = btn.closest('tr');
      const u = row && findUser(row.getAttribute('data-id'));
      if (!u) return;
      const act = btn.getAttribute('data-act');
      if (act === 'copy') {
        const ok = await copyText(u.password || '');
        toast(ok ? 'تم نسخ كلمة السر' : 'تعذّر النسخ — انسخها يدويًا', ok ? 'success' : 'error', 2400);
      } else if (act === 'edit') openEdit(u);
      else if (act === 'pw') openPw(u);
      else if (act === 'delete') openDel(u);
    });

    $('#users-body').addEventListener('change', (e) => {
      const cb = e.target.closest('input[data-act="toggle"]');
      if (!cb) return;
      const row = cb.closest('tr');
      const u = row && findUser(row.getAttribute('data-id'));
      if (u) toggleUser(u.id, cb.checked, cb);
    });

    $('#edit-form').addEventListener('submit', doEdit);
    $('#pw-form').addEventListener('submit', doPw);
    $('#pw-gen').addEventListener('click', () => {
      $('#pw-input').value = genPassword();
      $('#pw-input').focus();
    });
    $('#del-confirm').addEventListener('click', doDel);

    $$('[data-dialog-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.closest('dialog');
        if (d) d.close();
      });
    });
    $$('.admin-dialog').forEach((dlg) => {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    });
  }

  async function boot() {
    bind();
    renderCourses();
    if (token) {
      showApp();
      const [ok] = await Promise.all([refreshUsers(false), loadContent(true)]);
      if (!ok && token) toast('تعذّر الاتصال بالخادم — اضغط تحديث القائمة', 'error');
      return;
    }
    showLogin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
