/* ============================================================
   RA7 — admin console
   ============================================================ */
(() => {
  'use strict';

  const TOKEN_KEY = 'mtrqa3_admin_token';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MIN_CODE = 1, MAX_CODE = 32;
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
    total: svg('<circle cx="8" cy="15" r="3.6"/><path d="M10.6 12.4L19 4"/><path d="M16 7l2.2 2.2"/><path d="M13.4 9.6l2 2"/>'),
    active: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16.2 9.5"/>'),
    inactive: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7"/><path d="M15.5 8.5l-7 7"/>'),
    copy: svg('<rect x="8" y="8" width="11" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-6A2.5 2.5 0 0 0 5 6.5v8A2.5 2.5 0 0 0 7.5 17H8"/>'),
    edit: svg('<path d="M4 20l1-4.2L16.4 4.4a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20Z"/><path d="M14.5 6.5l3 3"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/><path d="M10 11v5.5"/><path d="M14 11v5.5"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.2" r=".9" fill="currentColor" stroke="none"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>'),
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  let token = localStorage.getItem(TOKEN_KEY) || '';
  let users = [];
  let busy = false;
  let content = null;
  const syncState = {};
  const pollers = {};
  const pollFails = {};
  // My Lecture Online (platform=mlo) shares the pull UI but a different endpoint param.
  const mloSync = {};
  const mloPollers = {};
  const mloPollFails = {};
  let mloData = null;

  const MLO_ICONS = {
    cost: SUBJECT_ICONS.cost, finance: SUBJECT_ICONS.finance, stats: SUBJECT_ICONS.stats,
    public: SUBJECT_ICONS.public, insurance: SUBJECT_ICONS.insurance,
  };
  function mloIconFor(title) {
    const t = String(title || '').toLowerCase();
    if (t.includes('cost')) return 'cost';
    if (t.includes('insurance')) return 'insurance';
    if (t.includes('statistic')) return 'stats';
    if (t.includes('finance')) return t.includes('public') ? 'public' : 'finance';
    return 'cost';
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg, type = 'info', ms = 3800) {
    const root = $('#toast-root');
    if (!root) return;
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

  function normCode(v) { return String(v || '').trim().toUpperCase(); }
  function formatCode(v) { return normCode(v); }
  function genCode() {
    const len = 6;
    const arr = new Uint32Array(len);
    crypto.getRandomValues(arr);
    let s = '';
    for (let i = 0; i < arr.length; i++) s += CODE_CHARS[arr[i] % CODE_CHARS.length];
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
    const isBusy = !!st.busy;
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
          <button type="button" class="btn btn-pull course-pull ${isBusy ? 'is-loading' : ''}" data-pull="${s.id}" ${isBusy ? 'disabled' : ''}>
            ${isBusy ? `<span>${st.state === 'queued' ? 'في الانتظار…' : 'جاري الشد…'}</span>` : `${ICON_PULL}<span>شد</span>`}
          </button>
          <span class="course-status ${st.state === 'error' ? 'is-error' : st.state === 'done' ? 'is-done' : ''} ${msg ? '' : 'hidden'}" data-course-status="${s.id}">${esc(msg)}</span>
        </div>
      </div>`;
  }

  function renderCourses() {
    const box = $('#courses-list');
    if (!box) return;
    const online = SUBJECTS.filter((s) => s.mode === 'online');
    const offline = SUBJECTS.filter((s) => s.mode !== 'online');
    if (online.length) box.style.setProperty('--rows', String(online.length));
    box.innerHTML = [...online, ...offline].map(courseRowHTML).join('');
  }

  function updateCourseUI(id) {
    const st = syncState[id] || {};
    const row = $(`.course-row[data-course="${id}"]`);
    if (!row) return;
    const btn = $('[data-pull]', row);
    const isBusy = !!st.busy;
    if (btn) {
      btn.disabled = isBusy;
      btn.classList.toggle('is-loading', isBusy);
      btn.innerHTML = isBusy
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

  /* ------------------------------------- My Lecture Online (platform mlo) -- */
  async function loadMlo(silent = false) {
    try {
      mloData = await getJson('/api/content?platform=mlo');
    } catch (e) {
      if (!silent && e.status !== 401) toast('تعذّر تحميل بيانات My Lecture Online', 'error');
    }
    renderMlo();
  }

  function mloRowHTML(c, teacher) {
    const st = mloSync[c.id] || {};
    const isBusy = !!st.busy;
    const edited = (c.lessonsCount || 0);
    const pulled = c.driveCount || 0;
    const msg = st.message || '';
    return `
      <div class="course-row mlo-row" data-mlo-course="${esc(c.id)}">
        <span class="course-row-ic">${MLO_ICONS[mloIconFor(c.title)] || MLO_ICONS.cost}</span>
        <div class="course-row-main">
          <strong>${esc(c.title)}</strong>
          <small>
            <span class="tag-on">${esc(c.id)}</span>
            <span>${edited} درس · ${c.sectionsCount || 0} قسم</span>
            <span>${pulled} على Drive</span>
          </small>
        </div>
        <div class="course-row-side">
          <button type="button" class="btn btn-pull course-pull ${isBusy ? 'is-loading' : ''}" data-mlo-pull="${esc(c.id)}" ${isBusy ? 'disabled' : ''}>
            ${isBusy ? `<span>${st.state === 'queued' ? 'في الانتظار…' : 'جاري الشد…'}</span>` : `${ICON_PULL}<span>شد</span>`}
          </button>
          <span class="course-status ${st.state === 'error' ? 'is-error' : st.state === 'done' ? 'is-done' : ''} ${msg ? '' : 'hidden'}" data-mlo-status="${esc(c.id)}">${esc(msg)}</span>
        </div>
      </div>`;
  }

  function mloTeacherHTML(t, idx) {
    return `
      <article class="mlo-card tone-${esc(t.tone || 'gold')}" style="--i:${idx}">
        <div class="mlo-card-head">
          <span class="mlo-card-av">${svg('<circle cx="12" cy="8" r="3.4"/><path d="M5 20c.6-3.5 3.4-5.6 7-5.6s6.4 2.1 7 5.6"/>')}</span>
          <div class="mlo-card-info">
            <h3>${esc(t.name)}</h3>
            ${t.en ? `<small dir="ltr" lang="en">${esc(t.en)}</small>` : ''}
          </div>
          <span class="mlo-card-count">${(t.courses || []).length} مواد</span>
        </div>
        <div class="mlo-card-rows">
          ${(t.courses || []).map((c) => mloRowHTML(c, t)).join('')}
        </div>
      </article>`;
  }

  function renderMlo() {
    const box = $('#mlo-teachers');
    if (!box) return;
    if (!mloData) {
      box.innerHTML = '<div class="admin-empty"><h3>جاري تحميل بيانات My Lecture Online…</h3></div>';
      return;
    }
    const teachers = mloData.teachers || [];
    if (!teachers.length) {
      box.innerHTML = '<div class="admin-empty"><h3>مفيش بيانات My Lecture Online</h3><p>ملف data/mlo.json مش موجود في الريبو.</p></div>';
      return;
    }
    box.innerHTML = teachers.map((t, i) => mloTeacherHTML(t, i)).join('');
  }

  function setMloSync(id, patch) {
    mloSync[id] = { ...(mloSync[id] || {}), ...patch };
    updateMloUI(id);
  }

  function updateMloUI(id) {
    const st = mloSync[id] || {};
    const row = $(`.mlo-row[data-mlo-course="${id}"]`);
    if (!row) return;
    const btn = $('[data-mlo-pull]', row);
    const isBusy = !!st.busy;
    if (btn) {
      btn.disabled = isBusy;
      btn.classList.toggle('is-loading', isBusy);
      btn.innerHTML = isBusy
        ? `<span>${st.state === 'queued' ? 'في الانتظار…' : 'جاري الشد…'}</span>`
        : `${ICON_PULL}<span>شد</span>`;
    }
    const status = $('[data-mlo-status]', row);
    if (status) {
      status.textContent = st.message || '';
      status.classList.toggle('hidden', !st.message);
      status.classList.toggle('is-error', st.state === 'error');
      status.classList.toggle('is-done', st.state === 'done');
    }
  }

  function stopMloPolling(id) {
    if (mloPollers[id]) { clearInterval(mloPollers[id]); delete mloPollers[id]; }
    mloPollFails[id] = 0;
  }

  function stopAllMloPolling() { Object.keys(mloPollers).forEach(stopMloPolling); }

  function mloCourseTitle(id) {
    if (!mloData) return id;
    for (const t of mloData.teachers || []) {
      for (const c of t.courses || []) if (String(c.id) === String(id)) return c.title;
    }
    return id;
  }

  function startMloPolling(id) {
    stopMloPolling(id);
    const tick = async () => {
      try {
        const r = await getJson(`/api/sync?platform=mlo&course=${encodeURIComponent(id)}`);
        mloPollFails[id] = 0;
        if (r.state === 'queued' || r.state === 'running') {
          setMloSync(id, {
            busy: true, state: r.state,
            message: r.state === 'queued' ? 'في انتظار بدء العملية…' : 'جاري جلب الجديد وحفظه على Drive…',
          });
          return;
        }
        if (r.state === 'done') {
          stopMloPolling(id);
          const added = Array.isArray(r.added) ? r.added : [];
          const failed = Array.isArray(r.failed) ? r.failed : [];
          if (added.length) {
            setMloSync(id, { busy: false, state: 'done', message: `تم جلب ${added.length} عنصر جديد ✓` });
            toast(`تم جلب ${added.length} عنصر جديد — ${mloCourseTitle(id)}`, 'success', 5000);
            await loadMlo(true);
          } else {
            setMloSync(id, { busy: false, state: 'done', message: 'مفيش جديد — كل المحتوى موجود ✓' });
            toast('مفيش جديد — كل المحتوى موجود', failed.length ? 'error' : 'info', 4200);
          }
          if (failed.length) toast(`${failed.length} ملف فشل جلبه — جرّب شد تاني`, 'error', 5200);
          return;
        }
        if (r.state === 'error') {
          stopMloPolling(id);
          setMloSync(id, { busy: false, state: 'error', message: r.error || 'فشل الشد — جرّب مرة أخرى' });
          toast(r.error || 'فشل الشد — جرّب مرة أخرى', 'error', 5000);
          return;
        }
      } catch (e) {
        if (e.status === 401) { stopMloPolling(id); return; }
        mloPollFails[id] = (mloPollFails[id] || 0) + 1;
        if (mloPollFails[id] >= 6) {
          stopMloPolling(id);
          setMloSync(id, { busy: false, state: 'error', message: 'تعذّر متابعة حالة الشد — حاول تاني' });
        }
      }
    };
    mloPollers[id] = setInterval(tick, 4000);
    setTimeout(tick, 1000);
  }

  async function startMloPull(id) {
    const cur = mloSync[id];
    if (cur && cur.busy) return;
    setMloSync(id, { busy: true, state: 'queued', message: 'جاري بدء الشد…' });
    try {
      const r = await getJson('/api/sync', { method: 'POST', body: { platform: 'mlo', course: id } });
      setMloSync(id, {
        busy: true,
        state: r.already ? (r.state || 'running') : 'queued',
        message: r.already ? 'الشد شغال بالفعل — في انتظار النتيجة…' : 'في انتظار بدء العملية…',
      });
      startMloPolling(id);
    } catch (e) {
      if (e.status === 401) return;
      setMloSync(id, { busy: false, state: 'error', message: e.message || 'تعذّر بدء الشد' });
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
    stopAllMloPolling();
    $('#admin-app').classList.add('hidden');
    $('#admin-login').classList.remove('hidden');
    hideBoot();
    const err = $('#admin-login-error');
    if (message) { err.textContent = message; err.classList.remove('hidden'); }
    else err.classList.add('hidden');
    setTimeout(() => { const u = $('#admin-code'); if (u) u.focus(); }, 60);
  }

  function showApp() {
    $('#admin-login').classList.add('hidden');
    $('#admin-app').classList.remove('hidden');
    hideBoot();
  }

  function closeAllDialogs() {
    $$('dialog[open]').forEach((d) => { try { d.close(); } catch { /* ignore */ } });
  }

  /* ------------------------------------------------------------ users -- */
  async function refreshUsers(showErr = true) {
    try {
      const data = await adminApi({ action: 'users' });
      users = data.users || [];
      render();
      return true;
    } catch (e) {
      if (showErr && e.status !== 401) toast(e.message || 'تعذّر تحميل الأكواد', 'error');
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
    updated.textContent = total ? `عدد الأكواد: ${total} · آخر تحديث للقائمة: ${fmtDate(stamps[stamps.length - 1])}` : 'مفيش أكواد مسجلة';

    const tbody = $('#users-body');
    const empty = $('#users-empty');
    if (!total) {
      tbody.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    tbody.innerHTML = users.map((u) => {
      const code = formatCode(u.code || u.username || '');
      return `
        <tr data-id="${esc(u.id)}">
          <td>
            <div class="pw-cell">
              <code class="pw-code code-big" title="${esc(code)}">${esc(code)}</code>
              <button type="button" class="mini-btn" data-act="copy" title="نسخ الكود" aria-label="نسخ الكود">${ICON.copy}</button>
            </div>
          </td>
          <td>
            <label class="switch" title="${u.active ? 'الكود نشط — اضغط للإيقاف' : 'الكود موقوف — اضغط للتنشيط'}">
              <input type="checkbox" data-act="toggle" ${u.active ? 'checked' : ''}>
              <span class="switch-track"></span>
              <span class="switch-label">${u.active ? 'نشط' : 'موقوف'}</span>
            </label>
          </td>
          <td style="white-space:nowrap;color:var(--muted);font-size:.76rem">${esc(fmtDate(u.last_login))}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="mini-btn" data-act="edit" title="تعديل الكود" aria-label="تعديل الكود">${ICON.edit}</button>
              <button type="button" class="mini-btn danger" data-act="delete" title="حذف الكود" aria-label="حذف الكود">${ICON.trash}</button>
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
    const code = $('#admin-code').value.trim();
    err.classList.add('hidden');
    if (!code) {
      err.textContent = 'اكتب كود الإدارة';
      err.classList.remove('hidden');
      return;
    }
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الدخول…</span>';
    try {
      const r = await adminApi({ action: 'login', code });
      token = r.token;
      localStorage.setItem(TOKEN_KEY, token);
      $('#admin-code').value = '';
      showApp();
      await Promise.all([refreshUsers(true), loadContent(true)]);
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
    const rawCode = $('#add-code').value.trim();
    const countRaw = parseInt($('#add-count').value, 10);
    const count = Number.isFinite(countRaw) ? Math.max(1, Math.min(50, countRaw)) : 1;
    let code = '';
    if (rawCode) {
      code = normCode(rawCode);
      if (code.length < MIN_CODE || code.length > MAX_CODE) return toast(`الكود لازم يكون من ${MIN_CODE} لـ ${MAX_CODE} حرف/رقم`, 'error');
    }
    busy = true;
    const btn = $('#add-btn');
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الإضافة…</span>';
    try {
      const payload = rawCode ? { action: 'add', code: rawCode } : { action: 'add', count, generate: true };
      const r = await adminApi(payload);
      $('#add-form').reset();
      $('#add-count').value = '1';
      const created = r.users || (r.user ? [r.user] : []);
      if (created.length === 1) {
        toast(`تمت إضافة الكود: ${created[0].code}`, 'success', 5000);
        await copyText(created[0].code);
      } else if (created.length > 1) {
        toast(`تم توليد ${created.length} كود جديد`, 'success', 4200);
        await copyText(created.map((u) => u.code).join('\n'));
      }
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
    $('#edit-code').value = formatCode(u.code || u.username || '');
    $('#edit-error').classList.add('hidden');
    $('#edit-dialog').showModal();
  }

  async function doEdit(e) {
    e.preventDefault();
    const err = $('#edit-error');
    err.classList.add('hidden');
    const id = $('#edit-id').value;
    const code = $('#edit-code').value.trim();
    const nc = normCode(code);
    if (nc.length < MIN_CODE || nc.length > MAX_CODE) { err.textContent = `الكود لازم يكون من ${MIN_CODE} لـ ${MAX_CODE} حرف/رقم`; err.classList.remove('hidden'); return; }
    const btn = $('#edit-save');
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الحفظ…</span>';
    try {
      await adminApi({ action: 'update', id, code });
      $('#edit-dialog').close();
      toast('تم حفظ الكود', 'success');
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
    $('#del-note').textContent = `هل أنت متأكد من حذف الكود ${formatCode(u.code || u.username || '')}؟ مش هيقدر يدخل المنصة تاني.`;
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
      toast('تم حذف الكود', 'success');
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
        if (sw) sw.title = active ? 'الكود نشط — اضغط للإيقاف' : 'الكود موقوف — اضغط للتنشيط';
      }
      const activeCount = users.filter((x) => x.active).length;
      $('#stat-active').textContent = activeCount;
      $('#stat-inactive').textContent = users.length - activeCount;
      toast(active ? 'تم تنشيط الكود' : 'تم إيقاف الكود', 'success', 2600);
    } catch (ex) {
      checkbox.checked = !active;
      if (ex.status !== 401) toast(ex.message || 'تعذّر تحديث الحالة', 'error');
    }
  }

  /* ------------------------------------------------------------- bind -- */
  function bind() {
    const ics = $$('.astat-ic');
    if (ics[0]) ics[0].innerHTML = ICON.total;
    if (ics[1]) ics[1].innerHTML = ICON.active;
    if (ics[2]) ics[2].innerHTML = ICON.inactive;

    ['#add-code', '#edit-code'].forEach((sel) => {
      const inp = $(sel);
      if (inp) inp.addEventListener('input', () => {
        const v = inp.value.toUpperCase();
        if (v !== inp.value) inp.value = v;
      });
    });
    $('#admin-login-form').addEventListener('submit', doLogin);
    $('#admin-eye').addEventListener('click', () => {
      const inp = $('#admin-code');
      const btn = $('#admin-eye');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.classList.toggle('on', show);
      inp.focus();
    });
    $('#admin-logout').addEventListener('click', logout);
    $('#add-form').addEventListener('submit', doAdd);
    $('#refresh-users').addEventListener('click', async () => {
      const btn = $('#refresh-users');
      btn.disabled = true;
      await Promise.all([refreshUsers(), loadContent(true), loadMlo(true)]);
      btn.disabled = false;
    });

    $('#courses-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pull]');
      if (!btn) return;
      startPull(btn.getAttribute('data-pull'));
    });
    $('#mlo-teachers').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mlo-pull]');
      if (!btn) return;
      startMloPull(btn.getAttribute('data-mlo-pull'));
    });

    $('#users-body').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.tagName === 'INPUT') return;
      const row = btn.closest('tr');
      const u = row && findUser(row.getAttribute('data-id'));
      if (!u) return;
      const act = btn.getAttribute('data-act');
      if (act === 'copy') {
        const ok = await copyText(formatCode(u.code || u.username || ''));
        toast(ok ? 'تم نسخ الكود' : 'تعذّر النسخ — انسخه يدويًا', ok ? 'success' : 'error', 2400);
      } else if (act === 'edit') openEdit(u);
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
      const ok = await refreshUsers(true);
      await Promise.all([loadContent(true), loadMlo(true)]);
      if (!ok && token) toast('تعذّر الاتصال بالخادم — اضغط تحديث القائمة', 'error');
      return;
    }
    showLogin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
