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
  const tl = gsap.timeline({ delay: 0.08 });

  // Center-out snap typing effect
  function typeFromCenter(el, startTime) {
    const split = SplitText.create(el, {
      type: 'words, chars',
      autoSplit: true,
    });
    const charsByWord = split.words.map(word =>
      split.chars.filter(char => word.contains(char))
    );
    gsap.set(split.chars, { visibility: 'hidden' });
    charsByWord.forEach((chars, wi) => {
      tl.to(chars, {
        visibility: 'visible',
        duration: 0.01,
        stagger: { each: 0.025, from: 'center' },
      }, startTime + wi * 0.05);
    });
  }

  // 1. Title (starts CSS-invisible; make container visible, chars stay hidden until animated)
  const titleEl = document.querySelector('.hero-title');
  if (titleEl) {
    titleEl.style.visibility = 'visible';
    typeFromCenter(titleEl, 0);
  }

  // 2. Subtitle — same typing effect
  const subtitleEl = document.querySelector('.hero-subtitle');
  if (subtitleEl) {
    gsap.set(subtitleEl, { opacity: 1, y: 0 });
    typeFromCenter(subtitleEl, 0.25);
  }

  // 3. Stats — number then label, each stat staggers
  gsap.utils.toArray('.hero-stat').forEach((stat, si) => {
    gsap.set(stat, { opacity: 1, y: 0 });
    const numEl = stat.querySelector('.hero-stat__number');
    const lblEl = stat.querySelector('.hero-stat__label');
    const t = 0.45 + si * 0.07;
    if (numEl) typeFromCenter(numEl, t);
    if (lblEl) typeFromCenter(lblEl, t + 0.04);
  });

  // 4. Ghost numbers fade in (to their CSS opacity, not full)
  gsap.utils.toArray('.giant-number').forEach((el) => {
    tl.to(el, {
      opacity: 1,
      duration: 1.5,
      ease: 'power2.out',
    }, 1.2);
  });

  // 5. Hero portrait — pixelate-in handled by preloader.js, just ensure visibility
  const portrait = document.querySelector('.hero-portrait');
  if (portrait) gsap.set(portrait, { opacity: 1 });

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
