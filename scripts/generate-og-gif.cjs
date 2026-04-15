/**
 * Generate animated OG image (stickman walking across warm beige background)
 * Ports the walking figure from src/scripts/preloader.js
 *
 * Usage: node scripts/generate-og-gif.js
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
const FRAME_COUNT = 48;
const FRAME_DELAY = 50; // ms between frames (50ms = 20fps)
const FIG_SCALE = 4.5;
const CYCLE_DUR = 0.7; // seconds per walk cycle (matches preloader)

// Stickman walks from left to right within the safe zone
const WALK_START_X = 200;
const WALK_END_X = 1000;
const GROUND_Y = HEIGHT * 0.64; // slightly below center

// ── Helpers (ported from preloader.js) ──

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawWalker(ctx, x, gy, t, cycleDur, figScale) {
  const s = figScale;
  const cycle = (t / cycleDur) * Math.PI * 2;
  const thighLen = 15 * s, shinLen = 14 * s;
  const armLen = 11 * s, forearmLen = 9 * s, spineLen = 20 * s, headR = 5 * s;

  // Double-bounce: hips dip twice per full stride
  const bounce = -Math.abs(Math.cos(cycle)) * 3.0 * s;
  const standHeight = (thighLen + shinLen) * 0.92;
  const hipX = x;
  const hipY = gy - standHeight + bounce;

  // Forward lean
  const lean = 0.15;
  const shoulderX = hipX + Math.sin(lean) * spineLen;
  const shoulderY = hipY - Math.cos(lean) * spineLen;
  const headX = shoulderX + Math.sin(lean) * (headR + 2);
  const headY = shoulderY - headR - 2 * s;

  // Subtle shoulder counter-rotation
  const shoulderRot = Math.sin(cycle) * 0.04;

  // Head
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.stroke();

  // Spine
  ctx.lineWidth = 2.2 * s;
  line(ctx, hipX, hipY, shoulderX, shoulderY);

  // ── Legs with IK-style foot planting ──
  const stride = 11 * s;
  const liftH = 7 * s;
  const fwdBias = 6 * s;

  for (let leg = 0; leg < 2; leg++) {
    const phase = cycle + leg * Math.PI;
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.sin(phase));

    const footX = hipX + fwdBias + swing * stride;
    const footY = gy - lift * liftH;

    // IK solve
    const dx = footX - hipX;
    const dy = footY - hipY;
    const dist = Math.min(Math.sqrt(dx * dx + dy * dy), thighLen + shinLen - 0.5);
    const angle = Math.atan2(dx, dy);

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

    ctx.lineWidth = 1.8 * s;
    line(ctx, sX, sY, elbowX, elbowY);
    ctx.lineWidth = 1.6 * s;
    line(ctx, elbowX, elbowY, handX, handY);
  }
}

// ── Generate GIF ──

const canvas = createCanvas(WIDTH, HEIGHT);
const ctx = canvas.getContext('2d');

const encoder = new GIFEncoder(WIDTH, HEIGHT, 'neuquant', true);
encoder.setDelay(FRAME_DELAY);
encoder.setRepeat(0); // loop forever
encoder.setQuality(10);
encoder.start();

const totalDuration = FRAME_COUNT * (FRAME_DELAY / 1000); // total seconds

for (let i = 0; i < FRAME_COUNT; i++) {
  // Clear background
  ctx.fillStyle = BG_COLOR;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Time for this frame
  const t = (i / FRAME_COUNT) * totalDuration;

  // X position: walk across the frame
  const progress = i / FRAME_COUNT;
  const x = WALK_START_X + progress * (WALK_END_X - WALK_START_X);

  // Draw stickman
  ctx.strokeStyle = STROKE_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawWalker(ctx, x, GROUND_Y, t, CYCLE_DUR, FIG_SCALE);

  encoder.addFrame(ctx);
}

encoder.finish();

const outputPath = path.join(__dirname, '..', 'public', 'og-image.gif');
const buffer = encoder.out.getData();
fs.writeFileSync(outputPath, buffer);

console.log(`Generated: ${outputPath}`);
console.log(`Size: ${(buffer.length / 1024).toFixed(1)} KB`);
console.log(`Frames: ${FRAME_COUNT}, Delay: ${FRAME_DELAY}ms, Duration: ${totalDuration.toFixed(1)}s`);
