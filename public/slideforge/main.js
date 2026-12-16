/* SlideForge V2c · interactions + deck-style section navigation */
(() => {
  const doc = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const capture = /[?&]capture/.test(location.search);
  if (capture) doc.classList.add('capture');
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const SF = window.SF = { heroP: 0, mx: 0, my: 0, reduced, capture, mobile: matchMedia('(max-width: 720px)').matches };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  $('#year').textContent = new Date().getFullYear();
  if (!isMac) $$('.modkey').forEach(k => k.textContent = 'Ctrl K');

  /* ---------- mobile menu ---------- */
  const burger = $('.nav__burger'), menu = $('#mobile-menu');
  function closeMenu() { if (!menu.hidden) { menu.hidden = true; burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Open menu'); } }
  burger.addEventListener('click', () => {
    const open = menu.hidden; menu.hidden = !open;
    burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });

  /* ---------- text splitting ---------- */
  function splitWords(el, cls, counter) {
    [...el.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(p => {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span'); w.className = cls;
          if (cls === 'rw') { const inner = document.createElement('span'); inner.textContent = p; w.appendChild(inner); } else w.textContent = p;
          w.style.setProperty('--i', counter.i++);
          frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') splitWords(n, cls, counter);
    });
  }
  $$('[data-reveal-words]').forEach(el => splitWords(el, 'rw', { i: 0 }));
  const mani = $('[data-weightscroll]');
  splitWords(mani, 'wd', { i: 0 });
  const maniWords = $$('.wd', mani);

  // screen-2 headline letters (assemble on scroll, cursor-reactive weight)
  const chars = [];
  $$('.hero__title [data-split]').forEach(el => {
    const text = el.textContent; el.textContent = '';
    text.split(/(\s+)/).forEach(word => {
      if (!word) return;
      if (/^\s+$/.test(word)) { el.appendChild(document.createTextNode(' ')); return; }
      const w = document.createElement('span'); w.style.display = 'inline-block'; w.style.whiteSpace = 'nowrap';
      [...word].forEach(c => {
        const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; w.appendChild(s);
        const serif = !!el.closest('.serif');
        chars.push({ el: s, base: serif ? 330 : 250, max: serif ? 600 : 760, w: serif ? 330 : 250, rnd: Math.random(), rz: (Math.random() - .5) * 40, dx: (Math.random() - .5) * 80 });
      });
      el.appendChild(w);
    });
  });

  /* ---------- ready ---------- */
  const heroEl = $('.hero'), sticky = $('.hero__sticky'), stage1 = $('.hero__stage1'), stage2 = $('.hero__stage2');
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), sleep(1400)]).then(() => { document.body.classList.add('is-ready'); computeStops(); initialHash(); });

  /* ---------- pointer ---------- */
  let px = innerWidth / 2, py = innerHeight / 2, pointerIn = false;
  addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; pointerIn = true; SF.mx = (px / innerWidth) * 2 - 1; SF.my = -((py / innerHeight) * 2 - 1); }, { passive: true });
  document.addEventListener('pointerleave', () => { pointerIn = false; });
  $$('.card').forEach(c => c.addEventListener('pointermove', e => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
    c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
  }));

  /* ---------- reveal on view ---------- */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('[data-reveal-words], .reveal').forEach(el => capture ? el.classList.add('in') : io.observe(el));
  $$('.card, .plan, .faq details, .usecases li').forEach((el, i) => { if (!capture && !reduced) { el.classList.add('reveal'); el.style.transitionDelay = (i % 3) * 70 + 'ms'; io.observe(el); } });

  /* ---------- hero: typing prompt + forge counter (time-driven) ---------- */
  const briefs = ['Create a 10-slide investor update on Q3 performance', 'Build a course deck: Intro to Data Structures', 'Pitch a partnership proposal to Northwind', 'Turn my research notes into a defense deck'];
  const typed = $('#typed'), forgeText = $('#forge-text'), forgeBar = $('#forge-bar');
  const setForge = n => { forgeText.textContent = n >= 10 ? 'Deck ready · 10 of 10 slides' : `Forging slide ${n} of 10`; forgeBar.style.width = n * 10 + '%'; };
  async function forgeLoop() {
    let bi = 0;
    while (true) {
      if (SF.heroP > 0.4 || document.hidden) { await sleep(400); continue; }
      const s = briefs[bi % briefs.length];
      if (bi > 0) { for (let i = typed.textContent.length; i >= 0; i--) { typed.textContent = typed.textContent.slice(0, i); await sleep(12); } }
      typed.textContent = '';
      for (let i = 1; i <= s.length; i++) { typed.textContent = s.slice(0, i); await sleep(26 + Math.random() * 34); }
      for (let n = 1; n <= 10; n++) { setForge(n); await sleep(n === 1 ? 300 : 260); }
      await sleep(2600); bi++;
    }
  }
  if (!reduced && !capture) forgeLoop(); else setForge(10);

  /* ---------- tabs (view transitions) ---------- */
  const tabs = $$('.tab'), scenes = $$('.scene'), panel = $('#panel');
  let cur = 0, prog = 0, howVisible = false, howHover = false;
  function applyTab(i) {
    tabs.forEach((t, k) => { const on = k === i; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; t.style.setProperty('--prog', 0); });
    scenes.forEach((s, k) => s.hidden = k !== i);
    panel.setAttribute('aria-labelledby', 'tab-' + i);
    cur = i; prog = 0;
  }
  function setTab(i, user) {
    if (i === cur) return;
    const dir = i > cur ? 'forward' : 'backward';
    if (user && document.startViewTransition && !reduced) {
      try { document.startViewTransition({ update: () => applyTab(i), types: [dir] }); } catch (e) { document.startViewTransition(() => applyTab(i)); }
    } else {
      applyTab(i);
      if (!reduced) scenes[i].animate([{ opacity: 0, transform: 'translateY(24px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
  }
  tabs.forEach((t, k) => {
    t.addEventListener('click', () => setTab(k, true));
    t.addEventListener('keydown', e => {
      const d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 0;
      if (e.key === 'Home') { e.preventDefault(); setTab(0, true); tabs[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); setTab(3, true); tabs[3].focus(); }
      if (d) { e.preventDefault(); const n = (cur + d + 4) % 4; setTab(n, true); tabs[n].focus(); }
    });
  });
  new IntersectionObserver(es => es.forEach(e => howVisible = e.isIntersecting), { threshold: 0.35 }).observe($('.how'));
  const hg = $('.how__grid');
  hg.addEventListener('pointerenter', () => howHover = true); hg.addEventListener('pointerleave', () => howHover = false);
  hg.addEventListener('focusin', () => howHover = true); hg.addEventListener('focusout', () => howHover = false);

  /* ---------- tone / regen / language demos ---------- */
  const tones = ['Q3 delivered steady growth across every region.', 'Q3? Honestly, a pretty great quarter.', 'Q3: throughput up, churn down, pipeline healthy.', 'Q3 was the quarter our ideas took root.', 'Q3 proves the plan works. Let’s double down.'];
  const toneOut = $('#tone-out'), toneBtns = $$('.tone__seg button');
  let toneI = 0, toneTouched = false;
  function setTone(i) {
    toneI = i; toneBtns.forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    if (reduced) { toneOut.textContent = tones[i]; return; }
    toneOut.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)', filter: 'blur(4px)' }], { duration: 220, easing: 'ease-in' }).onfinish = () => {
      toneOut.textContent = tones[i];
      toneOut.animate([{ opacity: 0, transform: 'translateY(12px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' });
    };
  }
  toneBtns.forEach((b, k) => b.addEventListener('click', () => { toneTouched = true; setTone(k); }));
  const regenSlide = $('#regen-slide'), regenBtn = $('#regen-btn');
  let layout = 0, regenTouched = false;
  function regen() { layout = (layout + 1) % 3; regenSlide.dataset.layout = layout; regenBtn.classList.remove('spin'); void regenBtn.offsetWidth; regenBtn.classList.add('spin'); }
  regenBtn.addEventListener('click', () => { regenTouched = true; regen(); });
  const langSpans = $$('#lang-roll span'); let lk = 0;
  function langStep() {
    lk++; langSpans.forEach(s => s.style.setProperty('--k', lk));
    if (lk === langSpans.length - 1) setTimeout(() => {
      langSpans.forEach(s => { s.style.transition = 'none'; s.style.setProperty('--k', 0); });
      lk = 0; requestAnimationFrame(() => requestAnimationFrame(() => langSpans.forEach(s => s.style.transition = '')));
    }, 950);
  }
  let featVisible = false;
  new IntersectionObserver(es => es.forEach(e => featVisible = e.isIntersecting), { threshold: 0.1 }).observe($('.features'));
  if (!reduced && !capture) {
    setInterval(() => { if (featVisible && !toneTouched) setTone((toneI + 1) % tones.length); }, 3200);
    setInterval(() => { if (featVisible && !regenTouched) regen(); }, 3000);
    setInterval(() => { if (featVisible) langStep(); }, 2000);
  }

  /* ---------- pricing toggle (view transition) ---------- */
  const billing = $('.billing'), pro = $('#plan-pro');
  function applyBill(mode) {
    billing.dataset.bill = mode; pro.dataset.bill = mode;
    $$('button', billing).forEach(b => b.setAttribute('aria-checked', b.dataset.bill === mode));
    $$('[data-m]', pro).forEach(el => { el.innerHTML = mode === 'yearly' ? el.dataset.y : el.dataset.m; });
  }
  $$('button', billing).forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.bill; if (billing.dataset.bill === mode) return;
    if (document.startViewTransition && !reduced) document.startViewTransition(() => applyBill(mode)); else applyBill(mode);
  }));
  billing.dataset.bill = 'monthly';
  billing.addEventListener('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault(); const next = billing.dataset.bill === 'monthly' ? 'yearly' : 'monthly';
      $(`[data-bill="${next}"]`, billing).click(); $(`[data-bill="${next}"]`, billing).focus();
    }
  });

  /* ---------- copy ---------- */
  $$('.copy').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.firstElementChild.textContent = 'Copied'; } catch (e) { b.firstElementChild.textContent = 'Select & copy'; }
    setTimeout(() => b.firstElementChild.textContent = 'Copy', 1600);
  }));

  /* ---------- MCP terminal ---------- */
  const termLines = $$('#term > *'); let termRunning = false;
  async function runTerm() {
    if (termRunning) return; termRunning = true;
    while (true) {
      termLines.forEach(l => l.classList.remove('on')); await sleep(500);
      for (const l of termLines) { l.classList.add('on'); await sleep(l.classList.contains('ret') ? 900 : 650); }
      await sleep(5000);
    }
  }
  if (reduced || capture) termLines.forEach(l => l.classList.add('on'));
  else new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { runTerm(); o.disconnect(); } }), { threshold: 0.3 }).observe($('.term'));

  /* =====================================================================
     DECK NAVIGATION: smooth scroller, section stops, wheel snapping,
     keyboard, rail, prev/next, palette, hash, announcements
     ===================================================================== */
  const STOPS = [
    { id: 'forge', label: 'Live forge', hint: 'One sentence in, a whole deck out', kw: 'home start hero deck prompt trial', sel: '.hero' },
    { id: 'idea', label: 'Rough idea, polished deck', hint: 'What SlideForge is', kw: 'intro overview', sel: '.hero', heroEnd: true },
    { id: 'manifesto', label: 'What it does', hint: 'Brief in, real PPTX out', kw: 'manifesto pptx brief use cases', sel: '#manifesto' },
    { id: 'how', label: 'Workflow', hint: 'Four quiet steps', kw: 'how it works steps process', sel: '#how' },
    { id: 'features', label: 'Features', hint: 'Live demos', kw: 'bento models tone imagery regenerate language files history', sel: '#features' },
    { id: 'templates', label: 'Templates', hint: 'A curated library', kw: 'library designs pitch course', sel: '#templates' },
    { id: 'mcp', label: 'MCP for agents', hint: 'Let your AI build the deck', kw: 'api claude chatgpt agent oauth endpoint', sel: '#mcp' },
    { id: 'pricing', label: 'Pricing', hint: '$4.99/mo · $50/yr · $1 packs', kw: 'plans pro yearly slide pack cost price trial', sel: '#pricing' },
    { id: 'faq', label: 'FAQ', hint: 'Questions, answered', kw: 'questions help support security export', sel: '#faq' },
    { id: 'start', label: 'Get started', hint: 'Your next deck is one sentence away', kw: 'cta sign up register trial footer', sel: '#start' }
  ];
  const N = STOPS.length;
  $('#sec-total').textContent = String(N).padStart(2, '0');
  const maxY = () => doc.scrollHeight - innerHeight;
  const absTop = el => el.getBoundingClientRect().top + scrollY;
  function computeStops() {
    const vh = innerHeight;
    STOPS.forEach(s => {
      const el = $(s.sel);
      s.start = Math.round(s.heroEnd ? absTop(el) + el.offsetHeight - vh : absTop(el));
    });
    STOPS.forEach((s, i) => {
      const next = STOPS[i + 1];
      s.end = next ? Math.max(s.start, (next.heroEnd || s.id === 'forge') ? s.start : next.start - vh) : Math.max(s.start, maxY());
      if (s.id === 'forge') s.end = s.start;
      s.start = Math.min(s.start, maxY()); s.end = Math.min(s.end, maxY());
    });
  }
  addEventListener('resize', () => { SF.mobile = matchMedia('(max-width: 720px)').matches; computeStops(); });
  addEventListener('load', computeStops);
  setTimeout(computeStops, 2500);
  const regionIndex = y => { let i = 0; STOPS.forEach((s, k) => { if (s.start <= y + 2) i = k; }); return i; };

  // --- smooth scroller (owns window scroll for animated jumps + inertial free scroll)
  const Scroll = (() => {
    let curY = scrollY, target = scrollY, tween = null, lastSet = -9;
    const set = y => { lastSet = Math.round(y); window.scrollTo(0, y); };
    addEventListener('scroll', () => { if (!tween && Math.abs(scrollY - lastSet) > 2) curY = target = scrollY; }, { passive: true });
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    return {
      get busy() { return !!tween; },
      get target() { return tween ? tween.to : target; },
      to(y, opts = {}) {
        y = clamp(Math.round(y), 0, maxY());
        if (tween) { tween.res(); tween = null; }
        if (reduced || opts.instant) { curY = target = y; set(y); return Promise.resolve(); }
        const from = scrollY, dist = Math.abs(y - from);
        if (dist < 2) return Promise.resolve();
        const d = opts.duration || clamp(700 + dist * 0.12, 750, 1250);
        return new Promise(res => { tween = { from, to: y, t0: performance.now(), d, res }; });
      },
      free(dy, lo, hi) { target = clamp(target + dy, lo, hi); },
      tick(now, dt) {
        if (tween) {
          const u = clamp((now - tween.t0) / tween.d), y = tween.from + (tween.to - tween.from) * ease(u);
          set(y); curY = target = y;
          if (u >= 1) { const r = tween.res; tween = null; r(); }
        } else if (Math.abs(target - curY) > 0.4) {
          curY = lerp(curY, target, 1 - Math.pow(0.0009, dt)); set(curY);
        }
      }
    };
  })();

  // --- navigation core
  const announcer = $('#sr-announce');
  let active = 0, announced = -1, jumping = false;
  function announce(i) { if (i === announced) return; announced = i; announcer.textContent = `Section ${i + 1} of ${N}: ${STOPS[i].label}`; }
  function setHash(i, push) {
    const h = '#' + STOPS[i].id;
    if (location.hash === h) return;
    try { history[push ? 'pushState' : 'replaceState'](null, '', h); } catch (e) {}
  }
  async function goTo(i, opts = {}) {
    i = clamp(i, 0, N - 1); computeStops();
    const s = STOPS[i], y = opts.atEnd ? s.end : s.start;
    if (opts.push !== false) setHash(i, true);
    jumping = true; markActive(i);
    await Scroll.to(y, { instant: opts.instant });
    jumping = false; announce(i);
    if (opts.focus) { const el = i <= 1 ? (i === 0 ? $('#hero-title') : $('#idea-title')) : $(s.sel); if (el) { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } }
    hideHint(true);
  }
  const next = () => { const y = Scroll.target, i = regionIndex(y); return goTo(i + 1); };
  const prev = () => { const y = Scroll.target, i = regionIndex(y), s = STOPS[i]; return (y > s.start + 4) ? goTo(i) : goTo(i - 1); };
  SF.nav = { goTo, next, prev, stops: STOPS, get active() { return active; } };

  // --- rail, nav links, counter
  const railList = $('#rail-list');
  STOPS.forEach((s, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="rail__dot" data-i="${i}" aria-label="${i + 1}. ${s.label}"><span class="rail__label" aria-hidden="true"><b>${String(i + 1).padStart(2, '0')}</b>${s.label}</span><i aria-hidden="true"></i></button>`;
    railList.appendChild(li);
  });
  const dots = $$('.rail__dot');
  dots.forEach(d => d.addEventListener('click', () => goTo(+d.dataset.i, { focus: false })));
  const navLinks = $$('.nav__links a, .mobile-menu a[href^="#"]');
  const secN = $('#sec-n'), progressBar = $('#progress-bar');
  function markActive(i) {
    if (i === active && dots[i].hasAttribute('aria-current')) return;
    active = i;
    dots.forEach((d, k) => { if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
    navLinks.forEach(a => { if (a.getAttribute('href') === '#' + STOPS[i].id) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    secN.textContent = String(i + 1).padStart(2, '0');
    doc.dataset.section = STOPS[i].id;
  }
  markActive(0);
  $('#sec-prev').addEventListener('click', prev);
  $('#sec-next').addEventListener('click', next);

  // in-page anchors route through the navigator
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href').slice(1);
    if (!id || a.classList.contains('skip')) return;
    const idx = STOPS.findIndex(s => s.id === id || (id === 'top' && s.id === 'forge'));
    if (idx < 0) return;
    e.preventDefault(); closeMenu(); goTo(idx);
  }));

  // hash deep-linking + back/forward
  function idxFromHash() { const h = decodeURIComponent(location.hash.slice(1)); return STOPS.findIndex(s => s.id === h || (h === 'top' && s.id === 'forge')); }
  function initialHash() { const i = idxFromHash(); if (i > 0) { computeStops(); goTo(i, { instant: true, push: false }); } }
  addEventListener('popstate', () => { const i = idxFromHash(); goTo(i < 0 ? 0 : i, { push: false }); });

  // hero deck click → advance
  sticky.addEventListener('click', e => { if (e.target.closest('a,button,.prompt')) return; if (window.__sfHover) { SF.heroP < 0.5 ? goTo(1) : goTo(2); } });

  // --- keyboard
  const typingTarget = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  const arrowWidget = el => el && el.closest('[role="tablist"], [role="radiogroup"], .templates__viewport, .tone__seg, [role="listbox"], dialog');
  const palette = $('#palette');
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented) return;
    const t = document.activeElement;
    if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); palette.open ? closePalette() : openPalette(); return; }
    if (palette.open) return;
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (typingTarget(t)) return;
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    const k = e.key;
    const interactive = t && t !== document.body && t.closest('a,button,summary,[role="tab"],[role="radio"]');
    if ((k.startsWith('Arrow')) && arrowWidget(t)) return;
    if (k === ' ' && interactive) return;
    let handled = true;
    if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) next();
    else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) prev();
    else if (k === 'Home') goTo(0);
    else if (k === 'End') goTo(N - 1);
    else if (/^[0-9]$/.test(k)) { const n = k === '0' ? 9 : +k - 1; if (n < N) goTo(n, { focus: false }); }
    else if (k === 'Escape') { closeMenu(); hideHint(true); handled = false; }
    else handled = false;
    if (handled) { e.preventDefault(); hideHint(true); }
  });

  // templates carousel: left/right move cards
  const tplSec = $('.templates'), track = $('#tpl-track'), tplCards = $$('.tpl__slide'), tplN = $('#tpl-n'), tplBar = $('#tpl-bar'), tplView = $('.templates__viewport');
  const mqMobile = matchMedia('(max-width: 720px)');
  let tplIdx = 0;
  tplView.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const d = e.key === 'ArrowRight' ? 1 : -1;
    if (mqMobile.matches || reduced) { tplView.scrollBy({ left: d * (tplCards[0].offsetWidth + 20), behavior: reduced ? 'auto' : 'smooth' }); return; }
    computeStops();
    const s = STOPS.find(x => x.id === 'templates'), n = clamp(tplIdx + d, 0, tplCards.length - 1);
    Scroll.to(s.start + (s.end - s.start) * (n / (tplCards.length - 1)), { duration: 650 });
  });

  // --- wheel: one section per gesture, tall sections scroll internally first
  const hijack = () => !capture && !mqMobile.matches && !matchMedia('(pointer: coarse)').matches && !palette.open;
  let lastWheel = 0, g = { used: false, free: false, acc: 0, dir: 0, peak: 0 }, tweenEndedAt = 0;
  addEventListener('wheel', e => {
    if (!hijack() || e.ctrlKey) return;
    if (e.target.closest && e.target.closest('dialog')) return;
    let dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(e.deltaX) > Math.abs(dy) * 1.5) return; // let horizontal gestures pass
    e.preventDefault();
    const now = performance.now(), ady = Math.abs(dy);
    const gap = now - lastWheel; lastWheel = now;
    // new gesture: a pause, or a fresh acceleration after inertia has decayed
    const gapMax = Math.max(170, (window.__sfFrameMs || 16) * 3); // slow devices deliver wheel events less often
    const fresh = gap > gapMax || (g.used && !Scroll.busy && now - tweenEndedAt > 280 && ady > 40 && ady > g.peak * 1.6);
    if (fresh) g = { used: false, free: false, acc: 0, dir: 0, peak: ady };
    g.peak = fresh ? ady : Math.max(ady * 0.5, g.peak * 0.92);
    if (Scroll.busy || g.used) { g.used = true; return; }
    const dir = Math.sign(dy); if (!dir) return;
    if (g.dir && dir !== g.dir) g.acc = 0; g.dir = dir;
    const vh = innerHeight, y = Scroll.target, i = regionIndex(y), s = STOPS[i], tall = s.end - s.start;
    const snapTo = (p) => { g.used = true; p.then(() => { tweenEndedAt = performance.now(); }); };
    if (dir > 0) {
      if (y < s.end - 2) {
        if (tall < vh * 0.36 && !g.free) { if (i < STOPS.length - 1) snapTo(goTo(i + 1)); else snapTo(Scroll.to(s.end)); return; } // short overflow: glide straight on
        if (tall < vh * 0.5 && !g.free) { snapTo(Scroll.to(s.end)); return; }
        g.free = true; Scroll.free(dy, s.start, s.end); return;
      }
      if (g.free) return;
      g.acc += dy; if (g.acc > 18) snapTo(goTo(i + 1));
    } else {
      if (y > s.start + 2) {
        if (tall > 0 && tall < vh * 0.36 && !g.free && i > 0) { snapTo(goTo(i - 1, { atEnd: true })); return; }
        if (tall === 0 || (tall < vh * 0.5 && !g.free)) { snapTo(goTo(i)); return; }
        g.free = true; Scroll.free(dy, s.start, s.end); return;
      }
      if (g.free) return;
      g.acc += dy; if (g.acc < -18 && i > 0) snapTo(goTo(i - 1, { atEnd: true }));
    }
  }, { passive: false });

  // --- command palette
  const palInput = $('#pal-input'), palList = $('#pal-list');
  const ACTIONS = [
    { id: 'act-register', label: 'Start free trial', hint: '7 days at $0', kw: 'signup register', href: '/register', action: true },
    { id: 'act-login', label: 'Sign in', hint: 'slideforge.io/login', kw: 'login account', href: '/login', action: true }
  ];
  let palItems = [], palSel = 0, lastFocus = null;
  function fuzzy(q, text) {
    if (!q) return 1;
    q = q.toLowerCase(); text = text.toLowerCase();
    const idx = text.indexOf(q); if (idx >= 0) return 100 - idx;
    let ti = 0, score = 0, streak = 0;
    for (const ch of q) { const f = text.indexOf(ch, ti); if (f < 0) return 0; streak = f === ti ? streak + 1 : 0; score += 1 + streak * 2; ti = f + 1; }
    return score;
  }
  function renderPalette() {
    const q = palInput.value.trim();
    const all = [...STOPS.map((s, i) => ({ ...s, n: i })), ...ACTIONS];
    palItems = all.map(it => ({ it, sc: Math.max(fuzzy(q, it.label) * 2, fuzzy(q, it.label + ' ' + it.kw + ' ' + it.hint)) })).filter(x => x.sc > 0);
    if (q) palItems.sort((a, b) => b.sc - a.sc);
    palSel = clamp(palSel, 0, Math.max(0, palItems.length - 1));
    palList.innerHTML = palItems.length ? palItems.map(({ it }, k) => `<li role="option" id="pal-opt-${k}" aria-selected="${k === palSel}" data-k="${k}" class="${it.action ? 'is-action' : ''}${!it.action && it.n === active ? ' is-current' : ''}"><span class="pal__n">${it.action ? '↗' : String(it.n + 1).padStart(2, '0')}</span><span class="pal__l">${it.label}</span><span class="pal__h">${it.hint}</span></li>`).join('') : '<li class="pal__empty" role="presentation">No matches</li>';
    palInput.setAttribute('aria-activedescendant', palItems.length ? 'pal-opt-' + palSel : '');
    const sel = $('#pal-opt-' + palSel); if (sel) sel.scrollIntoView({ block: 'nearest' });
  }
  function choose(k) {
    const x = palItems[k]; if (!x) return;
    closePalette(false);
    if (x.it.action) location.href = x.it.href; else goTo(x.it.n, { focus: true });
  }
  function openPalette() {
    if (palette.open) return;
    lastFocus = document.activeElement; palInput.value = ''; palSel = active; renderPalette();
    palette.showModal(); palInput.focus(); hideHint(true);
  }
  function closePalette(restore = true) { if (!palette.open) return; palette.close(); if (restore && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); }
  palInput.addEventListener('input', () => { palSel = 0; renderPalette(); });
  palInput.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); palSel = (palSel + 1) % Math.max(1, palItems.length); renderPalette(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = (palSel - 1 + palItems.length) % Math.max(1, palItems.length); renderPalette(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(palSel); }
    else if (/^[1-9]$/.test(e.key) && !palInput.value) { e.preventDefault(); const n = +e.key - 1; closePalette(false); goTo(n, { focus: true }); }
  });
  palList.addEventListener('click', e => { const li = e.target.closest('[data-k]'); if (li) choose(+li.dataset.k); });
  palList.addEventListener('pointermove', e => { const li = e.target.closest('[data-k]'); if (li && +li.dataset.k !== palSel) { palSel = +li.dataset.k; $$('[role=option]', palList).forEach(o => o.setAttribute('aria-selected', o === li)); palInput.setAttribute('aria-activedescendant', li.id); } });
  palette.addEventListener('click', e => { if (e.target === palette) closePalette(); });
  $('#pal-btn').addEventListener('click', openPalette);

  // --- first-visit keyboard hint
  const hint = $('#kbd-hint');
  let hintTimer = 0;
  function hideHint(remember) {
    if (hint.hidden) { if (remember) try { localStorage.setItem('sf-hint-seen', '1'); } catch (e) {} return; }
    hint.classList.remove('show'); setTimeout(() => hint.hidden = true, 400); clearTimeout(hintTimer);
    if (remember) try { localStorage.setItem('sf-hint-seen', '1'); } catch (e) {}
  }
  $('#kbd-hint-x').addEventListener('click', () => hideHint(true));
  let seen = false; try { seen = localStorage.getItem('sf-hint-seen') === '1'; } catch (e) {}
  if (!seen && !capture && !mqMobile.matches && !/[?&]nohint/.test(location.search)) {
    setTimeout(() => { hint.hidden = false; requestAnimationFrame(() => hint.classList.add('show')); hintTimer = setTimeout(() => hideHint(false), 9000); }, 1800);
  }

  /* ---------- main loop ---------- */
  let lastT = performance.now(), lastAnnounceCheck = 0, pendingIdx = -1;
  function frame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    Scroll.tick(t, dt);
    const vh = innerHeight, vw = innerWidth, y = scrollY;

    // progress + active section
    const mY = maxY();
    progressBar.style.transform = `scaleX(${mY > 0 ? (y / mY).toFixed(4) : 0})`;
    if (!jumping && STOPS[1].start != null) {
      const h = STOPS[0], hEnd = STOPS[1].start;
      let i = regionIndex(y + vh * 0.35);
      if (y < hEnd) i = y > h.start + (hEnd - h.start) * 0.5 ? 1 : 0;
      if (i !== active) { markActive(i); pendingIdx = i; lastAnnounceCheck = t; }
      if (pendingIdx >= 0 && t - lastAnnounceCheck > 450) { announce(pendingIdx); setHash(pendingIdx, false); pendingIdx = -1; }
    }

    // hero (deck first → scatter → headline assembles)
    const hr = heroEl.getBoundingClientRect();
    const hp = capture ? 0 : clamp(-hr.top / Math.max(1, hr.height - vh));
    SF.heroP = hp;
    if (hr.bottom > 0) {
      const s2 = 1 - smooth(0.03, 0.3, hp);          // screen 1 (deck + prompt) visibility
      const s1in = smooth(0.42, 0.88, hp);           // screen 2 (headline) visibility
      sticky.style.setProperty('--s2', s2.toFixed(4));
      sticky.style.setProperty('--s1', (1 - s1in).toFixed(4));
      const on2 = s2 > 0.5, on1 = s1in > 0.5;
      if (stage2.dataset.on !== (on2 ? '1' : '0')) { stage2.dataset.on = on2 ? '1' : '0'; stage2.inert = !on2; }
      if (stage1.dataset.on !== (on1 ? '1' : '0')) { stage1.dataset.on = on1 ? '1' : '0'; stage1.inert = !on1; }
      const near = pointerIn && on1 && !SF.mobile;
      chars.forEach((c, k) => {
        const kk = reduced ? (s1in > 0.5 ? 1 : 0) : clamp(s1in * 1.5 - c.rnd * 0.5);
        let target = c.base;
        if (near) {
          const r = c.el.getBoundingClientRect();
          const dx = (r.left + r.width / 2) - px, dy = (r.top + r.height / 2) - py;
          target = c.base + (c.max - c.base) * Math.exp(-(dx * dx + dy * dy) / (2 * 150 * 150));
        }
        c.w = lerp(c.w, target, 1 - Math.pow(0.0015, dt));
        const st = c.el.style;
        st.setProperty('--w', c.w.toFixed(0));
        st.setProperty('--co', kk.toFixed(3));
        st.setProperty('--ty', ((1 - kk) * (50 + c.rnd * 140)).toFixed(1) + 'px');
        st.setProperty('--tx', ((1 - kk) * c.dx).toFixed(1) + 'px');
        st.setProperty('--rz', ((1 - kk) * c.rz).toFixed(2) + 'deg');
      });
    }

    // manifesto: variable weight by scroll
    const mr = mani.getBoundingClientRect();
    if (mr.top < vh && mr.bottom > 0) {
      const pp = clamp((vh * 0.82 - mr.top) / (mr.height + vh * 0.25)), NW = maniWords.length;
      maniWords.forEach((w, i) => {
        const k = reduced ? 1 : clamp(pp * (NW + 6) - i, 0, 6) / 6;
        w.style.setProperty('--w', (160 + k * 420).toFixed(0));
        w.style.setProperty('--o', (0.16 + k * 0.84).toFixed(3));
      });
    }

    // how auto-advance
    if (howVisible && !howHover && !reduced && !capture) {
      prog += dt / 5.5; tabs[cur].style.setProperty('--prog', prog.toFixed(4));
      if (prog >= 1) setTab((cur + 1) % 4, false);
    }

    // templates horizontal pin
    if (!mqMobile.matches && !reduced && !capture) {
      const tr = tplSec.getBoundingClientRect();
      if (tr.top < vh && tr.bottom > 0) {
        const tp = clamp(-tr.top / Math.max(1, tr.height - vh)), max = track.scrollWidth - vw;
        track.style.transform = `translate3d(${(-tp * max).toFixed(1)}px,0,0)`;
        tplBar.style.transform = `scaleX(${tp.toFixed(4)})`;
        tplIdx = Math.round(tp * (tplCards.length - 1));
        tplN.textContent = String(1 + tplIdx).padStart(2, '0');
        tplCards.forEach(c => {
          const r = c.getBoundingClientRect(), off = ((r.left + r.width / 2) - vw / 2) / vw;
          c.style.setProperty('--ry', (off * -14).toFixed(2) + 'deg');
          c.style.setProperty('--sc', (1 - Math.min(0.08, Math.abs(off) * 0.08)).toFixed(4));
        });
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
