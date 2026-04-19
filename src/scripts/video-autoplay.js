/**
 * Video autoplay on scroll — muted videos autoplay when they enter the viewport.
 * Tap the video to pause; `userPaused` keeps the scroll trigger from restarting it.
 * iOS autoplay is allowed because the video tags carry `muted` + `playsinline`.
 */

import { ScrollTrigger } from 'gsap/ScrollTrigger';

export function initVideoAutoplay() {
  document.querySelectorAll('[data-autoplay-on-scroll]').forEach((video) => {
    let userPaused = false;

    ScrollTrigger.create({
      trigger: video,
      start: 'top bottom',
      end: 'bottom top',
      onEnter: () => { if (!userPaused) video.play().catch(() => {}); },
      onLeave: () => video.pause(),
      onEnterBack: () => { if (!userPaused) video.play().catch(() => {}); },
      onLeaveBack: () => video.pause(),
    });

    // Tap the video to toggle play/pause. Once the viewer pauses, don't re-start on scroll.
    video.style.cursor = 'pointer';
    video.addEventListener('click', () => {
      if (video.paused) {
        userPaused = false;
        video.play().catch(() => {});
      } else {
        userPaused = true;
        video.pause();
      }
    });
  });
}
