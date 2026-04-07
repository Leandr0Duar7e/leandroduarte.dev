/**
 * Parallax scroll system — multi-technique, per-section character
 * Every element animates continuously from viewport entry to exit.
 * Elements reach their "correct" position at viewport center.
 * Movement stops only when user stops scrolling.
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { lenis } from './smooth-scroll.js';

gsap.registerPlugin(ScrollTrigger);

// Shared trigger config — full viewport traverse for all elements
const FULL = { start: 'top bottom', end: 'bottom top', scrub: true };

export function initParallax() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.innerWidth < 768) return;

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

// ── Hero: pin + scale + rotation + ghost number spread ──────────────

function heroParallax() {
  const hero = document.querySelector('#hero');
  if (!hero) return;

  const title = hero.querySelector('.hero-title');
  const subtitle = hero.querySelector('.hero-subtitle');
  const statsContainer = hero.querySelector('.hero-stats');
  const portrait = hero.querySelector('.hero-portrait');
  const scrollHint = hero.querySelector('.scroll-hint');
  const giantNumbers = gsap.utils.toArray('.giant-number');

  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: hero,
      start: 'top top',
      end: '+=80%',
      pin: true,
      scrub: true,
      anticipatePin: 1,
    },
  });

  if (title) {
    tl.fromTo(title, {
      yPercent: 0, scale: 1,
    }, {
      yPercent: -10, scale: 1.12,
      ease: 'none',
      transformOrigin: 'left center',
    }, 0);
  }

  if (subtitle) {
    tl.fromTo(subtitle, { yPercent: 0 }, {
      yPercent: -18, ease: 'none',
    }, 0);
  }

  if (statsContainer) {
    tl.fromTo(statsContainer, { yPercent: 0 }, {
      yPercent: -15, ease: 'none',
    }, 0);
  }

  if (portrait) {
    tl.fromTo(portrait, {
      yPercent: 0, scale: 1, rotation: 0,
    }, {
      yPercent: -14, scale: 0.94, rotation: 1.5,
      ease: 'none',
    }, 0);
  }

  if (scrollHint) {
    tl.fromTo(scrollHint, { opacity: 1 }, {
      opacity: 0, ease: 'none', duration: 0.3,
    }, 0);
  }

  if (giantNumbers.length >= 2) {
    tl.fromTo(giantNumbers[1], {
      xPercent: 0, yPercent: 0, scale: 1,
    }, {
      xPercent: -20, yPercent: -10, scale: 1.22,
      ease: 'none',
    }, 0);
    tl.fromTo(giantNumbers[0], {
      xPercent: 0, yPercent: 0, scale: 1,
    }, {
      xPercent: 15, yPercent: 8, scale: 1.18,
      ease: 'none',
    }, 0);
  }
}

// ── Projects: alternating horizontal drift + depth images ───────────

function projectsParallax() {
  const section = document.querySelector('#projects');
  if (!section) return;

  // Section heading — diagonal drift
  const heading = section.querySelector('h2');
  if (heading) {
    gsap.fromTo(heading, {
      yPercent: 20, xPercent: 4,
    }, {
      yPercent: -20, xPercent: -4,
      ease: 'none',
      scrollTrigger: { trigger: heading, ...FULL },
    });
  }

  // Cards — alternating horizontal direction, continuous
  gsap.utils.toArray('.project-card').forEach((card, i) => {
    const dir = i % 2 === 0 ? 1 : -1;
    gsap.fromTo(card, {
      yPercent: 5, xPercent: 3 * dir,
    }, {
      yPercent: -5, xPercent: -3 * dir,
      ease: 'none',
      scrollTrigger: { trigger: card, ...FULL },
    });
  });

  // Images — counter-drift against parent card (depth layer)
  section.querySelectorAll('.project-card [class*="aspect-"]').forEach((el) => {
    gsap.fromTo(el, {
      yPercent: 4, xPercent: -2,
    }, {
      yPercent: -4, xPercent: 2,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('.project-card'), ...FULL },
    });
  });

  // Stat numbers — continuous scale through viewport
  section.querySelectorAll('.project-card .font-bold').forEach((el) => {
    gsap.fromTo(el, { scale: 0.92 }, {
      scale: 1.03,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('.project-card'), ...FULL },
    });
  });
}

// ── Current Chapter: convergence (columns meet from opposite sides) ─

function currentParallax() {
  const section = document.querySelector('#current');
  if (!section) return;

  const heading = section.querySelector('h2');
  if (heading) {
    gsap.fromTo(heading, {
      xPercent: -8, yPercent: 12,
    }, {
      xPercent: 4, yPercent: -12,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const arc = section.querySelector('.flex.flex-wrap');
  if (arc) {
    gsap.fromTo(arc, {
      yPercent: 8, rotation: -0.8,
    }, {
      yPercent: -8, rotation: 0.3,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const revealEls = section.querySelectorAll('[data-reveal]');
  const textCol = revealEls[0];
  const imageCol = revealEls[1];

  if (textCol) {
    gsap.fromTo(textCol, {
      xPercent: -5, yPercent: 4,
    }, {
      xPercent: 2, yPercent: -4,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  if (imageCol) {
    gsap.fromTo(imageCol, {
      xPercent: 5, yPercent: 6,
    }, {
      xPercent: -2, yPercent: -4,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  // "Next: founder." — scale + rotation, continuous
  const nextText = section.querySelector('.tracking-tight');
  if (nextText) {
    gsap.fromTo(nextText, {
      scale: 0.88, rotation: -1,
    }, {
      scale: 1.04, rotation: 0.3,
      ease: 'none',
      scrollTrigger: { trigger: nextText, ...FULL },
    });
  }
}

// ── Personal / FAQ: alternating left/right entry ────────────────────

function personalParallax() {
  const section = document.querySelector('#personal');
  if (!section) return;

  const faqHeadings = section.querySelectorAll('h2');
  const faqLabel = faqHeadings[faqHeadings.length - 1];
  if (faqLabel) {
    gsap.fromTo(faqLabel, {
      yPercent: 10, xPercent: 6,
    }, {
      yPercent: -10, xPercent: -2,
      ease: 'none',
      scrollTrigger: { trigger: faqLabel, ...FULL },
    });
  }

  // FAQ blocks — alternating horizontal, continuous through viewport
  section.querySelectorAll('.faq-block').forEach((block, i) => {
    const dir = i % 2 === 0 ? -1 : 1;
    gsap.fromTo(block, {
      yPercent: 5, xPercent: 4 * dir,
    }, {
      yPercent: -5, xPercent: -2 * dir,
      ease: 'none',
      scrollTrigger: { trigger: block, ...FULL },
    });
  });

  // FAQ images — depth + scale, continuous
  section.querySelectorAll('.faq-block [class*="aspect-"]').forEach((el) => {
    gsap.fromTo(el, {
      yPercent: 10, scale: 0.95,
    }, {
      yPercent: -8, scale: 1.02,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('.faq-block'), ...FULL },
    });
  });

  // FAQ titles — scale + rotation, continuous
  section.querySelectorAll('.faq-block h3').forEach((h3) => {
    gsap.fromTo(h3, {
      scale: 0.96, rotation: -0.5,
    }, {
      scale: 1.01, rotation: 0.2,
      ease: 'none',
      scrollTrigger: { trigger: h3.closest('.faq-block'), ...FULL },
    });
  });
}

// ── Education: staggered depth rows ─────────────────────────────────

function educationParallax() {
  const section = document.querySelector('#education');
  if (!section) return;

  const heading = section.querySelector('h2');
  if (heading) {
    gsap.fromTo(heading, {
      xPercent: -10, yPercent: 8,
    }, {
      xPercent: 3, yPercent: -8,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const subtitle = section.querySelector('h2 + p');
  if (subtitle) {
    gsap.fromTo(subtitle, {
      xPercent: 6, yPercent: 5,
    }, {
      xPercent: -2, yPercent: -5,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  // Credential rows — progressively increasing parallax
  const rows = section.querySelectorAll('.divide-y > div');
  rows.forEach((row, i) => {
    const depth = 2 + Math.min(i, 4);
    gsap.fromTo(row, { yPercent: depth }, {
      yPercent: -depth,
      ease: 'none',
      scrollTrigger: { trigger: row, ...FULL },
    });
  });

  // Row titles — continuous scale
  rows.forEach((row) => {
    const h3 = row.querySelector('h3');
    if (h3) {
      gsap.fromTo(h3, { scale: 0.97 }, {
        scale: 1.01,
        ease: 'none',
        scrollTrigger: { trigger: row, ...FULL },
      });
    }
  });

  // Year spans — continuous horizontal slide
  section.querySelectorAll('.tabular-nums').forEach((el) => {
    gsap.fromTo(el, { xPercent: -5 }, {
      xPercent: 2,
      ease: 'none',
      scrollTrigger: { trigger: el.closest('[data-reveal]') || el.parentElement, ...FULL },
    });
  });

  // KTH sidebar image — deep vertical parallax
  const sidebar = section.querySelector('.sticky');
  if (sidebar) {
    gsap.fromTo(sidebar, { yPercent: 6 }, {
      yPercent: -10,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }
}

// ── Contact: scale crescendo + link cascade ─────────────────────────

function contactParallax() {
  const section = document.querySelector('#contact');
  if (!section) return;

  const headline = section.querySelector('h2');
  if (headline) {
    gsap.fromTo(headline, {
      scale: 0.88, rotation: -1.5,
    }, {
      scale: 1.03, rotation: 0.5,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  const subtitle = section.querySelector('h2 + p');
  if (subtitle) {
    gsap.fromTo(subtitle, {
      xPercent: 15,
    }, {
      xPercent: -3,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }

  // Links — staggered cascade, continuous
  const links = section.querySelectorAll('.space-y-3 a');
  links.forEach((link, i) => {
    gsap.fromTo(link, {
      xPercent: 8 + i * 4,
    }, {
      xPercent: -(2 + i),
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  });

  const footer = section.querySelector('.mt-auto');
  if (footer) {
    gsap.fromTo(footer, {
      yPercent: 20,
    }, {
      yPercent: -5,
      ease: 'none',
      scrollTrigger: { trigger: section, ...FULL },
    });
  }
}

// ── Global: velocity-based skewY ────────────────────────────────────

function initVelocitySkew() {
  if (!lenis) return;

  const targets = gsap.utils.toArray(
    '.project-card, .faq-block, #education .divide-y > div, #contact h2'
  );
  if (!targets.length) return;

  const setters = targets.map((el) => gsap.quickSetter(el, 'skewY', 'deg'));
  const clamp = gsap.utils.clamp(-2, 2);
  let currentSkew = 0;

  gsap.ticker.add(() => {
    const targetSkew = clamp(lenis.velocity * 0.013);
    currentSkew += (targetSkew - currentSkew) * 0.1;
    if (Math.abs(currentSkew) > 0.01) {
      setters.forEach((set) => set(currentSkew));
    } else if (currentSkew !== 0) {
      currentSkew = 0;
      setters.forEach((set) => set(0));
    }
  });
}
