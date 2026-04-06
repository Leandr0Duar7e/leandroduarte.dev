/**
 * Custom cursor with lerp-based trailing effect (desktop only)
 * Sets --cursor-x and --cursor-y CSS custom properties
 * Ref: design-code-patterns.md §5 (Option A)
 */

const lerp = (a, b, n) => (1 - n) * a + n * b;

class Cursor {
  constructor() {
    this.target = { x: 0.5, y: 0.5 };
    this.cursor = { x: 0.5, y: 0.5 };
    this.speed = 0.3;
    this.raf = null;
    this.init();
  }

  init() {
    this.render = this.render.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    window.addEventListener('mousemove', this.onMouseMove);
    this.raf = requestAnimationFrame(this.render);
  }

  onMouseMove(e) {
    this.target.x = e.clientX / window.innerWidth;
    this.target.y = e.clientY / window.innerHeight;
    if (!this.raf) this.raf = requestAnimationFrame(this.render);
  }

  render() {
    this.cursor.x = lerp(this.cursor.x, this.target.x, this.speed);
    this.cursor.y = lerp(this.cursor.y, this.target.y, this.speed);

    document.documentElement.style.setProperty('--cursor-x', this.cursor.x);
    document.documentElement.style.setProperty('--cursor-y', this.cursor.y);

    const delta = Math.sqrt(
      (this.target.x - this.cursor.x) ** 2 + (this.target.y - this.cursor.y) ** 2
    );

    if (delta < 0.001) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
      return;
    }

    this.raf = requestAnimationFrame(this.render);
  }

  destroy() {
    window.removeEventListener('mousemove', this.onMouseMove);
    if (this.raf) cancelAnimationFrame(this.raf);
  }
}

export function initCursor() {
  // Desktop only
  if (window.matchMedia('(pointer: fine)').matches) {
    return new Cursor();
  }
  return null;
}
