/**
 * Main entry point — initializes all scripts in dependency order
 *
 * Order:
 * 1. Smooth scroll (Lenis + GSAP) — foundation
 * 2. Preloader — runs during page load
 * 3. Everything else — after preloader completes
 */

import { initSmoothScroll } from './smooth-scroll.js';
import { initPreloader } from './preloader.js';
import { initSplitTextReveals } from './splittext-reveals.js';
import { initTextReading } from './text-reading.js';
import { initCursor } from './cursor.js';
import { initCursorTrail } from './cursor-trail.js';
import { initScrollProgress } from './scroll-progress.js';
import { initCube } from './cube.js';
import { initNavTheme } from './nav-theme.js';
import { initVideoAutoplay } from './video-autoplay.js';
import { initTimeline } from './timeline.js';
import { initParallax } from './parallax.js';

// 1. Foundation
initSmoothScroll();

// 2. Preloader (blocks scroll until complete)
initPreloader();

// 3. Scroll-driven effects
initScrollProgress();
initCube();
initNavTheme();

// 4. Content animations
initSplitTextReveals();
initTextReading();

// 4b. Parallax depth effects (hero + projects)
initParallax();

// 5. Timeline (desktop horizontal scroll)
initTimeline();

// 6. Video autoplay on scroll
initVideoAutoplay();

// 7. Cursor (desktop only)
initCursor();
initCursorTrail();
