/**
 * Text reading/highlight effect — words light up sequentially on scroll
 * Unread words are warm gray, read words become full-contrast dark
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

const UNREAD_COLOR = '#d5d4d0';
const READ_COLOR = '#171717';

export function initTextReading(selector = '.reading-text') {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.querySelectorAll(selector).forEach((el) => {
    const split = SplitText.create(el, { type: 'words' });

    const precolor = parseInt(el.dataset.precolor, 10) || 0;
    const precolored = split.words.slice(0, precolor);
    const remaining = split.words.slice(precolor);

    if (precolored.length) {
      gsap.set(precolored, { color: READ_COLOR });
    }

    gsap.set(remaining, {
      color: UNREAD_COLOR,
      willChange: 'color',
    });

    gsap.to(remaining, {
      color: READ_COLOR,
      duration: 0.05,
      ease: 'none',
      stagger: 0.02,
      scrollTrigger: {
        trigger: el.closest('.reading-container') || el,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
      },
    });
  });
}
