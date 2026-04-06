/**
 * Preloader — pixel-art surfer rides a wave left→right as counter goes 0→100
 * Wave is revealed progressively via clip-path; surfer bobs on sine wave
 */

import gsap from 'gsap';

export function initPreloader() {
  const numberEl = document.querySelector('.preloader__number');
  const preloader = document.querySelector('.preloader');
  const surfer = document.querySelector('.preloader__surfer');
  const waveMask = document.querySelector('.preloader__wave-mask');

  if (!preloader || !numberEl) return;

  const counter = { value: 0 };

  // Position surfer at start (slightly off left edge)
  let bobTween;
  if (surfer) {
    const surferWidth = surfer.getBoundingClientRect().width;
    gsap.set(surfer, { x: -surferWidth * 0.3 });

    // Continuous bob (independent of main timeline)
    bobTween = gsap.to(surfer, {
      y: -6,
      duration: 0.4,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  }

  const tl = gsap.timeline({
    onComplete: () => revealContent(preloader, bobTween),
  });

  // Counter 0→100 (stepped digital feel)
  tl.to(counter, {
    value: 100,
    duration: 3,
    ease: 'steps(14)',
    onUpdate: () => {
      numberEl.textContent = Math.round(counter.value);
    },
  }, 0);

  // Surfer rides from left to right (smooth)
  if (surfer) {
    const surferWidth = surfer.getBoundingClientRect().width;
    tl.to(surfer, {
      x: window.innerWidth - surferWidth - 16,
      bottom: '18%',
      duration: 3,
      ease: 'none',
    }, 0);
  }

  // Wave reveal follows surfer
  if (waveMask) {
    tl.to(waveMask, {
      attr: { width: 210 },
      duration: 3,
      ease: 'none',
    }, 0);
  }

  return tl;
}

function revealContent(preloader, bobTween) {
  // Kill bob before reveal
  if (bobTween) bobTween.kill();

  gsap.fromTo(
    preloader,
    { clipPath: 'inset(0 0 0 0)' },
    {
      clipPath: 'inset(100% 0 0 0)',
      duration: 1,
      delay: 0.3,
      ease: 'expo.inOut',
      onComplete: () => {
        preloader.style.display = 'none';
        document.documentElement.classList.add('loaded');
      },
    }
  );
}
