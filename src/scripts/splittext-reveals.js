/**
 * SplitText reveal animations — character and line reveals for titles/paragraphs
 * Ref: design-code-patterns.md §4
 */

import gsap from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(SplitText, ScrollTrigger);

export function initSplitTextReveals() {
  // Hero entrance — triggered after preloader completes
  if (document.documentElement.classList.contains('loaded')) {
    runHeroSequence();
  } else {
    const observer = new MutationObserver(() => {
      if (document.documentElement.classList.contains('loaded')) {
        observer.disconnect();
        runHeroSequence();
      }
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  // Scroll-triggered reveals for below-fold elements
  initScrollReveals();
}

function runHeroSequence() {
  const tl = gsap.timeline({ delay: 0.2 });

  // 1. Title character reveal
  const titleEl = document.querySelector('.hero-title');
  if (titleEl) {
    const split = SplitText.create(titleEl, {
      type: 'words, chars',
      autoSplit: true,
      mask: 'chars',
    });

    tl.from(split.chars, {
      yPercent: -120,
      scale: 1.2,
      stagger: 0.015,
      duration: 1,
      ease: 'expo.out',
    }, 0);
  }

  // 2. Subtitle fade up
  tl.to('.hero-subtitle', {
    opacity: 1,
    y: 0,
    duration: 0.8,
    ease: 'power3.out',
  }, 0.6);

  // 3. Stats stagger in
  tl.to('.hero-stat', {
    opacity: 1,
    y: 0,
    stagger: 0.1,
    duration: 0.7,
    ease: 'power3.out',
  }, 0.9);

  // 4. Ghost numbers fade in (to their CSS opacity, not full)
  gsap.utils.toArray('.giant-number').forEach((el) => {
    tl.to(el, {
      opacity: 1,
      duration: 1.5,
      ease: 'power2.out',
    }, 1.2);
  });

  // 5. Hero portrait fade in
  const portrait = document.querySelector('.hero-portrait');
  if (portrait) {
    tl.to(portrait, {
      opacity: 1,
      duration: 1,
      ease: 'power3.out',
    }, 0.8);
  }

  // Giant numbers parallax on scroll
  gsap.utils.toArray('.giant-number').forEach((el) => {
    gsap.to(el, {
      yPercent: -30,
      ease: 'none',
      scrollTrigger: {
        trigger: '#hero',
        start: 'top top',
        end: 'bottom top',
        scrub: true,
      },
    });
  });
}

function initScrollReveals() {
  // Generic scroll-triggered fade-up for elements with data-reveal
  gsap.utils.toArray('[data-reveal]').forEach((el) => {
    gsap.from(el, {
      opacity: 0,
      y: 50,
      duration: 0.8,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: el,
        start: 'top 85%',
        toggleActions: 'play none none none',
      },
    });
  });

  // Project cards and FAQ blocks — fade up on scroll
  gsap.utils.toArray('.project-card, .faq-block').forEach((el) => {
    gsap.from(el, {
      opacity: 0,
      y: 60,
      duration: 0.8,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: el,
        start: 'top 85%',
        toggleActions: 'play none none none',
      },
    });
  });
}
