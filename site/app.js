/* Your First Pair — campaign concept microsite
 * 1. Parametric glasses that morph shape + travel between folds on scroll
 * 2. Dotted ASCII field: the world is dots; through a lens (cursor or the glasses) it resolves into sharp glyphs
 * 3. Click ripple ("blink") that pulses through the dot field
 * 4. Frame finder (interactive) + vision slider
 * 5. Live story feed written by a scheduled GitHub Actions run
 */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const hexToRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  /* ------------------------------------------------------------------ *
   * Glasses geometry
   * ------------------------------------------------------------------ */
  const VB_W = 600, VB_H = 260, CX = 300, CY = 130, NPTS = 84;

  const SHAPES = {
    vc:       { w: 196, h: 132, n: 4.2, cat: 0.0, avi: 0.0, trap: 0.12, bridge: 28, stroke: 16 },
    wayfarer: { w: 180, h: 124, n: 3.0, cat: 0.0, avi: 0.0, trap: 0.16, bridge: 38, stroke: 10 },
    big:      { w: 246, h: 222, n: 2.15, cat: 0.0, avi: 0.0, trap: 0.0, bridge: 34, stroke: 4.5 },
    round:    { w: 168, h: 164, n: 2.0, cat: 0.0, avi: 0.0, trap: 0.0, bridge: 44, stroke: 8 },
    rect:     { w: 190, h: 112, n: 5.2, cat: 0.0, avi: 0.0, trap: 0.03, bridge: 36, stroke: 9 },
    aviator:  { w: 180, h: 150, n: 2.3, cat: 0.0, avi: 0.36, trap: 0.1, bridge: 34, stroke: 5.5 },
    cateye:   { w: 186, h: 124, n: 2.6, cat: 0.55, avi: 0.0, trap: 0.12, bridge: 34, stroke: 10 },
    oval:     { w: 186, h: 128, n: 2.0, cat: 0.0, avi: 0.0, trap: 0.0, bridge: 40, stroke: 7 },
  };
  const NUM_KEYS = ['w', 'h', 'n', 'cat', 'avi', 'trap', 'bridge', 'stroke'];

  const NAVY = [0, 0, 66], WHITE = [255, 255, 255];
  const mkParams = (shape, color, tint = [255, 255, 255, 0], glint = 0.8) =>
    ({ ...SHAPES[shape], color: [...color], tint: [...tint], glint });

  function mixParams(a, b, t) {
    const o = {};
    for (const k of NUM_KEYS) o[k] = lerp(a[k], b[k], t);
    o.color = a.color.map((v, i) => lerp(v, b.color[i], t));
    o.tint = a.tint.map((v, i) => lerp(v, b.tint[i], t));
    o.glint = lerp(a.glint, b.glint, t);
    return o;
  }

  // superellipse lens with cat-eye / aviator / trapezoid modifiers. side: -1 left, +1 right
  function lensPoints(p, side, out) {
    const cx = CX + side * (p.bridge / 2 + p.w / 2);
    const e = 2 / p.n;
    for (let i = 0; i < NPTS; i++) {
      const t = (i / NPTS) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      let xn = Math.sign(c) * Math.pow(Math.abs(c), e);
      let yn = Math.sign(s) * Math.pow(Math.abs(s), e);
      xn *= 1 + p.trap * -yn;                                 // wider brow
      if (xn > 0 && yn < 0) {                                  // cat-eye lift (outer top)
        const k = p.cat * xn * xn;
        yn -= k * -yn * 0.9;
        xn += k * 0.22 * -yn;
      }
      if (yn > 0) {                                            // aviator droop
        yn += p.avi * yn * (xn + 1) * 0.5;
        if (xn < 0) xn *= 1 - p.avi * 0.55 * yn;
      }
      out[i * 2] = cx + side * xn * (p.w / 2);
      out[i * 2 + 1] = CY + yn * (p.h / 2);
    }
    return out;
  }
  const ptsToD = pts => {
    let d = `M${pts[0].toFixed(1)} ${pts[1].toFixed(1)}`;
    for (let i = 2; i < pts.length; i += 2) d += `L${pts[i].toFixed(1)} ${pts[i + 1].toFixed(1)}`;
    return d + 'Z';
  };

  /* ------------------------------------------------------------------ *
   * Stage: the fixed SVG that travels between anchors
   * ------------------------------------------------------------------ */
  const svg = $('#specs');
  const el = {
    lensL: $('#lens-l'), lensR: $('#lens-r'), bridge: $('#bridge'),
    templeL: $('#temple-l'), templeR: $('#temple-r'), glintL: $('#glint-l'), glintR: $('#glint-r'),
  };
  svg.setAttribute('width', VB_W);
  svg.setAttribute('height', VB_H);

  const ptsL = new Float32Array(NPTS * 2), ptsR = new Float32Array(NPTS * 2);
  const stage = {
    screenL: new Float32Array(NPTS * 2),
    screenR: new Float32Array(NPTS * 2),
    visible: true, x: 0, y: 0, w: 0, rot: 0,
  };

  // Frame finder live params (lerped toward target every frame)
  const finder = { target: mkParams('rect', NAVY, [0, 0, 66, 0.06], 0.7) };
  finder.current = mixParams(finder.target, finder.target, 0);

  const anchorDefs = {
    hero:   () => mkParams('vc', [10, 10, 20], [255, 255, 255, 0], 0.9),
    blur:   () => mkParams('big', NAVY, [255, 255, 255, 0], 0.5),
    firsts: () => mkParams('round', WHITE, [28, 187, 180, 0.14], 0.6),
    finder: () => finder.current,
  };
  let anchors = [];

  // Pinned hero film
  const film = $('#hero'), pin = $('.film-pin');
  const FILM = { top: 0, len: 1 };

  function measureAnchors() {
    const vh = innerHeight;
    const fr = film.getBoundingClientRect();
    FILM.top = fr.top + scrollY;
    FILM.len = Math.max(1, fr.height - pin.offsetHeight);
    const pinTop = pin.getBoundingClientRect().top;
    anchors = $$('[data-anchor]').map(a => {
      const r = a.getBoundingClientRect();
      const key = a.dataset.anchor;
      if (key === 'hero') {
        // viewport position while the film is pinned; held for the whole pin
        return { key, el: a, x: r.left, vy: r.top - pinTop, w: r.width, h: r.height, s: 0, e: FILM.top + FILM.len };
      }
      const top = r.top + scrollY;
      const s = Math.max(0, top + r.height / 2 - vh / 2);
      return { key, el: a, x: r.left, vy: top - s, top, w: r.width, h: r.height, s, e: s };
    });
    anchors.sort((a, b) => a.s - b.s);
  }

  /* ------------------------------------------------------------------ *
   * Turntable (real product photos) + narration beats
   * ------------------------------------------------------------------ */
  const tt = $('#turntable');
  // Angle views of one Lenskart frame, scrubbed by scroll. Order = rotation order.
  const TURN = (window.TURN_VIEWS || []);
  const turnImgs = TURN.map(v => {
    const img = new Image();
    img.src = v.src; img.alt = ''; img.decoding = 'async';
    img.style.setProperty('--tt-w', `${v.w || 600}px`);
    if (v.dx || v.dy) img.style.translate = `${v.dx || 0}px ${v.dy || 0}px`;
    img.dataset.flip = v.flip ? '-1' : '1';
    img.dataset.ok = '0';
    img.onload = () => { img.dataset.ok = '1'; };
    tt.appendChild(img);
    return img;
  });
  const hasTurn = () => turnImgs.length > 1 && turnImgs.every(i => i.dataset.ok === '1');

  const BEATS = [0, 0.24, 0.62];        // film progress where each headline line takes over
  const TURN_END = 0.6, MORPH_END = 0.8; // photos spin until TURN_END, then hand over to the vector frame
  const narrLines = $$('#narr .np');
  narrLines.forEach(line => {
    const words = line.textContent.split(/\s+/).filter(Boolean);
    line.innerHTML = words.map((w, i) => `<span class="w" style="--i:${i}">${w}</span>`).join(' ');
  });
  let beat = -1;
  function setBeat(b) {
    if (b === beat) return;
    narrLines.forEach((l, i) => {
      l.classList.toggle('is-on', i === b);
      l.classList.toggle('is-out', i !== b);
      l.setAttribute('aria-hidden', String(i !== b));
    });
    $('#narr').setAttribute('aria-label', narrLines[b].textContent);
    beat = b;
  }
  const turnDeg = $('#turn-deg'), turnFill = $('#turn-fill'), turnMeter = $('.turn-meter');

  // returns opacity of the vector glasses (0 = photos fully showing)
  function updateFilm() {
    const p = clamp((scrollY - FILM.top) / FILM.len);
    let b = 0; for (let i = 0; i < BEATS.length; i++) if (p >= BEATS[i]) b = i;
    setBeat(b);
    const tp = clamp(p / TURN_END);
    turnDeg.textContent = `${Math.round(tp * 360)}°`;
    turnFill.style.width = `${(tp * 100).toFixed(1)}%`;
    turnMeter.style.opacity = p > MORPH_END ? 0 : 1;

    if (!hasTurn()) { tt.style.opacity = 0; return { vec: 1, spin: tp }; }
    // crossfade between neighbouring views
    const f = tp * (turnImgs.length - 1);
    const i0 = Math.floor(f), fr = f - i0;
    // quick swap around the midpoint + a squash, so it reads as a turn rather than a dissolve
    const swap = clamp((fr - 0.42) / 0.16);
    const squash = 1 - 0.22 * Math.sin(fr * Math.PI);
    turnImgs.forEach((img, i) => {
      let o = 0, sx = 1;
      if (i === i0) { o = 1 - swap; sx = squash; }
      else if (i === i0 + 1) { o = swap; sx = squash; }
      img.style.opacity = o.toFixed(3);
      img.style.transform = `translate(-50%, -50%) scaleX(${(sx * img.dataset.flip).toFixed(3)})`;
    });
    const vec = clamp((p - TURN_END) / (MORPH_END - TURN_END));
    tt.style.opacity = (1 - vec).toFixed(3);
    return { vec, spin: 0 };
  }

  const mouse = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, last: -1e9, kind: 'mouse' };

  function updateStage(now) {
    const y = scrollY;
    let x0, y0, w0, params, heroWeight = 0;

    if (!anchors.length) return;
    const filmState = updateFilm();
    const first = anchors[0], last = anchors[anchors.length - 1];
    stage.bigWeight = 0;
    if (y <= first.e) {
      x0 = first.x; y0 = first.vy; w0 = first.w; params = anchorDefs[first.key]();
      heroWeight = 1;
    } else if (y >= last.s) {
      x0 = last.x; y0 = last.top - y; w0 = last.w; params = anchorDefs[last.key]();
    } else {
      let i = 0;
      while (i < anchors.length - 2 && y >= anchors[i + 1].s) i++;
      const A = anchors[i], B = anchors[i + 1];
      const raw = (y - A.e) / Math.max(1, B.s - A.e);
      const t = easeInOut(clamp((raw - 0.08) / 0.84));
      x0 = lerp(A.x, B.x, t);
      y0 = lerp(A.vy, B.vy, t);
      w0 = lerp(A.w, B.w, t);
      params = mixParams(anchorDefs[A.key](), anchorDefs[B.key](), t);
      if (A.key === 'hero') heroWeight = 1 - t;
      if (A.key === 'blur') stage.bigWeight = 1 - t;
      if (B.key === 'blur') stage.bigWeight = t;
    }

    // hero: follow the cursor a little + idle float
    const bob = reduceMotion ? 0 : Math.sin(now / 900) * 5 * heroWeight;
    const rot = reduceMotion ? 0 : mouse.nx * 5 * heroWeight;
    y0 += bob + mouse.ny * 8 * heroWeight;
    x0 += mouse.nx * 10 * heroWeight;

    const s = w0 / VB_W;
    const h0 = VB_H * s;
    stage.x = x0; stage.y = y0; stage.w = w0; stage.rot = rot;
    stage.visible = y0 + h0 > -40 && y0 < innerHeight + 40;

    const base = `translate(${(x0 + w0 / 2).toFixed(2)}px, ${(y0 + h0 / 2).toFixed(2)}px) rotate(${rot.toFixed(3)}deg)`;
    // no photos available: fake the turn by squashing the vector frame
    const sx = s * (filmState.spin ? Math.cos(filmState.spin * Math.PI * 2) : 1);
    svg.style.transform = `${base} scale(${sx.toFixed(5)}, ${s.toFixed(5)}) translate(${-CX}px, ${-CY}px)`;
    tt.style.transform = `${base} scale(${s.toFixed(5)}) translate(${-CX}px, ${-CY}px)`;
    svg.style.opacity = filmState.vec.toFixed(3);
    stage.lensActive = filmState.vec > 0.55 && Math.abs(sx / s) > 0.9;
    svg.style.visibility = stage.visible ? 'visible' : 'hidden';
    tt.style.visibility = stage.visible ? 'visible' : 'hidden';
    if (!stage.visible) return;

    // geometry
    lensPoints(params, -1, ptsL);
    lensPoints(params, 1, ptsR);
    el.lensL.setAttribute('d', ptsToD(ptsL));
    el.lensR.setAttribute('d', ptsToD(ptsR));

    const { w, h, n, bridge, trap } = params;
    const yb = CY - h * 0.22;
    const ynB = 0.44;
    const xnAt = Math.pow(1 - Math.pow(ynB, n), 1 / n) * (1 + trap * ynB);
    const innerOff = bridge / 2 + (w / 2) * (1 - xnAt) - 1.5;
    el.bridge.setAttribute('d',
      `M${CX - innerOff} ${yb} Q${CX} ${yb - 16 - bridge * 0.12} ${CX + innerOff} ${yb}`);

    const outer = bridge / 2 + w * 0.985;
    const yt = CY - h * 0.3 - params.cat * h * 0.12;
    el.templeL.setAttribute('d', `M${CX - outer} ${yt} L${CX - outer - 24} ${yt - 5}`);
    el.templeR.setAttribute('d', `M${CX + outer} ${yt} L${CX + outer + 24} ${yt - 5}`);

    const glint = (cx) =>
      `M${cx - w * 0.3} ${CY - h * 0.02} Q${cx - w * 0.3} ${CY - h * 0.3} ${cx - w * 0.08} ${CY - h * 0.34}`;
    el.glintL.setAttribute('d', glint(CX - bridge / 2 - w / 2));
    el.glintR.setAttribute('d', glint(CX + bridge / 2 + w / 2));

    const col = `rgb(${params.color.map(Math.round).join(',')})`;
    const tint = `rgba(${params.tint.slice(0, 3).map(Math.round).join(',')},${params.tint[3].toFixed(3)})`;
    for (const p of [el.lensL, el.lensR]) {
      p.setAttribute('stroke', col); p.setAttribute('stroke-width', params.stroke.toFixed(2)); p.setAttribute('fill', tint);
    }
    for (const p of [el.bridge, el.templeL, el.templeR]) {
      p.setAttribute('stroke', col); p.setAttribute('stroke-width', (params.stroke * 0.9).toFixed(2));
    }
    for (const p of [el.glintL, el.glintR]) {
      p.setAttribute('stroke-width', Math.max(2, params.stroke * 0.45).toFixed(2));
      p.setAttribute('opacity', (params.glint * 0.9).toFixed(2));
      // glints read on the white folds only when lenses are tinted; keep them subtle in white areas
      p.setAttribute('stroke', params.tint[3] > 0.02 ? '#fff' : '#1CBBB4');
    }

    // screen-space lens polygons for the dot field
    const cos = Math.cos(rot * Math.PI / 180), sin = Math.sin(rot * Math.PI / 180);
    const tx = x0 + w0 / 2, ty = y0 + h0 / 2;
    const toScreen = (src, dst) => {
      for (let i = 0; i < src.length; i += 2) {
        const px = (src[i] - CX) * s, py = (src[i + 1] - CY) * s;
        dst[i] = tx + px * cos - py * sin;
        dst[i + 1] = ty + px * sin + py * cos;
      }
    };
    toScreen(ptsL, stage.screenL);
    toScreen(ptsR, stage.screenR);
  }

  /* ------------------------------------------------------------------ *
   * Dotted ASCII field
   * ------------------------------------------------------------------ */
  const canvas = $('#field');
  const ctx = canvas.getContext('2d');
  const zone = $('.field-zone');
  const RAMP = ' .:-=+*#%@';
  const F = { CW: 10, CH: 14, cols: 0, rows: 0, W: 0, H: 0, dpr: 1, zoneTop: 0, zoneH: 0,
              sCols: 0, sRows: 0, sharp: null, soft: null, cleared: false };
  const ripples = [];
  const lensCursor = { x: innerWidth / 2, y: innerHeight * 0.4, r: 92 };

  function sizeCanvas() {
    F.dpr = Math.min(2, devicePixelRatio || 1);
    F.W = innerWidth; F.H = innerHeight;
    const small = F.W < 700;
    F.CW = small ? 9 : 10; F.CH = small ? 13 : 14;
    lensCursor.r = small ? 70 : 92;
    canvas.width = Math.round(F.W * F.dpr);
    canvas.height = Math.round(F.H * F.dpr);
    F.cols = Math.ceil(F.W / F.CW) + 1;
    F.rows = Math.ceil(F.H / F.CH) + 1;
  }

  // Draw the "world" (an eye chart + a blackboard) in screen-space px, sampled down to a per-cell ink grid.
  function buildScene() {
    const zr = zone.getBoundingClientRect();
    F.zoneTop = zr.top + scrollY;
    F.zoneH = zr.height - FILM.len;   // scene is laid out as if the film were not pinned
    const SS = 3;
    const sCols = F.cols, sRows = Math.ceil(F.zoneH / F.CH) + 2;
    const c = document.createElement('canvas');
    c.width = sCols * SS; c.height = sRows * SS;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(SS / F.CW, 0, 0, SS / F.CH, 0, 0); // draw in CSS px relative to zone top
    g.fillStyle = '#000';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fontFam = '"Plus Jakarta Sans", system-ui, sans-serif';

    // ---- hero: eye chart
    const heroTop = 0, heroH = pin.offsetHeight, mid = F.W / 2;
    const chart = [['E', 220], ['F  P', 132], ['T  O  Z', 92], ['L  P  E  D', 66], ['P  E  C  F  D', 48],
                   ['E  D  F  C  Z  P', 36], ['F  E  L  O  P  Z  D', 27], ['D  E  F  P  O  T  E  C', 21]];
    const total = chart.reduce((a, [, s]) => a + s * 1.32, 0);
    const k = Math.min(1, (heroH * 0.98) / total) * (F.W < 700 ? 0.62 : 1);
    let yy = heroTop + heroH * 0.04;
    for (const [txt, size] of chart) {
      const fs = size * k;
      g.font = `800 ${fs}px ${fontFam}`;
      yy += fs * 0.66;
      g.fillText(txt, mid, yy);
      yy += fs * 0.66;
    }

    // ---- concept 01: a blackboard; each big lens frames a word
    const big = $('[data-anchor="blur"]').getBoundingClientRect();
    const bTop = big.top - zr.top - FILM.len, sc = big.width / VB_W, P = SHAPES.big;
    // words that live *inside* each big lens (attached to the glasses, not the page)
    const words = ['HELLO,', 'WORLD.'];
    F.lensWords = [-1, 1].map((side, i) => {
      const lw = Math.ceil(P.w * sc), lh = Math.ceil(P.h * sc);
      const wc = document.createElement('canvas'); wc.width = lw; wc.height = lh;
      const wg = wc.getContext('2d', { willReadFrequently: true });
      let fs = lh * 0.34;
      wg.font = `800 ${fs}px ${fontFam}`;
      const m = wg.measureText(words[i]).width;
      if (m > lw * 0.8) { fs *= (lw * 0.8) / m; wg.font = `800 ${fs}px ${fontFam}`; }
      wg.textAlign = 'center'; wg.textBaseline = 'middle'; wg.fillStyle = '#000';
      wg.fillText(words[i], lw / 2, lh / 2);
      return { w: lw, h: lh, a: wg.getImageData(0, 0, lw, lh).data, refW: big.width };
    });
    // chalk scribbles around the board
    const scrib = ['2 + 2 = 4', 'homework p.42', 'a b c d e f g', 'x² + y² = r²', 'H₂O', 'PAGE 17 ↓', '7 × 8 = 56', 'the quick brown fox'];
    g.font = `700 26px ${fontFam}`;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const blurSec = $('#blur').getBoundingClientRect();
    for (let i = 0; i < 14; i++) {
      const sx = rnd() * F.W, sy = blurSec.top - zr.top - FILM.len + 80 + rnd() * (blurSec.height - 160);
      // keep scribbles off the lenses
      if (sy > bTop - 20 && sy < bTop + big.height + 20 && sx > big.left && sx < big.right) continue;
      g.fillText(scrib[i % scrib.length], sx, sy);
    }

    // ---- sample alpha into the cell grid
    const img = g.getImageData(0, 0, c.width, c.height).data;
    const sharp = new Float32Array(sCols * sRows);
    for (let r = 0; r < sRows; r++) {
      for (let col = 0; col < sCols; col++) {
        let sum = 0;
        for (let yy2 = 0; yy2 < SS; yy2++) {
          const row = (r * SS + yy2) * c.width;
          for (let xx = 0; xx < SS; xx++) sum += img[(row + col * SS + xx) * 4 + 3];
        }
        sharp[r * sCols + col] = sum / (SS * SS * 255);
      }
    }
    // soft = box-blurred copy (what you see without glasses)
    const soft = boxBlur(boxBlur(sharp, sCols, sRows, 2), sCols, sRows, 2);
    Object.assign(F, { sCols, sRows, sharp, soft });
  }

  function boxBlur(src, w, h, rad) {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    const n = rad * 2 + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let k = -rad; k <= rad; k++) s += src[y * w + clamp(x + k, 0, w - 1)];
      tmp[y * w + x] = s / n;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let k = -rad; k <= rad; k++) s += tmp[clamp(y + k, 0, h - 1) * w + x];
      out[y * w + x] = s / n;
    }
    return out;
  }

  const BUCKETS = 8;
  const bucketPts = Array.from({ length: BUCKETS }, () => []);
  const tealPts = [];

  function drawField(now) {
    const zr = zone.getBoundingClientRect();
    if (zr.bottom <= 0 || zr.top >= F.H || !F.sharp) {
      if (!F.cleared) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); F.cleared = true; }
      return;
    }
    F.cleared = false;
    const { CW, CH, sCols, sRows, soft, sharp } = F;
    ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0);
    ctx.clearRect(0, 0, F.W, F.H);

    const inZone = -zr.top;
    const off = inZone - clamp(inZone, 0, FILM.len);
    const r0 = Math.floor(off / CH);
    const fy = off - r0 * CH;
    const bottom = Math.min(F.H, zr.bottom);

    // live ripples
    for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].t0 > 1700) ripples.splice(i, 1);

    for (const b of bucketPts) b.length = 0;
    tealPts.length = 0;
    const tw = reduceMotion ? 0 : now * 0.0016;

    for (let r = 0; r <= F.rows; r++) {
      const sr = r0 + r;
      if (sr < 0 || sr >= sRows) continue;
      const y = r * CH - fy + CH / 2;
      if (y > bottom) break;
      for (let c = 0; c < sCols; c++) {
        let x = c * CW + CW / 2, yy = y;
        const ink = soft[sr * sCols + c];
        let boost = 0;
        for (const rp of ripples) {
          const age = (now - rp.t0) / 1700;
          const R = age * Math.max(F.W, F.H) * 0.75;
          const dx = x - rp.x, dy = y - rp.y;
          const d = Math.hypot(dx, dy) || 1;
          const band = Math.exp(-(((d - R) / 34) ** 2)) * (1 - age);
          if (band > 0.01) { x += (dx / d) * band * 9; yy += (dy / d) * band * 9; boost += band; }
        }
        const twinkle = 0.035 * Math.sin(c * 0.61 + sr * 1.37 + tw);
        const a = clamp(0.1 + ink * 0.6 + twinkle + boost * 0.6);
        const size = 1.1 + ink * 3.0 + boost * 2.2;
        if (boost > 0.3) tealPts.push(x, yy, size);
        else bucketPts[Math.min(BUCKETS - 1, (a * BUCKETS) | 0)].push(x, yy, size);
      }
    }
    ctx.fillStyle = '#333368';
    for (let b = 0; b < BUCKETS; b++) {
      const arr = bucketPts[b];
      if (!arr.length) continue;
      ctx.globalAlpha = (b + 0.5) / BUCKETS;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += 3) {
        const s = arr[i + 2];
        ctx.rect(arr[i] - s / 2, arr[i + 1] - s / 2, s, s);
      }
      ctx.fill();
    }
    if (tealPts.length) {
      ctx.globalAlpha = 0.95; ctx.fillStyle = '#1CBBB4'; ctx.beginPath();
      for (let i = 0; i < tealPts.length; i += 3) { const s = tealPts[i + 2]; ctx.rect(tealPts[i] - s / 2, tealPts[i + 1] - s / 2, s, s); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ---- sharp glyphs, seen through lenses
    const regions = [];
    regions.push({ type: 'circle', x: lensCursor.x, y: lensCursor.y, r: lensCursor.r });
    if (stage.visible && stage.lensActive) {
      const ctr = p => { let x = 0, y = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; } return [x / (p.length / 2), y / (p.length / 2)]; };
      const [lx0, ly0] = ctr(stage.screenL), [rx0, ry0] = ctr(stage.screenR);
      const lw = F.lensWords || [];
      regions.push({ type: 'poly', pts: stage.screenL, word: lw[0], cx: lx0, cy: ly0 });
      regions.push({ type: 'poly', pts: stage.screenR, word: lw[1], cx: rx0, cy: ry0 });
    }

    ctx.font = `600 ${CH - 2}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const reg of regions) {
      let x0, y0, x1, y1;
      ctx.save();
      ctx.beginPath();
      if (reg.type === 'circle') {
        ctx.arc(reg.x, reg.y, reg.r, 0, Math.PI * 2);
        x0 = reg.x - reg.r; x1 = reg.x + reg.r; y0 = reg.y - reg.r; y1 = reg.y + reg.r;
      } else {
        const p = reg.pts; x0 = y0 = Infinity; x1 = y1 = -Infinity;
        ctx.moveTo(p[0], p[1]);
        for (let i = 0; i < p.length; i += 2) {
          ctx.lineTo(p[i], p[i + 1]);
          x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
        }
        ctx.closePath();
      }
      y1 = Math.min(y1, bottom);
      if (x1 < 0 || x0 > F.W || y1 < 0 || y0 > F.H || y1 <= y0) { ctx.restore(); continue; }
      ctx.clip();
      ctx.fillStyle = '#fff';
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      const ca = Math.max(0, Math.floor(x0 / CW)), cb = Math.min(sCols - 1, Math.ceil(x1 / CW));
      const ra = Math.floor((y0 + fy) / CH) - 1, rb = Math.ceil((y1 + fy) / CH);
      for (let r = ra; r <= rb; r++) {
        const sr = r0 + r;
        if (sr < 0 || sr >= sRows) continue;
        const y = r * CH - fy + CH / 2;
        for (let c = ca; c <= cb; c++) {
          let ink = sharp[sr * sCols + c];
          if (reg.word && stage.bigWeight > 0.02) {
            const Wd = reg.word, k = stage.w / Wd.refW;
            const px = Math.round((c * CW + CW / 2 - reg.cx) / k + Wd.w / 2);
            const py = Math.round((y - reg.cy) / k + Wd.h / 2);
            if (px >= 0 && py >= 0 && px < Wd.w && py < Wd.h) {
              // average a few samples so letters read as ASCII mass
              let a = 0;
              for (let oy = -3; oy <= 3; oy += 3) for (let ox = -2; ox <= 2; ox += 2) {
                const qx = clamp(px + ox, 0, Wd.w - 1), qy = clamp(py + oy, 0, Wd.h - 1);
                a += Wd.a[(qy * Wd.w + qx) * 4 + 3];
              }
              ink = Math.max(ink, (a / (15 * 255)) * stage.bigWeight);
            }
          }
          if (ink < 0.04) {
            ctx.fillStyle = 'rgba(51,51,104,0.22)';
            ctx.fillText('.', c * CW + CW / 2, y);
          } else {
            ctx.fillStyle = ink > 0.55 ? '#000042' : 'rgba(0,0,66,0.62)';
            ctx.fillText(RAMP[Math.min(RAMP.length - 1, 1 + ((ink * (RAMP.length - 1)) | 0))], c * CW + CW / 2, y);
          }
        }
      }
      ctx.restore();
    }

    // cursor lens ring with optometrist ticks
    const { x: lx, y: ly, r: lr } = lensCursor;
    if (ly < bottom + lr) {
      ctx.strokeStyle = '#1CBBB4';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        ctx.moveTo(lx + Math.cos(a) * (lr - 7), ly + Math.sin(a) * (lr - 7));
        ctx.lineTo(lx + Math.cos(a) * (lr + 7), ly + Math.sin(a) * (lr + 7));
      }
      ctx.stroke();
    }
  }

  /* ------------------------------------------------------------------ *
   * Pointer, ripples, idle autopilot
   * ------------------------------------------------------------------ */
  addEventListener('pointermove', e => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.last = performance.now(); mouse.kind = e.pointerType;
  }, { passive: true });
  addEventListener('pointerdown', e => {
    if (e.target.closest('button, a, input, label')) return;
    const zr = zone.getBoundingClientRect();
    if (e.clientY > zr.bottom) return;
    ripples.push({ x: e.clientX, y: e.clientY, t0: performance.now() });
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.last = performance.now(); mouse.kind = e.pointerType;
  });

  let nextAutoBlink = performance.now() + 3500;
  function updateCursor(now) {
    const idle = now - mouse.last > 2600 || mouse.kind === 'touch' && now - mouse.last > 1200;
    let tx, ty;
    if (idle && !reduceMotion) {
      // autopilot: the lens wanders on its own so the page is alive while you watch
      tx = F.W * (0.5 + 0.34 * Math.sin(now * 0.00042));
      ty = F.H * (0.42 + 0.2 * Math.sin(now * 0.00067 + 1.3));
      if (now > nextAutoBlink) { ripples.push({ x: tx, y: ty, t0: now }); nextAutoBlink = now + 4200; }
    } else {
      tx = mouse.x; ty = mouse.y;
    }
    const k = idle ? 0.05 : 0.28;
    lensCursor.x = lerp(lensCursor.x, tx, k);
    lensCursor.y = lerp(lensCursor.y, ty, k);
    const tnx = idle ? 0 : clamp((mouse.x / F.W - 0.5) * 2, -1, 1);
    const tny = idle ? 0 : clamp((mouse.y / F.H - 0.5) * 2, -1, 1);
    mouse.nx = lerp(mouse.nx, tnx, 0.08);
    mouse.ny = lerp(mouse.ny, tny, 0.08);
  }

  /* ------------------------------------------------------------------ *
   * Frame finder
   * ------------------------------------------------------------------ */
  const REC = {
    round:  { classic: 'rect', bold: 'wayfarer', playful: 'cateye' },
    oval:   { classic: 'aviator', bold: 'wayfarer', playful: 'round' },
    square: { classic: 'round', bold: 'oval', playful: 'cateye' },
    heart:  { classic: 'oval', bold: 'aviator', playful: 'round' },
  };
  const INFO = {
    rect:     ['The Rectangle', 'Clean angles that add definition to softer features.'],
    wayfarer: ['The Wayfarer', 'A strong brow line that frames the face with confidence.'],
    cateye:   ['The Cat-Eye', 'Lifted corners that draw the eye up to the cheekbones.'],
    aviator:  ['The Aviator', 'A teardrop lens that suits balanced, oval proportions.'],
    round:    ['The Round', 'Soft circles that balance angles and strong jawlines.'],
    oval:     ['The Oval', 'Gentle curves that soften angular features.'],
  };
  const COLOR_NAMES = { '#000042': 'Midnight Navy', '#1CBBB4': 'Lenskart Teal', '#8A4B23': 'Tortoise', '#D9779B': 'Rose', '#B8913A': 'Gold' };
  const state = { face: 'round', vibe: 'classic', color: '#000042', name: '' };

  function applyFinder() {
    const shape = REC[state.face][state.vibe];
    const rgb = hexToRgb(state.color);
    finder.target = mkParams(shape, rgb, [...rgb, 0.08], 0.75);
    const [name, why] = INFO[shape];
    $('#result-name').textContent = `${name} in ${COLOR_NAMES[state.color]}`;
    $('#result-why').textContent = why;
    const nm = state.name.trim();
    let who = 'Your first pair';
    if (nm && !/^(me|myself|i)$/i.test(nm)) who = `${nm}${/s$/i.test(nm) ? '’' : '’s'} first pair`;
    $('#result-for').textContent = who;
  }
  $$('.chips, .swatches').forEach(group => {
    group.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('button', group).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      state[group.dataset.key] = b.dataset.v;
      applyFinder();
    });
  });
  $('#who-name').addEventListener('input', e => { state.name = e.target.value; applyFinder(); });
  $('#finder-form').addEventListener('submit', e => e.preventDefault());

  const power = $('#power'), powerOut = $('#power-out'), visionText = $('#vision-text');
  function applyPower() {
    const v = parseFloat(power.value);
    visionText.style.filter = `blur(${(Math.abs(v) * 1.9).toFixed(2)}px)`;
    powerOut.textContent = v === 0 ? '0.00 D · in focus' : `${v.toFixed(2)} D`;
    visionText.textContent = v === 0 ? 'Hello, sharp world.' : 'Hello, sharp world.';
    visionText.style.color = v === 0 ? '#0e7f7a' : '';
  }
  power.addEventListener('input', applyPower);
  applyPower();
  applyFinder();
  finder.current = mixParams(finder.target, finder.target, 0);

  /* ------------------------------------------------------------------ *
   * Firsts: reveal on scroll
   * ------------------------------------------------------------------ */
  const io = new IntersectionObserver(entries => {
    for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }, { threshold: 0.25 });
  $$('.first-card').forEach((c, i) => { c.style.transitionDelay = `${(i % 3) * 90}ms`; io.observe(c); });

  /* ------------------------------------------------------------------ *
   * Live story (written by GitHub Actions)
   * ------------------------------------------------------------------ */
  const TRIGGERS = { schedule: 'Schedule (every 15 min)', push: 'Code push', workflow_dispatch: 'Manual run', local: 'Local build' };
  let builtAt = null;
  function relTime(d) {
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 60) return `${Math.max(0, s)}s ago`;
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    return `${Math.round(s / 3600)} h ago`;
  }
  function paintBuilt() {
    if (!builtAt) return;
    $('#auto-at').textContent = `${builtAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${relTime(builtAt)}`;
  }
  async function loadLive() {
    try {
      const res = await fetch(`live.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      const d = await res.json();
      $('#story-quote').textContent = d.story.quote;
      $('#story-by').textContent = `${d.story.name}, ${d.story.age} · ${d.story.city}`;
      $('#story-frame').textContent = `First pair: ${d.story.frame} · Story ${d.index + 1} of ${d.total}`;
      $('#auto-by').textContent = d.publisher || 'GitHub Actions';
      $('#auto-run').textContent = d.run ? `#${d.run}` : 'local';
      $('#auto-trigger').textContent = TRIGGERS[d.trigger] || d.trigger;
      builtAt = new Date(d.generatedAt);
      paintBuilt();
    } catch (err) {
      $('#story-quote').textContent = 'The first time the bus number was readable before the bus arrived.';
      $('#story-by').textContent = 'Live feed unavailable, showing a default story.';
    }
  }
  loadLive();
  setInterval(paintBuilt, 30000);
  setInterval(loadLive, 120000);

  /* ------------------------------------------------------------------ *
   * Boot + loop
   * ------------------------------------------------------------------ */
  function layout() {
    sizeCanvas();
    measureAnchors();
    buildScene();
  }
  let resizeT;
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(layout, 120); });
  new ResizeObserver(() => { clearTimeout(resizeT); resizeT = setTimeout(layout, 120); }).observe(document.body);

  function frame(now) {
    // ease finder params toward their target
    finder.current = mixParams(finder.current, finder.target, reduceMotion ? 1 : 0.12);
    updateCursor(now);
    updateStage(now);
    drawField(now);
    requestAnimationFrame(frame);
  }

  layout();
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(layout);
  requestAnimationFrame(frame);
})();
