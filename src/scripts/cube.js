/**
 * 3D Rubik's cube — scroll-driven rotation (solving effect)
 * Ref: design-code-patterns.md §8
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initCube() {
  const cube = document.querySelector('.cube');
  if (!cube) return;

  gsap.to(cube, {
    rotateX: 360,
    rotateY: 720,
    rotateZ: 180,
    ease: 'none',
    scrollTrigger: {
      trigger: document.body,
      start: 'top top',
      end: 'bottom bottom',
      scrub: true,
    },
  });
}
