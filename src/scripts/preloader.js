/**
 * Preloader — stickman surfer rides a smooth wave left→right (0→100)
 * Wave is drawn progressively via stroke-dashoffset.
 * Surfer follows the wave profile via computed position.
 */

import gsap from 'gsap';

export function initPreloader() {
  const numberEl = document.querySelector('.preloader__number');
  const labelEl = document.querySelector('.preloader__label');
  const preloader = document.querySelector('.preloader');
  const surfer = document.querySelector('.preloader__surfer');
  const waveMain = document.querySelector('.preloader__wave-main');
  const waveBg = document.querySelector('.preloader__wave-bg');
  const waterFill = document.querySelector('.preloader__water-fill');
  const foamDots = gsap.utils.toArray('.preloader__foam');

  // Surfer limb elements for reactive body animation
  const surferArmBack  = document.querySelector('.surfer-arm-back');
  const surferArmFront = document.querySelector('.surfer-arm-front');
  const surferLegBack  = document.querySelector('.surfer-leg-back');
  const surferLegFront = document.querySelector('.surfer-leg-front');
  const surferHead     = document.querySelector('.surfer-head');
  const surferSpray    = document.querySelector('.surfer-spray');

  if (!preloader || !numberEl) return;

  // --- Initial states ---

  // Surfer: start slightly left of viewport
  const surferWidth = surfer ? surfer.getBoundingClientRect().width : 0;
  if (surfer) gsap.set(surfer, { x: -surferWidth * 0.5 });

  // Set SVG transform origins on limb groups (joint positions in viewBox coords)
  if (surferArmBack)  gsap.set(surferArmBack,  { svgOrigin: '28 17' });
  if (surferArmFront) gsap.set(surferArmFront, { svgOrigin: '28 17' });
  if (surferLegBack)  gsap.set(surferLegBack,  { svgOrigin: '26 30' });
  if (surferLegFront) gsap.set(surferLegFront, { svgOrigin: '26 30' });

  const counter = { value: 0 };
  const progress = { value: 0 };
  const vh = window.innerHeight;
  const vw = window.innerWidth;

  // Wave container geometry (matches CSS: bottom 8%, height 30vh)
  const containerBottom = vh * 0.08;
  const containerHeight = vh * 0.30;

  let revealed = false;
  const tl = gsap.timeline();

  // 0. Come-up entrance for label and number
  const entranceEls = [labelEl, numberEl].filter(Boolean);
  tl.to(entranceEls, {
    y: 0,
    duration: 0.6,
    ease: 'power3.out',
    stagger: 0.1,
  }, 0);

  const mainStart = 0.4; // start main animations after entrance slides up

  // 1. Counter 0→100 (stepped, digital feel)
  tl.to(counter, {
    value: 100,
    duration: 4,
    ease: 'steps(18)',
    onUpdate: () => {
      const v = Math.round(counter.value);
      numberEl.textContent = v;
      if (v >= 99 && !revealed) {
        revealed = true;
        tl.kill();
        revealContent(preloader);
      }
    },
  }, mainStart);

  // 2. Surfer follows actual wave path via getPointAtLength
  if (surfer && waveMain) {
    const totalLength = waveMain.getTotalLength();

    tl.to(progress, {
      value: 1,
      duration: 4,
      ease: 'none',
      onUpdate: () => {
        const p = progress.value;
        const len = p * totalLength;

        // Get exact position on the wave path
        const point = waveMain.getPointAtLength(len);

        // Convert SVG coords → viewport position
        const x = (point.x / 1200) * vw - surferWidth / 2;
        const bottomPx = containerBottom + ((200 - point.y) / 200) * containerHeight;

        // Compute wave angle for natural tilt
        const eps = totalLength * 0.005;
        const p0 = waveMain.getPointAtLength(Math.max(0, len - eps));
        const p1 = waveMain.getPointAtLength(Math.min(totalLength, len + eps));
        const tilt = Math.atan2(p1.y - p0.y, p1.x - p0.x) * (180 / Math.PI) * 0.7;

        gsap.set(surfer, { x, bottom: bottomPx, rotation: tilt });

        // Reactive body animation — limbs adjust to wave angle + idle sway
        const time = performance.now() / 1000;
        const idleSway = Math.sin(time * 3) * 2.5;

        const armBackRot  = tilt * -0.5 + idleSway;
        const armFrontRot = tilt * 0.4 - idleSway * 0.7;
        const legRot      = tilt * 0.2 + Math.sin(time * 2.5) * 1;

        if (surferArmBack)  gsap.set(surferArmBack,  { rotation: armBackRot });
        if (surferArmFront) gsap.set(surferArmFront, { rotation: armFrontRot });
        if (surferLegBack)  gsap.set(surferLegBack,  { rotation: legRot });
        if (surferLegFront) gsap.set(surferLegFront, { rotation: -legRot * 0.5 });

        // Head micro-nod tracking wave direction
        if (surferHead) gsap.set(surferHead, { attr: { cy: 7 + tilt * 0.04 } });

        // Spray — only visible on descent (positive tilt = downhill)
        if (surferSpray) {
          const sprayOpacity = Math.max(0, tilt / 15) * 0.3;
          gsap.set(surferSpray, {
            opacity: sprayOpacity,
            x: Math.sin(time * 8) * 1.5,
          });
        }
      },
    }, mainStart);
  }

  // 6. Foam spray near crest (appears in final 20%)
  if (foamDots.length) {
    tl.to(foamDots, {
      opacity: 0.15,
      y: 'random(-12, 6)',
      x: 'random(-6, 6)',
      duration: 0.5,
      stagger: 0.06,
      ease: 'power2.out',
    }, mainStart + 3.2);
  }

  return tl;
}

