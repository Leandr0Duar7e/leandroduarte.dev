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
    duration: 0.4,                             // very fast settle
    easing: (t) => t,                          // linear — no acceleration curve at all
    wheelMultiplier: 0.7,
    touchMultiplier: 1,
    syncTouch: false,                          // native iOS momentum beats Lenis emulation
  });

  // Sync Lenis with GSAP ScrollTrigger
  lenis.on('scroll', ScrollTrigger.update);

  // Drive Lenis from GSAP ticker for frame-perfect sync
  gsap.ticker.add((time) => {
    lenis.raf(time * 1000);
  });

  gsap.ticker.lagSmoothing(0);

  return lenis;
}

export { lenis };
