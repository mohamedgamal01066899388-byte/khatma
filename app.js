/* ختمة اليوم — app
   Vanilla ES module, no build step. Data comes from ./data/pages.json
   (604 Madinah pages: juz, surah segments, image file) and ./assets/juzNN.js
   (ayah text for the text view). Everything else is real state kept on the device. */

const TOTAL_PAGES = 604;
const TOTAL_DAYS = 30;
const RING_R = 52;
const RING_C = 2 * Math.PI * RING_R;
const AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const ar = (v) => String(v).replace(/[0-9]/g, (d) => AR[+d]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const K = {
  days: 'khatma.days.v1',
  read: 'khatma.read.v1',
  font: 'khatma.font.v1',
  night: 'khatma.night.v1',
  bookmark: 'khatma.bookmark.v1',
  pos: 'khatma.pos.v1',
};

const mem = {};
function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch (e) {
    return key in mem ? mem[key] : fallback;
  }
}
function lsSet(key, value) {
  mem[key] = value;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

const S = { days: new Set(), read: {}, font: 'md', night: false, bookmark: null, pos: null };
let D = null;
let storageOk = true;
let installPrompt = null;
const juzCache = new Map();

/* ---------- dates ---------- */
function isoDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const todayKey = () => isoDate(new Date());

function hijri(date) {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura-nu-arab', {
      weekday: 'long', day: 'numeric', month: 'long',
    }).format(date);
  } catch (e) {
    return new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  }
}

/* ---------- state ---------- */
function loadState() {
  const days = lsGet(K.days, []);
  if (Array.isArray(days)) days.forEach((d) => { if (d >= 1 && d <= TOTAL_DAYS) S.days.add(d); });
  const read = lsGet(K.read, null);
  if (read && typeof read === 'object' && !Array.isArray(read)) S.read = read;
  const font = lsGet(K.font, 'md');
  S.font = ['sm', 'md', 'lg'].includes(font) ? font : 'md';
  S.night = !!lsGet(K.night, false);
  const bm = Number(lsGet(K.bookmark, 0));
  S.bookmark = bm >= 1 && bm <= TOTAL_PAGES ? bm : null;
  const pos = lsGet(K.pos, null);
  if (pos && Number.isFinite(pos.page)) S.pos = pos;
  migrate();
  try { localStorage.setItem('khatma.probe', '1'); localStorage.removeItem('khatma.probe'); }
  catch (e) { storageOk = false; }
}

// The first build only stored whole days. Carry those pages into the page log once,
// so an existing reader keeps the progress he already made.
function migrate() {
  if (lsGet(K.read, null) !== null) return;
  if (!S.days.size || !D) return;
  const t = todayKey();
  S.days.forEach((d) => {
    const [a, b] = D.plan[d - 1];
    for (let p = a; p <= b; p++) if (!S.read[p]) S.read[p] = t;
  });
  lsSet(K.read, S.read);
}

