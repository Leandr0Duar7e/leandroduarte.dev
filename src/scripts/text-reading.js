/**
 * Text reading/highlight effect — words light up line-by-line at a fixed
 * "reading line" on screen. Text scrolls naturally upward; each line's
 * words color left-to-right as it crosses eye-level (~40% viewport).
 * Only one line colors at a time — a sequenced timeline on a single
 * ScrollTrigger ensures no overlap.
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

const UNREAD_COLOR = '#d5d4d0';
const READ_COLOR = '#171717';
const READING_TOP = 50; // first line colors here
const READING_BTM = 45; // last line colors here

export async function initTextReading(selector = '.reading-text') {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Wait for fonts to load so SplitText measures correct line widths.
  // Without this, fallback font metrics cause wrong line breaks that persist
  // after the real font swaps in — producing the random layout glitch.
  await document.fonts.ready;

  document.querySelectorAll(selector).forEach((el) => {
    // Skip elements hidden via display:none (e.g. the mobile/desktop reading-text variant
    // currently off-screen). SplitText on a zero-box element wastes CPU and attaches a
    // ScrollTrigger to a trigger with no measurable geometry.
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return;

    const split = SplitText.create(el, { type: 'lines, words' });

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

    // Build a sequenced timeline — one line at a time
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: el,
        start: `top ${READING_TOP}%`,
        end: `bottom ${READING_BTM}%`,
        scrub: true,
      },
    });

    split.lines.forEach((line) => {
      const lineWords = remaining.filter((w) => line.contains(w));
      if (!lineWords.length) return;

      // Each line gets 1 unit of timeline time; words spread evenly within it
      const step = 1 / lineWords.length;
      tl.to(lineWords, {
        color: READ_COLOR,
        duration: step,
        ease: 'none',
        stagger: step,
      });
    });
  });
}
