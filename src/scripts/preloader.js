/**
 * Preloader — Line Evolution Journey (Canvas)
 * Stickman evolves: walk → skateboard → ramp jump → bike (mid-air transition) → rocket
 * Procedural drawing each frame — full control over joints.
 */

import gsap from 'gsap';

/* ═══ Config ═══ */
const STAGES_DESKTOP = [
  { name: 'walk',    start: 0,    end: 0.10 },
  { name: 'skate',   start: 0.10, end: 0.32 },
  { name: 'ramp',    start: 0.32, end: 0.50 },
  { name: 'cyclist', start: 0.50, end: 0.72 },
  { name: 'rocket',  start: 0.72, end: 1.00 },
];

// Mobile: skate → rocket only. Skips walk / ramp / cyclist for a shorter, punchier intro.
const STAGES_MOBILE = [
  { name: 'skate',  start: 0,    end: 0.55 },
  { name: 'rocket', start: 0.55, end: 1.00 },
];

let STAGES = STAGES_DESKTOP;
let isMobilePreloader = false;

export function initPreloader() {
  const numberEl  = document.querySelector('.preloader__number');
  const labelEl   = document.querySelector('.preloader__label');
  const preloader = document.querySelector('.preloader');
  const canvas    = document.querySelector('.preloader__canvas');
  if (!preloader || !numberEl || !canvas) return;

  const isMobile = window.matchMedia('(max-width: 767px)').matches;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  STAGES = isMobile ? STAGES_MOBILE : STAGES_DESKTOP;
  isMobilePreloader = isMobile;

  // Accessibility skip: respect reduced-motion preference.
  if (prefersReducedMotion) {
    preloader.style.display = 'none';
    document.documentElement.classList.add('loaded');
    return;
  }

  const ctx = canvas.getContext('2d');

  const dpr = window.devicePixelRatio || 1;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();

  const W = () => canvas.getBoundingClientRect().width;
  const H = () => canvas.getBoundingClientRect().height;

  const counter  = { value: 0 };
  const progress = { value: 0 };
  let revealed = false;
  let rafId = null;

  const tl = gsap.timeline();

  tl.to([labelEl, numberEl].filter(Boolean), {
    y: 0, duration: 0.5, ease: 'power3.out', stagger: 0.08,
  }, 0);

  const mainStart = isMobile ? 0.2 : 0.33;
  const mainDuration = isMobile ? 2.2 : 3.74;
  const counterSteps = isMobile ? 'steps(12)' : 'steps(20)';
  const rocketStageStart = STAGES[STAGES.length - 1].start;
  const rocketStageSpan = 1 - rocketStageStart;

  tl.to(counter, {
    value: 100, duration: mainDuration, ease: counterSteps,
    onUpdate() {
      const v = Math.round(counter.value);
      numberEl.textContent = v;
      if (v >= 99 && !revealed) {
        revealed = true;
        const p = progress.value;
        const cw = W(), ch = H();
        const groundY = ch * 0.75;
        const figX = 30 + p * (cw - 60);
        const rocketProgress = (p - rocketStageStart) / rocketStageSpan;
        let baseLiftY = 0;
        if (rocketProgress > 0.15) {
          const liftP = (rocketProgress - 0.15) / 0.85;
          baseLiftY = liftP * liftP * liftP * 500;
        }
        const canvasRect = canvas.getBoundingClientRect();
        const screenX = canvasRect.left + figX;
        const screenY = canvasRect.top + groundY - baseLiftY;

        // Compute instantaneous velocities (dp/dt = 1/mainDuration)
        const dpdt = 1 / mainDuration;
        const vx = (cw - 60) * dpdt; // horizontal px/s
        // dy/dt of liftY: d/dt[liftP³ × 500] = 3×liftP²×500 × dliftP/dt
        // dliftP/dt = (1/0.85) × (1/rocketStageSpan) × dpdt
        const dliftPdt = dpdt / (0.85 * rocketStageSpan);
        const liftP = rocketProgress > 0.15 ? (rocketProgress - 0.15) / 0.85 : 0;
        const vy = 3 * liftP * liftP * 500 * dliftPdt; // upward px/s

        tl.kill();
        cancelAnimationFrame(rafId);
        revealContent(preloader, { screenX, screenY, vx, vy }, isMobile);
      }
    },
  }, mainStart);

  tl.to(progress, { value: 1, duration: mainDuration, ease: 'none' }, mainStart);

  function render() {
    if (revealed) return;
    const w = W(), h = H();
    ctx.clearRect(0, 0, w, h);

    const p = progress.value;
    const groundY = h * 0.75;
    const figX = 30 + p * (w - 60);

    drawGround(ctx, w, h, groundY, p);
    drawFigure(ctx, figX, groundY, p, w, h);

    rafId = requestAnimationFrame(render);
  }
  rafId = requestAnimationFrame(render);

  return tl;
}

