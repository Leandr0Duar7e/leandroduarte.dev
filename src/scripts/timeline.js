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
  if (!container || !track || !events.length) return;

  // Calculate horizontal scroll distance from last event's actual position
  const lastEvent = events[events.length - 1];
  const totalWidth = lastEvent.getBoundingClientRect().right - window.innerWidth + 200;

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

  // Position globe on the actual SVG arc path
  if (earthMover) {
    const stickyContainer = container.querySelector('.sticky');

    // Helper: position earthMover at a given progress (0–1) along the arc
    function positionOnArc(t) {
      const pathEl = document.getElementById('timeline-arc');
      const svgEl = pathEl?.closest('svg');
      if (!pathEl || !svgEl || !stickyContainer) return;

      const point = pathEl.getPointAtLength(t * pathEl.getTotalLength());

      const svgRect = svgEl.getBoundingClientRect();
      const vb = svgEl.viewBox.baseVal;
      const containerRect = stickyContainer.getBoundingClientRect();

      const screenX = svgRect.left + (point.x / vb.width) * svgRect.width;
      const screenY = svgRect.top + (point.y / vb.height) * svgRect.height;

      const localX = screenX - containerRect.left;
      const localY = screenY - containerRect.top;

      gsap.set(earthMover, {
        x: localX - earthMover.offsetWidth / 2,
        y: localY - earthMover.offsetHeight,
      });
    }

    // Set correct initial position before any scroll
    positionOnArc(0);

    tl.to({ progress: 0 }, {
      progress: 1,
      ease: 'none',
      onUpdate: function () {
        positionOnArc(this.progress());
      },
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
