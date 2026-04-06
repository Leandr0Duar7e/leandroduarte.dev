/**
 * Video autoplay on scroll — plays muted videos when they enter viewport
 */

import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function initVideoAutoplay() {
  document.querySelectorAll('[data-autoplay-on-scroll]').forEach((video) => {
    ScrollTrigger.create({
      trigger: video,
      start: 'top 80%',
      end: 'bottom 20%',
      onEnter: () => video.play(),
      onLeave: () => video.pause(),
      onEnterBack: () => video.play(),
      onLeaveBack: () => video.pause(),
    });
  });
}