/* ═══ Ground line ═══ */
function drawGround(ctx, w, h, groundY, p) {
  const drawX = 20 + p * (w - 40);
  const stage = getStage(p);

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();

  if (stage.name === 'ramp') {
    // Ramp stage: flat → smooth ramp curve up → lip → gap → flat resume
    const rampStartX = w * 0.30;
    const rampLipX = w * 0.40;
    const rampHeight = groundY * 0.35;
    const landingX = w * 0.47;

    let gapStarted = false;
    for (let x = 0; x <= drawX; x += 2) {
      let y = groundY;

      if (x > rampStartX && x <= rampLipX) {
        const rt = (x - rampStartX) / (rampLipX - rampStartX);
        y = groundY - (rt * rt) * rampHeight; // quadratic ease-in for smooth ramp
      } else if (x > rampLipX && x < landingX) {
        if (!gapStarted) {
          ctx.stroke();
          ctx.beginPath();
          gapStarted = true;
        }
        continue;
      } else if (x >= landingX) {
        if (gapStarted) {
          ctx.moveTo(x, groundY);
          gapStarted = false;
        }
        y = groundY;
      }

      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    for (let x = 0; x <= drawX; x += 2) {
      let y = groundY;

      if (stage.name === 'walk') {
        y += Math.sin((x / w) * Math.PI * 5) * 0.5;
      }
      // skate, cyclist, rocket: flat

      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }

  ctx.stroke();

  // Ground fill
  ctx.fillStyle = 'rgba(255,255,255,0.015)';
  ctx.lineTo(drawX, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Road markings for cyclist
  if (stage.name === 'cyclist') {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 12]);
    ctx.beginPath();
    ctx.moveTo(0, groundY + 6);
    ctx.lineTo(drawX, groundY + 6);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/* ═══ Get ground Y at x ═══ */
function getGroundY(x, w, groundY, p) {
  const stage = getStage(p);
  if (stage.name === 'walk') return groundY + Math.sin((x / w) * Math.PI * 5) * 0.5;
  if (stage.name === 'ramp') {
    const rampStartX = w * 0.30;
    const rampLipX = w * 0.40;
    const rampHeight = groundY * 0.35;
    if (x > rampStartX && x <= rampLipX) {
      const rt = (x - rampStartX) / (rampLipX - rampStartX);
      return groundY - (rt * rt) * rampHeight; // match drawGround quadratic
    }
  }
  return groundY;
}

/* ═══ Figure drawing ═══ */
function drawFigure(ctx, figX, nominalGroundY, p, w, h) {
  const stage = getStage(p);
  const groundY = getGroundY(figX, w, nominalGroundY, p);
  const time = performance.now() / 1000;

  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (stage.name) {
    case 'walk':    drawWalker(ctx, figX, groundY, time, 0.7, 18, 0.7); break;
    case 'skate':   drawSkater(ctx, figX, groundY, time, p); break;
    case 'ramp':    drawRampSequence(ctx, figX, nominalGroundY, time, p, w, h); break;
    case 'cyclist': drawCyclist(ctx, figX, groundY, time); break;
    case 'rocket':  drawRocket(ctx, figX, groundY, time, p); break;
  }

  drawParticles(ctx, figX, groundY, time, stage);
  ctx.restore();
}

/* ═══ WALKER ═══ */
function drawWalker(ctx, x, gy, t, cycleDur, legAngle, figScale) {
  const s = figScale;
  const cycle = (t / cycleDur) * Math.PI * 2;
  const thighLen = 15 * s, shinLen = 14 * s;
  const armLen = 11 * s, forearmLen = 9 * s, spineLen = 20 * s, headR = 5 * s;

  // Double-bounce: hips dip twice per full stride (lowest at each foot contact)
  const bounce = -Math.abs(Math.cos(cycle)) * 3.0 * s;
  const standHeight = (thighLen + shinLen) * 0.92;
  const hipX = x;
  const hipY = gy - standHeight + bounce;

  // Forward lean — body tilts into direction of travel
  const lean = 0.15;
  const shoulderX = hipX + Math.sin(lean) * spineLen;
  const shoulderY = hipY - Math.cos(lean) * spineLen;
  const headX = shoulderX + Math.sin(lean) * (headR + 2);
  const headY = shoulderY - headR - 2 * s;

  // Subtle shoulder counter-rotation
  const shoulderRot = Math.sin(cycle) * 0.04;

  // Head
  ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.arc(headX, headY, headR, 0, Math.PI * 2); ctx.stroke();
  // Spine
  ctx.lineWidth = 2.2 * s;
  line(ctx, hipX, hipY, shoulderX, shoulderY);

  // ── Legs with IK-style foot planting ──
  const stride = 11 * s;   // half-stride reach
  const liftH = 7 * s;     // max foot lift height
  const fwdBias = 6 * s;   // shift entire stride forward (walking RIGHT)

  for (let leg = 0; leg < 2; leg++) {
    const phase = cycle + leg * Math.PI;
    const swing = Math.sin(phase);       // -1 to 1
    const lift  = Math.max(0, Math.sin(phase)); // only lift during forward swing

    // Foot target: biased forward so front reach > back reach
    const footX = hipX + fwdBias + swing * stride;
    const footY = gy - lift * liftH;

    // IK solve: thigh + shin to reach foot
    const dx = footX - hipX;
    const dy = footY - hipY;
    const dist = Math.min(Math.sqrt(dx * dx + dy * dy), thighLen + shinLen - 0.5);
    const angle = Math.atan2(dx, dy);

    // Law of cosines for knee bend
    const cosKnee = (thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen);
    const kneeBend = Math.acos(Math.max(-1, Math.min(1, cosKnee)));
    const cosHip = (thighLen * thighLen + dist * dist - shinLen * shinLen) / (2 * thighLen * dist);
    const hipAngle = Math.acos(Math.max(-1, Math.min(1, cosHip)));

    const thighAngle = angle - hipAngle;
    const kneeX = hipX + Math.sin(thighAngle) * thighLen;
    const kneeY = hipY + Math.cos(thighAngle) * thighLen;

    ctx.lineWidth = 2 * s;
    line(ctx, hipX, hipY, kneeX, kneeY);
    ctx.lineWidth = 1.8 * s;
    line(ctx, kneeX, kneeY, footX, footY);
  }

  // ── Arms: counter-swing to opposite leg ──
  for (let arm = 0; arm < 2; arm++) {
    const phase = cycle + arm * Math.PI + Math.PI; // opposite to same-side leg
    const armSwing = Math.sin(phase) * 0.45;
    // Elbow bends more when arm swings back
    const elbowBend = 0.3 + Math.max(0, -Math.sin(phase)) * 0.6;

    const sX = shoulderX + (arm === 0 ? -1 : 1) * shoulderRot * 3;
    const sY = shoulderY;

    const elbowX = sX + Math.sin(armSwing) * armLen;
    const elbowY = sY + Math.cos(armSwing) * armLen;
    const foreAngle = armSwing + elbowBend;
    const handX = elbowX + Math.sin(foreAngle) * forearmLen;
    const handY = elbowY + Math.cos(foreAngle) * forearmLen;

    ctx.lineWidth = 1.8 * s;
    line(ctx, sX, sY, elbowX, elbowY);
    ctx.lineWidth = 1.6 * s;
    line(ctx, elbowX, elbowY, handX, handY);
  }
}

function drawLeg(ctx, hipX, hipY, swingAngle, kneeKick, thighLen, shinLen, s) {
  const kneeX = hipX + Math.sin(swingAngle) * thighLen;
  const kneeY = hipY + Math.cos(swingAngle) * thighLen;
  const shinAngle = swingAngle + kneeKick;
  const footX = kneeX + Math.sin(shinAngle) * shinLen;
  const footY = kneeY + Math.cos(shinAngle) * shinLen;
  ctx.lineWidth = 2 * s;
  line(ctx, hipX, hipY, kneeX, kneeY);
  ctx.lineWidth = 1.8 * s;
  line(ctx, kneeX, kneeY, footX, footY);
}

function drawArm(ctx, shoulderX, shoulderY, swingAngle, armLen, forearmLen, s) {
  const elbowX = shoulderX + Math.sin(swingAngle) * armLen;
  const elbowY = shoulderY + Math.cos(swingAngle) * armLen;
  const forearmAngle = swingAngle * 0.6;
  const handX = elbowX + Math.sin(forearmAngle) * forearmLen;
  const handY = elbowY + Math.cos(forearmAngle) * forearmLen;
  ctx.lineWidth = 1.8 * s;
  line(ctx, shoulderX, shoulderY, elbowX, elbowY);
  ctx.lineWidth = 1.6 * s;
  line(ctx, elbowX, elbowY, handX, handY);
}

/* ═══ SKATEBOARD — simple: deck line + 2 wheels ═══ */
function drawSkateboard(ctx, x, y, boardLen, angle, opacity) {
  if (opacity <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = opacity;

  const half = boardLen / 2;
  const wheelR = 2.2;
  const wheelInset = half * 0.25;

  // Deck: simple line with subtle tail/nose kick
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.moveTo(-half - 1, -2);       // tail kick up
  ctx.lineTo(-half + 3, 0);        // tail meets deck
  ctx.lineTo(half - 3, 0);         // deck flat
  ctx.lineTo(half + 1, -1.5);      // nose kick up
  ctx.stroke();

  // Two wheels
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(-wheelInset, 4, wheelR, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(wheelInset, 4, wheelR, 0, Math.PI * 2); ctx.stroke();

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawSkater(ctx, x, gy, t, p) {
  const stage = STAGES.find(s => s.name === 'skate');
  const sp = (p - stage.start) / (stage.end - stage.start); // 0→1 within skate stage

  // Mobile skips the walk stage, so the hop-onto-board is the only intro the viewer sees —
  // widen the transition window so it reads clearly instead of flashing by.
  const transitionFrac = isMobilePreloader ? 0.35 : 0.15;

  if (sp < transitionFrac) {
    // ── Walk→Skate transition: hop onto board ──
    const tp = sp / transitionFrac; // 0→1 within transition
    const hopY = -Math.sin(tp * Math.PI) * 12; // parabolic hop
    const boardOpacity = Math.min(1, tp * 2); // board fades in
    const boardSlideY = (1 - tp) * 8; // board slides up from below
    const figY = gy + hopY;
    const boardY = gy - 6 + boardSlideY * (1 - tp);

    drawSkateboard(ctx, x, boardY, 30, 0, boardOpacity);

    // Interpolate from upright walk pose to crouched skate pose
    const hipY = figY - 28 + tp * 14; // from walk height to skate height
    const lean = 0.05 + tp * 0.30;
    const spineLen = 18;
    const shoulderX = x + Math.sin(lean) * spineLen;
    const shoulderY = hipY - Math.cos(lean) * spineLen;

    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(shoulderX + 1, shoulderY - 7, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.2;
    line(ctx, x, hipY, shoulderX, shoulderY);

    // Legs transition from walk stride to board stance
    const footSpread = 5 + tp * 5;
    const footY = tp < 0.5 ? figY - 2 : boardY - 1;
    ctx.lineWidth = 2;
    drawLegTo(ctx, x, hipY, x + footSpread, footY, 14, 14);
    drawLegTo(ctx, x, hipY, x - footSpread, footY, 14, 14);

    ctx.lineWidth = 1.8;
    drawArm(ctx, shoulderX, shoulderY, 0.3 + (1 - tp) * 0.2, 10, 8, 1);
    drawArm(ctx, shoulderX, shoulderY, -0.2 - (1 - tp) * 0.2, 10, 8, 1);
    return;
  }

  // ── Normal skating — low, cool stance ──
  const boardLen = 30;
  const boardY = gy - 6;

  drawSkateboard(ctx, x, boardY, boardLen, 0, 1);
  drawSkaterPose(ctx, x, gy, boardY, t, 0, 0);
}

/* ═══ Reusable skater pose (used in skate + ramp approach) ═══ */
function drawSkaterPose(ctx, x, gy, boardY, t, boardAngle, extraCrouch) {
  // Low center of gravity — the key to looking cool
  const baseCrouch = 0.35; // ~20° forward lean
  const crouch = baseCrouch + extraCrouch;

  const hipY = boardY - 14 + extraCrouch * 12; // LOW hip, even lower when crouching more
  const spineLen = 18;
  const shoulderX = x + Math.sin(crouch) * spineLen;
  const shoulderY = hipY - Math.cos(crouch) * spineLen;
  const headX = shoulderX + Math.sin(crouch) * 3;
  const headY = shoulderY - 7;

  // Push animation — smooth sine cycle
  const pushCycle = Math.sin(t * 3.0);
  const pushPhase = Math.max(0, pushCycle); // 0→1→0 for the push part

  // Head
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(headX, headY, 5, 0, Math.PI * 2); ctx.stroke();

  // Spine
  ctx.lineWidth = 2.2;
  line(ctx, x, hipY, shoulderX, shoulderY);

  // Front leg: always on board nose, wide stance
  ctx.lineWidth = 2;
  const fFootX = x + 10, fFootY = boardY - 1;
  drawLegTo(ctx, x, hipY, fFootX, fFootY, 14, 14);

  // Back leg: on tail normally, sweeps behind during push
  const bFootX = x - 10 - pushPhase * 12;
  const bFootY = boardY - 1 + pushPhase * 6; // sweeps down to ground
  drawLegTo(ctx, x, hipY, bFootX, bFootY, 14, 14);

  // Arms out for balance — explicit targets, not stiff angles
  const sway = Math.sin(t * 2.0) * 3;
  ctx.lineWidth = 1.8;
  // Front arm: forward and slightly up
  drawArmTo(ctx, shoulderX, shoulderY, shoulderX + 14 + sway, shoulderY + 2, 10, 10);
  // Back arm: trailing behind and down
  drawArmTo(ctx, shoulderX, shoulderY, shoulderX - 12 + sway, shoulderY + 6, 10, 10);
}

/* ═══ RAMP SEQUENCE — the signature moment ═══ */
function drawRampSequence(ctx, figX, nominalGroundY, t, p, w, h) {
  const rp = (p - 0.32) / 0.18; // 0→1 within ramp stage

  const rampHeight = nominalGroundY * 0.35;
  const rampLipY = nominalGroundY - rampHeight; // Y at top of ramp
  const peakHeight = rampHeight * 1.0; // extra height above lip

  // ── Single continuous Y calculation based solely on rp ──
  // Phase boundaries: flat approach 0-0.15, ramp ride 0.15-0.30, air 0.30-1.0
  let figGroundY, boardAngle, isAirborne;

  if (rp < 0.15) {
    // Flat approach
    figGroundY = nominalGroundY;
    boardAngle = 0;
    isAirborne = false;
  } else if (rp < 0.30) {
    // Riding up the ramp — quadratic rise from nominalGroundY to rampLipY
    const rideP = (rp - 0.15) / 0.15; // 0→1
    figGroundY = nominalGroundY - (rideP * rideP) * rampHeight;
    boardAngle = -rideP * 0.6;
    isAirborne = false;
  } else {
    // Air phase — launches from rampLipY, arcs up then back to nominalGroundY
    isAirborne = true;
    const airP = (rp - 0.30) / 0.70; // 0→1 over 70% of stage
    // sin(0→π) gives 0→1→0: at airP=0 we're at lip, at airP=0.5 we peak, at airP=1 we're at ground
    const arcUp = Math.sin(airP * Math.PI);
    // Interpolate base from rampLipY (start) to nominalGroundY (end)
    const baseY = rampLipY + (nominalGroundY - rampLipY) * airP;
    // Add the arc height on top
    figGroundY = baseY - peakHeight * arcUp;
    boardAngle = -0.4 + airP * 2.5;
  }

  if (!isAirborne) {
    // ── ON GROUND: skater with increasing crouch ──
    const extraCrouch = rp < 0.15 ? (rp / 0.15) * 0.15 : 0.15 + ((rp - 0.15) / 0.15) * 0.35;
    const boardY = figGroundY - 6;

    drawSkateboard(ctx, figX, boardY, 30, boardAngle, 1);
    drawSkaterPose(ctx, figX, figGroundY, boardY, t, boardAngle, extraCrouch);

  } else {
    // ── AIR PHASE: launch → grab → board fades → bike appears → land ──
    const airP = (rp - 0.30) / 0.70;

    // Board: visible early, fades mid-air
    const boardOpacity = airP < 0.20 ? 1 : Math.max(0, 1 - (airP - 0.20) / 0.15);

    // Bike: starts appearing at 35%, fully visible by 55%
    const bikeOpacity = airP < 0.35 ? 0 : Math.min(1, (airP - 0.35) / 0.20);

    // Tuck amount: tucked during grab, smoothly extends for bike
    const tuckAmount = airP < 0.25 ? 1 : Math.max(0, 1 - (airP - 0.25) / 0.25);

    // Rider-on-bike blend: how much the figure looks like a cyclist (0=air stickman, 1=full cyclist)
    const cyclistBlend = airP < 0.40 ? 0 : Math.min(1, (airP - 0.40) / 0.30);

    const figY = figGroundY;

    // Draw board (fading)
    if (boardOpacity > 0) {
      drawSkateboard(ctx, figX, figY + 14, 30, boardAngle, boardOpacity * 0.35);
    }

    // Draw bike frame — gradual fade in, growing to full size
    if (bikeOpacity > 0) {
      const bikeScale = 0.55 + bikeOpacity * 0.20;
      ctx.globalAlpha = bikeOpacity * 0.35;
      drawBikeFrame(ctx, figX, figY, bikeScale);
      ctx.globalAlpha = 1;
    }

    if (cyclistBlend > 0) {
      // Gradually transition to cyclist pose on bike
      const bikeScale = 0.70 + cyclistBlend * 0.05;
      ctx.globalAlpha = cyclistBlend;

      // Redraw bike at final scale as cyclist blend increases
      if (cyclistBlend > 0.3) {
        ctx.globalAlpha = 0.35;
        drawBikeFrame(ctx, figX, figY, bikeScale);
        ctx.globalAlpha = cyclistBlend;
      }
      drawBikeRider(ctx, figX, figY, t * 8, bikeScale);
      ctx.globalAlpha = 1;
    }

    if (cyclistBlend < 1) {
      // Stickman in air (fading out as cyclist fades in)
      ctx.globalAlpha = 1 - cyclistBlend;
      const hipY = figY - 4 + tuckAmount * 6;
      const spineLen = 16 + (1 - tuckAmount) * 4;
      const shoulderX = figX + tuckAmount * 2;
      const shoulderY = hipY - spineLen;

      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(shoulderX, shoulderY - 7, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2.2;
      line(ctx, figX, hipY, shoulderX, shoulderY);

      // Legs
      const legSpread = 3 + (1 - tuckAmount) * 7;
      const footY = hipY + 8 + (1 - tuckAmount) * 12;
      ctx.lineWidth = 2;
      drawLegTo(ctx, figX, hipY, figX + legSpread, footY, 14, 14);
      drawLegTo(ctx, figX, hipY, figX - legSpread, footY, 14, 14);

      // Arms
      ctx.lineWidth = 1.8;
      if (tuckAmount > 0.4) {
        drawArm(ctx, shoulderX, shoulderY, 1.4, 10, 8, 1);
        drawArm(ctx, shoulderX, shoulderY, -0.6, 10, 8, 1);
      } else {
        drawArm(ctx, shoulderX, shoulderY, 0.5, 10, 8, 1);
        drawArm(ctx, shoulderX, shoulderY, -0.4, 10, 8, 1);
      }
      ctx.globalAlpha = 1;
    }
  }
}

/* ═══ BIKE FRAME (standalone, for transition) ═══ */
function drawBikeFrame(ctx, x, y, scale) {
  const wheelR = 12 * scale;
  const wheelBase = 34 * scale;
  const bwx = x - wheelBase / 2;
  const fwx = x + wheelBase / 2;
  const wy = y - wheelR;

  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1.5;

  // Wheels
  ctx.beginPath(); ctx.arc(bwx, wy, wheelR, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(fwx, wy, wheelR, 0, Math.PI * 2); ctx.stroke();

  // Frame
  const bbX = x - 2 * scale, bbY = y - wheelR;
  const seatX = bbX - 6 * scale, seatY = y - wheelR - 16 * scale;
  const htX = fwx - 4 * scale, htY = y - wheelR - 14 * scale;

  line(ctx, seatX, seatY, bbX, bbY);
  line(ctx, bbX, bbY, htX, htY);
  line(ctx, seatX, seatY, htX, htY);
  line(ctx, htX, htY, fwx, wy);
  line(ctx, seatX, seatY, bwx, wy);
  line(ctx, seatX - 5 * scale, seatY - 1, seatX + 3 * scale, seatY - 1);
  line(ctx, htX - 3 * scale, htY - 4 * scale, htX + 5 * scale, htY - 2 * scale);
}

/* ═══ BIKE RIDER (standalone) ═══ */
function drawBikeRider(ctx, x, y, pedalCycle, scale) {
  const wheelR = 12 * scale;
  const wheelBase = 34 * scale;
  const fwx = x + wheelBase / 2;
  const bbX = x - 2 * scale, bbY = y - wheelR;
  const seatX = bbX - 6 * scale, seatY = y - wheelR - 16 * scale;
  const htX = fwx - 4 * scale, htY = y - wheelR - 14 * scale;

  const pedalR = 8 * scale;
  const p1x = bbX + Math.cos(pedalCycle) * pedalR;
  const p1y = bbY + Math.sin(pedalCycle) * pedalR;
  const p2x = bbX + Math.cos(pedalCycle + Math.PI) * pedalR;
  const p2y = bbY + Math.sin(pedalCycle + Math.PI) * pedalR;

  const rHipX = seatX, rHipY = seatY;
  const rShoulderX = rHipX + 8 * scale, rShoulderY = rHipY - 16 * scale;

  ctx.strokeStyle = 'rgba(255,255,255,0.35)';

  // Head
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(rShoulderX + 2 * scale, rShoulderY - 7 * scale, 5 * scale, 0, Math.PI * 2); ctx.stroke();
  // Spine
  ctx.lineWidth = 2;
  line(ctx, rHipX, rHipY, rShoulderX, rShoulderY);
  // Legs
  ctx.lineWidth = 1.8;
  drawLegTo(ctx, rHipX, rHipY, p1x, p1y, 14 * scale, 14 * scale);
  drawLegTo(ctx, rHipX, rHipY, p2x, p2y, 14 * scale, 14 * scale);
  // Arms
  drawArmTo(ctx, rShoulderX, rShoulderY, htX, htY - 2 * scale, 10 * scale, 10 * scale);
}

/* ═══ CYCLIST (full bike + rider) ═══ */
function drawCyclist(ctx, x, gy, t) {
  const scale = 0.75;
  const pedalCycle = t * 10;

  drawBikeFrame(ctx, x, gy, scale);
  drawBikeRider(ctx, x, gy, pedalCycle, scale);
}

/* ═══ IK helpers ═══ */
function drawLegTo(ctx, hipX, hipY, footX, footY, thighLen, shinLen) {
  const ik = solveIK(hipX, hipY, footX, footY, thighLen, shinLen, 1);
  line(ctx, hipX, hipY, ik.midX, ik.midY);
  line(ctx, ik.midX, ik.midY, footX, footY);
}

function drawArmTo(ctx, sx, sy, hx, hy, uLen, fLen) {
  const ik = solveIK(sx, sy, hx, hy, uLen, fLen, 1);
  line(ctx, sx, sy, ik.midX, ik.midY);
  line(ctx, ik.midX, ik.midY, hx, hy);
}

function solveIK(x1, y1, x2, y2, len1, len2, bendDir) {
  const dx = x2 - x1, dy = y2 - y1;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const maxDist = len1 + len2 - 0.1;
  let tx = x2, ty = y2;
  if (dist > maxDist) {
    const sc = maxDist / dist;
    tx = x1 + dx * sc;
    ty = y1 + dy * sc;
  }
  const d = Math.min(dist, maxDist);
  const a = Math.atan2(ty - y1, tx - x1);
  let c = (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d);
  c = Math.max(-1, Math.min(1, c));
  const angle = Math.acos(c);
  return {
    midX: x1 + Math.cos(a + angle * bendDir) * len1,
    midY: y1 + Math.sin(a + angle * bendDir) * len1,
  };
}

/* ═══ ROCKET ═══ */
function drawRocket(ctx, x, gy, t, p) {
  const stage = STAGES.find(s => s.name === 'rocket');
  const rocketProgress = (p - stage.start) / (stage.end - stage.start);

  let shakeX = 0, liftY = 0;
  const shakeIntensity = rocketProgress < 0.15 ? 4 : 2;
  shakeX = (Math.random() - 0.5) * shakeIntensity;

  if (rocketProgress > 0.15) {
    const liftP = (rocketProgress - 0.15) / 0.85;
    liftY = liftP * liftP * liftP * 500;
  }

  const rocketX = x + shakeX;
  const rocketY = gy - liftY;
  drawRocketAt(ctx, rocketX, rocketY, 1);
}

function drawRocketAt(ctx, rocketX, rocketY, flameIntensity) {
  const rw = 10, rh = 55;
  const noseY = rocketY - rh;
  const botY = rocketY + 5;

  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';

  ctx.beginPath();
  ctx.moveTo(rocketX, noseY);
  ctx.lineTo(rocketX - rw, noseY + 18);
  ctx.lineTo(rocketX - rw, botY - 8);
  ctx.lineTo(rocketX - rw - 6, botY);
  ctx.lineTo(rocketX - rw + 3, botY - 5);
  ctx.lineTo(rocketX, botY + 2);
  ctx.lineTo(rocketX + rw - 3, botY - 5);
  ctx.lineTo(rocketX + rw + 6, botY);
  ctx.lineTo(rocketX + rw, botY - 8);
  ctx.lineTo(rocketX + rw, noseY + 18);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath(); ctx.arc(rocketX, noseY + 26, 4, 0, Math.PI * 2); ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  const figCY = noseY + 35;
  ctx.beginPath(); ctx.arc(rocketX, figCY - 8, 3.5, 0, Math.PI * 2); ctx.stroke();
  line(ctx, rocketX, figCY - 4, rocketX, figCY + 6);
  line(ctx, rocketX, figCY - 2, rocketX - 4, figCY + 3);
  line(ctx, rocketX, figCY - 2, rocketX + 4, figCY + 3);

  if (flameIntensity > 0) {
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${(0.1 + Math.random() * 0.12) * flameIntensity})`;
      const fx = rocketX + (i - 3) * 3.5 + (Math.random() - 0.5) * 3;
      line(ctx, fx, botY + 2, fx + (i - 3) * 2.5, botY + 8 + Math.random() * 28 * flameIntensity);
    }
  }
}

/* ═══ Particles ═══ */
function drawParticles(ctx, x, gy, t, stage) {
  if (stage.name === 'walk') {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 3; i++) {
      const osc = Math.sin(t * (5 + i) + i * 1.7);
      if (osc > 0) {
        ctx.globalAlpha = osc * 0.06;
        ctx.beginPath(); ctx.arc(x - 10 - i * 5, gy + Math.sin(t * 3 + i) * 2, 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  if (stage.name === 'skate') {
    // Small sparks behind wheels
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 2; i++) {
      const osc = Math.sin(t * 10 + i * 3);
      if (osc > 0) {
        ctx.globalAlpha = osc * 0.08;
        line(ctx, x - 14 - i * 4, gy - 2, x - 18 - i * 4 - Math.random() * 4, gy - 1 + Math.random() * 3);
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ─── Utility ─── */
function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function getStage(p) {
  return STAGES.find(s => p >= s.start && p < s.end) || STAGES[STAGES.length - 1];
}

/* ═══ Reveal (pixel dissolve) — unchanged ═══ */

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
    progress: 1, duration, ease,
    onUpdate() {
      const target = Math.floor(obj.progress * total);
      while (cleared < target) {
        ctx.clearRect(cells[cleared][0], cells[cleared][1], pixelSize, pixelSize);
        cleared++;
      }
    },
    onComplete,
  });
}

function animateRocketExit(ctx, canvas, state, w, h) {
  const { screenX, screenY, vx, vy } = state;
  const startTime = performance.now();
  const accelY = 80; // gentle additional upward acceleration

  function tick() {
    const t = (performance.now() - startTime) / 1000;
    const rx = screenX + vx * t;
    const ry = screenY - (vy * t + 0.5 * accelY * t * t);

    if (ry < -100) { canvas.remove(); return; }

    ctx.clearRect(0, 0, w, h);
    const shakeX = (Math.random() - 0.5) * 2;
    drawRocketAt(ctx, rx + shakeX, ry, 1);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function revealContent(preloader, rocketState, isMobile = false) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pixelSize = Math.max(18, Math.ceil(w / 50));

  const portraitDelay = isMobile ? 0.50 : 0.96;
  const portraitDuration = isMobile ? 0.55 : 1.0;
  const loadedDelay = isMobile ? 0.28 : 0.66;
  const mainDissolveDuration = isMobile ? 0.65 : 1.16;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = w;
  canvas.height = h;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  canvas.style.cssText = 'position:fixed;inset:0;z-index:101;pointer-events:none;';
  document.body.appendChild(canvas);

  preloader.style.display = 'none';

  if (rocketState) {
    const rocketCanvas = document.createElement('canvas');
    const rocketCtx = rocketCanvas.getContext('2d');
    rocketCanvas.width = w;
    rocketCanvas.height = h;
    rocketCanvas.style.cssText = 'position:fixed;inset:0;z-index:102;pointer-events:none;';
    document.body.appendChild(rocketCanvas);
    animateRocketExit(rocketCtx, rocketCanvas, rocketState, w, h);
  }

  const cells = buildShuffledGrid(w, h, pixelSize);

  const portrait = document.querySelector('.hero-portrait');
  if (portrait && portrait.offsetParent !== null) {
    gsap.set(portrait, { opacity: 1 });
    const inner = portrait.querySelector('[class*="aspect"]') || portrait.firstElementChild;
    inner.style.position = 'relative';
    const rect = inner.getBoundingClientRect();
    const portraitCanvas = document.createElement('canvas');
    const pCtx = portraitCanvas.getContext('2d');
    portraitCanvas.width = rect.width;
    portraitCanvas.height = rect.height;
    pCtx.fillStyle = '#f0efeb';
    pCtx.fillRect(0, 0, rect.width, rect.height);
    portraitCanvas.style.cssText = 'position:absolute;inset:0;z-index:10;pointer-events:none;';
    inner.appendChild(portraitCanvas);
    const pCells = buildShuffledGrid(rect.width, rect.height, pixelSize);
    gsap.delayedCall(portraitDelay, () => {
      pixelDissolve(pCtx, pCells, pixelSize, portraitDuration, 'power2.inOut', () => portraitCanvas.remove());
    });
  }

  gsap.delayedCall(loadedDelay, () => { document.documentElement.classList.add('loaded'); });
  pixelDissolve(ctx, cells, pixelSize, mainDissolveDuration, 'power2.inOut', () => canvas.remove());
}