/* ---------- derived numbers (all from real marks) ---------- */
const pagesRead = () => Object.keys(S.read).length;
function countsByDate() {
  const m = {};
  for (const p in S.read) {
    const d = S.read[p];
    if (typeof d === 'string') m[d] = (m[d] || 0) + 1;
  }
  return m;
}
function lastWeek() {
  const c = countsByDate();
  const out = [];
  const base = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
    out.push({ key: isoDate(d), date: d, count: c[isoDate(d)] || 0 });
  }
  return out;
}
function streak() {
  const c = countsByDate();
  const d = new Date();
  let n = 0;
  if (!c[isoDate(d)]) {
    d.setDate(d.getDate() - 1);
    if (!c[isoDate(d)]) return 0;
  }
  while (c[isoDate(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
const activeDays = () => Object.keys(countsByDate()).length;
const avgPerDay = () => (activeDays() ? Math.round(pagesRead() / activeDays()) : 0);

function dayOfPage(p) {
  for (let i = 0; i < D.plan.length; i++) if (p >= D.plan[i][0] && p <= D.plan[i][1]) return i + 1;
  return TOTAL_DAYS;
}
function dayReadCount(d) {
  const [a, b] = D.plan[d - 1];
  let n = 0;
  for (let p = a; p <= b; p++) if (S.read[p]) n++;
  return n;
}
function currentDay() {
  for (let d = 1; d <= TOTAL_DAYS; d++) if (!S.days.has(d)) return d;
  return TOTAL_DAYS;
}
function firstUnreadPage() {
  for (let p = 1; p <= TOTAL_PAGES; p++) if (!S.read[p]) return p;
  return TOTAL_PAGES;
}
function resumePage() {
  if (S.pos && S.pos.page) return clamp(S.pos.page, 1, TOTAL_PAGES);
  if (S.bookmark) return S.bookmark;
  return firstUnreadPage();
}
const juzOf = (p) => D.pages[p - 1].j;

/* ---------- actions ---------- */
function markPage(p) {
  if (S.read[p]) return;
  S.read[p] = todayKey();
  lsSet(K.read, S.read);
}
function setPos(p) {
  S.pos = { page: p, at: Date.now() };
  lsSet(K.pos, S.pos);
}
function toggleDay(d) {
  if (S.days.has(d)) {
    S.days.delete(d);
  } else {
    S.days.add(d);
    const [a, b] = D.plan[d - 1];
    const t = todayKey();
    for (let p = a; p <= b; p++) if (!S.read[p]) S.read[p] = t;
    lsSet(K.read, S.read);
  }
  lsSet(K.days, [...S.days].sort((x, y) => x - y));
}
function setFont(f) {
  S.font = f;
  lsSet(K.font, f);
}
function setNight(on) {
  S.night = !!on;
  lsSet(K.night, S.night);
  document.getElementById('app').classList.toggle('is-night', S.night);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', S.night ? '#0A1A16' : '#07322A');
}
function setBookmark(p) {
  S.bookmark = p;
  lsSet(K.bookmark, p);
}
function resetAll() {
  S.days.clear();
  S.read = {};
  S.bookmark = null;
  S.pos = null;
  lsSet(K.days, []);
  lsSet(K.read, {});
  lsSet(K.bookmark, null);
  lsSet(K.pos, null);
}

/* ---------- icons ---------- */
const svg = (d, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  home: svg('<path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.2v-6.2H9.2V21H5a1 1 0 0 1-1-1z"/>'),
  book: svg('<path d="M12 6.6C10.4 5.1 8.3 4.5 5 4.5v13c3.3 0 5.4.6 7 2.1 1.6-1.5 3.7-2.1 7-2.1v-13c-3.3 0-5.4.6-7 2.1z"/><path d="M12 6.6v13"/>'),
  ring: svg('<circle cx="12" cy="12" r="8.3"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>'),
  user: svg('<circle cx="12" cy="8.4" r="3.6"/><path d="M5.2 20c.9-3.4 3.5-5.2 6.8-5.2s5.9 1.8 6.8 5.2"/>'),
  back: svg('<path d="M9.5 6 15.5 12l-6 6"/>'),
  chevL: svg('<path d="M14.5 6 8.5 12l6 6"/>'),
  share: svg('<path d="M12 15.2V4.2"/><path d="M8.6 7.6 12 4.2l3.4 3.4"/><path d="M5.6 12.6V19a1 1 0 0 0 1 1h10.8a1 1 0 0 0 1-1v-6.4"/>'),
  moon: svg('<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z"/>'),
  bookmark: svg('<path d="M6.6 4.6h10.8a1 1 0 0 1 1 1V21L12 16.7 5.6 21V5.6a1 1 0 0 1 1-1z"/>'),
  text: svg('<path d="M4.6 19 12 5.2 19.4 19"/><path d="M7.6 14h8.8"/>'),
  lines: svg('<path d="M5 7h14"/><path d="M5 12h14"/><path d="M5 17h9"/>'),
  arch: `<svg viewBox="0 0 100 130" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"><path d="M8 128V52C8 26 27 6 50 6s42 20 42 46v76"/><path d="M21 128V54c0-19 13-32 29-32s29 13 29 32v74"/><path d="M50 34v18"/><circle cx="50" cy="30" r="4"/><path d="M34 128V60c0-9 7-16 16-16s16 7 16 16v68"/></svg>`,
  check: svg('<path d="M5 12.6 9.6 17 19 7.2"/>'),
  play: svg('<path d="M8.4 5.6v12.8L18 12z"/>'),
  install: svg('<path d="M12 4v10.2"/><path d="M8.2 10.8 12 14.4l3.8-3.6"/><path d="M5 19.4h14"/>'),
  trash: svg('<path d="M4.4 7h15.2"/><path d="M9.6 7V4.6h4.8V7"/><path d="M6.6 7l1 13h8.8l1-13"/>'),
  star: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M12 3.4 14.2 9.4 20.4 9.6 15.5 13.5 17.3 19.5 12 16 6.7 19.5 8.5 13.5 3.6 9.6 9.8 9.4z"/></svg>',
};

/* ---------- small pieces ---------- */
let gradSeq = 0;
function ring(pct, big) {
  const id = 'gg' + (++gradSeq);
  const off = RING_C * (1 - clamp(pct, 0, 100) / 100);
  return `<div class="ring ${big ? 'ring-big' : ''}">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#E8C96A"/><stop offset="100%" stop-color="#C9A227"/>
      </linearGradient></defs>
      <circle class="ring-bg" cx="60" cy="60" r="${RING_R}"/>
      <circle class="ring-fg" cx="60" cy="60" r="${RING_R}" stroke="url(#${id})"
        stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
        transform="rotate(-90 60 60)"/>
    </svg>
    <div class="ring-label">
      <span class="ring-pct">${ar(Math.round(pct))}٪</span>
      <span class="ring-sub">${ar(pagesRead())} / ${ar(TOTAL_PAGES)}</span>
    </div>
  </div>`;
}

const WD = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
function chart() {
  const week = lastWeek();
  const max = Math.max(1, ...week.map((d) => d.count));
  const today = todayKey();
  const bars = week.map((d) => {
    const h = d.count ? Math.max(6, Math.round((d.count / max) * 100)) : 3;
    const isToday = d.key === today;
    return `<div class="bar-col ${isToday ? 'is-today' : ''} ${d.count ? '' : 'is-zero'}" title="${ar(d.count)} صفحة">
      <div class="bar-wrap"><div class="bar-v" style="height:${h}%"></div></div>
      <span class="lbl">${WD[d.date.getDay()]}</span>
    </div>`;
  }).join('');
  const total = week.reduce((s, d) => s + d.count, 0);
  return `<div class="chart">${bars}</div>
    <p class="chart-empty">${total ? `قريت ${ar(total)} صفحة في آخر ٧ أيام` : 'لسه مفيش قراءة مسجّلة الأسبوع ده. افتح المصحف واقرا أول صفحة.'}</p>`;
}

function stats3() {
  const remaining = TOTAL_PAGES - pagesRead();
  return `<div class="stats3">
    <div class="stat"><div class="v">${ar(remaining)}</div><div class="k">الصفحات المتبقية</div></div>
    <div class="stat gold"><div class="v">${ar(streak())}</div><div class="k">أيام متواصلة</div></div>
    <div class="stat"><div class="v">${ar(avgPerDay())}</div><div class="k">المتوسط اليومي</div></div>
  </div>`;
}

const credit = `<footer class="credit"><span class="orn">✦ ✦ ✦</span>تابع صفحة فيسبوك محمد بن جمال</footer>`;

function dayTitle(d) {
  const s = D.days[d - 1].surah;
  return s.includes(' إلى ') ? `من ${s}` : `سورة ${s}`;
}

/* ---------- screens ---------- */
function screenHome() {
  const pct = (pagesRead() / TOTAL_PAGES) * 100;
  const d = currentDay();
  const info = D.days[d - 1];
  const inDay = dayReadCount(d);
  const dayPct = Math.round((inDay / info.pages) * 100);
  const done = S.days.has(d);
  const remaining = TOTAL_PAGES - pagesRead();
  const avg = avgPerDay();
  const estDays = avg > 0 ? Math.ceil(remaining / avg) : 0;
  let projection = 'لسه محتاجين نقطة بداية';
  if (estDays > 0) {
    const f = new Date();
    f.setDate(f.getDate() + estDays);
    projection = `المتوقع تختم حوالي ${hijri(f)}`;
  } else if (remaining === 0) {
    projection = 'مبروك، ختمت القرآن كله';
  }

  return `
  <div class="top-row">
    <div class="brand-wrap">
      <p class="brand"><span class="star">${ICON.star}</span> ختمة اليوم</p>
      <p class="tagline">مصحفك. رفيقك حتى تتمّ الختمة</p>
    </div>
    <div class="avatar" aria-hidden="true">م</div>
  </div>
  <div class="greet-wrap">
    <p class="greet-salam">السلام عليكم ورحمة الله</p>
    <p class="greet">أهلاً بك في ختمتك</p>
  </div>

  <section class="card-green" aria-label="ورد اليوم">
    <span class="wird-orn" aria-hidden="true">${ICON.arch}</span>
    <div class="eyebrow"><span class="dot"></span> ورد اليوم</div>
    <p class="day-no">اليوم ${ar(d)} من ${ar(TOTAL_DAYS)} · الجزء ${ar(info.juz)}</p>
    <h2 class="wird-title">${dayTitle(d)}</h2>
    <p class="wird-meta">${info.ayah}</p>
    <p class="wird-pages">صفحة ${ar(info.p1)} إلى ${ar(info.p2)}</p>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${info.pages}" aria-valuenow="${inDay}"
         aria-label="صفحات ورد اليوم"><i style="width:${dayPct}%"></i></div>
    <div class="bar-line"><span>${ar(inDay)} من ${ar(info.pages)} صفحة</span><b>${ar(dayPct)}٪</b></div>
    <div class="wird-actions">
      <button class="btn btn-gold" data-act="read" data-page="${S.pos && S.pos.page ? S.pos.page : info.p1}">
        ${ICON.play} متابعة القراءة
      </button>
      <button class="done-chip ${done ? 'is-done' : ''}" data-act="toggle-day" data-day="${d}"
        aria-pressed="${done}">${done ? ICON.check : '○'} ${done ? 'الورد خلص' : 'علّمه كمنتهي'}</button>
    </div>
  </section>
  ${offlineHome()}

  <div class="sec-head">
    <h2 class="sec-title">متابعة الختمة</h2>
    <a class="sec-link" href="#/stats">عرض الكل ${ICON.chevL}</a>
  </div>
  <section class="card card-pad" aria-label="تقدمك">
    <div class="ring-row">
      ${ring(pct)}
      <div class="ring-text">
        <h3>أنجزت ${ar(pagesRead())} من ${ar(TOTAL_PAGES)} صفحة</h3>
        <p>يبقى ${ar(remaining)} صفحة<br><span class="proj">${projection}</span></p>
      </div>
    </div>
    ${stats3()}
  </section>

  <div class="sec-head"><h2 class="sec-title">تقدّمك هذا الأسبوع</h2></div>
  <section class="card chart-card">${chart()}</section>
  ${credit}`;
}
/* ---------- stats screen ---------- */
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
  'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر',
  'التاسع عشر', 'العشرون', 'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون',
  'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];

function screenStats() {
  const read = pagesRead();
  const pct = (read / TOTAL_PAGES) * 100;
  const remaining = TOTAL_PAGES - read;
  const avg = avgPerDay();
  const estDays = avg > 0 ? Math.ceil(remaining / avg) : 0;
  const cur = resumePage();
  const j = juzOf(cur);
  const [jStart, jEnd] = D.plan[j - 1];
  const jPct = Math.round(((cur - jStart + 1) / (jEnd - jStart + 1)) * 100);
  const curDay = currentDay();

  const cells = D.days.map((info) => {
    const done = S.days.has(info.d);
    return `<button class="day-cell ${done ? 'is-done' : ''} ${info.d === curDay ? 'is-current' : ''}"
      data-act="open-day" data-day="${info.d}" aria-label="اليوم ${ar(info.d)}، صفحة ${ar(info.p1)} إلى ${ar(info.p2)}${done ? '، منتهي' : ''}">
      <span class="tick">✓</span>
      <span class="day-num">${ar(info.d)}</span>
      <span class="day-pages" dir="ltr"><bdi>${ar(info.p1)}</bdi><em>–</em><bdi>${ar(info.p2)}</bdi></span>
    </button>`;
  }).join('');

  return `
  <div class="top-row">
    <p class="brand"><span class="star">${ICON.star}</span> ختمتي</p>
    <div class="avatar" aria-hidden="true">م</div>
  </div>

  <section class="card-green" aria-label="ملخص الختمة">
    <div class="ring-row">
      ${ring(pct, true)}
      <div class="ring-text">
        <h3 style="color:#FFF8E7">ختمة القرآن الكريم</h3>
        <p style="color:rgba(246,239,223,.8)">${ar(read)} من ${ar(TOTAL_PAGES)} صفحة<br>
        ${remaining === 0 ? 'تقبل الله، ختمت المصحف كله' : `باقي ${ar(remaining)} صفحة${estDays ? ` · حوالي ${ar(estDays)} يوم` : ''}`}</p>
      </div>
    </div>
    <div class="wird-actions">
      <button class="btn btn-gold btn-block" data-act="read" data-page="${cur}">${ICON.play} واصل القراءة اليوم</button>
    </div>
  </section>

  ${stats3()}

  <div class="sec-head"><h2 class="sec-title">تقدّم هذا الأسبوع</h2></div>
  <section class="card chart-card">${chart()}</section>

  <div class="sec-head"><h2 class="sec-title">الجزء الحالي</h2></div>
  <section class="card card-pad">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
      <div>
        <p style="font-family:var(--font-naskh);font-size:18px;font-weight:700">الجزء ${ORD[j - 1]}</p>
        <p class="muted" style="font-size:12px;margin-top:3px">صفحة ${ar(cur)} · ${ar(jPct)}٪ من الجزء</p>
      </div>
      <button class="btn btn-soft btn-sm" data-act="read" data-page="${jStart}">افتح الجزء</button>
    </div>
    <div class="bar" style="background:var(--green-100)" role="progressbar" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${jPct}" aria-label="تقدم الجزء"><i style="width:${jPct}%"></i></div>
  </section>

  <div class="sec-head">
    <h2 class="sec-title">خطة الثلاثين يومًا</h2>
    <span class="sec-link">${ar(S.days.size)} من ${ar(TOTAL_DAYS)} يوم</span>
  </div>
  <section class="plan-grid" aria-label="أيام الختمة">${cells}</section>
  <p class="muted" style="font-size:11.5px;margin:10px 2px 0;line-height:1.7">
    دوس على اليوم يفتحلك صفحاته، وعلّمه كمنتهي من جوّه المصحف أو من كارت ورد اليوم.
  </p>
  ${credit}`;
}

/* ---------- account screen ---------- */
function isIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}
const FONT_LABEL = { sm: 'صغير', md: 'متوسط', lg: 'كبير' };
let confirmReset = false;

function screenAccount() {
  if (!offlineBusy) { offlineBusy = true; refreshOfflineCount().finally(() => { offlineBusy = false; }); }
  const read = pagesRead();
  const pct = Math.round((read / TOTAL_PAGES) * 100);
  const standalone = isStandalone();
  const ios = isIOS();

  let installBlock = '';
  if (standalone) {
    installBlock = `<div class="row"><div class="row-main">
        <p class="row-title">التطبيق مثبّت</p>
        <p class="row-sub">بتفتحه من أيقونته على الشاشة الرئيسية.</p></div>
        <div class="row-side" style="color:var(--gold)">${ICON.check}</div></div>`;
  } else if (ios) {
    installBlock = `<div class="row" style="display:block">
      <p class="row-title" style="margin-bottom:8px">ثبّت التطبيق على الآيفون</p>
      <div class="ios-hint">
        <span class="share-ico">${ICON.share}</span>
        <span>دوس على زرار المشاركة في سفاري، وبعدها اختار <b>«إضافة إلى الشاشة الرئيسية»</b>. هتلاقي أيقونة ختمة اليوم مع تطبيقاتك.</span>
      </div></div>`;
  } else if (installPrompt) {
    installBlock = `<div class="row"><div class="row-main">
        <p class="row-title">ثبّت التطبيق</p>
        <p class="row-sub">يفتح لوحده من غير المتصفح، ويشتغل من غير نت بعد أول مرة.</p></div>
        <div class="row-side"><button class="btn btn-green btn-sm" data-act="install">${ICON.install} تثبيت</button></div></div>`;
  } else {
    installBlock = `<div class="row"><div class="row-main">
        <p class="row-title">تثبيت التطبيق</p>
        <p class="row-sub">افتح الصفحة في كروم على الموبايل، ومن القائمة ⋮ اختار «تثبيت التطبيق».</p></div></div>`;
  }

  const bookmarkRow = S.bookmark
    ? `<div class="row">
        <div class="row-main"><p class="row-title">العلامة</p><p class="row-sub">محفوظة على صفحة ${ar(S.bookmark)}</p></div>
        <div class="row-side">
          <button class="btn btn-soft btn-sm" data-act="bookmark-go">روح لها</button>
          <button class="icon-btn" data-act="bookmark-clear" aria-label="امسح العلامة">${ICON.trash}</button>
        </div></div>`
    : `<div class="row"><div class="row-main">
        <p class="row-title">العلامة</p>
        <p class="row-sub">مفيش علامة. من جوّه المصحف دوس «علامة» على أي صفحة.</p></div></div>`;

  return `
  <div class="top-row">
    <p class="brand"><span class="star">${ICON.star}</span> حسابي</p>
  </div>

  <section class="card">
    <div class="profile">
      <div class="avatar" aria-hidden="true">م</div>
      <div style="min-width:0">
        <p class="profile-name">محمد جمال</p>
        <p class="profile-sub">ختمة اليوم · ${ar(read)} من ${ar(TOTAL_PAGES)} صفحة (${ar(pct)}٪)</p>
      </div>
    </div>
  </section>

  <div class="sec-head"><h2 class="sec-title">قراءة المصحف</h2></div>
  <section class="card">
    <div class="rows">
      <div class="row">
        <div class="row-main"><p class="row-title">حجم خط النص</p><p class="row-sub">بيتحكم في وضع النص جوّه المصحف.</p></div>
        <div class="row-side"><div class="seg" role="group" aria-label="حجم الخط">
          ${['sm', 'md', 'lg'].map((f) => `<button data-act="font-set" data-font="${f}" class="${S.font === f ? 'is-on' : ''}"
            aria-pressed="${S.font === f}">${FONT_LABEL[f]}</button>`).join('')}
        </div></div>
      </div>
      <div class="row">
        <div class="row-main"><p class="row-title">الوضع الليلي</p><p class="row-sub">ألوان أهدأ للقراءة بالليل.</p></div>
        <div class="row-side"><button class="switch ${S.night ? 'is-on' : ''}" data-act="night"
          role="switch" aria-checked="${S.night}" aria-label="الوضع الليلي"></button></div>
      </div>
      ${bookmarkRow}
    </div>
  </section>

  <div class="sec-head"><h2 class="sec-title">التطبيق</h2></div>
  <section class="card">
    <div class="rows">
      ${installBlock}
      <div class="row">
        <div class="row-main"><p class="row-title">علاماتك على الجهاز</p>
          <p class="row-sub">${storageOk
            ? 'أيامك وصفحاتك محفوظة على الجهاز ده، وبتفضل موجودة لو قفلت التطبيق.'
            : 'المتصفح مش بيسمح بالحفظ هنا، فعلاماتك هتفضل لحد ما تقفل الصفحة.'}</p></div>
        <div class="row-side" style="color:${storageOk ? 'var(--green-700)' : 'var(--danger)'}">${storageOk ? ICON.check : ''}</div>
      </div>
      <div class="row">
        <div class="row-main"><p class="row-title danger">تصفير التقدم</p>
          <p class="row-sub">بيمسح كل الأيام والصفحات والعلامة من الجهاز.</p></div>
        <div class="row-side"><button class="btn btn-sm" style="border:1px solid rgba(166,57,47,.3);color:var(--danger)"
          data-act="reset-ask">تصفير</button></div>
      </div>
    </div>
    ${confirmReset ? `<div class="confirm-box">
      <p>هتتمسح كل علاماتك: ${ar(S.days.size)} يوم منتهي و${ar(read)} صفحة مقروءة. مش هينفع نرجّعها.</p>
      <div class="btns">
        <button class="btn btn-danger" data-act="reset-do">أيوة، امسح</button>
        <button class="btn btn-soft" data-act="reset-cancel">إلغاء</button>
      </div></div>` : ''}
  </section>

  <div class="sec-head"><h2 class="sec-title">القراءة بدون نت</h2></div>
  <div id="offlineBlock">${offlineBlock()}</div>
  ${credit}`;
}

/* ---------- offline pages ---------- */
const PAGE_CACHE = 'khatma-pages-v1';
const OFFLINE_KEY = 'khatma.offline.v1';       // what is on the device: {count, bytes, at, free}
const AUTO_KEY = 'khatma.offline.auto.v1';     // where the automatic download got to

const CHUNK = 6;   // pages fetched between yields to the UI
const CONC = 3;    // parallel fetches inside one chunk

let confirmDeletePages = false;
let offlineCount = -1;
let offlineBusy = false;

/* auto.status: idle | downloading | done | partial | offline | quota | error | ask | off */
let auto = {
  status: 'idle', done: 0, total: TOTAL_PAGES, bytes: 0, failed: 0,
  err: '', at: 0, consent: false, off: false, why: '',
};
let autoRunning = false;
let autoStop = false;
let onlineArmed = false;

const fmtMB = (b) => ar((Math.round((b / 1048576) * 10) / 10).toFixed(1)).replace('.', '٫') + ' ميجابايت';

function autoLoad() {
  const s = lsGet(AUTO_KEY, null);
  if (s && typeof s === 'object') auto = { ...auto, ...s };
  auto.total = TOTAL_PAGES;
}
function autoSave() {
  const { status, done, bytes, failed, err, at, consent, off, why } = auto;
  lsSet(AUTO_KEY, { status, done, bytes, failed, err, at, consent, off, why });
}

function offlineSaved() {
  const s = lsGet(OFFLINE_KEY, null);
  return s && typeof s === 'object' && typeof s.count === 'number' ? s : null;
}

/* the app can sit at the root of a domain or under /khatma/ on Pages, so pages
   are identified by their full URL, resolved from wherever the app is served */
function pageUrl(file) {
  try { return new URL('./assets/' + file, location.href).href; } catch (e) { return './assets/' + file; }
}

async function cachePaths() {
  if (!('caches' in window)) return new Set();
  try {
    const c = await caches.open(PAGE_CACHE);
    return new Set((await c.keys()).map((req) => req.url));
  } catch (e) { return new Set(); }
}

async function pagesPresent() {
  if (!D || !Array.isArray(D.img)) return 0;
  const have = await cachePaths();
  return D.img.reduce((n, f) => n + (have.has(pageUrl(f)) ? 1 : 0), 0);
}

async function storageEstimate() {
  if (!navigator.storage || !navigator.storage.estimate) return null;
  try { return await navigator.storage.estimate(); } catch (e) { return null; }
}

/* a phone on Save-Data or a 2G link should be asked before we spend ~38 MB */
function isThrifty() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return false;
  return !!c.saveData || /^(slow-2g|2g)$/.test(c.effectiveType || '');
}

const yieldToUI = () => new Promise((res) => {
  if ('requestIdleCallback' in window) requestIdleCallback(() => res(), { timeout: 400 });
  else setTimeout(res, 0);
});

async function refreshOfflineCount() {
  const n = await pagesPresent();
  const prev = offlineCount;
  offlineCount = n;
  if (auto.status === 'done' && n < TOTAL_PAGES) { auto.status = 'partial'; autoSave(); }
  const s = offlineSaved();
  if (!s || s.count !== n) lsSet(OFFLINE_KEY, { count: n, bytes: s && s.bytes ? s.bytes : 0, at: s ? s.at : null });
  if (prev !== n && route().name === 'account') render();
}

/* One downloader for both the automatic first-open run and the button in «حسابي».
   It fills the pages cache in small chunks, yields to the UI between them, and
   always resumes from whatever is already cached, so a cut connection or a
   closed tab costs only the pages that were in flight. */
async function runDownload({ force = false, quiet = false } = {}) {
  if (autoRunning) return;
  if (!('caches' in window)) { toast('المتصفح ده مش بيسمح بالحفظ بدون نت'); return; }
  if (force) { auto.off = false; auto.why = ''; auto.consent = true; }
  confirmDeletePages = false;
  autoRunning = true;
  autoStop = false;
  auto = { ...auto, status: 'downloading', err: '', failed: 0, at: Date.now() };
  autoSave();
  paintAuto();

  let cache = null;
  try { cache = await caches.open(PAGE_CACHE); }
  catch (e) {
    autoRunning = false;
    auto = { ...auto, status: 'error', err: 'nocache' };
    autoSave(); paintAuto();
    return;
  }
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* optional */ }

  const have = await cachePaths();
  let bytes = auto.bytes || 0;
  auto.done = D.img.reduce((n, f) => n + (have.has(pageUrl(f)) ? 1 : 0), 0);
  paintAuto();

  let idx = 0;
  /* one flaky request should not leave the whole app saying "not available" */
  for (let pass = 0; pass < 3 && !autoStop; pass++) {
    if (pass > 0) {
      if (!auto.failed || !navigator.onLine) break;
      auto.failed = 0;
      idx = 0;
      await new Promise((r) => setTimeout(r, 1200));
    }
    while (!autoStop && idx < D.img.length) {
      const batch = [];
      while (batch.length < CHUNK && idx < D.img.length) {
        const file = D.img[idx++];
        if (have.has(pageUrl(file))) continue;
        batch.push(file);
      }
      if (!batch.length) continue;

      let bi = 0;
      const worker = async () => {
        while (!autoStop && bi < batch.length) {
          const file = batch[bi++];
          const url = './assets/' + file;
          try {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const blob = await res.blob();
            await cache.put(url, new Response(blob, {
              headers: { 'Content-Type': res.headers.get('Content-Type') || 'image/webp' },
            }));
            bytes += blob.size;
            have.add(pageUrl(file));
            auto.done += 1;
          } catch (e) {
            const msg = ((e && e.name) || '') + ' ' + ((e && e.message) || '');
            if (/quota/i.test(msg)) {
              autoStop = true;
              auto.err = 'quota';
              auto.status = 'quota';
              auto.off = true;
              auto.why = 'quota';
              return;
            }
            auto.failed += 1;
            if (!navigator.onLine) {
              autoStop = true;
              auto.err = 'net';
              auto.status = 'offline';
              return;
            }
          }
        }
      };
      await Promise.all(Array.from({ length: CONC }, () => worker()));
      auto.bytes = bytes;
      autoSave();
      paintAuto();
      if (autoStop) break;
      await yieldToUI();
    }
  }

  const count = await pagesPresent();
  const est = await storageEstimate();
  autoRunning = false;
  auto.done = count;
  auto.bytes = bytes;
  auto.at = Date.now();
  if (count >= TOTAL_PAGES) auto.status = 'done';
  else if (auto.err === 'quota') { auto.status = 'quota'; auto.off = true; auto.why = 'quota'; }
  else if (!navigator.onLine) auto.status = 'offline';
  else auto.status = count > 0 ? 'partial' : 'error';
  autoSave();
  lsSet(OFFLINE_KEY, {
    count, bytes, at: auto.at,
    free: est && est.quota ? est.quota - (est.usage || 0) : null,
  });
  offlineCount = count;
  paintAuto();
  if (auto.status === 'offline') armOnline();
  if (!quiet) {
    if (auto.status === 'done') toast('تمام، الصفحات كلها بقت على الجهاز');
    else if (auto.status === 'quota') toast('مساحة الجهاز مش كفاية لكل الصفحات');
    else if (count > 0) toast(`نزل ${ar(count)} صفحة، والباقي محتاج نت`);
    else toast('مش قادر أنزّل. اتأكد من النت وجرب تاني');
  }
}

function downloadPages() { runDownload({ force: true }); }

async function deletePages() {
  autoStop = true;
  try { await caches.delete(PAGE_CACHE); } catch (e) { /* ignore */ }
  auto = { ...auto, status: 'off', off: true, why: 'deleted', done: 0, bytes: 0, failed: 0, err: '', at: Date.now() };
  autoSave();
  lsSet(OFFLINE_KEY, { count: 0, bytes: 0, at: Date.now() });
  offlineCount = 0;
  confirmDeletePages = false;
  render();
  toast('مسحت الصفحات المنزّلة');
}

function armOnline() {
  if (onlineArmed) return;
  onlineArmed = true;
  window.addEventListener('online', () => {
    onlineArmed = false;
    if (autoRunning || auto.off || auto.status === 'done' || auto.status === 'ask') return;
    runDownload({ quiet: true });
  }, { once: true });
}

/* ---------- what the download looks like ---------- */
function offlineStrip() {
  const total = TOTAL_PAGES;
  if (auto.status === 'downloading') {
    const pct = Math.round((auto.done / total) * 100);
    return `<div class="offline-strip">
      <span class="os-dot" aria-hidden="true"></span>
      <div class="os-main">
        <p class="os-line">بنزّل الصفحات للقراءة بدون نت… ${ar(auto.done)} من ${ar(total)}</p>
        <div class="os-bar"><i style="width:${pct}%"></i></div>
      </div></div>`;
  }
  if (auto.status === 'done') {
    return `<div class="offline-strip is-done">
      <span class="os-check" aria-hidden="true">${ICON.check}</span>
      <div class="os-main"><p class="os-line">متاح بدون نت · ${ar(total)} صفحة على الجهاز</p></div>
      <a class="os-link" href="#/account">حسابي</a></div>`;
  }
  if (auto.status === 'partial' || auto.status === 'offline' || auto.status === 'quota' || auto.status === 'error') {
    const sub = auto.status === 'offline' ? 'التنزيل واقف لحد ما يرجع النت'
      : auto.status === 'quota' ? 'مساحة الجهاز مش كفاية'
        : 'التنزيل ما كملش';
    const btn = navigator.onLine ? `<button class="btn btn-soft btn-sm" data-act="dl-start">كمّل</button>` : '';
    return `<div class="offline-strip is-off">
      <span class="os-dot is-off" aria-hidden="true"></span>
      <div class="os-main"><p class="os-line">مش متاح بدون نت <span class="os-sub">· ${sub}</span></p></div>
      ${btn}</div>`;
  }
  return '';
}

function offlineAsk() {
  if (auto.status !== 'ask') return '';
  return `<section class="card card-pad offline-ask">
    <p class="row-title">ننزّل الصفحات دلوقتي؟</p>
    <p class="row-sub">عشان تقرا من غير نت، التطبيق محتاج ينزّل ${ar(TOTAL_PAGES)} صفحة مرة واحدة، حوالي ${fmtMB(D.imgBytes)}. النت عندك موفّر بيانات، فبنسألك قبل ما نصرفهم.</p>
    <div class="btns">
      <button class="btn btn-green btn-sm" data-act="auto-yes">نزّل</button>
      <button class="btn btn-soft btn-sm" data-act="auto-no">مش دلوقتي</button>
    </div>
  </section>`;
}

function offlineHome() {
  return `<div id="offlineHome">${offlineStrip()}${offlineAsk()}</div>`;
}

function paintAuto() {
  const box = document.getElementById('offlineHome');
  if (box) box.innerHTML = offlineStrip() + offlineAsk();
  const acc = document.getElementById('offlineBlock');
  if (acc) acc.innerHTML = offlineBlock();
}

/* the first open, with nobody pressing anything */
async function autoBoot() {
  if (!('caches' in window) || !D || !Array.isArray(D.img)) return;
  const count = await pagesPresent();
  offlineCount = count;
  auto.done = count;
  if (count >= TOTAL_PAGES) {
    auto.status = 'done';
    if (!auto.bytes) auto.bytes = D.imgBytes || 0;
    autoSave(); paintAuto();
    return;
  }
  if (auto.off) { auto.status = auto.why === 'quota' ? 'quota' : 'off'; autoSave(); paintAuto(); return; }
  if (!navigator.onLine) { auto.status = 'offline'; autoSave(); paintAuto(); armOnline(); return; }
  if (isThrifty() && !auto.consent) { auto.status = 'ask'; autoSave(); paintAuto(); return; }
  setTimeout(() => {
    if (!autoRunning && auto.status !== 'done' && !auto.off) runDownload({ quiet: true });
  }, 900);
}

function offlineBlock() {
  const total = TOTAL_PAGES;
  const need = (D && D.imgBytes) || 0;
  const saved = offlineSaved();
  const count = auto.status === 'downloading' ? auto.done
    : offlineCount >= 0 ? offlineCount
      : (saved ? saved.count : 0);
  const bytes = auto.bytes || (saved && saved.bytes && saved.count === count ? saved.bytes : Math.round(need * (count / total)));

  if (auto.status === 'downloading') {
    const pct = Math.round((auto.done / total) * 100);
    return `<section class="card card-pad">
      <p class="row-title">بنزّل الصفحات…</p>
      <p class="row-sub">${ar(auto.done)} من ${ar(total)} صفحة · ${fmtMB(auto.bytes)}</p>
      <div class="dl-bar"><i style="width:${pct}%"></i></div>
      <p class="row-sub" style="margin-top:10px">التنزيل بيكمل في الخلفية، وتقدر تقرا عادي وهو شغال.</p>
    </section>`;
  }

  if (count >= total) {
    return `<section class="card"><div class="rows">
      <div class="row"><div class="row-main">
        <p class="row-title">الصفحات متاحة بدون نت</p>
        <p class="row-sub">${ar(total)} صفحة محفوظة على الجهاز · واخدة ${fmtMB(bytes)}</p></div>
        <div class="row-side" style="color:var(--gold)">${ICON.check}</div></div>
      <div class="row"><div class="row-main"><p class="row-title">امسح الصفحات المنزّلة</p>
        <p class="row-sub">بعد المسح، الصفحات اللي فتحتها قبل كده بس هي اللي تفضل شغالة بدون نت، والتطبيق مش هينزّلها تاني لوحده.</p></div>
        <div class="row-side"><button class="btn btn-soft btn-sm" data-act="dl-delete-ask">امسح</button></div></div>
    </div>
    ${confirmDeletePages ? `<div class="confirm-box">
      <p>هتتمسح ${ar(total)} صفحة منزّلة (${fmtMB(bytes)}). تقدر تنزلها تاني في أي وقت.</p>
      <div class="btns">
        <button class="btn btn-danger" data-act="dl-delete-do">أيوة، امسح</button>
        <button class="btn btn-soft" data-act="dl-delete-cancel">إلغاء</button>
      </div></div>` : ''}
    </section>`;
  }

  if (count > 0) {
    const quotaNote = auto.status === 'quota'
      ? `<p class="row-sub" style="margin-top:6px;color:var(--danger)">${saved && saved.free != null && saved.free < need
        ? `المتصفح وقف عند ${fmtMB(saved.free)} فاضلة على الجهاز، والصفحات كلها محتاجة ${fmtMB(need)}.`
        : `مساحة الجهاز مش كفاية للصفحات كلها (محتاجة حوالي ${fmtMB(need)}).`} اللي نزل شغال بدون نت.</p>`
      : '';
    const offlineNote = auto.status === 'offline'
      ? `<p class="row-sub" style="margin-top:6px">التنزيل واقف لحد ما يرجع النت، وبعدها بيكمل لوحده من نفس المكان.</p>`
      : '';
    return `<section class="card"><div class="rows">
      <div class="row"><div class="row-main">
        <p class="row-title">نزل ${ar(count)} صفحة من ${ar(total)}</p>
        <p class="row-sub">واخدة ${fmtMB(bytes)} · الباقي محتاج نت عشان ينزل.</p>${quotaNote}${offlineNote}</div>
        <div class="row-side"><button class="btn btn-green btn-sm" data-act="dl-start">كمّل</button></div></div>
      <div class="row"><div class="row-main"><p class="row-title">امسح اللي نزل</p>
        <p class="row-sub">هترجع تقرا بالنت زي الأول.</p></div>
        <div class="row-side"><button class="btn btn-soft btn-sm" data-act="dl-delete-ask">امسح</button></div></div>
    </div>
    ${confirmDeletePages ? `<div class="confirm-box">
      <p>هتتمسح ${ar(count)} صفحة منزّلة (${fmtMB(bytes)}).</p>
      <div class="btns">
        <button class="btn btn-danger" data-act="dl-delete-do">أيوة، امسح</button>
        <button class="btn btn-soft" data-act="dl-delete-cancel">إلغاء</button>
      </div></div>` : ''}
    </section>`;
  }

  return `<section class="card"><div class="rows"><div class="row">
    <div class="row-main">
      <p class="row-title">نزّل كل الصفحات للقراءة بدون نت</p>
      <p class="row-sub">${ar(total)} صفحة · حوالي ${fmtMB(need)}. ${auto.why === 'deleted'
        ? 'مسحتهم قبل كده، فالتطبيق مش هينزّلهم لوحده تاني. تقدر تبدأهم من هنا.'
        : 'التطبيق بينزّلها لوحده أول ما تفتحه، وتقدر تبدأها من هنا كمان.'}</p>
    </div>
    <div class="row-side"><button class="btn btn-green btn-sm" data-act="dl-start">نزّل</button></div>
  </div></div></section>`;
}

/* ---------- reader ---------- */
let readerCtl = null;

function mountReader(startPage, initialMode) {
  const app = document.getElementById('app');
  app.dataset.route = 'reader';
  app.classList.toggle('is-night', S.night);
  const page = clamp(Number(startPage) || resumePage(), 1, TOTAL_PAGES);
  app.innerHTML = `
  <div class="reader">
    <div class="reader-bar">
      <button class="icon-btn" data-act="back" aria-label="رجوع للختمة">${ICON.back}</button>
      <div class="reader-title"><strong id="rTitle">—</strong><span id="rSub"></span></div>
      <button class="icon-btn" id="btnMode" data-act="mode" aria-label="تبديل بين الصفحة والنص">${ICON.lines}</button>
    </div>
    <div class="paper-zone" id="zone">
      <div class="paper" id="paper"><div class="paper-skeleton">بجيب الصفحة…</div></div>
    </div>
    <div class="reader-foot">
      <div class="foot-tools">
        <button class="tool" id="btnDone" data-act="toggle-day" data-day="1">${ICON.check}<span>خلّصت الورد</span></button>
        <div class="tool-group">
          <button class="tool" id="btnFont" data-act="font-cycle" hidden>${ICON.text}</button>
          <button class="tool" id="btnBm" data-act="bookmark" aria-label="علامة على الصفحة">${ICON.bookmark}</button>
          <button class="tool" id="btnNight" data-act="night" aria-label="الوضع الليلي">${ICON.moon}</button>
        </div>
      </div>
      <div class="slider-row">
        <span class="plabel" id="plabel"></span>
        <input class="page-slider" id="slider" type="range" min="1" max="${TOTAL_PAGES}" step="1" aria-label="رقم الصفحة">
      </div>
      <div class="pager">
        <button class="btn btn-soft" id="btnPrev" data-act="prev">السابق</button>
        <button class="btn btn-green" id="btnNext" data-act="next">التالي</button>
      </div>
    </div>
  </div>`;
  readerCtl = makeReader(page, initialMode);
  window.scrollTo(0, 0);
}

function makeReader(start, initialMode) {
  const zone = document.getElementById('zone');
  const paper = document.getElementById('paper');
  const slider = document.getElementById('slider');
  const plabel = document.getElementById('plabel');
  const title = document.getElementById('rTitle');
  const sub = document.getElementById('rSub');
  const btnDone = document.getElementById('btnDone');
  const btnBm = document.getElementById('btnBm');
  const btnNight = document.getElementById('btnNight');
  const btnFont = document.getElementById('btnFont');
  const btnMode = document.getElementById('btnMode');

  let page = start;
  let mode = initialMode === 'text' ? 'text' : 'page';
  let zoom = 1;
  let tx = 0;
  let ty = 0;

  function labels() {
    const segs = D.pages[page - 1].s;
    const names = [...new Set(segs.map((s) => s[0]))];
    title.textContent = names.length > 1 ? names.join(' · ') : 'سورة ' + names[0];
    sub.textContent = `الجزء ${ar(juzOf(page))} · صفحة ${ar(page)} من ${ar(TOTAL_PAGES)}`;
    plabel.textContent = `صفحة ${ar(page)} من ${ar(TOTAL_PAGES)}`;
    slider.value = String(page);
    slider.style.setProperty('--fill', (((page - 1) / (TOTAL_PAGES - 1)) * 100).toFixed(1) + '%');
    const d = dayOfPage(page);
    const done = S.days.has(d);
    btnDone.className = 'tool' + (done ? ' is-done' : '');
    btnDone.dataset.day = String(d);
    btnDone.innerHTML = `${ICON.check}<span>${done ? `اليوم ${ar(d)} خلص` : 'خلّصت الورد'}</span>`;
    btnBm.classList.toggle('is-on', S.bookmark === page);
    btnNight.classList.toggle('is-on', S.night);
    btnMode.classList.toggle('is-on', mode === 'text');
    btnFont.hidden = mode !== 'text';
    btnFont.innerHTML = `${ICON.text}<span>${FONT_LABEL[S.font]}</span>`;
    document.getElementById('btnPrev').disabled = page <= 1;
    document.getElementById('btnNext').disabled = page >= TOTAL_PAGES;
  }

  function applyZoom() {
    const zl = document.getElementById('zl');
    if (!zl) return;
    zl.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
    paper.classList.toggle('is-zoomed', zoom > 1.02);
  }
  function resetZoom() {
    zoom = 1;
    tx = 0;
    ty = 0;
    applyZoom();
  }

  function paintPage() {
    paper.innerHTML = `<div class="zoom-layer" id="zl"><div class="paper-skeleton">بجيب الصفحة…</div></div>`;
    const zl = document.getElementById('zl');
    const img = new Image();
    img.alt = `صفحة ${ar(page)} من مصحف المدينة`;
    img.decoding = 'async';
    img.onload = () => {
      const sk = zl.querySelector('.paper-skeleton');
      if (sk) sk.remove();
    };
    img.onerror = () => {
      const full = auto.status === 'done' || offlineCount >= TOTAL_PAGES;
      const offline = !navigator.onLine;
      const msg = offline
        ? (full ? 'الصفحة دي مش على الجهاز. جرّب تقفل التطبيق وتفتحه تاني.'
          : 'الصفحة دي لسه ما نزلتش على الجهاز. التنزيل بيكمّل لوحده أول ما يرجع النت.')
        : 'مش قادر أفتح الصفحة دي دلوقتي.';
      zl.innerHTML = `<div class="paper-fallback">
        <p>${msg}</p>
        <div class="pf-btns">
          <button class="btn btn-green btn-sm" data-act="text-mode">افتح وضع النص</button>
          ${full ? '' : '<button class="btn btn-soft btn-sm" data-act="dl-start">كمّل تنزيل الصفحات</button>'}
        </div></div>`;
    };
    img.src = './assets/' + D.img[page - 1];
    zl.appendChild(img);
    applyZoom();
  }

  async function paintText() {
    const j = juzOf(page);
    paper.innerHTML = `<div class="textview fs-${S.font}">بجهّز النص…</div>`;
    try {
      if (!juzCache.has(j)) {
        const mod = await import('./assets/' + D.juzFiles[j - 1]);
        juzCache.set(j, mod.default || []);
      }
      const ayahs = juzCache.get(j).filter((a) => a.p === page);
      if (!ayahs.length) {
        paper.innerHTML = `<div class="textview fs-${S.font}"><p class="muted">النص مش متاح للصفحة دي.</p></div>`;
        return;
      }
      let html = '';
      let last = 0;
      for (const a of ayahs) {
        if (a.s !== last) {
          last = a.s;
          html += `<div class="surah-line">سورة ${D.surahs[a.s - 1]}</div>`;
        }
        html += `<span class="ayah">${a.t}<span class="mk">${ar(a.a)}</span></span> `;
      }
      paper.innerHTML = `<div class="textview fs-${S.font}">${html}</div>`;
    } catch (e) {
      paper.innerHTML = `<div class="textview fs-${S.font}"><p class="muted">مش قادر أحمّل النص. جرّب تفتح الصفحة تاني.</p></div>`;
    }
  }

  function paint() {
    resetZoom();
    if (mode === 'page') paintPage();
    else paintText();
  }

  function setPage(p, fromSlider) {
    const next = clamp(p, 1, TOTAL_PAGES);
    if (next === page && !fromSlider) return;
    page = next;
    markPage(page);
    setPos(page);
    labels();
    if (mode === 'page' && fromSlider === 'preview') return;
    paint();
    zone.scrollTop = 0;
  }

  /* gestures: pinch zoom, drag when zoomed, swipe when not */
  let sx = 0, sy = 0, st = 0, moved = false, pinch = null, lastTap = 0;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  zone.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinch = { d: dist(e.touches), z: zoom };
      return;
    }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now(); moved = false;
  }, { passive: true });

  zone.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinch) {
      e.preventDefault();
      zoom = clamp(pinch.z * (dist(e.touches) / pinch.d), 1, 3.2);
      applyZoom();
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom > 1.02) {
        e.preventDefault();
        tx += t.clientX - sx;
        ty += t.clientY - sy;
        sx = t.clientX; sy = t.clientY;
        applyZoom();
        return;
      }
      if (Math.abs(t.clientX - sx) > 8 || Math.abs(t.clientY - sy) > 8) moved = true;
    }
  }, { passive: false });

  zone.addEventListener('touchend', (e) => {
    if (pinch) {
      if (e.touches.length === 0) {
        pinch = null;
        if (zoom < 1.08) resetZoom();
      }
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    const dt = Date.now() - st;
    if (!moved && dt < 320) {
      const now = Date.now();
      if (now - lastTap < 340) {
        lastTap = 0;
        if (zoom > 1.02) resetZoom();
        else { zoom = 1.9; applyZoom(); }
      } else {
        lastTap = now;
      }
      return;
    }
    if (zoom > 1.02) return;
    if (Math.abs(dy) > 45 && Math.abs(dy) > Math.abs(dx) * 1.6 && dt < 900) setPage(page + (dy > 0 ? 1 : -1));
  }, { passive: true });

  slider.addEventListener('input', () => {
    plabel.textContent = `صفحة ${ar(slider.value)} من ${ar(TOTAL_PAGES)}`;
    slider.style.setProperty('--fill', (((Number(slider.value) - 1) / (TOTAL_PAGES - 1)) * 100).toFixed(1) + '%');
  });
  slider.addEventListener('change', () => setPage(Number(slider.value), true));

  function act(a, el) {
    if (a === 'prev') { setPage(page - 1); return true; }
    if (a === 'next') { setPage(page + 1); return true; }
    if (a === 'mode') { mode = mode === 'page' ? 'text' : 'page'; labels(); paint(); return true; }
    if (a === 'text-mode') { mode = 'text'; labels(); paint(); return true; }
    if (a === 'retry-page') { paint(); return true; }
    if (a === 'bookmark') {
      if (S.bookmark === page) { setBookmark(null); toast('شيلت العلامة'); }
      else { setBookmark(page); toast(`العلامة على صفحة ${ar(page)}`); }
      labels();
      return true;
    }
    if (a === 'font-cycle') {
      const order = ['sm', 'md', 'lg'];
      setFont(order[(order.indexOf(S.font) + 1) % 3]);
      labels();
      if (mode === 'text') paintText();
      return true;
    }
    return false;
  }

  markPage(page);
  setPos(page);
  labels();
  paint();

  return {
    act,
    refresh() {
      app.classList.toggle('is-night', S.night);
      labels();
    },
    get page() { return page; },
  };
}

