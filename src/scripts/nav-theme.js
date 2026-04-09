/**
 * Nav theme switching on scroll
 * No section marker anymore — just theme management for future use
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const sections = [
  { id: 'hero' },
  { id: 'photo-numbers' },
  { id: 'current' },
  { id: 'projects' },
  { id: 'goals' },
  { id: 'timeline' },
  { id: 'personal' },
  { id: 'faq' },
  { id: 'contact' },
];

export function initNavTheme() {
  // Section marker removed — function kept as a no-op for now
  // to avoid breaking the import in index.js
}
