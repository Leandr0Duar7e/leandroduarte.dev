/**
 * Parallax scroll system — "Fixed Stage, Floating Content"
 *
 * Design rules:
 * 1. Each section triggers from the SECTION element (not individual children)
 *    so all elements move in lockstep — no stagger or jump between siblings.
 * 2. xPercent values stay ≤ 15-20 to keep content readable and on-screen.
 *    The "floating" effect comes from yPercent (vertical travel) + scale + rotation.
 * 3. fromTo values are symmetric around 0 so midpoint = natural CSS position.
 *    That midpoint IS the "hold" zone where users read content.
 * 4. Timeline section (#timeline) is NOT touched — it has its own scroll system.
 * 5. All fromTo calls use immediateRender: false to prevent jump on init.
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { lenis } from './smooth-scroll.js';

gsap.registerPlugin(ScrollTrigger);

const isMobile = window.innerWidth < 768;
const I = isMobile ? 0.4 : 1;
const IX = isMobile ? 0 : 1;

// scrub: true = instant tracking, zero lag. Lenis (duration 0.4, linear easing)
// provides all the smoothing. Any scrub > 0 causes visible catch-up on stop.
const SCRUB = true;
const FULL = { start: 'top bottom', end: 'bottom top', scrub: SCRUB };

// Helper: gsap.fromTo with immediateRender: false to prevent init jump
function ft(target, fromVars, toVars) {
  return gsap.fromTo(target, { ...fromVars, immediateRender: false }, toVars);
}

export function initParallax() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function setup() {
    gsap.delayedCall(2, () => {
      heroParallax();
      projectsParallax();
      currentParallax();
      personalParallax();
      educationParallax();
      contactParallax();
      initVelocitySkew();
    });
  }

  if (document.documentElement.classList.contains('loaded')) {
    setup();
  } else {
    const obs = new MutationObserver(() => {
      if (document.documentElement.classList.contains('loaded')) {
        obs.disconnect();
        setup();
      }
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
}

// ── Hero ──────────────────────────────────────────────────────────────

function heroParallax() {
  const hero = document.querySelector('#hero');
  if (!hero) return;

  const title = hero.querySelector('.hero-title');
  const subtitle = hero.querySelector('.hero-subtitle');
  const statsContainer = hero.querySelector('.hero-stats');
  const portrait = hero.querySelector('.hero-portrait');
  const scrollHint = hero.querySelector('.scroll-hint');
  const giantNumbers = gsap.utils.toArray('.giant-number');

  const heroTrigger = { start: 'top top', end: 'bottom top', scrub: SCRUB };

  if (title) {
    ft(title, {
      yPercent: 0, xPercent: 0, scale: 1,
    }, {
      yPercent: -80 * I, xPercent: 15 * IX, scale: 1 + 0.3 * I,
      ease: 'none',
      transformOrigin: 'left center',
      scrollTrigger: { trigger: hero, ...heroTrigger },
    });
  }

  if (subtitle) {
    ft(subtitle, {
      yPercent: 0, xPercent: 0,
    }, {
      yPercent: -110 * I, xPercent: 12 * IX,
      ease: 'none',
      scrollTrigger: { trigger: hero, ...heroTrigger },
    });
  }

  if (statsContainer) {
    ft(statsContainer, {
      yPercent: 0, xPercent: 0, scale: 1,
    }, {
      yPercent: -90 * I, xPercent: 10 * IX, scale: 1 - 0.2 * I,
      ease: 'none',
      scrollTrigger: { trigger: hero, ...heroTrigger },
    });
  }

  if (portrait) {
    ft(portrait, {
      yPercent: 0, xPercent: 0, scale: 1, rotation: 0,
    }, {
      yPercent: -60 * I, xPercent: 10 * IX, scale: 0.7, rotation: 6 * I,
      ease: 'none',
      scrollTrigger: { trigger: hero, ...heroTrigger },
    });
  }

  if (scrollHint) {
    ft(scrollHint, { opacity: 1 }, {
      opacity: 0,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: '+=15%', scrub: SCRUB },
    });
  }

  giantNumbers.forEach((el, i) => {
    ft(el, {
      yPercent: 0, xPercent: 0, scale: 1,
    }, {
      yPercent: -50 * I, xPercent: (8 + i * 5) * IX, scale: 1 + 0.4 * I,
      ease: 'none',
      scrollTrigger: { trigger: hero, ...heroTrigger },
    });
  });
}

// ── Projects ──────────────────────────────────────────────────────────

function projectsParallax() {
  const section = document.querySelector('#projects');
  if (!section) return;

  // Projects is visible on load (right below hero), so we use `to` instead
  // of `fromTo` — elements start at natural CSS position and only move as
  // the user scrolls. Values are moderate since there's no positive starting
  // offset to balance — movement is one-directional only.
  // Trigger starts when section top hits viewport top — zero progress at load
  const projTrigger = { start: 'top top', end: 'bottom top', scrub: SCRUB };

  const heading = section.querySelector('h2');
  if (heading) {
    gsap.to(heading, {
      yPercent: -20 * I,
      ease: 'none',
      scrollTrigger: { trigger: section, ...projTrigger },
    });
  }

  gsap.utils.toArray('.project-card').forEach((card, i) => {
    const d = 1 + i * 0.08;
    gsap.to(card, {
      yPercent: -15 * I * d,
      ease: 'none',
      scrollTrigger: { trigger: section, ...projTrigger },
    });
  });
}

// ── Current Chapter ───────────────────────────────────────────────────

function currentParallax() {
  const section = document.querySelector('#current');
  if (!section) return;

  const heading = section.querySelector('h2');
  if (heading) {
    ft(heading, {
      yPercent: 30 * I, xPercent: -15 * IX,
    }, {
      yPercent: -30 * I, xPercent: 8 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const arc = section.querySelector('.flex.flex-wrap');
  if (arc) {
    ft(arc, {
      yPercent: 25 * I,
    }, {
      yPercent: -25 * I,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const revealEls = section.querySelectorAll('[data-reveal]');
  const textCol = revealEls[0];
  const imageCol = revealEls[1];

  if (textCol) {
    ft(textCol, {
      xPercent: -20 * IX, yPercent: 30 * I,
    }, {
      xPercent: 5 * IX, yPercent: -30 * I,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  if (imageCol) {
    ft(imageCol, {
      xPercent: 20 * IX, yPercent: 30 * I,
    }, {
      xPercent: -5 * IX, yPercent: -30 * I,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const nextText = section.querySelector('.tracking-tight');
  if (nextText) {
    ft(nextText, {
      scale: 0.7, yPercent: 35 * I,
    }, {
      scale: 1.05, yPercent: -20 * I,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }
}

// ── Personal / FAQ ────────────────────────────────────────────────────

function personalParallax() {
  const section = document.querySelector('#personal');
  if (!section) return;

  const faqHeadings = section.querySelectorAll('h2');
  const faqLabel = faqHeadings[faqHeadings.length - 1];
  if (faqLabel) {
    ft(faqLabel, {
      yPercent: 40 * I, xPercent: -20 * IX, rotation: -2,
    }, {
      yPercent: -40 * I, xPercent: 20 * IX, rotation: 1,
      ease: 'none',
      scrollTrigger: { trigger: faqLabel, ...FULL },
    });
  }

  section.querySelectorAll('.faq-block').forEach((block, i) => {
    const d = 1 + i * 0.1;
    ft(block, {
      yPercent: 40 * I * d, xPercent: -18 * IX, scale: 0.9, rotation: -1.5,
    }, {
      yPercent: -40 * I * d, xPercent: 18 * IX, scale: 1, rotation: 0.5,
      ease: 'none',
      scrollTrigger: { trigger: block, ...FULL },
    });
  });

  section.querySelectorAll('.faq-block [class*="aspect-"]').forEach((el) => {
    ft(el, {
      yPercent: 20 * I, scale: 0.82,
    }, {
      yPercent: -20 * I, scale: 1.04,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('.faq-block'), ...FULL },
    });
  });

  section.querySelectorAll('.faq-block h3').forEach((h3) => {
    ft(h3, {
      scale: 0.85, rotation: -1,
    }, {
      scale: 1.05, rotation: 0.5,
      ease: 'none',
      scrollTrigger: { trigger: h3.closest('.faq-block'), ...FULL },
    });
  });
}

// ── Education ─────────────────────────────────────────────────────────

function educationParallax() {
  const section = document.querySelector('#education');
  if (!section) return;

  const heading = section.querySelector('h2');
  if (heading) {
    ft(heading, {
      yPercent: 50 * I, xPercent: 20 * IX, scale: 0.75, rotation: 3,
    }, {
      yPercent: -40 * I, xPercent: -15 * IX, scale: 1.08, rotation: -1,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const subtitle = section.querySelector('h2 + p');
  if (subtitle) {
    ft(subtitle, {
      yPercent: 40 * I, xPercent: 15 * IX,
    }, {
      yPercent: -30 * I, xPercent: -10 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const rows = section.querySelectorAll('.divide-y > div');
  rows.forEach((row, i) => {
    const depth = 1 + i * 0.2;
    ft(row, {
      yPercent: 30 * I * depth, xPercent: 10 * IX * depth,
    }, {
      yPercent: -30 * I * depth, xPercent: -8 * IX * depth,
      ease: 'none',
      scrollTrigger: { trigger: row, ...FULL },
    });
  });

  rows.forEach((row) => {
    const h3 = row.querySelector('h3');
    if (h3) {
      ft(h3, { scale: 0.88 }, {
        scale: 1.05,
        ease: 'none',
        scrollTrigger: { trigger: row, ...FULL },
      });
    }
  });

  section.querySelectorAll('.tabular-nums').forEach((el) => {
    ft(el, { xPercent: 15 * IX }, {
      xPercent: -8 * IX,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('[data-reveal]') || el.parentElement, ...FULL },
    });
  });

  const sidebar = section.querySelector('.sticky');
  if (sidebar) {
    ft(sidebar, {
      yPercent: 25 * I, rotation: 2, scale: 0.9,
    }, {
      yPercent: -35 * I, rotation: -1, scale: 1.03,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }
}

// ── Contact ───────────────────────────────────────────────────────────

function contactParallax() {
  const section = document.querySelector('#contact');
  if (!section) return;

  const headline = section.querySelector('h2');
  if (headline) {
    ft(headline, {
      scale: 0.5, yPercent: 60 * I, rotation: -4,
    }, {
      scale: 1.12, yPercent: -30 * I, rotation: 1.5,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const subtitle = section.querySelector('h2 + p');
  if (subtitle) {
    ft(subtitle, {
      yPercent: 50 * I, xPercent: -20 * IX,
    }, {
      yPercent: -25 * I, xPercent: 10 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const links = section.querySelectorAll('.space-y-3 a');
  links.forEach((link, i) => {
    const d = 1 + i * 0.25;
    ft(link, {
      yPercent: 35 * I * d, xPercent: -12 * IX * d,
    }, {
      yPercent: -20 * I * d, xPercent: 8 * IX * d,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  });

  const footer = section.querySelector('.mt-auto');
  if (footer) {
    ft(footer, {
      yPercent: 45 * I, xPercent: -10 * IX,
    }, {
      yPercent: -15 * I, xPercent: 8 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }
}

// ── Global: velocity-based skewY ──────────────────────────────────────

function initVelocitySkew() {
  if (!lenis) return;

  const targets = gsap.utils.toArray(
    '#education .divide-y > div, #contact h2'
  );
  if (!targets.length) return;

  const setters = targets.map((el) => gsap.quickSetter(el, 'skewY', 'deg'));
  const maxSkew = isMobile ? 1.5 : 3;
  const clamp = gsap.utils.clamp(-maxSkew, maxSkew);
  const multiplier = isMobile ? 0.012 : 0.02;
  let currentSkew = 0;

  gsap.ticker.add(() => {
    const targetSkew = clamp(lenis.velocity * multiplier);
    currentSkew += (targetSkew - currentSkew) * 0.1;
    if (Math.abs(currentSkew) > 0.01) {
      setters.forEach((set) => set(currentSkew));
    } else if (currentSkew !== 0) {
      currentSkew = 0;
      setters.forEach((set) => set(0));
    }
  });
}