/* ---------- router + events ---------- */
const app = document.getElementById('app');

function tabbar(active) {
  const tabs = [
    { id: 'home', label: 'الرئيسية', icon: ICON.home, hash: '#/home' },
    { id: 'reader', label: 'المصحف', icon: ICON.book, hash: '#/reader?page=' + resumePage() },
    { id: 'stats', label: 'الختمة', icon: ICON.ring, hash: '#/stats' },
    { id: 'account', label: 'حسابي', icon: ICON.user, hash: '#/account' },
  ];
  return `<nav class="tabbar" aria-label="التنقل">${tabs.map((t) => `
    <a class="tab ${active === t.id ? 'is-active' : ''}" href="${t.hash}" ${active === t.id ? 'aria-current="page"' : ''}>
      <span class="tab-ico">${t.icon}</span><span>${t.label}</span>
    </a>`).join('')}</nav>`;
}

function route() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const seg = path.split('/').filter(Boolean);
  return { name: seg[0] || 'home', q: new URLSearchParams(qs || '') };
}

function render() {
  const r = route();
  if (r.name === 'reader') {
    mountReader(r.q.get('page') ? Number(r.q.get('page')) : resumePage(), r.q.get('mode'));
    return;
  }
  readerCtl = null;
  const tab = r.name === 'stats' ? 'stats' : r.name === 'account' ? 'account' : 'home';
  app.dataset.route = tab;
  app.classList.toggle('is-night', S.night);
  const body = tab === 'stats' ? screenStats() : tab === 'account' ? screenAccount() : screenHome();
  app.innerHTML = `<main class="screen">${body}</main>${tabbar(tab)}`;
  window.scrollTo(0, 0);
}

