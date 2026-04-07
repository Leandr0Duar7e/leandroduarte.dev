/**
 * Horizontal Timeline — vertical scroll drives horizontal event scroll + earth rotation
 * Desktop only — mobile uses a vertical fallback (no JS needed)
 * Ref: design-code-patterns.md §9
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initTimeline() {
  const isDesktop = window.matchMedia('(min-width: 768px)').matches;
  if (!isDesktop) return;

  const container = document.querySelector('.timeline-scroll-container');
  const track = document.querySelector('.timeline-track');
  const earth = document.querySelector('.earth-rotate');
  const yearDisplay = document.querySelector('.timeline-year');
  const events = gsap.utils.toArray('.timeline-event');
  const earthMover = document.querySelector('.timeline-earth-mover');
  const earthWrapper = document.querySelector('.timeline-earth-wrapper');

  if (!container || !track || !events.length) return;

  // Calculate horizontal scroll distance
  const totalWidth = track.scrollWidth - window.innerWidth;

  // Main horizontal scroll timeline
  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: container,
      start: 'top top',
      end: () => `+=${container.offsetHeight - window.innerHeight}`,
      scrub: 1,
      invalidateOnRefresh: true,
    },
  });

  // Move track horizontally
  tl.to(track, {
    x: -totalWidth,
    ease: 'none',
  }, 0);

  // Rotate earth
  if (earth) {
    tl.to(earth, {
      rotation: 720,
      ease: 'none',
      transformOrigin: 'center center',
    }, 0);
  }

  // Arc path — outer wrapper moves X (linear left→right)
  if (earthMover) {
    tl.to(earthMover, {
      x: () => window.innerWidth - (earthWrapper?.offsetWidth || 200) - 80,
      ease: 'none',
    }, 0);
  }

  // Arc path — inner wrapper moves Y (curved upward, hill shape)
  if (earthWrapper) {
    tl.to(earthWrapper, {
      keyframes: {
        "0%":   { y: 0, ease: 'sine.inOut' },
        "50%":  { y: -160, ease: 'sine.inOut' },
        "100%": { y: 0 },
      },
      ease: 'none',
    }, 0);
  }

  // Update ghost year display
  if (yearDisplay) {
    ScrollTrigger.create({
      trigger: container,
      start: 'top top',
      end: () => `+=${container.offsetHeight - window.innerHeight}`,
      onUpdate: (self) => {
        const year = Math.round(2000 + self.progress * 26);
        yearDisplay.textContent = year;
      },
    });
  }

  // Fade in events as they enter viewport
  events.forEach((event) => {
    gsap.to(event, {
      opacity: 1,
      duration: 0.5,
      scrollTrigger: {
        trigger: event,
        containerAnimation: tl,
        start: 'left 85%',
        toggleActions: 'play none none reverse',
      },
    });
  });
}
