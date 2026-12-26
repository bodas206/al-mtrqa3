/* ============================================================
   RA7 — student app
   ============================================================ */
(() => {
  'use strict';

  const TOKEN_KEY = 'mtrqa3_token';

  function normCode(v) { return String(v || '').trim().toUpperCase(); }
  function formatCode(v) { return normCode(v); }

  const SUBJECTS = [
    { id: '2296', ar: 'المحاسبة التكاليفية', base: 'Cost Accounting', mode: 'online', icon: 'cost', teacher: 'Ahmed Tarek' },
    { id: '2297', ar: 'المالية', base: 'Finance', mode: 'online', icon: 'finance', teacher: 'Ahmed Tarek' },
    { id: '2298', ar: 'الإحصاء', base: 'Statistics', mode: 'online', icon: 'stats', teacher: 'Ahmed Tarek' },
    { id: '2307', ar: 'المالية العامة', base: 'Public Finance', mode: 'online', icon: 'public', teacher: 'Ahmed Essam' },
    { id: '2309', ar: 'التأمين', base: 'Insurance', mode: 'online', icon: 'insurance', teacher: 'Ahmed Essam' },
    { id: '2293', ar: 'المحاسبة التكاليفية', base: 'Cost Accounting', mode: 'offline', icon: 'cost', teacher: 'Ahmed Tarek' },
    { id: '2294', ar: 'المالية', base: 'Finance', mode: 'offline', icon: 'finance', teacher: 'Ahmed Tarek' },
    { id: '2295', ar: 'الإحصاء', base: 'Statistics', mode: 'offline', icon: 'stats', teacher: 'Ahmed Tarek' },
    { id: '2308', ar: 'المالية العامة', base: 'Public Finance', mode: 'offline', icon: 'public', teacher: 'Ahmed Essam' },
    { id: '2310', ar: 'التأمين', base: 'Insurance', mode: 'offline', icon: 'insurance', teacher: 'Ahmed Essam' },
  ];
  const SUBJ_BY_ID = Object.fromEntries(SUBJECTS.map((s) => [s.id, s]));
  // My Lecture Online — separate platform, served by /api/content?platform=mlo.
  const MLO_BY_ID = {};
  let mloState = { loading: false, error: false, data: null };
  const KIND_LABEL = { video: 'فيديو', pdf: 'ملف PDF', audio: 'تسجيل صوتي', image: 'صورة', file: 'ملف' };

  /* ------------------------------------------------------------ icons -- */
  const svg = (inner, extra = '') =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</svg>`;

  const ICON = {
    pull: svg('<path d="M12 4v11"/><path d="M7.5 11.5L12 16l4.5-4.5"/><path d="M5 19h14"/>'),
    chevron: svg('<path d="M6 9l6 6 6-6"/>'),
    search: svg('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>'),
    eye: svg('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
    arrow: svg('<path d="M14 6l-6 6 6 6"/>'),
    external: svg('<path d="M14 5h5v5"/><path d="M19 5l-8 8"/><path d="M18 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 18V8a1.5 1.5 0 0 1 1.5-1.5H10"/>'),
    teacher: svg('<circle cx="12" cy="8" r="3.4"/><path d="M5 20c.6-3.5 3.4-5.6 7-5.6s6.4 2.1 7 5.6"/>'),
    play: svg('<path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" stroke="none"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    alert: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.2" r=".9" fill="currentColor" stroke="none"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>'),
    cloudDown: svg('<path d="M7 17.5h9.5a3.8 3.8 0 0 0 .7-7.5A5.6 5.6 0 0 0 6.6 9.4 4.1 4.1 0 0 0 7 17.5Z"/><path d="M12 11v6"/><path d="M9.4 14.4L12 17l2.6-2.6"/>'),
    refresh: svg('<path d="M20 11a8 8 0 0 0-14.5-4.2L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.2L20 16"/><path d="M20 20v-4h-4"/>'),
  };

  const SUBJECT_ICONS = {
    cost: svg('<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M8.5 8h7"/><path d="M8.5 12h2"/><path d="M13.5 12h2"/><path d="M8.5 15.8h2"/><path d="M13.5 15.8h2"/>'),
    finance: svg('<path d="M4 19V5"/><path d="M4 19h16"/><path d="M7.5 15.5l3.5-4 3 2.6L19 8"/><path d="M15.5 8H19v3.5"/>'),
    stats: svg('<path d="M5 19V5"/><path d="M5 19h14"/><rect x="8.2" y="13" width="2.6" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="12.6" y="10" width="2.6" height="7" rx="1" fill="currentColor" stroke="none"/><rect x="17" y="7" width="2.6" height="10" rx="1" fill="currentColor" stroke="none"/>'),
    public: svg('<path d="M3.5 9.5L12 4l8.5 5.5"/><path d="M5 10.5h14"/><path d="M6.5 10.5v7"/><path d="M12 10.5v7"/><path d="M17.5 10.5v7"/><path d="M4 19.5h16"/>'),
    insurance: svg('<path d="M12 3.5l7 2.8v5.4c0 4.3-2.8 7.3-7 8.8-4.2-1.5-7-4.5-7-8.8V6.3l7-2.8Z"/><path d="M9 12l2.2 2.2L15.2 10"/>'),
  };

  const KIND_ICONS = {
    video: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="3.2"/><path d="M10 9.2v5.6l5-2.8-5-2.8Z" fill="currentColor" stroke="none"/>'),
    pdf: svg('<path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4"/><path d="M8.6 16.5h6.8"/><path d="M8.6 13h6.8"/>'),
    audio: svg('<path d="M4 12v0"/><path d="M7 9v6"/><path d="M10 6v12"/><path d="M13 8.5v7"/><path d="M16 5.5v13"/><path d="M19 10v4"/>'),
    image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4.5 17l4.8-4.4 3.4 3 2.6-2.2 4.2 3.8"/>'),
    file: svg('<path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 3.5v4h4"/><path d="M8.8 13h6.4"/><path d="M8.8 16.4h4.2"/>'),
  };

  const HERO_ART = `
  <svg viewBox="0 0 320 250" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="hWhite" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#d9d9d9"/></linearGradient>
      <linearGradient id="hGray" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#bdbdbd"/><stop offset="1" stop-color="#6b6b6b"/></linearGradient>
      <linearGradient id="hDark" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3a3a3a"/><stop offset="1" stop-color="#111111"/></linearGradient>
      <radialGradient id="hGlow" cx=".5" cy=".5" r=".5"><stop stop-color="#ffffff" stop-opacity=".2"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="164" cy="226" rx="112" ry="14" fill="#000" opacity=".5"/>
    <circle cx="238" cy="52" r="58" fill="url(#hGlow)"/>
    <g class="float-slower">
      <g transform="rotate(9 160 118)">
        <rect x="70" y="38" width="170" height="112" rx="24" fill="#ffffff" fill-opacity=".07" stroke="#ffffff" stroke-opacity=".28" stroke-width="1.5"/>
        <rect x="86" y="54" width="54" height="10" rx="5" fill="#ffffff" fill-opacity=".22"/>
        <rect x="86" y="74" width="112" height="8" rx="4" fill="#ffffff" fill-opacity=".13"/>
        <rect x="86" y="90" width="86" height="8" rx="4" fill="#ffffff" fill-opacity=".13"/>
      </g>
    </g>
    <g class="float-slow">
      <g transform="rotate(-6 158 122)">
        <rect x="62" y="52" width="176" height="114" rx="25" fill="url(#hGray)"/>
        <rect x="62" y="52" width="176" height="114" rx="25" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.5"/>
        <rect x="80" y="70" width="42" height="42" rx="14" fill="#ffffff" fill-opacity=".22"/>
        <path d="M92 92l7-9 5 6 4-4 6 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="134" y="74" width="82" height="10" rx="5" fill="#ffffff" fill-opacity=".75"/>
        <rect x="134" y="92" width="58" height="8" rx="4" fill="#ffffff" fill-opacity=".4"/>
        <rect x="80" y="126" width="136" height="10" rx="5" fill="#ffffff" fill-opacity=".2"/>
      </g>
    </g>
    <g class="float-slow" style="animation-delay:-2.6s">
      <g transform="rotate(3 160 138)">
        <rect x="54" y="76" width="184" height="118" rx="26" fill="url(#hWhite)"/>
        <rect x="54" y="76" width="184" height="118" rx="26" fill="none" stroke="#ffffff" stroke-width="1.5"/>
        <rect x="74" y="96" width="46" height="46" rx="15" fill="url(#hDark)"/>
        <path d="M97 108v22M88 122l9 9 9-9" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="132" y="100" width="84" height="11" rx="5.5" fill="#141414" fill-opacity=".86"/>
        <rect x="132" y="119" width="56" height="8" rx="4" fill="#141414" fill-opacity=".28"/>
        <rect x="74" y="156" width="86" height="20" rx="10" fill="#141414" fill-opacity=".1"/>
        <rect x="82" y="163" width="42" height="6" rx="3" fill="#141414" fill-opacity=".55"/>
        <circle cx="206" cy="164" r="14" fill="url(#hDark)" opacity=".92"/>
        <path d="M200 164l4 4 8-8" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </g>
    <g class="float-slower" style="animation-delay:-1s">
      <circle cx="52" cy="62" r="19" fill="url(#hGray)"/>
      <circle cx="48" cy="56" r="6" fill="#fff" fill-opacity=".35"/>
      <circle cx="270" cy="190" r="12" fill="url(#hDark)" opacity=".85"/>
      <circle cx="264" cy="28" r="21" fill="none" stroke="#ffffff" stroke-opacity=".25" stroke-width="6"/>
    </g>
  </svg>`;

  /* ------------------------------------------------------------ state -- */
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    user: null,
    content: null,
    contentError: false,
    view: 'home',
    subjectId: null,
    viewerOpen: false,
    viewerKey: '',
    docUrl: '',
    expired: false,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtSize(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n >= 1073741824) return (n / 1073741824).toFixed(2).replace(/\.?0+$/, '') + ' جيجا';
    if (n >= 1048576) return (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' ميجا';
    if (n >= 1024) return Math.round(n / 1024) + ' كيلو';
    return n + ' بايت';
  }

  function driveView(id) { return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`; }
  function drivePreview(id) { return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`; }

  function subjectData(id) {
    const meta = SUBJ_BY_ID[id] || { id, ar: 'مادة', base: '', mode: 'online', icon: 'cost', teacher: '' };
    const c = (state.content && state.content.courses && state.content.courses[id]) || {};
    return {
      ...meta,
      ar: c.ar || meta.ar,
      base: c.base || meta.base,
      mode: c.mode || meta.mode,
      teacher: c.teacher || meta.teacher,
      files: c.files || {},
      chapters: c.chapters || {},
    };
  }

  function courseCounts(id) {
    const s = subjectData(id);
    const files = Object.values(s.files);
    let chapters = 0;
    if (files.length) {
      const keys = Object.keys(s.chapters).filter((k) => k !== 'loose' && Object.values(s.files).some((f) => f.chapter === k));
      chapters = keys.length || 1;
    }
    return { files: files.length, chapters };
  }

  function kindsSummary(files) {
    const list = Object.values(files);
    if (!list.length) return 'لسه فاضية';
    const kinds = new Set(list.map((f) => f.kind || 'file'));
    if (kinds.has('video')) return 'شرح فيديو + ملفات';
    if (kinds.has('audio')) return 'ريكورد + ملفات';
    if (kinds.has('pdf')) return 'ملفات PDF';
    if (kinds.has('image')) return 'صور وسبورات';
    return 'ملفات ومذكرات';
  }

  /* -------------------------------------------------------------- api -- */
  async function api(path, { method = 'GET', body } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    const res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) {
      const err = new Error((data && (data.error || data.message)) || 'حدث خطأ غير متوقع');
      err.status = res.status;
      if (res.status === 401 && !path.startsWith('/api/auth') && state.token) sessionExpired();
      throw err;
    }
    return data;
  }

  /* ------------------------------------------------------------ toast -- */
  function toast(msg, type = 'info', ms = 4200) {
    const root = $('#toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const ic = type === 'success' ? ICON.check : type === 'error' ? ICON.alert : ICON.info;
    el.innerHTML = `${ic}<span>${esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 280);
    }, ms);
  }

  /* --------------------------------------------------------- session -- */
  function hideBoot() {
    const b = $('#boot');
    if (!b) return;
    b.classList.add('done');
    setTimeout(() => b.remove(), 380);
  }

  function sessionExpired() {
    if (state.expired) return;
    state.expired = true;
    state.token = '';
    state.user = null;
    state.content = null;
    localStorage.removeItem(TOKEN_KEY);
    closeViewer();
    showLogin();
    toast('انتهت الجلسة — سجّل الدخول من جديد', 'info');
  }

  function showLogin() {
    $('#app-view').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
    hideBoot();
    state.view = 'home';
    state.subjectId = null;
    setTimeout(() => { const u = $('#login-code'); if (u) u.focus(); }, 60);
  }

  async function doLogin(e) {
    e.preventDefault();
    const errEl = $('#login-error');
    const btn = $('#login-submit');
    const code = normCode($('#login-code').value);
    errEl.classList.add('hidden');
    if (!code) {
      errEl.textContent = 'اكتب كود التفعيل';
      errEl.classList.remove('hidden');
      return;
    }
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span>جاري الدخول…</span>';
    try {
      const r = await api('/api/auth', { method: 'POST', body: { action: 'login', code } });
      state.token = r.token;
      state.user = r.user;
      state.expired = false;
      localStorage.setItem(TOKEN_KEY, r.token);
      $('#login-code').value = '';
      await enterApp();
    } catch (err) {
      errEl.textContent = err.message || 'تعذّر تسجيل الدخول';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function logout() {
    state.token = '';
    state.user = null;
    state.content = null;
    state.contentError = false;
    state.view = 'home';
    state.subjectId = null;
    localStorage.removeItem(TOKEN_KEY);
    if (location.hash) history.replaceState(null, '', location.pathname);
    closeViewer();
    showLogin();
  }

  async function enterApp() {
    $('#login-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');
    const u = state.user || {};
    const code = formatCode(u.code || u.username || '');
    const codeEl = $('#user-code');
    if (codeEl) codeEl.textContent = code;
    const chip = $('#user-chip');
    if (chip) chip.title = 'كود التفعيل: ' + code;
    hideBoot();
    await loadContent(true).catch(() => {});
    applyRoute();
  }

  async function loadContent(silent = false) {
    try {
      const c = await api('/api/content');
      state.content = c;
      state.contentError = false;
      return c;
    } catch (e) {
      if (e.status === 401) throw e;
      if (!silent) toast('تعذّر تحميل المحتوى — جرّب تحديث الصفحة', 'error');
      if (!state.content) state.contentError = true;
      throw e;
    }
  }

  // My Lecture Online summary (teachers + their courses). Loaded once per session;
  // the section renders a skeleton while it's in flight.
  async function loadMlo(force = false) {
    if (mloState.data && !force) return mloState.data;
    if (mloState.loading) return null;
    mloState.loading = true;
    mloState.error = false;
    try {
      const data = await api('/api/content?platform=mlo');
      mloState.data = data;
      for (const t of data.teachers || []) {
        for (const c of t.courses || []) MLO_BY_ID[c.id] = { ...c, teacher: t.name, teacherTone: t.tone };
      }
      return data;
    } catch (e) {
      if (e.status === 401) throw e;
      mloState.error = true;
      return null;
    } finally {
      mloState.loading = false;
    }
  }

  async function loadMloCourse(id) {
    const data = await api(`/api/content?platform=mlo&course=${encodeURIComponent(id)}`);
    return data.course || null;
  }

  /* ---------------------------------------------------------- routing -- */
  function navigate(id) {
    const target = id ? `#/subject/${id}` : '#/';
    if (location.hash === target) {
      applyRoute();
    } else {
      location.hash = target;
    }
  }

  function navigateMlo(id) {
    const target = `#/mlo/${id}`;
    if (location.hash === target) applyRoute();
    else location.hash = target;
  }

  function applyRoute() {
    if (!state.user) return;
    const m = /^#\/subject\/(\d+)/.exec(location.hash || '');
    const mm = /^#\/mlo\/(\d+)/.exec(location.hash || '');
    if (m && SUBJ_BY_ID[m[1]]) {
      state.view = 'subject';
      state.subjectId = m[1];
      renderSubject(m[1]);
    } else if (mm) {
      state.view = 'mlo';
      state.subjectId = mm[1];
      renderMloSubject(mm[1]);
    } else {
      state.view = 'home';
      state.subjectId = null;
      renderHome();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderCurrent() {
    if (state.view === 'subject' && state.subjectId) renderSubject(state.subjectId);
    else if (state.view === 'mlo' && state.subjectId) renderMloSubject(state.subjectId);
    else renderHome();
  }

  /* ------------------------------------------------------------- home -- */
  function totalFiles() {
    if (!state.content || !state.content.courses) return 0;
    return Object.values(state.content.courses).reduce((n, c) => n + Object.keys(c.files || {}).length, 0);
  }

  function cardHTML(subj, idx) {
    const s = subjectData(subj.id);
    const counts = courseCounts(subj.id);
    const modeAr = subj.mode === 'online' ? 'أونلاين' : 'أوفلاين';
    const enLine = `${subj.base} · ${subj.mode === 'online' ? 'Online' : 'Offline'}`;
    return `
      <article class="course-card mode-${subj.mode}" data-id="${subj.id}" style="--i:${idx}" tabindex="0" role="button" aria-label="${esc(subj.ar)} ${modeAr}">
        <div class="card-top">
          <span class="icon-tile">${SUBJECT_ICONS[subj.icon] || SUBJECT_ICONS.cost}</span>
          <span class="card-tag"><i></i>${esc(kindsSummary(s.files))}</span>
        </div>
        <div class="card-body">
          <h3>${esc(s.ar)}</h3>
          <span class="card-en">${esc(enLine)}</span>
          ${s.teacher ? `<p class="card-teacher">${ICON.teacher}<span>${esc(s.teacher)}</span></p>` : ''}
        </div>
        <div class="card-stats">
          <div><strong>${counts.chapters}</strong><span>محاضرة</span></div>
          <i></i>
          <div><strong>${counts.files}</strong><span>ملف</span></div>
        </div>
        <div class="card-actions">
          <button type="button" class="btn btn-open" data-open="${subj.id}">فتح المادة</button>
        </div>
      </article>`;
  }

  function renderHome() {
    const home = $('#home-view');
    home.classList.remove('hidden');
    $('#subject-view').classList.add('hidden');

    if (!state.content) {
      home.innerHTML = `
        <div class="empty-panel" style="margin-top:30px">
          <div class="empty-3d">${ICON.refresh}</div>
          <h3>${state.contentError ? 'تعذّر تحميل المحتوى' : 'جاري التحميل…'}</h3>
          <p>${state.contentError ? 'تأكد من الاتصال بالإنترنت وحاول مرة أخرى.' : 'استنى لحظة وهتلاقي المواد هنا.'}</p>
          ${state.contentError ? '<button class="btn btn-pull btn-pull-lg" id="retry-content">إعادة المحاولة</button>' : ''}
        </div>
        <div id="mlo-section"></div>`;
      // My Lecture Online does not depend on the FCES content feed.
      renderMloSection();
      const retry = $('#retry-content');
      if (retry) retry.addEventListener('click', async () => {
        try { await loadContent(); renderHome(); } catch { /* ignore */ }
      });
      return;
    }

    const makeSection = (mode, title, sub, iconSvg) => {
      const list = SUBJECTS.filter((s) => s.mode === mode);
      return `
        <section class="group group-${mode}">
          <div class="group-head">
            <div class="group-title">
              <span class="group-orb">${iconSvg}</span>
              <div>
                <h2>${title}</h2>
                <p>${sub}</p>
              </div>
            </div>
            <span class="group-count">${list.length} مواد</span>
          </div>
          <div class="cards-grid">
            ${list.map((s, i) => cardHTML(s, i)).join('')}
          </div>
        </section>`;
    };

    const onlineIcon = svg('<path d="M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M10 9.4v5.2l4.6-2.6L10 9.4Z" fill="currentColor" stroke="none"/>');
    const offlineIcon = svg('<path d="M5 4.5h9.5L19 9v10.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19.5V6a1.5 1.5 0 0 1 1-1.5Z"/><path d="M14 4.5V9h4.5"/><path d="M8.5 13h7"/><path d="M8.5 16.5h4.5"/>');

    home.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <span class="hero-pill"><span class="pulse-dot"></span> <span dir="ltr" lang="en">Powered By RA7</span></span>
          <h1>أهلًا بيك <span>👋</span></h1>
          <p>مواد تجارة إنجليزي للفرقة التالتة الترم الأول</p>
          <div class="hero-stats">
            <div class="hstat"><strong>10</strong><span>مواد</span></div>
            <div class="hstat"><strong>5</strong><span>أونلاين</span></div>
            <div class="hstat"><strong>5</strong><span>أوفلاين</span></div>
            <div class="hstat"><strong>${totalFiles()}</strong><span>ملف متاح</span></div>
          </div>
        </div>
        <div class="hero-art">${HERO_ART}</div>
      </section>

      ${makeSection('online', 'أونلاين', 'شرح الفيديو والملفات — ذاكر في أي وقت', onlineIcon)}
      ${makeSection('offline', 'أوفلاين', 'ريكورد الحصص والسبورات والمذكرات', offlineIcon)}
      <div id="mlo-section"></div>
    `;
    // My Lecture Online is a separate platform: its own section under the FCES groups.
    renderMloSection();
  }

  /* ---------------------------------------------------------- subject -- */
  function chapterGroups(s) {
    const chapters = Object.entries(s.chapters || {}).map(([key, ch]) => ({
      key,
      title: ch.title || 'محاضرة',
      order: Number.isFinite(Number(ch.order)) ? Number(ch.order) : 0,
    }));
    chapters.sort((a, b) => a.order - b.order);
    const byKey = new Map(chapters.map((c) => [c.key, { ...c, files: [] }]));
    const allFiles = Object.entries(s.files || {}).map(([fid, f]) => ({ fid, ...f }));
    for (const f of allFiles) {
      let g = byKey.get(f.chapter);
      if (!g) {
        g = { key: f.chapter || 'other', title: f.chapter_title || 'ملفات', order: 9999, files: [] };
        byKey.set(g.key, g);
      }
      g.files.push(f);
    }
    const groups = Array.from(byKey.values())
      .map((g) => {
        g.files.sort((a, b) => Number(a.order || 0) - Number(b.order || 0) || String(a.title || '').localeCompare(String(b.title || ''), 'ar'));
        return g;
      })
      .filter((g) => g.files.length > 0);
    return groups;
  }

  function fileRowHTML(cid, f) {
    const kind = f.kind || 'file';
    const size = fmtSize(f.size);
    const label = KIND_LABEL[kind] || KIND_LABEL.file;
    const viewLabel = kind === 'video' ? 'مشاهدة' : kind === 'audio' ? 'تشغيل' : kind === 'image' ? 'عرض' : 'فتح';
    return `
      <div class="file-row" data-fid="${esc(f.fid)}" data-cid="${cid}" tabindex="0" role="button"
           data-search="${esc(((f.title || f.name || '') + ' ' + label).toLowerCase())}">
        <span class="file-icon kind-${esc(kind)}">${KIND_ICONS[kind] || KIND_ICONS.file}</span>
        <div class="file-main">
          <strong>${esc(f.title || f.name || 'ملف')}</strong>
          <small>${esc(label)}${size ? ' · ' + esc(size) : ''}</small>
        </div>
        <div class="file-actions">
          <button type="button" class="btn btn-view" data-view="${esc(f.fid)}">${ICON.play}<span>${viewLabel}</span></button>
          <a class="icon-btn drive-link" href="${esc(driveView(f.drive_id))}" target="_blank" rel="noopener" title="فتح في Google Drive" aria-label="فتح في Google Drive">${ICON.external}</a>
        </div>
      </div>`;
  }

  function renderSubject(id) {
    const home = $('#home-view');
    const box = $('#subject-view');
    home.classList.add('hidden');
    box.classList.remove('hidden');
    const s = subjectData(id);
    const groups = chapterGroups(s);
    const total = Object.values(s.files).length;
    const modeAr = s.mode === 'online' ? 'أونلاين' : 'أوفلاين';

    let bodyHTML = '';
    if (!total) {
      bodyHTML = `
        <div class="empty-panel">
          <div class="empty-3d">${ICON.cloudDown}</div>
          <h3>لسه مفيش محتوى في المادة دي</h3>
          <p>أول ما ينزل محتوى جديد للمادة دي هيظهر هنا تلقائيًا — ارجع تاني بعد شوية.</p>
        </div>`;
    } else {
      bodyHTML = `
        <div class="subject-tools">
          <label class="search-wrap">
            ${ICON.search}
            <input id="subject-search" type="search" placeholder="ابحث عن محاضرة أو ملف…" autocomplete="off" aria-label="بحث في المحتوى">
          </label>
        </div>
        <div class="chapters" id="chapters">
          ${groups.map((g, gi) => {
            const num = String(gi + 1).padStart(2, '0');
            return `
              <details class="chapter" open data-chapter>
                <summary>
                  <span class="ch-num">${num}</span>
                  <span class="ch-title">${esc(g.title)}</span>
                  <span class="ch-count">${g.files.length} ملف</span>
                  <span class="ch-chevron">${ICON.chevron}</span>
                </summary>
                <div class="file-list">
                  ${g.files.map((f) => fileRowHTML(id, f)).join('')}
                </div>
              </details>`;
          }).join('')}
          <div class="no-results hidden" id="no-results">مفيش نتائج مطابقة للبحث</div>
        </div>`;
    }

    box.innerHTML = `
      <div class="subject-view-wrap mode-${s.mode}">
        <div class="subject-top mode-${s.mode}">
          <button type="button" class="btn btn-soft btn-back" data-back>${ICON.arrow}<span>كل المواد</span></button>
        </div>
        <header class="subject-hero mode-${s.mode}">
          <div class="subject-icon">${SUBJECT_ICONS[s.icon] || SUBJECT_ICONS.cost}</div>
          <div class="subject-info">
            <span class="mode-pill">${modeAr}</span>
            <h1>${esc(s.ar)}</h1>
            <p class="subject-meta">
              <span>${esc(s.base)}${s.mode === 'online' ? ' · Online' : ' · Offline'}</span>
              ${s.teacher ? `<span>${ICON.teacher}${esc(s.teacher)}</span>` : ''}
              <span>${ICON.cloudDown}<span>${groups.length} محاضرة · ${total} ملف</span></span>
            </p>
          </div>
        </header>
        ${bodyHTML}
      </div>`;
  }

  /* ------------------------------------------------- My Lecture Online -- */
  // Separate platform from FCES: 3 instructor cards, each listing its courses.
  // Clicking a course opens its sections/lessons (videos + PDFs from Drive).
  const MLO_SUBJECT_ICONS = {
    cost: SUBJECT_ICONS.cost, finance: SUBJECT_ICONS.finance, stats: SUBJECT_ICONS.stats,
    public: SUBJECT_ICONS.public, insurance: SUBJECT_ICONS.insurance,
  };
  function mloCourseIcon(c) {
    const t = String((c && c.title) || '').toLowerCase();
    if (t.includes('cost')) return 'cost';
    if (t.includes('insurance')) return 'insurance';
    if (t.includes('statistic')) return 'stats';
    if (t.includes('finance')) return t.includes('public') ? 'public' : 'finance';
    return 'cost';
  }

  function mloTeacherCardHTML(t, idx) {
    const courses = t.courses || [];
    return `
      <article class="mlo-teacher tone-${esc(t.tone || 'gold')}" style="--i:${idx}">
        <div class="mlo-teacher-head">
          <span class="mlo-avatar">${ICON.teacher}</span>
          <div class="mlo-teacher-info">
            <h3>${esc(t.name)}</h3>
            ${t.en ? `<span class="mlo-teacher-en" dir="ltr" lang="en">${esc(t.en)}</span>` : ''}
          </div>
          <span class="mlo-count">${courses.length} مواد</span>
        </div>
        <div class="mlo-courses">
          ${courses.map((c) => `
            <button type="button" class="mlo-course" data-mlo="${esc(c.id)}">
              <span class="mlo-course-ic">${MLO_SUBJECT_ICONS[mloCourseIcon(c)] || MLO_SUBJECT_ICONS.cost}</span>
              <span class="mlo-course-main">
                <strong>${esc(c.title)}</strong>
                <small>${c.lessonsCount} درس${c.sectionsCount ? ` · ${c.sectionsCount} قسم` : ''}</small>
              </span>
              <span class="mlo-course-go">${ICON.arrow}</span>
            </button>`).join('')}
        </div>
      </article>`;
  }

  async function renderMloSection() {
    const host = $('#mlo-section');
    if (!host) return;
    if (!mloState.data && !mloState.loading) await loadMlo();
    const data = mloState.data;
    if (!data) {
      host.innerHTML = `
        <section class="group group-mlo">
          <div class="group-head">
            <div class="group-title">
              <span class="group-orb">${ICON.cloudDown}</span>
              <div>
                <h2>My Lecture Online</h2>
                <p>${mloState.error ? 'تعذّر تحميل محتوى My Lecture — اضغط إعادة المحاولة' : 'جاري تحميل مواد الدكاترة…'}</p>
              </div>
            </div>
          </div>
          ${mloState.error ? '<button class="btn btn-pull btn-pull-lg" id="retry-mlo">إعادة المحاولة</button>' : '<div class="mlo-skeleton"></div>'}
        </section>`;
      const retry = $('#retry-mlo');
      if (retry) retry.addEventListener('click', async () => { await loadMlo(true); renderMloSection(); });
      return;
    }
    const teachers = data.teachers || [];
    host.innerHTML = `
      <section class="group group-mlo">
        <div class="group-head">
          <div class="group-title">
            <span class="group-orb">${svg('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v14.5H6.5A2.5 2.5 0 0 0 4 21V6.5Z"/><path d="M4 21a2.5 2.5 0 0 1 0-5h16"/><path d="M8 8.5h8"/><path d="M8 12h5"/>')}</span>
            <div>
              <h2>My Lecture Online</h2>
              <p>محتوى الدكاترة — فيديوهات ومذكرات مرتبة حسب الأقسام</p>
            </div>
          </div>
          <span class="group-count">${teachers.length} دكاترة</span>
        </div>
        <div class="mlo-teachers">
          ${teachers.map((t, i) => mloTeacherCardHTML(t, i)).join('')}
        </div>
      </section>`;
  }

  function mloLessonRow(cid, l) {
    const kind = l.type === 'pdf' ? 'pdf' : 'video';
    const label = KIND_LABEL[kind];
    const size = fmtSize(l.size);
    const dead = !!l.unavailable;
    return `
      <div class="file-row ${dead ? 'is-dead' : ''}" data-fid="${esc(l.id)}" data-cid="${cid}" tabindex="${dead ? -1 : 0}" role="button"
           data-search="${esc(((l.title || '') + ' ' + label).toLowerCase())}">
        <span class="file-icon kind-${esc(kind)}">${KIND_ICONS[kind] || KIND_ICONS.file}</span>
        <div class="file-main">
          <strong>${esc(l.title || 'درس')}</strong>
          <small>${esc(label)}${size ? ' · ' + esc(size) : ''}${dead ? ' · غير متاح حاليًا' : ''}</small>
        </div>
        <div class="file-actions">
          ${dead
            ? '<span class="mlo-dead">غير متاح</span>'
            : `<button type="button" class="btn btn-view" data-view="${esc(l.id)}">${ICON.play}<span>${kind === 'video' ? 'مشاهدة' : 'فتح'}</span></button>
               ${l.drive_id ? `<a class="icon-btn drive-link" href="${esc(driveView(l.drive_id))}" target="_blank" rel="noopener" title="فتح في Google Drive" aria-label="فتح في Google Drive">${ICON.external}</a>` : ''}`}
        </div>
      </div>`;
  }

  function mloGroups(course) {
    const groups = (course.sections || []).map((sec) => ({
      title: sec.title || 'قسم',
      lessons: (sec.items || []).filter((l) => !l.hidden),
    })).filter((g) => g.lessons.length);
    groups.sort((a, b) => 0);
    return groups;
  }

  async function renderMloSubject(id) {
    const home = $('#home-view');
    const box = $('#subject-view');
    home.classList.add('hidden');
    box.classList.remove('hidden');
    const meta = MLO_BY_ID[id] || {};
    box.innerHTML = `
      <div class="subject-view-wrap mlo-view">
        <div class="subject-top">
          <button type="button" class="btn btn-soft btn-back" data-back>${ICON.arrow}<span>رجوع</span></button>
        </div>
        <header class="subject-hero mlo-hero">
          <div class="subject-icon">${MLO_SUBJECT_ICONS[mloCourseIcon(meta)] || MLO_SUBJECT_ICONS.cost}</div>
          <div class="subject-info">
            <span class="mode-pill mlo-pill">My Lecture Online</span>
            <h1>${esc(meta.title || 'مادة')}</h1>
            <p class="subject-meta">
              ${meta.teacher ? `<span>${ICON.teacher}${esc(meta.teacher)}</span>` : ''}
              <span>جاري التحميل…</span>
            </p>
          </div>
        </header>
        <div class="empty-panel"><div class="empty-3d">${ICON.refresh}</div><h3>جاري تحميل المحتوى…</h3></div>
      </div>`;
    let course;
    try {
      course = await loadMloCourse(id);
    } catch (e) {
      if (e.status === 401) return;
      box.innerHTML = `
        <div class="subject-view-wrap mlo-view">
          <div class="subject-top"><button type="button" class="btn btn-soft btn-back" data-back>${ICON.arrow}<span>رجوع</span></button></div>
          <div class="empty-panel">
            <div class="empty-3d">${ICON.alert}</div>
            <h3>تعذّر تحميل المادة</h3>
            <p>${esc(e.message || 'جرّب تاني بعد شوية')}</p>
          </div>
        </div>`;
      return;
    }
    if (!course) return;
    const groups = mloGroups(course);
    const total = groups.reduce((n, g) => n + g.lessons.length, 0);
    const videos = groups.reduce((n, g) => n + g.lessons.filter((l) => l.type !== 'pdf').length, 0);
    const pdfs = groups.reduce((n, g) => n + g.lessons.filter((l) => l.type === 'pdf').length, 0);

    let bodyHTML = '';
    if (!total) {
      bodyHTML = `
        <div class="empty-panel">
          <div class="empty-3d">${ICON.cloudDown}</div>
          <h3>لسه مفيش محتوى في المادة دي</h3>
          <p>أول ما ينزل محتوى جديد للمادة دي هيظهر هنا تلقائيًا — ارجع تاني بعد شوية.</p>
        </div>`;
    } else {
      bodyHTML = `
        <div class="subject-tools">
          <label class="search-wrap">
            ${ICON.search}
            <input id="subject-search" type="search" placeholder="ابحث عن محاضرة أو ملف…" autocomplete="off" aria-label="بحث في المحتوى">
          </label>
        </div>
        <div class="chapters" id="chapters">
          ${groups.map((g, gi) => {
            const num = String(gi + 1).padStart(2, '0');
            return `
              <details class="chapter" open data-chapter>
                <summary>
                  <span class="ch-num">${num}</span>
                  <span class="ch-title">${esc(g.title)}</span>
                  <span class="ch-count">${g.lessons.length} درس</span>
                  <span class="ch-chevron">${ICON.chevron}</span>
                </summary>
                <div class="file-list">
                  ${g.lessons.map((l) => mloLessonRow(id, l)).join('')}
                </div>
              </details>`;
          }).join('')}
          <div class="no-results hidden" id="no-results">مفيش نتائج مطابقة للبحث</div>
        </div>`;
    }

    box.innerHTML = `
      <div class="subject-view-wrap mlo-view">
        <div class="subject-top">
          <button type="button" class="btn btn-soft btn-back" data-back>${ICON.arrow}<span>كل المواد</span></button>
        </div>
        <header class="subject-hero mlo-hero">
          <div class="subject-icon">${MLO_SUBJECT_ICONS[mloCourseIcon(course)] || MLO_SUBJECT_ICONS.cost}</div>
          <div class="subject-info">
            <span class="mode-pill mlo-pill">My Lecture Online</span>
            <h1>${esc(course.title || 'مادة')}</h1>
            <p class="subject-meta">
              ${course.instructor ? `<span>${ICON.teacher}${esc(course.instructor)}</span>` : ''}
              <span>${esc(course.id ? `كود ${course.id}` : '')}</span>
              <span>${ICON.cloudDown}<span>${groups.length} قسم · ${videos} فيديو · ${pdfs} PDF</span></span>
            </p>
          </div>
        </header>
        ${bodyHTML}
      </div>`;
    // keep the active course around so the viewer can resolve a lesson
    mloState.course = course;
  }

  function filterSubject(query) {
    const q = String(query || '').trim().toLowerCase();
    const chapters = $$('#subject-view [data-chapter]');
    let visibleTotal = 0;
    chapters.forEach((ch) => {
      let shown = 0;
      $$('.file-row', ch).forEach((row) => {
        const hay = row.getAttribute('data-search') || '';
        const ok = !q || hay.includes(q);
        row.classList.toggle('hidden', !ok);
        if (ok) shown++;
      });
      ch.classList.toggle('hidden', shown === 0);
      if (q && shown > 0) ch.open = true;
      visibleTotal += shown;
    });
    const noRes = $('#no-results');
    if (noRes) noRes.classList.toggle('hidden', visibleTotal > 0 || chapters.length === 0);
  }

  /* ----------------------------------------------------------- viewer -- */
  // Every media kind is embedded straight from Google Drive's preview player,
  // so the bytes never pass through a Vercel Function (Fast Origin Transfer
  // quota stays ~0 and the link cannot be soft-blocked by media traffic).
  function openViewer(cid, fid) {
    const course = (state.content && state.content.courses && state.content.courses[cid]) || {};
    const f = (course.files || {})[fid];
    if (!f || !f.drive_id) return;
    const kind = f.kind || 'file';
    const id = f.drive_id;
    const title = f.title || f.name || 'ملف';
    const viewerKey = `${cid}:${fid}`;
    state.viewerKey = viewerKey;
    const modal = $('#viewer');
    const body = $('#viewer-body');
    const pill = $('#viewer-kind');

    $('#viewer-title').textContent = title;
    pill.textContent = KIND_LABEL[kind] || KIND_LABEL.file;
    pill.className = `kind-pill kind-${kind}`;
    const metaParts = [KIND_LABEL[kind] || 'ملف'];
    if (f.size) metaParts.push(fmtSize(f.size));
    $('#viewer-meta').textContent = metaParts.join(' · ');
    $('#viewer-drive').href = driveView(id);

    body.className = 'viewer-body';
    if (state.docUrl) { try { URL.revokeObjectURL(state.docUrl); } catch { /* ignore */ } state.docUrl = ''; }
    if (kind === 'image') {
      body.classList.add('image-mode');
      body.innerHTML = `<img id="viewer-img" src="https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w2000" alt="${esc(title)}" loading="eager">`;
      const img = $('#viewer-img');
      img.addEventListener('error', () => {
        if (!img.dataset.fb) {
          img.dataset.fb = '1';
          img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w2000`;
        } else {
          body.innerHTML = `<div class="viewer-loading">تعذّر عرض الصورة — <a href="${esc(driveView(id))}" target="_blank" rel="noopener" style="color:#7be9d6">افتحها في Google Drive</a></div>`;
        }
      });
    } else if (kind === 'audio') {
      body.classList.add('drive-mode');
      body.innerHTML = `
        <iframe src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>
        <div class="video-fallback"><span>لو المشغل مش شغال —</span><a href="${esc(driveView(id))}" target="_blank" rel="noopener">افتح الريكورد في Google Drive</a></div>`;
    } else if (kind === 'video') {
      body.classList.add('drive-mode');
      body.innerHTML = `
        <iframe src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>
        <div class="video-fallback"><span>لو المشغل مش شغال —</span><a href="${esc(driveView(id))}" target="_blank" rel="noopener">افتح الفيديو في Google Drive</a></div>`;
    } else if (kind === 'pdf') {
      body.classList.add('doc-mode');
      body.innerHTML = `<iframe class="pdf-frame" src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>`;
    } else if (kind === 'file') {
      body.classList.add('doc-mode');
      body.innerHTML = `<iframe class="pdf-frame" src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>`;
    } else {
      body.innerHTML = `<div class="viewer-loading">افتح الملف من Google Drive</div>`;
    }

    modal.classList.remove('hidden');
    state.viewerOpen = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const btn = $('#viewer-close'); if (btn) btn.focus(); }, 30);
  }

  // My Lecture Online lesson: play from Drive when the puller backed it up, else
  // the upstream lesson URL (same-origin rules as the catalog projection).
  function openMloViewer(cid, fid) {
    const course = mloState.course && String(mloState.course.id) === String(cid) ? mloState.course : null;
    if (!course) return;
    let lesson = null;
    for (const sec of course.sections || []) {
      for (const it of sec.items || []) if (String(it.id) === String(fid)) lesson = it;
    }
    if (!lesson || lesson.unavailable) return;
    const kind = lesson.type === 'pdf' ? 'pdf' : 'video';
    const id = lesson.drive_id || '';
    const src = lesson.src || '';
    const title = lesson.title || 'درس';
    const modal = $('#viewer');
    const body = $('#viewer-body');
    const pill = $('#viewer-kind');
    state.viewerKey = `mlo:${cid}:${fid}`;
    $('#viewer-title').textContent = title;
    pill.textContent = KIND_LABEL[kind] || KIND_LABEL.file;
    pill.className = `kind-pill kind-${kind}`;
    const metaParts = [KIND_LABEL[kind] || 'ملف'];
    if (lesson.size) metaParts.push(fmtSize(lesson.size));
    $('#viewer-meta').textContent = metaParts.join(' · ');
    const driveBtn = $('#viewer-drive');
    if (id) { driveBtn.href = driveView(id); driveBtn.classList.remove('hidden'); }
    else { driveBtn.classList.add('hidden'); driveBtn.removeAttribute('href'); }
    body.className = 'viewer-body';
    if (kind === 'video' && id) {
      body.classList.add('drive-mode');
      body.innerHTML = `
        <iframe src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>
        <div class="video-fallback"><span>لو المشغل مش شغال —</span><a href="${esc(driveView(id))}" target="_blank" rel="noopener">افتح الفيديو في Google Drive</a></div>`;
    } else if (kind === 'pdf' && id) {
      body.classList.add('doc-mode');
      body.innerHTML = `<iframe class="pdf-frame" src="${drivePreview(id)}" allow="autoplay; fullscreen" allowfullscreen title="${esc(title)}"></iframe>`;
    } else if (kind === 'video' && src) {
      body.classList.add('video-mode');
      body.innerHTML = `
        <video controls playsinline preload="metadata" src="${esc(src)}" title="${esc(title)}"></video>
        <div class="video-fallback"><span>لو الفيديو مش شغال —</span><a href="${esc(src)}" target="_blank" rel="noopener">افتح الفيديو</a></div>`;
    } else if (kind === 'pdf' && src) {
      body.classList.add('doc-mode');
      body.innerHTML = `<iframe class="pdf-frame" src="${esc(src)}" title="${esc(title)}"></iframe>`;
    } else {
      body.innerHTML = `<div class="viewer-loading">الملف غير متاح حاليًا</div>`;
    }
    modal.classList.remove('hidden');
    state.viewerOpen = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => { const btn = $('#viewer-close'); if (btn) btn.focus(); }, 30);
  }

  function closeViewer() {
    const modal = $('#viewer');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    const body = $('#viewer-body');
    body.innerHTML = '';
    body.className = 'viewer-body';
    if (state.docUrl) { try { URL.revokeObjectURL(state.docUrl); } catch { /* ignore */ } state.docUrl = ''; }
    state.viewerKey = '';
    state.viewerOpen = false;
    document.body.style.overflow = '';
  }

  /* ----------------------------------------------------------- events -- */
  function bindGlobal() {
    $('#login-form').addEventListener('submit', doLogin);
    const codeInp = $('#login-code');
    if (codeInp) {
      codeInp.addEventListener('input', () => {
        const pos = codeInp.selectionStart;
        const up = codeInp.value.toUpperCase();
        if (up !== codeInp.value) {
          codeInp.value = up;
          try { codeInp.setSelectionRange(pos, pos); } catch { /* ignore */ }
        }
      });
    }
    $('#logout-btn').addEventListener('click', logout);
    $('#home-brand').addEventListener('click', () => navigate(null));
    $('#viewer-close').addEventListener('click', closeViewer);
    $('#viewer').addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeViewer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.viewerOpen) closeViewer();
      if (e.key === 'Enter' && !state.viewerOpen && e.target && e.target.classList && e.target.classList.contains('file-row')) {
        e.preventDefault();
        openViewer(e.target.getAttribute('data-cid'), e.target.getAttribute('data-fid'));
      }
      if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('course-card')) {
        const id = e.target.getAttribute('data-id');
        if (id) navigate(id);
      }
    });

    // home delegation
    $('#home-view').addEventListener('click', (e) => {
      const mlo = e.target.closest('[data-mlo]');
      if (mlo) { navigateMlo(mlo.getAttribute('data-mlo')); return; }
      const card = e.target.closest('.course-card');
      if (card) navigate(card.getAttribute('data-id'));
    });

    // subject delegation
    const subj = $('#subject-view');
    subj.addEventListener('click', (e) => {
      if (e.target.closest('a.drive-link')) return;
      if (e.target.closest('[data-back]')) { navigate(null); return; }
      const row = e.target.closest('.file-row');
      if (!row) return;
      const cid = row.getAttribute('data-cid');
      const fid = row.getAttribute('data-fid');
      if (row.closest('.mlo-view')) openMloViewer(cid, fid);
      else openViewer(cid, fid);
    });
    subj.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'subject-search') filterSubject(e.target.value);
    });
    subj.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('file-row')) {
        e.preventDefault();
        const row = e.target;
        const cid = row.getAttribute('data-cid');
        const fid = row.getAttribute('data-fid');
        if (row.closest('.mlo-view')) openMloViewer(cid, fid);
        else openViewer(cid, fid);
      }
    });

    window.addEventListener('hashchange', () => {
      if (state.user) applyRoute();
    });
  }

  /* ------------------------------------------------------------- boot -- */
  async function boot() {
    bindGlobal();
    if (state.token) {
      try {
        const me = await api('/api/auth', { method: 'POST', body: { action: 'me' } });
        state.user = me.user;
        await enterApp();
        return;
      } catch {
        state.token = '';
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    showLogin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
