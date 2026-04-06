/**
 * Preloader — stickman surfer rides a smooth wave left→right (0→100)
 * Wave is drawn progressively via stroke-dashoffset.
 * Surfer follows the wave profile via computed position.
 */

import gsap from 'gsap';

export function initPreloader() {
  const numberEl = document.querySelector('.preloader__number');
  const preloader = document.querySelector('.preloader');
  const surfer = document.querySelector('.preloader__surfer');
  const waveMain = document.querySelector('.preloader__wave-main');
  const waveBg = document.querySelector('.preloader__wave-bg');
  const waterFill = document.querySelector('.preloader__water-fill');
  const foamDots = gsap.utils.toArray('.preloader__foam');

  if (!preloader || !numberEl) return;

  // --- Initial states ---

  // Hide wave lines (pathLength="1" trick)
  if (waveMain) gsap.set(waveMain, { strokeDasharray: 1, strokeDashoffset: 1 });
  if (waveBg) gsap.set(waveBg, { strokeDasharray: 1, strokeDashoffset: 1 });

  // Hide water fill
  if (waterFill) gsap.set(waterFill, { clipPath: 'inset(0 100% 0 0)' });

  // Surfer: start slightly left of viewport
  const surferWidth = surfer ? surfer.getBoundingClientRect().width : 0;
  if (surfer) gsap.set(surfer, { x: -surferWidth * 0.5 });

  const counter = { value: 0 };
  const progress = { value: 0 };
  const vh = window.innerHeight;
  const vw = window.innerWidth;

  // Wave container geometry (matches CSS: bottom 8%, height 30vh)
  const containerBottom = vh * 0.08;
  const containerHeight = vh * 0.30;

  const tl = gsap.timeline({
    onComplete: () => revealContent(preloader),
  });

  // 1. Counter 0→100 (stepped, digital feel)
  tl.to(counter, {
    value: 100,
    duration: 3,
    ease: 'steps(14)',
    onUpdate: () => {
      numberEl.textContent = Math.round(counter.value);
    },
  }, 0);

  // 2. Draw main wave (progressive reveal)
  if (waveMain) {
    tl.to(waveMain, {
      strokeDashoffset: 0,
      duration: 3,
      ease: 'none',
    }, 0);
  }

  // 3. Draw background wave (slightly faster)
  if (waveBg) {
    tl.to(waveBg, {
      strokeDashoffset: 0,
      duration: 2.8,
      ease: 'none',
    }, 0);
  }

  // 4. Reveal water fill
  if (waterFill) {
    tl.to(waterFill, {
      clipPath: 'inset(0 0% 0 0)',
      duration: 3,
      ease: 'none',
    }, 0);
  }

  // 5. Surfer follows wave profile
  if (surfer) {
    tl.to(progress, {
      value: 1,
      duration: 3,
      ease: 'none',
      onUpdate: () => {
        const p = progress.value;

        // Horizontal position: left → right
        const x = p * (vw - surferWidth - 16);

        // Wave Y profile (approximation of the SVG bezier curve)
        // SVG viewBox: 0 0 1200 200; wave goes from y=150 to y=8
        const waveY = 8 + 142 * Math.pow(1 - p, 0.85) + 4 * Math.sin(p * 5 * Math.PI);

        // Convert SVG Y → viewport bottom position
        const fractionUp = (200 - waveY) / 200;
        const bottomPx = containerBottom + fractionUp * containerHeight;

        // Subtle tilt into the wave face (steeper = more tilt)
        const tilt = -p * 10;

        gsap.set(surfer, { x, bottom: bottomPx, rotation: tilt });
      },
    }, 0);
  }

  // 6. Foam spray near crest (appears in final 20%)
  if (foamDots.length) {
    tl.to(foamDots, {
      opacity: 0.5,
      y: 'random(-12, 6)',
      x: 'random(-6, 6)',
      duration: 0.5,
      stagger: 0.06,
      ease: 'power2.out',
    }, 2.4);
  }

  return tl;
}

function revealContent(preloader) {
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
