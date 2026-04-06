/**
 * Scroll percentage indicator — updates the fixed % text
 * Ref: design-code-patterns.md §7
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initScrollProgress() {
  const progressEl = document.querySelector('.scroll-progress__number');
  if (!progressEl) return;

  ScrollTrigger.create({
    trigger: document.body,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => {
      const percent = Math.round(self.progress * 100);
      progressEl.textContent = `${percent}%`;
    },
  });
}
