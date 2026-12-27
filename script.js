/* Page behaviour. Every effect is optional: the page reads the same without it. */
(function () {
  'use strict';
  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const calmQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = calmQuery.matches;
  calmQuery.addEventListener('change', () => location.reload());
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let vw = innerWidth, vh = innerHeight;

  /* ---------- text splitting (screen readers keep the plain sentence) ---------- */
  function split(el) {
    const plain = document.createElement('span'), show = document.createElement('span');
    plain.className = 'sr'; plain.textContent = el.textContent;
    show.setAttribute('aria-hidden', 'true');
    while (el.firstChild) show.append(el.firstChild);
    let i = 0;
    (function walk(node) {
      [...node.childNodes].forEach(n => {
        if (n.nodeType === 1) return walk(n);
        if (n.nodeType !== 3) return;
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const w = document.createElement('span'); w.className = 'w';
          for (const c of part) { const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; s.style.setProperty('--i', i++); w.append(s); }
          frag.append(w);
        });
        n.replaceWith(frag);
      });
    })(show);
    if (el.closest('[aria-hidden],a[aria-label]')) el.append(show); else el.append(plain, show);
  }
  $$('.split,.kin').forEach(split);

  $$('.scrub').forEach(el => {
    el.innerHTML = el.textContent.split(' ').map(w => `<span class="sw">${w}</span>`).join(' ');
  });
  $$('.odo').forEach(el => {
    const text = el.textContent;
    el.innerHTML = `<span class="sr">${text}</span>` + [...text].map((c, i) => /\d/.test(c)
      ? `<span class="col" aria-hidden="true"><span class="roll" style="--n:${+c + 10};--i:${i}">${Array.from({ length: 20 }, (_, k) => `<i>${k % 10}</i>`).join('')}</span></span>`
      : `<span aria-hidden="true">${c}</span>`).join('');
  });

  /* ---------- clock and footer year ---------- */
  const clock = $('#statusClock'), fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const tick = () => { if (!document.hidden) clock.textContent = fmt.format(new Date()) + ' NPT'; };
  tick(); setInterval(tick, 1000);
  $('#copyYear').textContent = new Date().getFullYear();

  /* ---------- scene set-up ---------- */
  const canvas = $('#field');
  const lite = !fine || innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 2;
  root.classList.toggle('lite', lite);
  let field = null;
  try { field = window.SignalField && SignalField.create(canvas, { lite }); } catch (e) { field = null; }
  root.classList.add(field ? 'gl' : 'no-gl');

  /* नमस्ते is sampled from a small mask image, so no Devanagari font is needed. */
  if (field) {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), w = c.width = 420, h = c.height = Math.round(420 * img.height / img.width), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, pts = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 128) pts.push((i / w - 0.5) * 6, (0.5 - j / h) * 6 * h / w);
      field.setMask({ pts, step: 6 / w }); wake();
    };
    img.src = 'namaste.png';
  }

  /* ---------- layout cache: read once, use every frame ---------- */
  const grounds = $$('[data-ground]').map(el => ({ el, scene: el.hasAttribute('data-scene'), top: 0, bottom: 0, colors: null }));
  const capTrack = $('#capTrack'), capSlot = $('#capSlot'), wordSlot = $('#wordSlot'), roles = $$('.role'), caps = $$('.cap'), meters = $$('.cap-meter i');
  const exp = $('#experience'), capSec = $('#capabilities'), stack = $('#stack'), projects = $$('.project');
  const G = {};
  const pageTop = el => el.getBoundingClientRect().top + scrollY;

  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function rgb(css) { probe.fillStyle = css; const h = probe.fillStyle; return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }
  function readColors() {
    grounds.forEach(g => {
      const s = getComputedStyle(g.el), v = n => rgb(s.getPropertyValue(n).trim());
      g.colors = [...v('--pt'), ...v('--pa'), ...v('--pp')]; g.bg = s.getPropertyValue('--bg').trim();
    });
  }

  function layout() {
    vw = root.clientWidth; vh = innerHeight;
    // Pin the capability stage only when its content fits the screen.
    capSec.classList.remove('pinned');
    if (field && !calm && vh >= 600) {
      capSec.classList.add('pinned');
      const need = Math.max(...caps.map(c => c.offsetHeight)) + $('.cap-head').offsetHeight + (vw <= 860 ? 200 : 60) + 130;
      if (need > vh) capSec.classList.remove('pinned');
    }
    stack.classList.remove('stackable');
    const tall = Math.max(...projects.map(p => p.offsetHeight));
    stack.classList.toggle('stackable', !calm && tall + 130 < vh);
    projects.filter(p => !p.classList.contains('gone')).forEach((p, i) => p.style.setProperty('--k', i));

    grounds.forEach(g => { g.top = pageTop(g.el); g.bottom = g.top + g.el.offsetHeight; });
    G.capTop = pageTop(capTrack); G.capH = capTrack.offsetHeight; G.pinned = capSec.classList.contains('pinned');
    G.roles = roles.map(r => { const t = pageTop(r); return [t, t + r.offsetHeight]; });
    G.expTop = grounds[2].top; G.expH = grounds[2].bottom - grounds[2].top;
    G.max = root.scrollHeight - vh;
    const cr = capSlot.getBoundingClientRect(), cs = $('.cap-stage').getBoundingClientRect();
    G.cap = { x: cr.left + cr.width / 2, y: cr.top - cs.top + cr.height / 2, w: cr.width, h: cr.height };
    const wr = wordSlot.getBoundingClientRect(); G.word = { x: wr.left + wr.width / 2, y: wr.top + scrollY + wr.height / 2, w: wr.width, h: wr.height };
    G.projects = projects.map(p => p.offsetHeight);
    kins.forEach(k => k.measure());
  }

  /* ---------- kinetic letters: weight and width follow the pointer and the load ---------- */
  const kins = $$('.kin').map(el => {
    const chars = $$('.ch', el), cs = getComputedStyle(el);
    const base = [parseFloat(cs.fontStretch) || 100, parseFloat(cs.fontWeight) || 800];
    const now = chars.map(() => 0), pos = chars.map(() => [0, 0]);
    let top = 0, height = 0, size = 100, dirty = false;
    const k = {
      el, visible: false,
      measure() {
        chars.forEach(c => { c.style.fontStretch = ''; c.style.fontWeight = ''; }); now.fill(0);
        const r = el.getBoundingClientRect(); top = r.top + scrollY; height = r.height; size = parseFloat(getComputedStyle(el).fontSize);
        chars.forEach((c, i) => { const q = c.getBoundingClientRect(); pos[i] = [q.left + q.width / 2, q.top + scrollY + q.height / 2]; });
      },
      frame(px, py, on, load, t) {
        const y = top - scrollY; if (y > vh || y + height < 0 || !height) return;
        let any = false;
        const reach = Math.max(110, size * 1.35);
        for (let i = 0; i < chars.length; i++) {
          let goal = 0;
          if (on) { const dx = pos[i][0] - px, dy = (pos[i][1] - scrollY - py) * 1.2; goal = Math.exp(-(dx * dx + dy * dy) / (reach * reach)); }
          if (load > 0.02) goal = goal * (1 - load) + load * Math.sin(t * 23 + i * 2.4) * Math.sin(t * 11 + i);
          const v = now[i] + (goal - now[i]) * (load > 0.1 ? 0.5 : 0.13);
          if (Math.abs(v - now[i]) > 0.002 || (Math.abs(v) > 0.004 && Math.abs(goal) < 0.002)) {
            now[i] = v; any = true;
            const s = chars[i].style; s.fontStretch = clamp(base[0] - v * 34, 50, 150).toFixed(1) + '%'; s.fontWeight = clamp(base[1] + v * 100 - Math.abs(v) * 420, 100, 900).toFixed(0);
          } else if (now[i] && Math.abs(goal) < 0.002) { now[i] = 0; chars[i].style.fontStretch = ''; chars[i].style.fontWeight = ''; }
        }
        dirty = any;
      },
      get dirty() { return dirty; }
    };
    return k;
  });
  // Lock heading words to their final width so lines never re-wrap while letters open up.
  function lockWords() {
    $$('.split').forEach(el => {
      const done = el.classList.contains('in'); el.style.cssText = 'transition:none'; el.classList.add('in');
      const chs = $$('.ch', el); chs.forEach(c => { c.style.transition = 'none'; });
      const fs = parseFloat(getComputedStyle(el).fontSize), ws = $$('.w', el); ws.forEach(w => { w.style.width = ''; });
      const widths = ws.map(w => w.getBoundingClientRect().width / fs);
      ws.forEach((w, i) => { w.style.width = (widths[i] + 0.004).toFixed(3) + 'em'; });
      // A fixed, contained box keeps each letter's layout work inside its own heading.
      const box = el.getBoundingClientRect(); el.style.width = Math.ceil(box.width + 1) + 'px'; el.style.height = box.height.toFixed(1) + 'px'; el.style.contain = 'layout size';
      if (!done) el.classList.remove('in');
      void el.offsetWidth; chs.forEach(c => { c.style.transition = ''; });
    });
  }

  /* ---------- reveals ---------- */
  const reveals = $$('.split,.rise,.odo');
  if (calm || !('IntersectionObserver' in window)) reveals.forEach(e => e.classList.add('in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    // Wait one frame after fonts so the narrow state is painted first.
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { lockWords(); layout(); requestAnimationFrame(() => reveals.forEach(e => io.observe(e))); wake(); });
  }

  /* ---------- pointer, shock, load ---------- */
  const ptr = { x: vw / 2, y: vh / 2, nx: 0, ny: 0, e: 0, push: 0, on: false, sx: 0, sy: 0 };
  const shock = { x: 0, y: 0, r: 9, a: 0 };
  let load = 0, holding = false, releasedAt = 0, recovering = false;
  const toN = (x, y) => [x / vw * 2 - 1, 1 - y / vh * 2];
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const d = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.on = true; ptr.e = Math.min(1, ptr.e + d * 0.006); wake();
  }, { passive: true });
  root.addEventListener('pointerleave', () => { ptr.on = false; });
  addEventListener('pointerdown', e => {
    if (calm || e.target.closest('#stressButton')) return;
    [shock.x, shock.y] = toN(e.clientX, e.clientY); shock.r = 0; shock.a = 1; wake();
  }, { passive: true });

  const stressBtn = $('#stressButton'), stressText = $('#stressText'), statusText = $('#statusText');
  function hold() { if (holding || calm) return; holding = true; recovering = false; stressBtn.classList.add('on'); stressText.textContent = 'Under load. Let go to recover.'; statusText.textContent = 'under load'; wake(); }
  function release() { if (!holding) return; holding = false; recovering = true; releasedAt = performance.now(); stressBtn.classList.remove('on'); statusText.textContent = 'recovering'; }
  stressBtn.addEventListener('pointerdown', e => { if (e.button) return; try { stressBtn.setPointerCapture(e.pointerId); } catch (_) {} hold(); });
  ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(n => stressBtn.addEventListener(n, release));
  stressBtn.addEventListener('contextmenu', e => e.preventDefault());
  stressBtn.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(); } });
  stressBtn.addEventListener('keyup', release);
  addEventListener('blur', release);

  /* ---------- intro: noise settles into the ridge ---------- */
  const intro = $('#intro'); let introT = 1, introLen = 2300;
  let seen = false; try { seen = sessionStorage.getItem('hari-intro') === '1'; sessionStorage.setItem('hari-intro', '1'); } catch (_) {}
  function endIntro() { if (!root.classList.contains('introing')) return; root.classList.remove('introing'); intro.classList.add('out'); setTimeout(() => { intro.hidden = true; }, 400); }
  function skipIntro() { if (introT < 1) { introT = Math.max(introT, 0.62); introLen = 900; } endIntro(); }
  if (field && !calm && !seen && !location.hash && scrollY < 40) {
    introT = 0; intro.hidden = false; root.classList.add('introing');
    $('#introSkip').addEventListener('click', skipIntro);
    ['wheel', 'touchmove', 'keydown', 'pointerdown', 'scroll'].forEach(n => addEventListener(n, skipIntro, { once: true, passive: true }));
  }

  /* ---------- theme ---------- */
  const themeBtn = $('#themeToggle'), themeMeta = $('meta[name=theme-color]');
  function applyTheme(t, save) {
    root.dataset.theme = t; themeBtn.setAttribute('aria-label', t === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
    if (save) try { localStorage.setItem('hari-theme', t); } catch (_) {}
    readColors(); chrome(true); draw(performance.now(), true); arts.forEach(a => a.colors());
  }
  themeBtn.addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light', r = themeBtn.getBoundingClientRect();
    root.style.setProperty('--tx', r.left + r.width / 2 + 'px'); root.style.setProperty('--ty', r.top + r.height / 2 + 'px');
    if (document.startViewTransition && !calm) document.startViewTransition(() => applyTheme(next, true)); else applyTheme(next, true);
  });

  /* ---------- menu ---------- */
  const navBtn = $('#navToggle'), navLinks = $('#navLinks'), main = $('main'), foot = $('.footer');
  function menu(open) {
    navLinks.classList.toggle('open', open); navBtn.setAttribute('aria-expanded', open); navBtn.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    main.inert = foot.inert = open;
  }
  navBtn.addEventListener('click', () => menu(!navLinks.classList.contains('open')));
  navLinks.addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && navLinks.classList.contains('open')) { menu(false); navBtn.focus(); } });
  matchMedia('(min-width: 861px)').addEventListener('change', e => { if (e.matches) menu(false); });

  /* ---------- navigation colours and active link follow the section underneath ---------- */
  const navbar = $('#navbar'), links = $$('.nav-link').map(a => [a, document.getElementById(a.dataset.section)]);
  let navGround = '', navActive = null;
  function chrome(force) {
    const y = scrollY + navbar.offsetHeight - 2, g = grounds.find(q => y >= q.top && y < q.bottom) || grounds[0];
    const cls = ['g-base', 'g-red', 'g-blue'].find(c => g.el.classList.contains(c));
    if (cls !== navGround || force) { navbar.classList.remove('g-base', 'g-red', 'g-blue'); navbar.classList.add(cls); navGround = cls; themeMeta.content = g.bg; waveInk = g.colors; }
    const mid = scrollY + vh * 0.45; let act = null;
    grounds.forEach(q => { if (mid >= q.top && mid < q.bottom) act = q.el.id; });
    if (act !== navActive) { navActive = act; links.forEach(([a, s]) => { const on = s.id === act; a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }); }
  }

  /* ---------- progress line: a trace that is busy while you scroll and flat at rest ---------- */
  const wave = $('#wave'), wctx = wave.getContext('2d'); let waveInk = null, waveAmp = 0, waveKey = '';
  function sizeWave() { const d = Math.min(devicePixelRatio || 1, 2); wave.width = vw * d; wave.height = 22 * d; wctx.setTransform(d, 0, 0, d, 0, 0); waveKey = ''; }
  function drawWave(t) {
    const p = G.max > 0 ? clamp(scrollY / G.max, 0, 1) : 0, amp = calm ? 0 : Math.min(9, waveAmp * 9 + load * 9), key = p.toFixed(4) + navGround + root.dataset.theme;
    if (amp < 0.05 && key === waveKey) return; waveKey = amp < 0.05 ? key : '';
    wctx.clearRect(0, 0, vw, 22); const end = p * vw, c = waveInk || [1, 1, 1, 1, 1, 1];
    wctx.lineWidth = 2.5; wctx.strokeStyle = `rgb(${c.slice(3, 6).map(v => v * 255 | 0)})`; wctx.beginPath();
    for (let x = 0; x <= end; x += 4) { const env = Math.exp(-Math.pow((end - x) / 220, 2)); wctx.lineTo(x, 11 + Math.sin(x * 0.09 - t * 16) * Math.sin(x * 0.031 + t * 5) * amp * env); }
    wctx.stroke();
  }

  /* ---------- scroll-linked page parts ---------- */
  const reels = $$('.reel'), scrubWords = $$('.sw'), principles = $$('.principle');
  let capOn = 0;
  function scrollParts() {
    const y = scrollY;
    // year counter
    let at = 0; G.roles.forEach(([t], i) => { if (i) at += ss(t - vh * 0.75, t - vh * 0.25, y); });
    reels.forEach(r => r.style.setProperty('--at', Math.round(at))); G.role = at;
    // capability stage
    if (G.pinned) {
      const p = clamp((y - G.capTop) / (G.capH - vh), 0, 1), on = p < 0.34 ? 0 : p < 0.68 ? 1 : 2; G.capP = p;
      if (on !== capOn) { capOn = on; caps.forEach((c, i) => { c.classList.toggle('on', i === on); c.classList.toggle('past', i < on); }); }
      meters.forEach((m, i) => m.style.setProperty('--p', clamp((p - i * 0.34) / 0.34, 0, 1).toFixed(3)));
    } else G.capP = clamp((y + vh * 0.5 - G.capTop) / G.capH, 0, 1);
    // lead paragraph lights up word by word
    if (scrubWords.length && !calm) { const r = scrubWords[0].parentNode.getBoundingClientRect(); if (r.top < vh && r.bottom > -200) { const p = (vh * 0.86 - r.top) / (vh * 0.36 + r.height * 0.5); scrubWords.forEach((w, i) => w.classList.toggle('lit', i / scrubWords.length < p)); } }
    else scrubWords.forEach(w => w.classList.add('lit'));
    // principles widen as they cross the middle
    if (!calm) principles.forEach(e => { const r = e.getBoundingClientRect(), m = r.top + r.height / 2; e.classList.toggle('lit', m > vh * 0.34 && m < vh * 0.66 && Math.abs(m - vh / 2) <= r.height * 0.62); });
    // stacked project panels ease back as the next one arrives
    if (stack.classList.contains('stackable')) {
      const live = projects.filter(p => !p.classList.contains('gone')), rs = live.map(p => p.getBoundingClientRect().top);
      live.forEach((p, i) => { const n = rs[i + 1]; const c = n === undefined ? 0 : clamp(1 - (n - rs[i] - 16) / (p.offsetHeight), 0, 1); p.style.scale = (1 - c * 0.06).toFixed(4); });
    } else projects.forEach(p => { p.style.scale = ''; });
  }

  /* ---------- which scene are we in? ---------- */
  function sceneAt(y) {
    let s = 0;
    const cross = i => { const t = grounds[i].top - y; return ss(vh * 0.92, vh * 0.3, t) ; };
    s += cross(1) + cross(2) + cross(3);
    if (G.pinned) s += ss(0.27, 0.41, G.capP) + ss(0.61, 0.75, G.capP); else s += 2 * ss(0.3, 0.9, G.capP);
    s += cross(4) + cross(5) + cross(6);
    return s;
  }
  const M = Array.from({ length: 9 }, () => ({ s: 1, rx: 0, ry: 0, rz: 0, x: 0, y: 0, z: 0 })), SH = Array.from({ length: 9 }, () => [0, 0]);
  function pose(t, mx, my) {
    const wide = vw > 860, W = field.worldWidth(), perPx = W / vw, y = scrollY;
    const slot = (i, cx, cy) => { SH[i][0] = cx / vw * 2 - 1; SH[i][1] = 1 - cy / vh * 2; };
    SH[0][1] = SH[1][1] = wide ? -0.12 : -0.36;
    // branch network rides the job history
    M[2].y = (G.role || 0) * 8; M[2].ry = Math.sin(t * 0.13) * 0.2 + mx * 0.25; M[2].rx = -my * 0.12; M[2].rx = 0;
    M[2].s = 1; slot(2, wide ? vw * 0.27 : vw * 0.66, vh * 0.5);
    // capability objects sit in their slot
    const c = G.pinned ? { x: G.cap.x, y: G.cap.y + Math.max(0, G.capTop - y) + Math.min(0, G.capTop + G.capH - vh - y), r: Math.min(G.cap.w, G.cap.h) } : { x: vw * (wide ? 0.74 : 0.6), y: vh * 0.5, r: Math.min(vw, vh) * 0.7 };
    [3, 4, 5].forEach((i, k) => { M[i].s = c.r * perPx / [5.7, 5.3, 5.6][k]; M[i].ry = t * [0.16, 0.2, 0.12][k] + mx * 0.5 + 0.5; M[i].rx = [0.42, 0.3, 0.5][k] - my * 0.25; slot(i, c.x, c.y); });
    M[7].rz = t * 0.03; slot(7, wide ? vw * 0.72 : vw * 0.7, vh * 0.42); M[7].ry = mx * 0.06;
    M[8].s = Math.min(G.word.w * perPx / 6.1, G.word.h * perPx / 3.4); M[8].ry = mx * 0.32; M[8].rx = -my * 0.18; slot(8, G.word.x, G.word.y - y + 18);
  }

  /* ---------- the frame loop ---------- */
  const colors = new Float32Array(27), edges = [9e4, 9e4];
  let sp = 0, last = 0, lastY = scrollY, raf = 0, time = 0, slow = 0, frames = 0, skip = false, half = false, drawnY = -1;
  function bands() {
    const y = scrollY, list = grounds.filter(g => g.bottom > y + 0.5 && g.top < y + vh * 1.15).slice(0, 3); if (!list.length) list.push(grounds[grounds.length - 1]);
    for (let i = 0; i < 3; i++) colors.set((list[i] || list[list.length - 1]).colors, i * 9);
    edges[0] = list[1] ? list[1].top - y : 9e4; edges[1] = list[2] ? list[2].top - y : 9e4;
  }
  function draw(now, once) {
    const dt = clamp((now - last) / 1000, 0.001, 0.05); if (!once) last = now;
    const y = scrollY, dy = Math.abs(y - lastY); lastY = y;
    if (dy || once || drawnY !== y) { scrollParts(); chrome(); drawnY = y; }
    waveAmp += (Math.min(1, dy / 60) - waveAmp) * 0.14;
    if (!field && calm) { drawWave(0); return; }

    if (!calm) {
      time += dt;
      if (introT < 1) { introT = Math.min(1, introT + dt * 1000 / introLen); if (introT > 0.5) endIntro(); }
      load += holding ? (1 - load) * (1 - Math.exp(-dt * 2.6)) : -load * (1 - Math.exp(-dt * 2.9));
      stressBtn.style.setProperty('--load', load.toFixed(3));
      if (recovering && load < 0.03) { recovering = false; load = 0; stressText.textContent = `Calm again in ${((now - releasedAt) / 1000).toFixed(1)} s.`; statusText.textContent = 'systems nominal'; }
      ptr.e *= Math.exp(-dt * 1.9); shock.r += dt * 1.7; shock.a *= Math.exp(-dt * 1.7);
      const k = 1 - Math.exp(-dt * 5); ptr.sx += ((ptr.on ? ptr.x / vw * 2 - 1 : 0) - ptr.sx) * k; ptr.sy += ((ptr.on ? 1 - ptr.y / vh * 2 : 0) - ptr.sy) * k;
      const early = introT < 0.55 ? 1 - introT / 0.55 : 0;
      kins.forEach(q => q.frame(ptr.x, ptr.y, ptr.on && fine, q.el.classList.contains('intro-name') ? early : (introT < 1 ? 0 : load), time));
    }
    drawWave(time);

    if (field) {
      const goal = sceneAt(y); let alpha = 1, show;
      if (calm) { sp = Math.round(goal); const off = goal - Math.floor(goal); alpha = off ? Math.abs(off - 0.5) * 2 : 1; show = sp; }
      else { sp += (goal - sp) * (1 - Math.exp(-dt * 9)); if (Math.abs(goal - sp) < 0.0005) sp = goal; show = sp; }
      pose(calm ? 2 : time, ptr.sx, ptr.sy); bands();
      if (vw <= 860) { const s = clamp(show, 0, 8), quiet = [1, 0.5, 0.32, 1, 1, 1, 0.8, 0.6, 1]; const a = Math.floor(s), b = Math.min(8, a + 1); alpha *= lerp(quiet[a], quiet[b], s - a); if (!G.pinned && s > 2.5 && s < 5.5) alpha *= 0.2; }
      const n = toN(ptr.x, ptr.y);
      field.render({ sp: show, intro: introT, time: calm ? 2 : time, storm: calm ? 0 : Math.max(load, introT < 1 ? (1 - introT) * 0.5 : 0), ptr: [n[0], n[1], calm ? 0 : ptr.e, ptr.on && fine && !calm ? 0.16 : 0], shock: [shock.x, shock.y, shock.r, calm ? 0 : shock.a], sway: calm ? [0, 0] : [ptr.sx * 0.45, ptr.sy * 0.16], edges, colors, models: M, shifts: SH, alpha });
    }
    if (fine && !calm) reticleFrame(dt);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (half && (skip = !skip)) return;
    const gap = now - last; draw(now);
    // If the device cannot keep up, lower the resolution first, then halve the frame rate.
    if (gap < 200 && !root.classList.contains('introing')) { frames++; if (gap > 24) slow++; if (frames >= 90) { if (slow > 45 && !half) { if (field && field.lower()) resize(true); else half = true; } frames = slow = 0; } }
  }
  function wake() { if (calm) { cancelAnimationFrame(raf); raf = requestAnimationFrame(n => draw(n, true)); } else if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; release(); } else { tick(); wake(); } });
  if (calm) addEventListener('scroll', wake, { passive: true });

  let fieldW = 0, fieldH = 0;
  function resize(force) {
    layout();
    if (field) { const h = canvas.clientHeight || vh; if (force || vw !== fieldW || h !== fieldH) { fieldW = vw; fieldH = h; field.resize(vw, h, devicePixelRatio || 1); } }
    sizeWave(); drawnY = -1; wake();
  }
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!calm && root.clientWidth !== vw) lockWords(); resize(); }, 120); });
  new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => resize(), 120); }).observe(main);

  /* ---------- magnetic buttons, tilt, reticle ---------- */
  const reticle = $('#reticle'), rt0 = { x: vw / 2, y: vh / 2, w: 34, h: 34 }; let lock = null;
  function reticleFrame(dt) {
    if (!ptr.on) { reticle.classList.remove('live'); return; } reticle.classList.add('live');
    let g = { x: ptr.x - 17, y: ptr.y - 17, w: 34, h: 34 };
    if (lock && lock.isConnected) { const r = lock.getBoundingClientRect(); if (r.width) g = { x: r.left - 7, y: r.top - 7, w: r.width + 14, h: r.height + 14 }; }
    const k = 1 - Math.exp(-dt * 16); for (const q in g) rt0[q] += (g[q] - rt0[q]) * k;
    reticle.style.transform = `translate(${rt0.x.toFixed(1)}px,${rt0.y.toFixed(1)}px)`; reticle.style.setProperty('--w', rt0.w.toFixed(1) + 'px'); reticle.style.setProperty('--h', rt0.h.toFixed(1) + 'px');
  }
  if (fine && !calm) {
    document.addEventListener('pointerover', e => { lock = e.target.closest('a,button'); });
    $$('[data-magnet]').forEach(el => {
      const pull = el.dataset.magnet === 'soft' ? 0.04 : 0.26; let anim;
      el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2; if (anim) { anim.cancel(); anim = null; } el.style.transform = `translate(${dx * pull}px,${dy * pull}px)`; });
      el.addEventListener('pointerleave', () => { const from = el.style.transform; el.style.transform = ''; anim = el.animate([{ transform: from || 'none' }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2,1.6,.4,1)' }); });
    });
    $$('[data-tilt]').forEach(el => {
      const card = el.closest('.project') || el; let x = 0, y = 0, tx = 0, ty = 0, on = 0;
      const step = () => { x += (tx - x) * 0.13; y += (ty - y) * 0.13; el.style.setProperty('--rx', x.toFixed(2) + 'deg'); el.style.setProperty('--ry', y.toFixed(2) + 'deg'); on = Math.abs(tx - x) + Math.abs(ty - y) > 0.02 ? requestAnimationFrame(step) : 0; };
      const go = () => { if (!on) on = requestAnimationFrame(step); };
      card.addEventListener('pointermove', e => { const r = card.getBoundingClientRect(); ty = ((e.clientX - r.left) / r.width - 0.5) * 14; tx = -((e.clientY - r.top) / r.height - 0.5) * 10; go(); });
      card.addEventListener('pointerleave', () => { tx = ty = 0; go(); });
    });
  }

  /* ---------- project drawings ---------- */
  const DRAW = {
    // appointment board filling up under a steady trace
    hospital(c, w, h, t, q, col) {
      const n = 9, m = 6, s = Math.min(w / (n + 2.4), h / (m + 2.4)), ox = (w - n * s) / 2, oy = (h - m * s) / 2, r = s * 0.36;
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const k = (i * 7 + j * 11) % 17 / 17, on = 0.5 + 0.5 * Math.sin(t * 0.7 + k * 6.28), near = Math.exp(-(((i + 0.5) * s + ox - q.x) ** 2 + ((j + 0.5) * s + oy - q.y) ** 2) / (s * s * 2.4)) * q.on;
        const f = clamp(ss(0.35, 0.75, on) + near, 0, 1), x = ox + (i + 0.5) * s, y = oy + (j + 0.5) * s, z = r * (0.62 + f * 0.38);
        c.globalAlpha = 0.35 + f * 0.4; c.fillStyle = col.c; c.beginPath(); c.roundRect(x - z, y - z, z * 2, z * 2, s * 0.13); c.fill();
      }
      c.globalAlpha = 1; c.strokeStyle = col.a; c.lineWidth = Math.max(3, s * 0.09); c.lineJoin = c.lineCap = 'round'; c.beginPath();
      const beat = u => { const p = ((u % 1) + 1) % 1; return p < 0.4 || p > 0.62 ? 0 : p < 0.44 ? -(p - 0.4) * 3 : p < 0.5 ? -0.12 + (p - 0.44) * 18 : p < 0.56 ? 0.96 - (p - 0.5) * 23 : -0.42 + (p - 0.56) * 7; };
      const head = (t * 0.16 % 1.15) * w; let hy = h / 2;
      for (let x = 0; x <= Math.min(head, w); x += 2) { const v = h / 2 - beat(x / w * 3.2) * h * 0.24; c.lineTo(x, v); hy = v; }
      c.stroke(); if (head <= w) { c.fillStyle = col.b; c.beginPath(); c.arc(head, hy, s * 0.17, 0, 7); c.fill(); }
    },
    // a record of the sound, drawn as a ring
    music(c, w, h, t, q, col) {
      const R = Math.min(w, h) * 0.24, cx = w / 2, cy = h / 2, n = 96, pa = Math.atan2(q.y - cy, q.x - cx);
      c.lineCap = 'round'; c.lineWidth = Math.max(2.5, R * 0.045);
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.2832 + t * 0.12; let d = Math.abs(((a - pa + 9.4248) % 6.2832 + 6.2832) % 6.2832 - 3.1416);
        const near = Math.exp(-d * d * 5) * q.on, v = (0.22 + 0.55 * Math.abs(Math.sin(i * 0.42 + t * 1.7) * Math.sin(i * 0.17 - t * 1.1)) + near * 0.45) * R * 0.95;
        c.strokeStyle = near > 0.4 || i % 8 === 0 ? col.b : col.a; c.beginPath(); c.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.lineTo(cx + Math.cos(a) * (R + v), cy + Math.sin(a) * (R + v)); c.stroke();
      }
      c.lineWidth = 1.5; c.strokeStyle = col.c; for (let k = 1; k < 7; k++) { c.beginPath(); c.arc(cx, cy, R * (0.3 + k * 0.095), t * (k % 2 ? 0.5 : -0.4) + k, t * (k % 2 ? 0.5 : -0.4) + k + 5.1); c.stroke(); }
      c.fillStyle = col.a; c.beginPath(); c.arc(cx, cy, R * 0.17, 0, 7); c.fill();
    },
    // scattered readings fall into order; the pointer decides how much
    ops(c, w, h, t, q, col) {
      const cols = 13, rows = 15, px = w * 0.8 / cols, py = h * 0.74 / rows, r = Math.min(px, py) * 0.34, auto = ss(-0.45, 0.45, Math.sin(t * 0.55)), order = lerp(auto, clamp(q.x / w * 1.4 - 0.15, 0, 1), q.on);
      for (let i = 0; i < cols; i++) {
        const top = 3 + Math.round(9 * Math.pow(0.5 + 0.5 * Math.sin(i * 0.6 - 1.3), 1.2) + i * 0.2);
        for (let j = 0; j < top; j++) {
          const s = i * 31 + j * 17, rx = (Math.sin(s * 12.9) * 43758.5 % 1 + 1) % 1, ry = (Math.sin(s * 78.2) * 24634.6 % 1 + 1) % 1, e = ss(rx * 0.5, rx * 0.5 + 0.5, order);
          const x = lerp((0.05 + rx * 0.9) * w + Math.sin(t * 1.1 + s) * 9, w * 0.1 + (i + 0.5) * px, e), y = lerp((0.06 + ry * 0.88) * h + Math.cos(t * 0.9 + s) * 9, h * 0.88 - (j + 0.5) * py, e);
          c.fillStyle = j === top - 1 ? col.b : col.a; c.globalAlpha = j === top - 1 ? 1 : 0.45 + e * 0.55; c.beginPath(); c.arc(x, y, r * (j === top - 1 ? 1.25 : 1), 0, 7); c.fill();
        }
      }
      c.globalAlpha = 1;
    }
  };
  const arts = $$('[data-art]').map(cv => {
    const c = cv.getContext('2d'), box = cv.parentNode, q = { x: 0, y: 0, on: 0, goal: 0 }, col = {}; let w = 0, h = 0, seen = false, run = 0, t = 1.5, was = 0;
    const paint = () => { c.clearRect(0, 0, w, h); DRAW[cv.dataset.art](c, w, h, t, q, col); };
    const step = n => { const dt = Math.min(0.05, (n - was) / 1000); was = n; t += dt; q.on += (q.goal - q.on) * 0.08; paint(); run = seen && !document.hidden ? requestAnimationFrame(step) : 0; };
    const start = () => { if (!run && seen && !calm && !document.hidden) { was = performance.now(); run = requestAnimationFrame(step); } };
    const a = {
      colors() { const s = getComputedStyle(cv); col.a = s.getPropertyValue('--a'); col.b = s.getPropertyValue('--b'); col.c = s.getPropertyValue('--c'); if (w) paint(); }
    };
    new ResizeObserver(() => { w = box.clientWidth; h = box.clientHeight; if (!w) return; const d = Math.min(devicePixelRatio || 1, 2); cv.width = w * d; cv.height = h * d; c.setTransform(d, 0, 0, d, 0, 0); a.colors(); }).observe(box);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; start(); }).observe(box);
    document.addEventListener('visibilitychange', start);
    if (fine) { box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); q.x = (e.clientX - r.left) / r.width * w; q.y = (e.clientY - r.top) / r.height * h; q.goal = 1; }); box.addEventListener('pointerleave', () => { q.goal = 0; }); }
    return a;
  });

  /* ---------- filters ---------- */
  const filters = $$('.filter-button');
  filters.forEach(b => b.addEventListener('click', () => {
    filters.forEach(o => o.setAttribute('aria-pressed', o === b));
    projects.forEach(p => {
      const show = b.dataset.filter === 'all' || p.dataset.category === b.dataset.filter, was = !p.classList.contains('gone');
      p.classList.toggle('gone', !show);
      if (show && !was && !calm) p.animate([{ opacity: 0, translate: '0 60px' }, { opacity: 1, translate: '0 0' }], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
    });
    layout(); drawnY = -1; wake();
  }));

  /* ---------- copy email ---------- */
  const toast = $('#toast'); let toastT;
  const say = m => { toast.textContent = m; toast.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('show'), 2400); };
  $$('.copy-button').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); say('Email copied'); } catch (_) { say(b.dataset.copy); } }));

  /* ---------- go ---------- */
  readColors(); applyThemeLabel();
  function applyThemeLabel() { themeBtn.setAttribute('aria-label', root.dataset.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'); }
  if (calm && document.fonts) document.fonts.ready.then(() => resize(true));
  resize(true); scrollParts(); sp = sceneAt(scrollY); chrome(true); wake();
  addEventListener('load', () => resize());
  if (field) { let k = 0; const next = () => { if (k < 9) { field.warm(k++); setTimeout(next, 60); } }; setTimeout(next, introT < 1 ? 2600 : 300); }
  window.__siteReady = true;
  window.__field = field;
})();
