/**
 * Generate static OG image (polished stickman at peak stride)
 * For WhatsApp, LinkedIn, iMessage, Facebook, Slack, Telegram
 *
 * Full color, anti-aliasing, gradients, grain, vignette.
 *
 * Usage: node scripts/generate-og-png.cjs
 * Output: public/og-image.png
 */

const { createCanvas, registerFont } = require('canvas');
const fs = require('fs');
const path = require('path');

// ── Config ──
const WIDTH = 1200;
const HEIGHT = 630;
const BG_COLOR = '#f0efeb';
const STROKE_COLOR = '#171717';
const FIG_SCALE = 5.5;
const CYCLE_DUR = 0.7;
const T = CYCLE_DUR * 0.25; // peak stride pose

// Asymmetric: figure at left-third, walking rightward
const FIG_X = WIDTH * 0.43;
const GROUND_Y = HEIGHT * 0.66;

// ── Helpers ──

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Tapered swoosh: thick at start, thin at end, with slight curve
function drawSwoosh(ctx, x1, y1, x2, y2, maxWidth, alpha) {
  const steps = 20;
  ctx.strokeStyle = `rgba(23, 23, 23, ${alpha})`;
  for (let i = 0; i < steps; i++) {
    const t1 = i / steps;
    const t2 = (i + 1) / steps;
    // Ease-out taper
    const w = maxWidth * (1 - t1 * t1);
    ctx.lineWidth = Math.max(0.3, w);
    // Slight arc: offset y by sine curve
    const arcAmount = 3;
    const py1 = y1 + (y2 - y1) * t1 + Math.sin(t1 * Math.PI) * arcAmount;
    const py2 = y1 + (y2 - y1) * t2 + Math.sin(t2 * Math.PI) * arcAmount;
    const px1 = x1 + (x2 - x1) * t1;
    const px2 = x1 + (x2 - x1) * t2;
    line(ctx, px1, py1, px2, py2);
  }
}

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

  for (let leg = 0; leg < 2; leg++) {
    const phase = cycle + leg * Math.PI;
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.sin(phase));

    const footX = hipX + fwdBias + swing * stride;
    const footY = gy - lift * liftH;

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
}

// ── Draw ──

const canvas = createCanvas(WIDTH, HEIGHT);
const ctx = canvas.getContext('2d');

// Background
ctx.fillStyle = BG_COLOR;
ctx.fillRect(0, 0, WIDTH, HEIGHT);

// ── Ground line (burnt orange accent) ──
ctx.strokeStyle = 'rgba(184, 92, 56, 0.25)';
ctx.lineWidth = 1.5;
ctx.lineCap = 'round';
line(ctx, WIDTH * 0.25, GROUND_Y, WIDTH * 0.72, GROUND_Y);

// ── Shadow with radial gradient ──
const s = FIG_SCALE;
const cycle = (T / CYCLE_DUR) * Math.PI * 2;
const breathe = 1 + Math.abs(Math.cos(cycle)) * 0.15;
const shadowW = 22 * s * breathe;
const shadowH = 4 * s;
const shadowX = FIG_X + 6 * s;
const shadowY = GROUND_Y + 2;

ctx.save();
ctx.translate(shadowX, shadowY);
ctx.scale(shadowW / shadowH, 1);
const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, shadowH);
grad.addColorStop(0, 'rgba(0,0,0,0.10)');
grad.addColorStop(0.6, 'rgba(0,0,0,0.05)');
grad.addColorStop(1, 'rgba(0,0,0,0)');
ctx.fillStyle = grad;
ctx.beginPath();
ctx.arc(0, 0, shadowH, 0, Math.PI * 2);
ctx.fill();
ctx.restore();

// ── Tapered swooshes (curved motion lines behind figure) ──
ctx.lineCap = 'round';
const swooshBaseX = FIG_X - 50;
drawSwoosh(ctx, swooshBaseX - 55, GROUND_Y - 145, swooshBaseX, GROUND_Y - 140, 3.0, 0.10);
drawSwoosh(ctx, swooshBaseX - 70, GROUND_Y - 100, swooshBaseX, GROUND_Y - 97,  3.5, 0.08);
drawSwoosh(ctx, swooshBaseX - 45, GROUND_Y - 55,  swooshBaseX, GROUND_Y - 53,  2.5, 0.06);

// ── Ghost trail (2 afterimages) ──
ctx.lineCap = 'round';
ctx.lineJoin = 'round';

const trailTimes = [T - 0.18, T - 0.10];
const trailAlphas = [0.03, 0.06];

for (let g = 0; g < trailTimes.length; g++) {
  ctx.strokeStyle = `rgba(23, 23, 23, ${trailAlphas[g]})`;
  drawWalker(ctx, FIG_X, GROUND_Y, trailTimes[g], CYCLE_DUR, FIG_SCALE);
}

// ── Main figure ──
ctx.strokeStyle = STROKE_COLOR;
ctx.lineCap = 'round';
ctx.lineJoin = 'round';
drawWalker(ctx, FIG_X, GROUND_Y, T, CYCLE_DUR, FIG_SCALE);

// ── URL watermark (bottom-right, subtle) ──
ctx.fillStyle = 'rgba(23, 23, 23, 0.18)';
ctx.font = '300 13px "Helvetica Neue", Helvetica, Arial, sans-serif';
ctx.textAlign = 'right';
ctx.fillText('leandroduarte.dev', WIDTH - 40, HEIGHT - 28);

// ── Vignette (subtle edge darkening) ──
const vigGrad = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, WIDTH * 0.25, WIDTH / 2, HEIGHT / 2, WIDTH * 0.75);
vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
vigGrad.addColorStop(1, 'rgba(0,0,0,0.06)');
ctx.fillStyle = vigGrad;
ctx.fillRect(0, 0, WIDTH, HEIGHT);

// ── Film grain overlay ──
const imageData = ctx.getImageData(0, 0, WIDTH, HEIGHT);
const data = imageData.data;
for (let i = 0; i < data.length; i += 4) {
  const noise = (Math.random() - 0.5) * 10;
  data[i]     = Math.max(0, Math.min(255, data[i] + noise));
  data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
  data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
}
ctx.putImageData(imageData, 0, 0);

// ── Export PNG ──
const outputPath = path.join(__dirname, '..', 'public', 'og-image.png');
const buffer = canvas.toBuffer('image/png');
fs.writeFileSync(outputPath, buffer);

console.log(`Generated: ${outputPath}`);
console.log(`Size: ${(buffer.length / 1024).toFixed(1)} KB`);
