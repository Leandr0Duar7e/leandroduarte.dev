/**
 * SplitText reveal animations — scroll-triggered reveals for titles/paragraphs
 * Hero no longer uses character-level typing; reading text is handled by text-reading.js
 */

import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(SplitText, ScrollTrigger);

export function initSplitTextReveals() {
  // Hero entrance no longer needed — reading text is handled by text-reading.js
  // Just wait for loaded state then init scroll reveals
  if (document.documentElement.classList.contains('loaded')) {
    initScrollReveals();
  } else {
    const observer = new MutationObserver(() => {
      if (document.documentElement.classList.contains('loaded')) {
        observer.disconnect();
        initScrollReveals();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }
}

function initScrollReveals() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const revealTargets = gsap.utils.toArray(
    '[data-reveal], .project-card, .faq-block'
  );

  revealTargets.forEach((el) => {
    const start = el.dataset.revealStart || 'top 88%';
    gsap.from(el, {
      opacity: 0,
      duration: 0.8,
      ease: 'power2.out',
      scrollTrigger: {
        trigger: el,
        start,
        toggleActions: 'play none none none',
      },
    });
  });

  // Mobile photo pairs (current chapter, personal): slide and tilt into place
  // with the scroll, a light version of the desktop fly-through.
  // Only below md, where the tiles are visible.
  gsap.matchMedia().add('(max-width: 767px)', () => {
    gsap.utils.toArray('[data-photo-in]').forEach((el) => {
      const dir = el.dataset.photoIn === 'right' ? 1 : -1;
      gsap.from(el, {
        xPercent: 60 * dir,
        rotate: 8 * dir,
        opacity: 0,
        ease: 'none',
        scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 55%', scrub: true },
      });
    });
  });
}