function rerender() {
  if (readerCtl) readerCtl.refresh();
  else render();
}

let toastTimer = 0;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2200);
}

async function doInstall() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try {
    const res = await installPrompt.userChoice;
    if (res && res.outcome === 'accepted') toast('تمام، التطبيق اتحمّل على الشاشة');
  } catch (e) { /* ignored */ }
  installPrompt = null;
  render();
}

document.body.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'read') { location.hash = '#/reader?page=' + (el.dataset.page || resumePage()); return; }
  if (act === 'open-day') { location.hash = '#/reader?page=' + D.plan[Number(el.dataset.day) - 1][0]; return; }
  if (act === 'toggle-day') {
    const d = Number(el.dataset.day);
    toggleDay(d);
    toast(S.days.has(d) ? `علّمت اليوم ${ar(d)} كمنتهي` : `شيلت علامة اليوم ${ar(d)}`);
    rerender();
    return;
  }
  if (act === 'back') { location.hash = '#/home'; return; }
  if (act === 'font-set') { setFont(el.dataset.font); rerender(); return; }
  if (act === 'night') {
    setNight(!S.night);
    if (readerCtl) readerCtl.refresh();
    else render();
    return;
  }
  if (act === 'bookmark-go') { location.hash = '#/reader?page=' + S.bookmark; return; }
  if (act === 'bookmark-clear') { setBookmark(null); toast('شيلت العلامة'); rerender(); return; }
  if (act === 'reset-ask') { confirmReset = true; render(); return; }
  if (act === 'reset-cancel') { confirmReset = false; render(); return; }
  if (act === 'reset-do') {
    resetAll();
    confirmReset = false;
    toast('مسحت كل العلامات');
    render();
    return;
  }
  if (act === 'dl-start') { downloadPages(); return; }
  if (act === 'auto-yes') {
    auto.consent = true; auto.off = false; auto.why = ''; autoSave();
    runDownload({ force: true });
    return;
  }
  if (act === 'auto-no') {
    auto.off = true; auto.why = 'declined'; auto.status = 'off'; autoSave();
    paintAuto();
    toast('تمام، تقدر تنزّلها من «حسابي» وقت ما تحب');
    return;
  }
  if (act === 'dl-delete-ask') { confirmDeletePages = true; render(); return; }
  if (act === 'dl-delete-cancel') { confirmDeletePages = false; render(); return; }
  if (act === 'dl-delete-do') { deletePages(); return; }
  if (act === 'install') { doInstall(); return; }
  if (readerCtl && readerCtl.act(act, el)) return;
});

document.addEventListener('keydown', (e) => {
  if (!readerCtl) return;
  if (e.key === 'ArrowLeft') { readerCtl.act('next'); }
  if (e.key === 'ArrowRight') { readerCtl.act('prev'); }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (route().name === 'account') render();
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  toast('تمام، التطبيق اتحمّل');
  render();
});

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  /* when a new version takes over an app that was already installed, load it once
     so the update actually runs (the first install has no controller to replace) */
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    location.reload();
  });
  const go = () => navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  if (document.readyState === 'complete') go();
  else window.addEventListener('load', go);
}

async function init() {
  try {
    const res = await fetch('./data/pages.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('bad response');
    D = await res.json();
  } catch (e) {
    app.innerHTML = `<div class="screen"><div class="card card-pad" style="margin-top:40px;text-align:center">
      <p style="font-weight:700;margin-bottom:6px">مش قادر أحمّل بيانات المصحف</p>
      <p class="muted" style="font-size:13px;line-height:1.7">اتأكد إن فيه نت، وبعدين افتح الصفحة تاني.</p>
    </div></div>`;
    return;
  }
  loadState();
  setNight(S.night);
  window.addEventListener('hashchange', render);
  render();
  registerSW();
  autoLoad();
  autoBoot();
}

init();
