/**
 * Horizontal Timeline — vertical scroll drives one keyframed story: the walker, the globe, the track,
 * the baseline and the ghost year all read from the same `state`, so they always agree.
 * Desktop only — mobile uses a vertical fallback (no JS needed).
 *
 * Architecture:
 *   timeline.js         driver: scroll -> state (see the CONTRACT in timeline-figure.js); track, counter, events
 *   timeline-figure.js  createFigure(svg).update(state)  — the stickman
 *   timeline-globe.js   createGlobe(svg).update(state)   — the Earth
 *
 * The story is a list of segments laid end to end over the pinned scroll:
 *   dwell     at a stop (same-year events share one): year holds, the walker creeps a few px
 *   walk      to the next stop when the gap is short; the year rolls with the distance walked
 *   friction  before a big gap (>= 3 years): lots of scroll, little movement, the year holds (counter strains)
 *   jump      across the big gap: plays at a fixed rate once committed; the year rolls fast, the globe spins
 *   run       the last stretch, from the last stop reached to "now" (late 2026) on the dashed line
 *   hold      at "now": the upcoming stop (and its "More to come…" line) comes into view ahead
 * Every segment maps its local progress to `u`, the px position along the track under the globe.
 * The globe's place on the arc is proportional to u (ending where the future still fits on screen), and the
 * track is translated so u sits under it.
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { createFigure } from './timeline-figure.js';
import { createGlobe } from './timeline-globe.js';

gsap.registerPlugin(ScrollTrigger);

// --- rhythm (scroll weights; normalised over the pinned scroll) ---
const WEIGHT = {
  dwellFirst: 0.5,
  dwell: 0.7,
  dwellPerExtraItem: 0.3,   // same-year groups get more reading time
  dwellAfterJump: 0.5,      // extra on landing, so the catch-up never eats it
  walk: 0.6,                // one-year step
  walkPerExtraYear: 0.1,
  run: 0.9,                 // last stop -> now
  hold: 1.1,                // at now, while the future comes into view
  friction: 1.8,            // resistance: lots of scroll, little movement
  jump: 1.2,
};
const BIG_GAP = 3;           // years; from here on: friction + jump instead of a walk
const DRIFT = 14;            // px along the track the walker creeps on each side of a stop while dwelling
const FRICTION_SHARE = 0.1;  // share of a big gap covered while pushing against the friction
const JUMP_SECONDS = 0.62;   // airtime; the jump plays at this rate once the scroll commits to it
const LANDING_SECONDS = 0.3; // after a jump lands, the catch-up is capped this long (the landing is not eaten)...
const RELAX_SECONDS = 1.2;   // ...then the scroll that piled up during the airtime is paid back gently
const RELAX_TAU = 0.5;       //    (smoothing eases from this back to SMOOTH_TAU), so no single stop absorbs it
const SMOOTH_TAU = 0.16;     // s, exponential smoothing of scroll progress
const SPEED_TAU = 0.09;      // s, smoothing of state.speed
const SNAP_STEP = 0.04;      // raw progress jump within one frame = programmatic scroll (keys, scrollbar, anchors)
const SNAP_GAP = 0.12;       // ...and this far from the story: snap instead of replaying it
const NOW_YEAR = 2026.9;     // "now" (late 2026): where the walk ends
const END_MARGIN = 64;       // px between the upcoming stop's column and the right edge in the final frame
const COUNTER_CLEAR = 12;    // px the jumping walker keeps below the ghost year's digits
const JUMP_KEEP = 0.8;       // a jump must keep this share of its height; else the walk starts right of the counter
// Globe turns (state.turn, revolutions; the disc centre faces longitude 360 * turn, positive = eastward).
// The column under his feet runs east of the centre: ~+7 deg at Portugal's latitude, ~+30 deg at 60 N.
const TURN_START = -16 / 360;      // Portugal under his feet in 2000
const TURN_END = 4 + -12 / 360;    // Stockholm (where he is now) under his feet at the end, 4 turns later
const JUMP_TURNS = 1;              // one extra eased turn while airborne in each big jump; the rest is walked
const TENSION_EM = 0.12;     // the ones digit strains up to this much under friction

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (t) => t * t * (3 - 2 * t);
const easeOutQuad = (t) => 1 - (1 - t) * (1 - t);
// odometer wheel: the digit rests, then rolls only in a narrow window around the year change
const wheelEase = (f) => smoothstep(clamp((f - 0.35) / 0.3, 0, 1));

// Mobile list: an orange line fills down the rail as you scroll through it.
function initMobileTimeline() {
  const list = document.querySelector('.tl-mobile-list');
  const fill = list?.querySelector('.tl-mobile-fill');
  if (!fill || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  gsap.fromTo(fill, { height: '0%' }, {
    height: '100%',
    ease: 'none',
    scrollTrigger: { trigger: list, start: 'top 60%', end: 'bottom 60%', scrub: true },
  });
}

export function initTimeline() {
  const isDesktop = window.matchMedia('(min-width: 768px)').matches;
  if (!isDesktop) {
    initMobileTimeline();
    return;
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const container = document.querySelector('.timeline-scroll-container');
  const sticky = container?.querySelector('.sticky');
  const track = container?.querySelector('.timeline-track');
  const trackWrap = container?.querySelector('.timeline-track-wrapper');
  const line = container?.querySelector('.tl-line');
  const lineNext = container?.querySelector('.tl-line-next');
  const ticksEl = container?.querySelector('.tl-ticks');
  const mover = container?.querySelector('.timeline-earth-mover');
  const yearDisplay = container?.querySelector('.timeline-year');
  const nowLine = container?.querySelector('.tl-now');
  const arcPath = container?.querySelector('#timeline-arc');
  const arcSvg = arcPath?.closest('svg');
  const stopEls = container ? [...container.querySelectorAll('.tl-stop')] : [];
  if (!container || !sticky || !track || !trackWrap || !mover || !stopEls.length) return;

  const figureEl = container.querySelector('[data-timeline-figure]');
  const globeEl = container.querySelector('[data-timeline-globe]');
  const figure = figureEl ? createFigure(figureEl) : null;
  const globe = globeEl ? createGlobe(globeEl) : null;

  const state = { p: 0, year: 2000, age: 0, dist: 0, speed: 0, jump: null, mode: 'walk', time: 0, charge: 0, turn: 0 };
  if (import.meta.env.DEV) window.__timelineState = state; // dev-only hook for tuning (stripped from production)

  // ---------- stops + story segments ----------
  const stops = stopEls.map((el) => ({
    el,
    u: +el.dataset.u,
    year: +el.dataset.year,
    items: +el.dataset.items || 1,
    upcoming: el.classList.contains('is-upcoming'),
    shown: el.dataset.state,
    reach: Infinity, // u at which the stop lights up (never, for stops ahead of "now")
    leave: 1,        // px over which its "now" line fades when the walker leaves it
  }));
  const upIdx = stops.findIndex((s) => s.upcoming);
  const lastIdx = upIdx > 0 ? upIdx - 1 : stops.length - 1; // the last stop actually reached
  const nowU = +track.dataset.nowU || stops[lastIdx].u + DRIFT;
  state.year = stops[0].year;
  const uMin = stops[0].u;
  const segs = [];
  const ticks = []; // { year, u }
  const push = (s) => { segs.push(s); return s; };

  push({ kind: 'dwell', w: WEIGHT.dwellFirst, u0: uMin, u1: uMin + DRIFT, y0: stops[0].year, y1: stops[0].year, mode: 'walk' });
  stops[0].reach = -Infinity;
  for (let i = 0; i < lastIdx; i++) {
    const a = stops[i], b = stops[i + 1];
    const gap = b.year - a.year;
    const start = a.u + DRIFT, end = b.u - DRIFT;
    let afterJump = false;
    if (gap >= BIG_GAP) {
      const fEnd = start + FRICTION_SHARE * (b.u - a.u);
      push({ kind: 'friction', w: WEIGHT.friction, u0: start, u1: fEnd, y0: a.year, y1: a.year, mode: 'walk' });
      push({ kind: 'jump', w: WEIGHT.jump, u0: fEnd, u1: end, y0: a.year, y1: b.year, mode: 'walk', gap });
      b.reach = end - (0.5 / gap) * (end - fEnd); // a stop lights up as the counter rolls onto its year
      a.leave = (fEnd - start) + 0.15 * (end - fEnd);
      for (let y = 1; y < gap; y++) ticks.push({ year: a.year + y, u: fEnd + (y / gap) * (end - fEnd) });
      afterJump = true;
    } else {
      push({ kind: 'walk', w: WEIGHT.walk + WEIGHT.walkPerExtraYear * (gap - 1), u0: start, u1: end, y0: a.year, y1: b.year, mode: 'walk' });
      b.reach = end - (0.5 / gap) * (end - start);
      a.leave = 0.35 * (end - start);
      for (let y = 1; y < gap; y++) ticks.push({ year: a.year + y, u: start + (y / gap) * (end - start) });
    }
    const dw = WEIGHT.dwell + WEIGHT.dwellPerExtraItem * (b.items - 1) + (afterJump ? WEIGHT.dwellAfterJump : 0);
    push({ kind: 'dwell', w: dw, u0: end, u1: b.u + DRIFT, y0: b.year, y1: b.year, mode: 'walk' });
  }
  // the run to "now" (the counter keeps the last year), then the hold where the future comes into view
  const last = stops[lastIdx];
  push({ kind: 'run', w: WEIGHT.run, u0: last.u + DRIFT, u1: nowU, y0: last.year, y1: NOW_YEAR, cap: last.year, mode: 'run' });
  last.leave = 0.35 * (nowU - last.u - DRIFT);
  const hold = push({ kind: 'hold', w: WEIGHT.hold, u0: nowU, u1: nowU, y0: NOW_YEAR, y1: NOW_YEAR, cap: last.year, mode: 'run' });
  const uEnd = nowU;

  // normalise weights to progress; walks/runs get eases whose end speeds match the dwell creep (C1 joins)
  const totalW = segs.reduce((s, g) => s + g.w, 0);
  const vDrift = (2 * DRIFT) / WEIGHT.dwell;
  let acc = 0;
  for (const g of segs) {
    g.p0 = acc / totalW; acc += g.w; g.p1 = acc / totalW;
    if (g.kind === 'walk') g.mix = clamp(1 - vDrift / ((g.u1 - g.u0) / g.w), 0, 1);
    if (g.kind === 'run') g.m0 = clamp((vDrift * g.w) / (g.u1 - g.u0), 0, 2); // Hermite start slope; ends at rest
  }
  const jumps = segs.filter((g) => g.kind === 'jump');
  for (const j of jumps) j.rate = (j.p1 - j.p0) / JUMP_SECONDS;

  // globe turns: viewport-independent, from u. Walking turns spread over the non-jump distance, +1 per jump.
  const walkedU = segs.reduce((s, g) => s + (g.kind === 'jump' ? 0 : g.u1 - g.u0), 0);
  const walkTurns = TURN_END - TURN_START - JUMP_TURNS * jumps.length;
  let turnAcc = TURN_START;
  for (const g of segs) {
    g.T0 = turnAcc;
    turnAcc += g.kind === 'jump' ? JUMP_TURNS : (walkTurns * (g.u1 - g.u0)) / walkedU;
    g.T1 = turnAcc;
  }

  // year ticks along the baseline (revealed by the same clip as the line)
  if (ticksEl) {
    ticksEl.innerHTML = '';
    for (const t of ticks) {
      const s = document.createElement('span');
      s.className = 'tl-tick';
      s.style.left = `${t.u.toFixed(1)}px`;
      ticksEl.appendChild(s);
    }
  }
  const solidLen = stops[lastIdx].u;
  const nextLeft = solidLen, nextLen = stops[stops.length - 1].u - solidLen;
  // across each big gap: a dashed ghost of the line that fades in while the walker pushes (friction)
  // and is drawn over during the jump
  for (let i = 0; i < segs.length; i++) {
    const j = segs[i];
    if (j.kind !== 'jump') continue;
    const f = segs[i - 1];
    const el = document.createElement('span');
    el.className = 'tl-gap';
    el.style.left = `${f.u0.toFixed(1)}px`;
    el.style.width = `${(j.u1 - f.u0).toFixed(1)}px`;
    el.op = 0;
    track.insertBefore(el, track.firstChild);
    f.gapEl = j.gapEl = el;
  }
  const setOpacity = (el, op) => { if (el.op !== op) { el.op = op; el.style.opacity = String(op); } };

  function evaluate(p) {
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (segs[mid].p0 <= p) lo = mid; else hi = mid - 1; }
    const g = segs[lo];
    const t = clamp((p - g.p0) / (g.p1 - g.p0), 0, 1);
    let e;
    if (g.kind === 'walk') e = (1 - g.mix) * t + g.mix * smoothstep(t);
    else if (g.kind === 'run') e = (t * t * t - 2 * t * t + t) * g.m0 + (-2 * t * t * t + 3 * t * t); // eases into idle
    else if (g.kind === 'friction') e = easeOutQuad(t);
    else if (g.kind === 'jump') e = smoothstep(t);
    else e = t;
    const span = g.u1 - g.u0;
    const u = g.u0 + span * e;
    const k = span ? (u - g.u0) / span : 0;
    const year = g.y0 === g.y1 ? g.y0 : g.y0 + (g.y1 - g.y0) * k;
    return { g, t, u, year, turn: g.T0 + (g.T1 - g.T0) * k };
  }

  // ---------- geometry (measured on init / refresh only; never in the frame loop) ----------
  const geo = { W: 0, H: 0, moverW: 0, moverH: 0, R: 0, lut: [], arcLen: 1, aEnd: 1, baseY: 0 };
  const lastW = { key: '', clip: NaN, nextClip: NaN, arcClip: NaN, now: '', cur: -2 }; // last written values
  function layout() {
    const W = sticky.clientWidth, H = sticky.clientHeight;
    if (!W || !H) return false;
    geo.W = W; geo.H = H;
    geo.moverW = mover.offsetWidth; geo.moverH = mover.offsetHeight;
    const gw = geo.moverW;
    geo.R = gw * 0.475; // visible sphere radius (r=95 in a 200 box)
    const baselineY = H - trackWrap.offsetHeight + (parseFloat(getComputedStyle(trackWrap).paddingTop) || 0);
    geo.baseY = baselineY;
    const leftEdge = yearDisplay ? yearDisplay.offsetLeft : 64;
    const cube = document.querySelector('.scroll-progress');
    const cubeLeft = cube && cube.offsetWidth ? cube.getBoundingClientRect().left : W - 92;
    const cMin = leftEdge + gw / 2, cMax = Math.max(cMin + 200, cubeLeft - 72 - gw / 2); // globe-centre x range (the cube spins wider than its box)
    const gapBelow = clamp(0.4 * H - 229, 40, 150); // tighter on short screens: room for the jumps under the counter
    const yb = baselineY - gapBelow;
    const rise = clamp(yb - geo.moverH - 0.16 * H, 24, 130);
    const up = stops[stops.length - 1];
    const ghost = yearDisplay ? {
      l: yearDisplay.offsetLeft - COUNTER_CLEAR, r: yearDisplay.offsetLeft + yearDisplay.offsetWidth + COUNTER_CLEAR,
      b: yearDisplay.offsetTop + 0.88 * yearDisplay.offsetHeight + COUNTER_CLEAR, // digits' bottom edge (line-height 1)
    } : null;
    const halfBox = (gw * 0.19) / 2;
    let x0 = cMin, x1 = cMax;
    // Lay the arc out with the globe centre spanning [start, cMax]; returns the worst capped/spec jump ratio.
    function fit(start) {
      // the globe rests tangent on the arc (centre = contact point + normal * R), so the dashed arc never cuts
      // through it; solve the arc's ends so the globe centre spans exactly [start, cMax]
      x0 = start; x1 = cMax;
      for (let it = 0; it < 3; it++) {
        build(x0, x1, yb, rise);
        const c0 = centreAt(0), c1 = centreAt(1);
        x0 += start - c0.x; x1 += cMax - c1.x;
      }
      build(x0, x1, yb, rise);
      // the walk ends where the upcoming stop's column (with "More to come…") still fits on screen ahead of him
      const xEnd = Math.min(cMax, W - END_MARGIN - (up.u + up.el.offsetWidth - uEnd));
      let lo = 0.1, hi = 1;
      for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (centreAt(mid).x <= xEnd) lo = mid; else hi = mid; }
      geo.aEnd = lo;
      // jump heights scale with the globe, capped so the walker (box top, a parabola over the airtime) stays on
      // screen and, wherever he passes under the ghost year, clears its digits by COUNTER_CLEAR px
      let worst = 1;
      for (const j of jumps) {
        const spec = (90 + 6 * j.gap) * (gw / 170);
        let h = spec;
        for (let k = 1; k < 20; k++) {
          const t = k / 20, lift = 4 * t * (1 - t);
          const c = centreAt(aOf(j.u0 + (j.u1 - j.u0) * smoothstep(t)));
          const top = c.y + gw / 2 - geo.moverH;
          let room = top - 16;
          if (ghost && c.x + halfBox > ghost.l && c.x - halfBox < ghost.r) room = Math.min(room, top - ghost.b);
          h = Math.min(h, room / lift);
        }
        j.height = Math.round(Math.max(0, h));
        worst = Math.min(worst, j.height / spec);
      }
      return worst;
    }
    // Start at the page margin. If the counter would flatten a jump (< JUMP_KEEP of its height), start the walk
    // just far enough right that the jumps pass beside the counter instead (short screens; the counter stays put).
    if (fit(cMin) < JUMP_KEEP && ghost) {
      const sMax = Math.max(cMin, ghost.r + halfBox + 1);
      if (fit(sMax) < JUMP_KEEP) fit(sMax);
      else {
        let lo = cMin, hi = sMax;
        for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2; if (fit(mid) >= JUMP_KEEP) hi = mid; else lo = mid; }
        fit(hi);
      }
    }
    if (arcSvg && arcPath) {
      const xm = (x0 + x1) / 2, yc = yb - 2 * rise;
      arcSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      arcPath.setAttribute('d', `M ${x0.toFixed(1)},${yb.toFixed(1)} Q ${xm.toFixed(1)},${yc.toFixed(1)} ${x1.toFixed(1)},${yb.toFixed(1)}`);
    }
    lastW.key = ''; lastW.now = ''; lastW.arcClip = NaN; // force a full write
    return true;
  }
  const aOf = (u) => (geo.aEnd * (u - uMin)) / (uEnd - uMin);
  // quadratic bezier LUT by arc length, with the unit tangent at each sample
  function build(x0, x1, yb, rise) {
    const xm = (x0 + x1) / 2, yc = yb - 2 * rise;
    const N = 240, lut = new Array(N + 1);
    let len = 0, px = x0, py = yb;
    for (let i = 0; i <= N; i++) {
      const t = i / N, mt = 1 - t;
      const x = mt * mt * x0 + 2 * mt * t * xm + t * t * x1;
      const y = mt * mt * yb + 2 * mt * t * yc + t * t * yb;
      const dx = 2 * mt * (xm - x0) + 2 * t * (x1 - xm), dy = 2 * mt * (yc - yb) + 2 * t * (yb - yc);
      const dl = Math.hypot(dx, dy) || 1;
      len += Math.hypot(x - px, y - py); px = x; py = y;
      lut[i] = { x, y, s: len, tx: dx / dl, ty: dy / dl };
    }
    geo.lut = lut; geo.arcLen = len;
  }
  // globe centre for arc fraction a (by length): contact point + upward normal * R
  function centreAt(a) {
    const lut = geo.lut, s = clamp(a, 0, 1) * geo.arcLen;
    let lo = 0, hi = lut.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lut[mid].s < s) lo = mid; else hi = mid; }
    const A = lut[lo], B = lut[hi], k = B.s > A.s ? (s - A.s) / (B.s - A.s) : 0;
    const x = A.x + (B.x - A.x) * k, y = A.y + (B.y - A.y) * k;
    let tx = A.tx + (B.tx - A.tx) * k, ty = A.ty + (B.ty - A.ty) * k;
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    return { x: x + ty * geo.R, y: y - tx * geo.R, cx: x, cy: y };
  }

  // ---------- ghost year odometer ----------
  const wheels = yearDisplay ? [...yearDisplay.querySelectorAll('.tl-wheel-strip')].reverse() : []; // [ones, tens, ...]
  const wheelPos = wheels.map(() => NaN);
  function setCounter(v, tension) {
    for (let k = 0; k < wheels.length; k++) {
      const p10 = 10 ** k;
      const digit = Math.floor(v / p10 + 1e-9) % 10;
      let f;
      if (k === 0) f = v - Math.floor(v + 1e-9);
      else { const lower = v - Math.floor(v / p10 + 1e-9) * p10; f = Math.max(0, lower - (p10 - 1)); }
      let roll = reduced ? 0 : wheelEase(f);
      if (k === 0) roll = Math.max(roll, tension);
      const pos = Math.round((digit + roll) * 1000) / 1000;
      if (pos !== wheelPos[k]) { wheelPos[k] = pos; wheels[k].style.transform = `translateY(${-pos}em)`; }
    }
  }

  // ---------- scroll input ----------
  // Progress comes from the container's real document position rather than a ScrollTrigger start: pins
  // created elsewhere (in other orders, or without a later refresh) must not shift this story.
  let rawP = 0, lastRaw = -1;
  let pEff = 0, lastDist = 0, first = true, lastGap = null, wasActive = false;
  let cv = stops[0].year, restSince = 0, protect = null;
  const scrollGeo = { top: 0, range: 1, vh: 1 };
  function measureScroll() {
    const r = container.getBoundingClientRect();
    scrollGeo.top = r.top + window.scrollY;
    scrollGeo.vh = window.innerHeight;
    scrollGeo.range = Math.max(1, container.offsetHeight - scrollGeo.vh);
  }
  measureScroll();
  ScrollTrigger.addEventListener('refresh', () => { measureScroll(); layout(); });
  if ('ResizeObserver' in window) new ResizeObserver(() => measureScroll()).observe(document.body);

  // a jump is never left half-done: inside its scroll window the target snaps to the side the reader is heading
  const jumpSide = jumps.map(() => 0); // 0 = before, 1 = after
  function targetFor(p) {
    for (let i = 0; i < jumps.length; i++) {
      const j = jumps[i], L = j.p1 - j.p0;
      if (p <= j.p0) jumpSide[i] = 0;
      else if (p >= j.p1) jumpSide[i] = 1;
      else {
        if (jumpSide[i] === 0 && p > j.p0 + 0.3 * L) jumpSide[i] = 1;
        else if (jumpSide[i] === 1 && p < j.p0 + 0.15 * L) jumpSide[i] = 0;
        return jumpSide[i] ? j.p1 : j.p0;
      }
    }
    return p;
  }
  // after landing (either way), hold the reader on the landing stop for a moment before catching up
  function land(j, forward, time) {
    const i = segs.indexOf(j), g = segs[forward ? i + 1 : i - 1], L = g.p1 - g.p0;
    const until = time + LANDING_SECONDS, relax = until + RELAX_SECONDS;
    protect = forward
      ? { until, relax, lo: -Infinity, hi: g.p0 + 0.5 * L, rate: L / 1.2 }
      : { until, relax, lo: g.p1 - 0.5 * L, hi: Infinity, rate: L / 1.2 };
  }
  function step(pe, target, dt, time) {
    for (const j of jumps) {
      if (pe > j.p0 && pe < j.p1) {
        const d = target >= pe ? 1 : -1;
        const n = clamp(pe + d * j.rate * dt, j.p0, j.p1);
        if (n === j.p1 && d > 0) land(j, true, time);
        else if (n === j.p0 && d < 0) land(j, false, time);
        return n;
      }
    }
    const tau = protect && time > protect.until
      ? RELAX_TAU + (SMOOTH_TAU - RELAX_TAU) * smoothstep(clamp((time - protect.until) / RELAX_SECONDS, 0, 1))
      : SMOOTH_TAU;
    let n = Math.abs(target - pe) < 1e-6 ? target : pe + (target - pe) * (1 - Math.exp(-dt / tau));
    for (const j of jumps) {
      if (pe <= j.p0 && n > j.p0) n = Math.min(n, j.p0 + j.rate * dt);
      else if (pe >= j.p1 && n < j.p1) n = Math.max(n, j.p1 - j.rate * dt);
    }
    if (protect) {
      if (time >= protect.relax) protect = null;
      else if (time < protect.until) n = clamp(clamp(n, protect.lo, protect.hi), pe - protect.rate * dt, pe + protect.rate * dt);
    }
    return n;
  }

  // ---------- frame ----------
  container.classList.add('tl-armed');

  function frame(time, dtMs) {
    const y = window.scrollY, sg = scrollGeo;
    const active = y > sg.top - sg.vh && y < sg.top + sg.range + sg.vh; // section near the viewport
    if (!active) { wasActive = false; return; }
    if (!wasActive) { wasActive = true; first = true; } // re-entering: no stale catch-up
    if (!geo.lut.length && !layout()) return;
    rawP = clamp((y - sg.top) / sg.range, 0, 1);
    const entered = y > sg.top - 0.12 * sg.vh; // the track (bottom of the sticky) is on screen
    const dt = clamp((dtMs || 16.7) / 1000, 0.001, 0.1);
    state.time = time;
    const target = targetFor(rawP);
    // programmatic jumps (keys, scrollbar, anchors) snap instead of replaying the story
    if (lastRaw >= 0 && Math.abs(rawP - lastRaw) > SNAP_STEP && Math.abs(target - pEff) > SNAP_GAP) first = true;
    lastRaw = rawP;
    const snapped = first;
    if (snapped) protect = null;
    pEff = first || reduced ? target : step(pEff, target, dt, time);
    first = false;
    const ev = evaluate(pEff);
    const { g, t, u } = ev;
    const a = aOf(u);
    const pt = centreAt(a);

    state.p = pEff;
    state.year = ev.year;
    state.age = state.year - 2000;
    state.dist = clamp(a, 0, 1) * geo.arcLen;
    state.turn = ev.turn;
    state.mode = g.mode;
    state.charge = g.kind === 'friction' ? t : (g.kind === 'jump' && t === 0 ? 1 : 0); // hold the full crouch until the jump fires
    if (g.kind === 'jump' && t > 0 && t < 1) {
      const jmp = state.jump || (state.jump = { t: 0, height: 0, from: 0, to: 0 });
      jmp.t = t; jmp.height = g.height; jmp.from = g.y0; jmp.to = g.y1;
    } else state.jump = null;
    if (snapped) lastDist = state.dist; // a snap is not walking
    const dd = Math.abs(state.dist - lastDist);
    lastDist = state.dist;
    state.speed += (dd / dt - state.speed) * (1 - Math.exp(-dt / SPEED_TAU));
    if (dd < 0.01 && state.speed < 1.5) state.speed = 0;

    // writes (skipped when nothing moved)
    const mx = pt.x - geo.moverW / 2, my = pt.y + geo.moverW / 2 - geo.moverH, tx = pt.x - u;
    const key = `${mx.toFixed(2)}|${my.toFixed(2)}|${tx.toFixed(2)}`;
    if (key !== lastW.key) {
      lastW.key = key;
      mover.style.transform = `translate3d(${mx.toFixed(2)}px,${my.toFixed(2)}px,0)`;
      track.style.transform = `translate3d(${tx.toFixed(2)}px,0,0)`;
    }
    if (line) {
      const clip = Math.round(clamp(solidLen - u, 0, solidLen) * 2) / 2;
      if (clip !== lastW.clip) { lastW.clip = clip; line.style.clipPath = `inset(-2px ${clip}px -2px 0)`; }
    }
    if (lineNext) {
      const clip = Math.round(clamp(nextLeft + nextLen - u, 0, nextLen) * 2) / 2;
      if (clip !== lastW.nextClip) { lastW.nextClip = clip; lineNext.style.clipPath = `inset(-2px ${clip}px -2px 0)`; }
    }
    if (arcSvg) { // the arc is a trail: drawn only up to the globe
      const clip = Math.round(clamp(geo.W - pt.cx, 0, geo.W));
      if (clip !== lastW.arcClip) { lastW.arcClip = clip; arcSvg.style.clipPath = `inset(0 ${clip}px 0 0)`; }
    }
    const gapEl = g.gapEl || null;
    if (lastGap && lastGap !== gapEl) setOpacity(lastGap, 0);
    if (gapEl) setOpacity(gapEl, Math.round((g.kind === 'friction' ? t * t : 1 - t) * 100) / 100);
    lastGap = gapEl;

    // counter: follows the year (the run to "now" keeps the last year); settles on a digit at rest;
    // the ones digit strains under friction and lets go into the jump's roll
    const counterV = g.cap ? Math.min(ev.year, g.cap) : ev.year;
    if (Math.abs(target - pEff) > 1e-5) restSince = time;
    const cTarget = reduced || time - restSince > 0.15 ? Math.round(counterV) : counterV;
    cv = snapped || reduced ? cTarget : cv + (cTarget - cv) * (1 - Math.exp(-dt / 0.07));
    if (Math.abs(cTarget - cv) < 1e-4) cv = cTarget;
    const tension = reduced ? 0
      : g.kind === 'friction' ? TENSION_EM * t
        : g.kind === 'jump' && Math.floor(cv + 1e-9) === g.y0 ? TENSION_EM : 0;
    setCounter(cv, tension);

    // stop states: current = last stop reached; ahead = beyond "now", shown once the walk has ended there
    const showAhead = entered && g === hold && t >= 0.12;
    let cur = -1;
    if (entered) for (let i = 0; i <= lastIdx; i++) if (u >= stops[i].reach) cur = i;
    const curKey = cur * 2 + (showAhead ? 1 : 0);
    if (curKey !== lastW.cur) {
      lastW.cur = curKey;
      for (let i = 0; i < stops.length; i++) {
        const s = i < cur ? 'past' : i === cur ? 'current' : i > lastIdx && showAhead ? 'ahead' : 'future';
        if (stops[i].shown !== s) { stops[i].shown = s; stops[i].el.dataset.state = s; }
      }
      lineNext?.classList.toggle('is-ahead', showAhead);
    }

    // "now" line: from under the globe to the current stop's dot; draws in as the stop lights up, fades as he leaves
    if (nowLine) {
      let v = 0, x = 0, top = 0, len = 0;
      if (cur >= 0) {
        const s = stops[cur];
        const arrive = s.u - DRIFT;
        const grow = cur === 0 ? 1 : smoothstep(clamp((u - s.reach) / Math.max(1, arrive - s.reach), 0, 1));
        const leave = 1 - smoothstep(clamp((u - (s.u + DRIFT)) / Math.max(1, s.leave), 0, 1));
        x = tx + s.u;
        const near = 1 - smoothstep(clamp((Math.abs(x - pt.x) - 0.35 * geo.R) / (0.5 * geo.R), 0, 1));
        top = pt.y + geo.R + 10;
        len = geo.baseY - 8 - top;
        v = len > 8 ? Math.min(grow, leave) * near : 0;
      }
      const k = `${x.toFixed(1)}|${top.toFixed(1)}|${(len * v).toFixed(1)}|${v.toFixed(2)}`;
      if (k !== lastW.now) {
        lastW.now = k;
        nowLine.style.opacity = v.toFixed(3);
        nowLine.style.transform = `translate3d(${(x - 0.5).toFixed(1)}px,${top.toFixed(1)}px,0) scaleY(${((len * v) / 100).toFixed(4)})`;
      }
    }

    figure?.update(state);
    globe?.update(state);
  }

  layout();
  gsap.ticker.add(frame);
  frame(0, 16.7);
}
