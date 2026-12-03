/**
 * Scroll percentage indicator — updates the fixed % text
 * Ref: design-code-patterns.md §7
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initScrollProgress() {
  const progressEl = document.querySelector('.scroll-progress__number');
  const barEl = document.querySelector('.scroll-progress__bar'); // mobile
  if (!progressEl && !barEl) return;

  ScrollTrigger.create({
    trigger: document.body,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => {
      if (progressEl) progressEl.textContent = `${Math.round(self.progress * 100)}%`;
      if (barEl) barEl.style.scale = `${self.progress} 1`; // Tailwind scale-x-0 uses the scale property
    },
  });
}
