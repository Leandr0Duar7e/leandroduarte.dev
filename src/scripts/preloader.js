/**
 * Preloader — Line Evolution Journey (Canvas)
 * One line-art character travels left to right: run → skateboard → ollie off a kicker (the board re-forms into
 * a bike in mid-air) → cyclist → wheelie that re-forms into a rocket. Mobile: skate → rocket.
 * The drawing lives in preloader-figure.js; this file drives progress, the counter and the reveal.
 */

import gsap from 'gsap';
import { createPreloaderFigure } from './preloader-figure.js';

/* ═══ Config ═══ */
const STAGES_DESKTOP = [
  { name: 'run',     start: 0,    end: 0.10 },
  { name: 'skate',   start: 0.10, end: 0.32 },
  { name: 'ramp',    start: 0.32, end: 0.50 },
  { name: 'cyclist', start: 0.50, end: 0.72 },
  { name: 'rocket',  start: 0.72, end: 1.00 },
];

// Mobile: skate → rocket only. Skips run / ramp / cyclist for a shorter, punchier intro.
const STAGES_MOBILE = [
  { name: 'skate',  start: 0,    end: 0.55 },
  { name: 'rocket', start: 0.55, end: 1.00 },
];

let STAGES = STAGES_DESKTOP;

export function initPreloader() {
  const numberEl  = document.querySelector('.preloader__number');
  const labelEl   = document.querySelector('.preloader__label');
  const preloader = document.querySelector('.preloader');
  const canvas    = document.querySelector('.preloader__canvas');
  if (!preloader || !numberEl || !canvas) return;

  const isMobile = window.matchMedia('(max-width: 767px)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  STAGES = isMobile ? STAGES_MOBILE : STAGES_DESKTOP;

  // Accessibility skip: respect reduced-motion preference.
  if (prefersReducedMotion) {
    preloader.style.display = 'none';
    document.documentElement.classList.add('loaded');
    return;
  }

  const ctx = canvas.getContext('2d');
  const fig = createPreloaderFigure();
  // Full-viewport overlay for the rocket's climb: it shares the strip's coordinates (offset by the strip's
  // position), takes over the rocket at lift-off, and keeps flying it over the dissolve until it leaves the top.
  const fly = document.createElement('canvas');
  fly.style.cssText = 'position:fixed;left:0;top:0;z-index:102;pointer-events:none;';
  const flyCtx = fly.getContext('2d');
  const view = { cw: 0, ch: 0, vw: 0, vh: 0, left: 0, top: 0 };
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    view.cw = rect.width; view.ch = rect.height; view.left = rect.left; view.top = rect.top;
    view.vw = window.innerWidth; view.vh = window.innerHeight;
    canvas.width = Math.round(view.cw * dpr);
    canvas.height = Math.round(view.ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fly.width = Math.round(view.vw * dpr);
    fly.height = Math.round(view.vh * dpr);
    fly.style.width = `${view.vw}px`; fly.style.height = `${view.vh}px`;
    flyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fig.layout(view.cw, view.ch, isMobile, { vh: view.vh, top: view.top });
  }
  resize();
  window.addEventListener('resize', resize);

  const counter  = { value: 0 };
  const progress = { value: 0 };
  const t0 = performance.now();
  let revealed = false;
  let rafId = null;

  const tl = gsap.timeline();

  tl.to([labelEl, numberEl].filter(Boolean), {
    y: 0, duration: 0.5, ease: 'power3.out', stagger: 0.08,
  }, 0);

  const mainStart = isMobile ? 0.2 : 0.33;
  const mainDuration = isMobile ? 2.8 : 3.74; // keep in sync with preloader-figure.js (dur)
  const counterSteps = isMobile ? 'steps(12)' : 'steps(20)';

  // Once the counter shows 100, p keeps running on the clock (same rate as the linear progress tween) so the rocket
  // can climb on; the dissolve starts after a short hold (fig.holdSeconds).
  let hit = false, p100 = 0, t100 = 0;
  const pNow = () => (hit ? p100 + (performance.now() - t100) / 1000 / mainDuration : progress.value);

  tl.to(counter, {
    value: 100, duration: mainDuration, ease: counterSteps,
    onUpdate() {
      const v = Math.round(counter.value);
      numberEl.textContent = v;
      if (v >= 99 && !hit) {
        hit = true;
        t100 = performance.now();
        // from the timeline clock: progress.value has not been updated yet for this frame
        p100 = Math.min(1, Math.max(0, (tl.time() - mainStart) / mainDuration));
        gsap.delayedCall(fig.holdSeconds, () => {
          revealed = true;
          tl.kill();
          cancelAnimationFrame(rafId);
          window.removeEventListener('resize', resize);
          revealContent(preloader, () => animateRocketExit(fly, flyCtx, view, fig, pNow, t0), isMobile);
        });
      }
    },
  }, mainStart);

  tl.to(progress, { value: 1, duration: mainDuration, ease: 'none' }, mainStart);

  function render() {
    if (revealed) return;
    const p = pNow(), t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, view.cw, view.ch);
    fig.draw(ctx, p, t, 'strip');
    if (fig.isFlying(p)) drawFlight(fly, flyCtx, view, fig, p, t);
    if (import.meta.env.DEV) {
      fig.pose.stage = getStage(p).name;
      window.__plPose = fig.pose;
    }
    rafId = requestAnimationFrame(render);
  }
  rafId = requestAnimationFrame(render);

  return tl;
}

