/**
 * Generate animated OG image (stickman walking in place on warm beige)
 * Ported from src/scripts/preloader.js with polish: motion trail, shadow, dust particles
 *
 * Usage: node scripts/generate-og-gif.cjs
 * Output: public/og-image.gif
 */

const { createCanvas } = require('canvas');
const GIFEncoder = require('gif-encoder-2');
const fs = require('fs');
const path = require('path');

// ── Config ──
const WIDTH = 1200;
const HEIGHT = 630;
const BG_COLOR = '#f0efeb';
const STROKE_COLOR = '#171717';
const FRAME_COUNT = 28;
const FRAME_DELAY = 85; // ~12fps, keeps file size down
const FIG_SCALE = 5.5;
const CYCLE_DUR = 0.7;
const TIME_OFFSET = CYCLE_DUR * 0.25; // start at peak stride

const GROUND_Y = HEIGHT * 0.66;

// Walk path: enter from left, exit right (with padding off-screen for the figure)
const WALK_START_X = -80;  // starts off-screen left
const WALK_END_X = WIDTH + 80; // exits off-screen right

// Trail config
const TRAIL_COUNT = 1;
const TRAIL_OPACITIES = [0.05];
const TRAIL_SPACING = 3; // frames between each ghost

// ── Particle system ──
const particles = [];

