/**
 * Text reading/highlight effect — words light up sequentially on scroll
 * Unread words are dim, read words become fully opaque
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

export function initTextReading(selector = '.reading-text') {
  document.querySelectorAll(selector).forEach((el) => {
    const split = SplitText.create(el, { type: 'words' });

    gsap.set(split.words, { opacity: 0.2 });

    gsap.to(split.words, {
      opacity: 1,
      ease: 'none',
      stagger: 0.1,
      scrollTrigger: {
        trigger: el.closest('.reading-container') || el,
        start: 'top center',
        end: 'bottom center',
        scrub: true,
      },
    });
  });
}