function drawFlight(fly, flyCtx, view, fig, p, t) {
  if (!fly.isConnected) document.body.appendChild(fly);
  flyCtx.clearRect(0, 0, view.vw, view.vh);
  flyCtx.save();
  flyCtx.translate(view.left, view.top);
  fig.draw(flyCtx, p, t, 'fly');
  flyCtx.restore();
}

function getStage(p) {
  return STAGES.find(s => p >= s.start && p < s.end) || STAGES[STAGES.length - 1];
}

/* ═══ Reveal (pixel dissolve) — unchanged ═══ */

function buildShuffledGrid(w, h, pixelSize) {
  const cols = Math.ceil(w / pixelSize);
  const rows = Math.ceil(h / pixelSize);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push([c * pixelSize, r * pixelSize]);
    }
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells;
}

function pixelDissolve(ctx, cells, pixelSize, duration, ease, onComplete) {
  const total = cells.length;
  let cleared = 0;
  const obj = { progress: 0 };
  gsap.to(obj, {
    progress: 1, duration, ease,
    onUpdate() {
      const target = Math.floor(obj.progress * total);
      while (cleared < target) {
        ctx.clearRect(cells[cleared][0], cells[cleared][1], pixelSize, pixelSize);
        cleared++;
      }
    },
    onComplete,
  });
}

// The rocket keeps climbing over the dissolve on the same overlay canvas, drawn by the same function of p, so the
// hand-off is continuous by construction. It is removed once it has left through the top.
function animateRocketExit(fly, flyCtx, view, fig, pNow, t0) {
  function tick() {
    const p = pNow();
    if (!fig.isFlying(p) || fig.offTop(p)) { fly.remove(); return; }
    drawFlight(fly, flyCtx, view, fig, p, (performance.now() - t0) / 1000);
    if (import.meta.env.DEV) window.__plPose = fig.pose;
    requestAnimationFrame(tick);
  }
  tick(); // draw now: the loader canvas is already hidden
}

function revealContent(preloader, startRocketExit, isMobile = false) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pixelSize = Math.max(18, Math.ceil(w / 50));

  const portraitDelay = isMobile ? 0.50 : 0.96;
  const portraitDuration = isMobile ? 0.55 : 1.0;
  const loadedDelay = isMobile ? 0.28 : 0.66;
  const mainDissolveDuration = isMobile ? 0.65 : 1.16;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  canvas.style.cssText = 'position:fixed;inset:0;z-index:101;pointer-events:none;';
  document.body.appendChild(canvas);

  preloader.style.display = 'none';

  if (startRocketExit) startRocketExit();

  const cells = buildShuffledGrid(w, h, pixelSize);

  const portrait = document.querySelector('.hero-portrait');
  if (portrait && portrait.offsetParent !== null) {
    gsap.set(portrait, { opacity: 1 });
    const inner = portrait.querySelector('[class*="aspect"]') || portrait.firstElementChild;
    inner.style.position = 'relative';
    const rect = inner.getBoundingClientRect();
    const portraitCanvas = document.createElement('canvas');
    const pCtx = portraitCanvas.getContext('2d');
    portraitCanvas.width = rect.width;
    portraitCanvas.height = rect.height;
    pCtx.fillStyle = '#f0efeb';
    pCtx.fillRect(0, 0, rect.width, rect.height);
    portraitCanvas.style.cssText = 'position:absolute;inset:0;z-index:10;pointer-events:none;';
    inner.appendChild(portraitCanvas);
    const pCells = buildShuffledGrid(rect.width, rect.height, pixelSize);
    gsap.delayedCall(portraitDelay, () => {
      pixelDissolve(pCtx, pCells, pixelSize, portraitDuration, 'power2.inOut', () => portraitCanvas.remove());
    });
  }

  gsap.delayedCall(loadedDelay, () => { document.documentElement.classList.add('loaded'); });
  pixelDissolve(ctx, cells, pixelSize, mainDissolveDuration, 'power2.inOut', () => canvas.remove());
}