function buildShuffledGrid(w, h, pixelSize) {
  const cols = Math.ceil(w / pixelSize);
  const rows = Math.ceil(h / pixelSize);
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      cells.push([c * pixelSize, r * pixelSize]);
    }
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells;
}

function pixelDissolve(ctx, cells, pixelSize, duration, ease, onComplete) {
  const total = cells.length;
  let cleared = 0;
  const obj = { progress: 0 };
  gsap.to(obj, {
    progress: 1,
    duration,
    ease,
    onUpdate: () => {
      const target = Math.floor(obj.progress * total);
      while (cleared < target) {
        ctx.clearRect(cells[cleared][0], cells[cleared][1], pixelSize, pixelSize);
        cleared++;
      }
    },
    onComplete,
  });
}

function revealContent(preloader) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pixelSize = Math.max(18, Math.ceil(w / 50));

  // --- Fullscreen black dissolve ---
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  canvas.style.cssText = 'position:fixed;inset:0;z-index:101;pointer-events:none;';
  document.body.appendChild(canvas);

  preloader.style.display = 'none';

  const cells = buildShuffledGrid(w, h, pixelSize);

  // --- Hero portrait pixelate-in (desktop only) ---
  const portrait = document.querySelector('.hero-portrait');
  let portraitCanvas = null;

  if (portrait && portrait.offsetParent !== null) {
    gsap.set(portrait, { opacity: 1 });

    const inner = portrait.querySelector('[class*="aspect"]') || portrait.firstElementChild;
    inner.style.position = 'relative';

    const rect = inner.getBoundingClientRect();
    const pSize = pixelSize;

    portraitCanvas = document.createElement('canvas');
    const pCtx = portraitCanvas.getContext('2d');
    portraitCanvas.width = rect.width;
    portraitCanvas.height = rect.height;
    pCtx.fillStyle = '#f0efeb';
    pCtx.fillRect(0, 0, rect.width, rect.height);
    portraitCanvas.style.cssText = 'position:absolute;inset:0;z-index:10;pointer-events:none;';
    inner.appendChild(portraitCanvas);

    const pCells = buildShuffledGrid(rect.width, rect.height, pSize);

    // Starts slightly after the fullscreen dissolve
    gsap.delayedCall(1.15, () => {
      pixelDissolve(pCtx, pCells, pSize, 1.2, 'power2.inOut', () => {
        portraitCanvas.remove();
      });
    });
  }

  // --- Fullscreen dissolve (same timing) ---
  // Trigger hero text early so typing starts while pixels are still clearing
  gsap.delayedCall(0.8, () => {
    document.documentElement.classList.add('loaded');
  });
  pixelDissolve(ctx, cells, pixelSize, 1.4, 'power2.inOut', () => {
    canvas.remove();
  });
}
