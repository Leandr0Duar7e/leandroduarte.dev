/**
 * Cursor trail — accent-colored fading trace behind mouse movement
 * Canvas-based, pointer-events: none, sits behind crosshair (z-9998)
 * Desktop only, respects prefers-reduced-motion
 */

const MAX_AGE = 800;
const MAX_WIDTH = 2.5;
const MIN_WIDTH = 0.3;
const SAMPLE_INTERVAL = 60; // ms between samples — segment length = speed × interval
const MIN_MOVE_SQ = 9; // 3px² — jitter filter, skip if cursor barely moved
const COLOR_R = 184;
const COLOR_G = 92;
const COLOR_B = 56;

class CursorTrail {
  constructor() {
    this.points = [];
    this.raf = null;
    this.canvas = null;
    this.ctx = null;
    this.dpr = 1;
    this.w = 0;
    this.h = 0;
    this.resizeTimer = null;
    this.mouseX = 0;
    this.mouseY = 0;

    this.onMouseMove = this.onMouseMove.bind(this);
    this.render = this.render.bind(this);
    this.onResize = this.onResize.bind(this);

    this.createCanvas();
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('resize', this.onResize);
  }

  createCanvas() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cursor-trail-canvas';
    Object.assign(this.canvas.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '9998',
      pointerEvents: 'none',
    });
    document.body.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.sizeCanvas();
  }

  sizeCanvas() {
    this.dpr = window.devicePixelRatio || 1;
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = this.w * this.dpr;
    this.canvas.height = this.h * this.dpr;
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  onResize() {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.sizeCanvas(), 100);
  }

  onMouseMove(e) {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;

    const now = performance.now();
    const last = this.points[this.points.length - 1];

    // First point — record immediately so trail appears instantly
    if (!last) {
      this.points.push({ x: this.mouseX, y: this.mouseY, time: now });
      if (!this.raf) this.raf = requestAnimationFrame(this.render);
      return;
    }

    // Time-based sampling: record a point every SAMPLE_INTERVAL ms
    // Slow movement → short segments near cursor, fast → long segments
    if (now - last.time >= SAMPLE_INTERVAL) {
      const dx = this.mouseX - last.x;
      const dy = this.mouseY - last.y;
      if (dx * dx + dy * dy >= MIN_MOVE_SQ) {
        this.points.push({ x: this.mouseX, y: this.mouseY, time: now });
        if (!this.raf) this.raf = requestAnimationFrame(this.render);
      }
    }
  }

  render() {
    const now = performance.now();
    const ctx = this.ctx;

    ctx.clearRect(0, 0, this.w, this.h);

    // Prune expired points
    while (this.points.length && now - this.points[0].time > MAX_AGE) {
      this.points.shift();
    }

    if (this.points.length < 2) {
      if (this.points.length === 0) {
        this.raf = null;
        return;
      }
      this.raf = requestAnimationFrame(this.render);
      return;
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 1; i < this.points.length; i++) {
      const prev = this.points[i - 1];
      const curr = this.points[i];
      const age = now - curr.time;
      const ratio = age / MAX_AGE;
      const alpha = 0.7 * (1 - ratio) * (1 - ratio); // quadratic decay, softened
      const width = MIN_WIDTH + (MAX_WIDTH - MIN_WIDTH) * (1 - ratio);

      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.strokeStyle = `rgba(${COLOR_R},${COLOR_G},${COLOR_B},${alpha})`;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    this.raf = requestAnimationFrame(this.render);
  }

  destroy() {
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('resize', this.onResize);
    clearTimeout(this.resizeTimer);
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.canvas) this.canvas.remove();
  }
}

export function initCursorTrail() {
  if (!window.matchMedia('(pointer: fine)').matches) return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  // Wait for preloader to finish
  if (document.documentElement.classList.contains('loaded')) {
    return new CursorTrail();
  }

  const obs = new MutationObserver(() => {
    if (document.documentElement.classList.contains('loaded')) {
      obs.disconnect();
      new CursorTrail();
    }
  });
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return null;
}