function spawnDust(x, y) {
  for (let i = 0; i < 3; i++) {
    particles.push({
      x,
      y: y - 1,
      vx: (Math.random() - 0.7) * 2.5, // slight backward drift
      vy: -(Math.random() * 2.5 + 1),   // upward
      life: 1.0,
      decay: 0.06 + Math.random() * 0.04,
      r: 1.5 + Math.random() * 1.5,
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.15; // gravity
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles(ctx) {
  for (const p of particles) {
    ctx.globalAlpha = p.life * 0.3;
    ctx.fillStyle = '#a8a7a3';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ── Helpers ──

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Returns foot positions for dust spawning
function drawWalker(ctx, x, gy, t, cycleDur, figScale) {
  const s = figScale;
  const cycle = (t / cycleDur) * Math.PI * 2;
  const thighLen = 15 * s, shinLen = 14 * s;
  const armLen = 11 * s, forearmLen = 9 * s, spineLen = 20 * s, headR = 5 * s;

  const bounce = -Math.abs(Math.cos(cycle)) * 3.0 * s;
  const standHeight = (thighLen + shinLen) * 0.92;
  const hipX = x;
  const hipY = gy - standHeight + bounce;

  const lean = 0.15;
  const shoulderX = hipX + Math.sin(lean) * spineLen;
  const shoulderY = hipY - Math.cos(lean) * spineLen;
  const headX = shoulderX + Math.sin(lean) * (headR + 2);
  const headY = shoulderY - headR - 2 * s;

  const shoulderRot = Math.sin(cycle) * 0.04;

  // Head
  ctx.lineWidth = 2.5 * s;
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.stroke();

  // Spine
  ctx.lineWidth = 2.8 * s;
  line(ctx, hipX, hipY, shoulderX, shoulderY);

  // ── Legs ──
  const stride = 11 * s;
  const liftH = 7 * s;
  const fwdBias = 6 * s;
  const feet = [];

  for (let leg = 0; leg < 2; leg++) {
    const phase = cycle + leg * Math.PI;
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.sin(phase));

    const footX = hipX + fwdBias + swing * stride;
    const footY = gy - lift * liftH;
    feet.push({ x: footX, y: footY, phase });

    const dx = footX - hipX;
    const dy = footY - hipY;
    const dist = Math.min(Math.sqrt(dx * dx + dy * dy), thighLen + shinLen - 0.5);
    const angle = Math.atan2(dx, dy);

    const cosKnee = (thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen);
    const cosHip2 = (thighLen * thighLen + dist * dist - shinLen * shinLen) / (2 * thighLen * dist);
    const hipAngle = Math.acos(Math.max(-1, Math.min(1, cosHip2)));

    const thighAngle = angle - hipAngle;
    const kneeX = hipX + Math.sin(thighAngle) * thighLen;
    const kneeY = hipY + Math.cos(thighAngle) * thighLen;

    ctx.lineWidth = 2.4 * s;
    line(ctx, hipX, hipY, kneeX, kneeY);
    ctx.lineWidth = 2.0 * s;
    line(ctx, kneeX, kneeY, footX, footY);
  }

  // ── Arms ──
  for (let arm = 0; arm < 2; arm++) {
    const phase = cycle + arm * Math.PI + Math.PI;
    const armSwing = Math.sin(phase) * 0.45;
    const elbowBend = 0.3 + Math.max(0, -Math.sin(phase)) * 0.6;

    const sX = shoulderX + (arm === 0 ? -1 : 1) * shoulderRot * 3;
    const sY = shoulderY;

    const elbowX = sX + Math.sin(armSwing) * armLen;
    const elbowY = sY + Math.cos(armSwing) * armLen;
    const foreAngle = armSwing + elbowBend;
    const handX = elbowX + Math.sin(foreAngle) * forearmLen;
    const handY = elbowY + Math.cos(foreAngle) * forearmLen;

    ctx.lineWidth = 2.0 * s;
    line(ctx, sX, sY, elbowX, elbowY);
    ctx.lineWidth = 1.6 * s;
    line(ctx, elbowX, elbowY, handX, handY);
  }

  return feet;
}

// ── Shadow ──
function drawShadow(ctx, x, gy, t, cycleDur, figScale) {
  const s = figScale;
  const cycle = (t / cycleDur) * Math.PI * 2;
  // Shadow squashes/stretches with the bounce
  const breathe = 1 + Math.abs(Math.cos(cycle)) * 0.15;
  const shadowW = 20 * s * breathe;
  const shadowH = 3 * s;

  ctx.fillStyle = 'rgba(0,0,0,0.07)';
  ctx.beginPath();
  ctx.ellipse(x + 6 * s, gy + 2, shadowW, shadowH, 0, 0, Math.PI * 2);
  ctx.fill();
}

// ── Generate GIF ──

const canvas = createCanvas(WIDTH, HEIGHT);
const ctx = canvas.getContext('2d');

const encoder = new GIFEncoder(WIDTH, HEIGHT, 'neuquant', true);
encoder.setDelay(FRAME_DELAY);
encoder.setRepeat(0);
encoder.setQuality(20);
encoder.start();

const totalDuration = FRAME_COUNT * (FRAME_DELAY / 1000);

// Track previous foot contact state for dust spawning
let prevFootDown = [false, false];

for (let i = 0; i < FRAME_COUNT; i++) {
  // Clear
  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const t = TIME_OFFSET + (i / FRAME_COUNT) * totalDuration;

  // Walk position: enter from left, exit right
  const progress = i / FRAME_COUNT;
  const x = WALK_START_X + progress * (WALK_END_X - WALK_START_X);

  // ── Ground line (burnt orange accent) ──
  ctx.strokeStyle = 'rgba(184, 92, 56, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  line(ctx, WIDTH * 0.3, GROUND_Y, WIDTH * 0.7, GROUND_Y);

  // ── Shadow ──
  drawShadow(ctx, x, GROUND_Y, t, CYCLE_DUR, FIG_SCALE);

  // ── Motion trail (ghost figures at previous cycle phases) ──
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const stepPerFrame = (WALK_END_X - WALK_START_X) / FRAME_COUNT;
  for (let g = TRAIL_COUNT - 1; g >= 0; g--) {
    const ghostT = t - (g + 1) * TRAIL_SPACING * (FRAME_DELAY / 1000);
    const ghostX = x - (g + 1) * TRAIL_SPACING * stepPerFrame; // trail behind
    ctx.strokeStyle = `rgba(23, 23, 23, ${TRAIL_OPACITIES[g]})`;
    drawWalker(ctx, ghostX, GROUND_Y, ghostT, CYCLE_DUR, FIG_SCALE);
  }

  // ── Main figure ──
  ctx.strokeStyle = STROKE_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const feet = drawWalker(ctx, x, GROUND_Y, t, CYCLE_DUR, FIG_SCALE);

  // ── Spawn dust on foot contact ──
  for (let leg = 0; leg < 2; leg++) {
    const foot = feet[leg];
    const sinPhase = Math.sin(foot.phase);
    const isDown = sinPhase <= 0;
    if (isDown && !prevFootDown[leg]) {
      spawnDust(foot.x, GROUND_Y);
    }
    prevFootDown[leg] = isDown;
  }

  // ── Update & draw particles ──
  updateParticles();
  drawParticles(ctx);

  encoder.addFrame(ctx);
}

encoder.finish();

const outputPath = path.join(__dirname, '..', 'public', 'og-image.gif');
const buffer = encoder.out.getData();
fs.writeFileSync(outputPath, buffer);

console.log(`Generated: ${outputPath}`);
console.log(`Size: ${(buffer.length / 1024).toFixed(1)} KB`);
console.log(`Frames: ${FRAME_COUNT}, Delay: ${FRAME_DELAY}ms, Duration: ${totalDuration.toFixed(1)}s`);
