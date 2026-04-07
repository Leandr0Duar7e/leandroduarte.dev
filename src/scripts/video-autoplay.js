/**
 * Video autoplay on scroll — plays muted videos when they enter viewport
 */

import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function initVideoAutoplay() {
  document.querySelectorAll('[data-autoplay-on-scroll]').forEach((video) => {
    ScrollTrigger.create({
      trigger: video,
      start: 'top bottom',
      end: 'bottom top',
      onEnter: () => video.play().catch(() => {}),
      onLeave: () => video.pause(),
      onEnterBack: () => video.play().catch(() => {}),
      onLeaveBack: () => video.pause(),
    });
  });
}
