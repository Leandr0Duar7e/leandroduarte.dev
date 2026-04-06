/**
 * Section marker + nav theme switching on scroll
 * Updates section number/label as user scrolls between sections
 * Ref: design-code-patterns.md §13, §9 (Noomo pattern)
 */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const sections = [
  { id: 'hero', number: '01', label: '/HERO' },
  { id: 'projects', number: '02', label: '/PROJECTS' },
  { id: 'current', number: '03', label: '/NOW' },
  { id: 'personal', number: '04', label: '/PERSONAL' },
  { id: 'education', number: '05', label: '/EDUCATION' },
  { id: 'timeline', number: '06', label: '/TIMELINE' },
  { id: 'contact', number: '07', label: '/CONTACT' },
];

export function initNavTheme() {
  const numberEl = document.querySelector('.section-marker__number');
  const labelEl = document.querySelector('.section-marker__label');
  if (!numberEl || !labelEl) return;

  sections.forEach(({ id, number, label }) => {
    const trigger = document.getElementById(id);
    if (!trigger) return;

    ScrollTrigger.create({
      trigger,
      start: 'top center',
      onEnter: () => updateMarker(number, label),
      onEnterBack: () => updateMarker(number, label),
    });
  });

  function updateMarker(number, label) {
    numberEl.textContent = number;
    labelEl.textContent = label;
  }
}
