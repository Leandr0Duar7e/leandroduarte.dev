/**
 * Parallax scroll system — "Fixed Stage, Floating Content"
 *
 * Design rules:
 * 1. Each section triggers from the SECTION element (not individual children)
 *    so all elements move in lockstep — no stagger or jump between siblings.
 * 2. xPercent values stay ≤ 15-20 to keep content readable and on-screen.
 * 3. fromTo values are symmetric around 0 so midpoint = natural CSS position.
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

const SCRUB = true;
const FULL = { start: 'top bottom', end: 'bottom top', scrub: SCRUB };

function ft(target, fromVars, toVars) {
  return gsap.fromTo(target, { ...fromVars, immediateRender: false }, toVars);
}

export function initParallax() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  function setup() {
    gsap.delayedCall(2, () => {
      photoNumbersParallax();
      projectsParallax();
      currentParallax();
      personalParallax();
      goalsParallax();
      // Mobile: skip FAQ parallax — it conflicts with the accordion's scrollHeight changes
      // and barely renders in the narrow viewport anyway.
      if (!isMobile) faqParallax();
      contactParallax();
      // Velocity-skew adds a per-frame gsap.ticker loop that does layout reads.
      // Net INP hit on low-end Android for a subtle desktop-only effect — mobile skips it.
      if (!isMobile) initVelocitySkew();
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

// ── Photo + Numbers ──────────────────────────────────────────────────

function photoNumbersParallax() {
  const section = document.querySelector('#photo-numbers');
  if (!section) return;

  const portrait = section.querySelector('[data-reveal]:first-child');
  const numbers = section.querySelectorAll('[data-reveal]:not(:first-child)');

  if (portrait) {
    ft(portrait, {
      yPercent: 20 * I, xPercent: -10 * IX,
    }, {
      yPercent: -20 * I, xPercent: 5 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  numbers.forEach((el, i) => {
    const d = 1 + i * 0.15;
    ft(el, {
      yPercent: 25 * I * d, xPercent: 10 * IX,
    }, {
      yPercent: -25 * I * d, xPercent: -5 * IX,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  });
}

// ── Projects ──────────────────────────────────────────────────────────

function projectsParallax() {
  const section = document.querySelector('#projects');
  if (!section) return;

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

  const photos = section.querySelectorAll('[data-reveal]');
  photos.forEach((el, i) => {
    ft(el, {
      yPercent: 30 * I, xPercent: (i === 0 ? -10 : 10) * IX,
    }, {
      yPercent: -30 * I, xPercent: (i === 0 ? 5 : -5) * IX,
      ease: 'none',
      scrollTrigger: { trigger: el, ...FULL },
    });
  });
}

// ── Goals ─────────────────────────────────────────────────────────────

function goalsParallax() {
  // Reading text sections handled by text-reading.js — no positional parallax needed
}

// ── Personal ──────────────────────────────────────────────────────────

function personalParallax() {
  const section = document.querySelector('#personal');
  if (!section) return;

  const photos = section.querySelectorAll('.py-16 [data-reveal], .py-24 [data-reveal]');
  photos.forEach((el, i) => {
    ft(el, {
      yPercent: 30 * I, xPercent: (i === 0 ? -10 : 10) * IX,
    }, {
      yPercent: -30 * I, xPercent: (i === 0 ? 5 : -5) * IX,
      ease: 'none',
      scrollTrigger: { trigger: el, ...FULL },
    });
  });
}

// ── FAQ ───────────────────────────────────────────────────────────────

function faqParallax() {
  const section = document.querySelector('#faq');
  if (!section) return;

  section.querySelectorAll('.faq-block').forEach((block, i) => {
    const d = 1 + i * 0.1;
    ft(block, {
      yPercent: 30 * I * d, xPercent: -12 * IX,
    }, {
      yPercent: -30 * I * d, xPercent: 12 * IX,
      ease: 'none',
      scrollTrigger: { trigger: block, ...FULL },
    });
  });
}

// ── Contact ───────────────────────────────────────────────────────────

function contactParallax() {
  const section = document.querySelector('#contact');
  if (!section) return;

  const contactTrigger = { start: 'top bottom', end: 'bottom bottom', scrub: SCRUB };

  const headline = section.querySelector('h2');
  if (headline) {
    ft(headline, {
      scale: 0.5, yPercent: 60 * I, rotation: -4,
    }, {
      scale: 1, yPercent: 0, rotation: 0,
      ease: 'none',
      scrollTrigger: { trigger: section, ...contactTrigger },
    });
  }

  const subtitle = section.querySelector('h2 + p');
  if (subtitle) {
    ft(subtitle, {
      yPercent: 50 * I, xPercent: -20 * IX,
    }, {
      yPercent: 0, xPercent: 0,
      ease: 'none',
      scrollTrigger: { trigger: section, ...contactTrigger },
    });
  }

  const links = section.querySelectorAll('.space-y-3 a');
  links.forEach((link, i) => {
    const d = 1 + i * 0.25;
    ft(link, {
      yPercent: 35 * I * d, xPercent: -12 * IX * d,
    }, {
      yPercent: 0, xPercent: 0,
      ease: 'none',
      scrollTrigger: { trigger: section, ...contactTrigger },
    });
  });

  const footer = section.querySelector('.mt-auto');
  if (footer) {
    ft(footer, {
      yPercent: 45 * I, xPercent: -10 * IX,
    }, {
      yPercent: 0, xPercent: 0,
      ease: 'none',
      scrollTrigger: { trigger: section, ...contactTrigger },
    });
  }
}

// ── Global: velocity-based skewY ──────────────────────────────────────

function initVelocitySkew() {
  if (!lenis) return;

  const targets = gsap.utils.toArray(
    '#contact h2, .faq-block'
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
