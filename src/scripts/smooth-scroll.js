/**
 * Lenis + GSAP Integration — FOUNDATION
 * Must initialize before any other script.
 * Syncs Lenis smooth scroll with GSAP ScrollTrigger.
 * Ref: design-code-patterns.md §1
 */

import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

let lenis = null;

export function initSmoothScroll() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    // Skip Lenis — use native scroll, disable GSAP animations
    return null;
  }

  lenis = new Lenis({
    duration: 1.2,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    wheelMultiplier: 1,
    touchMultiplier: 1,
  });

  // Sync Lenis with GSAP ScrollTrigger
  lenis.on('scroll', ScrollTrigger.update);

  // Use GSAP ticker instead of standalone rAF
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });

  // Prevent GSAP from compensating for dropped frames
  gsap.ticker.lagSmoothing(0);

  return lenis;
}

export { lenis };
