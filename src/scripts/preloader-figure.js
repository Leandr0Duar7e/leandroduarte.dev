/**
 * Loading-screen figure: one line-art character (the timeline's adult walker) travelling left to right.
 *
 *   desktop: run with the board under his arm -> drop it, hop on -> push x2 -> ollie off a kicker ->
 *            the board's lines re-form into a bike in mid-air -> land, pedal -> pop a wheelie whose lines
 *            re-form into a rocket -> ignition, squat, lift off (he rides it).
 *   mobile:  run, hop on the board (MOBILE_RUN_IN; off = push off from a standstill) -> ollie on flat -> the board
 *            re-forms into a rocket under his feet at the top of the ollie -> ignition, lift off.
 *
 * How it works
 *   - Everything is a pure function of the linear progress p (0..1) plus wall-clock seconds for two idle details
 *     (pre-roll anticipation, exhaust flicker). Any earlier instant can be redrawn, which is how the
 *     chronophotograph ghosts at the top of the ollie are made (the scene at p - k*dp).
 *   - Cycles are tied to distance: the run's planted foot and the skate push foot are pinned to the ground,
 *     wheels turn by distance / radius, cranks by distance / (radius * gear).
 *   - The rider is rebuilt every frame from a "spec" (hip, lean, head tilt, 2 foot + 2 hand targets) solved with
 *     2-bone IK (knees forward, elbows back), so limb lengths never change. Specs blend; the solve keeps lengths.
 *   - Vehicles are lists of strokes resampled to N points (every original vertex kept, so corners stay sharp).
 *     Open strokes are there-and-back loops, so any stroke can morph into any other: a morph pairs strokes,
 *     aligns their points (best rotation/direction), staggers the points as a wave from the front (overlapping
 *     action), overshoots slightly (follow-through) and moves each point on a small arc.
 *   - Smoke, dust and the ignition puff are emitted at fixed p and aged by p, so they are deterministic too.
 *   - No per-frame allocation in the draw path; ~0.1 ms per frame.
 */

const TAU = Math.PI * 2;
const N = 32;
// Mobile opens like desktop: two quick running steps and a hop onto his board (about 0.4 s). Set to false to
// start him already on the board, pushing off.
export const MOBILE_RUN_IN = true; // points per vehicle stroke

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));
const lin = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const frac = (x) => x - Math.floor(x);
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const backOut = (t, k) => { const u = t - 1; return 1 + (k + 1) * u * u * u + k * u * u; };
const bump = (a, b, v) => Math.sin(Math.PI * lin(a, b, v)); // 0 -> 1 -> 0
// same, but leaving 1 with zero velocity (a landing that has already been decelerated)
const spring0 = (t, f, d) => (t <= 0 ? 1 : Math.exp(-t / d) * (Math.cos(TAU * f * t) + Math.sin(TAU * f * t) / (d * TAU * f)));
const spring = (t, f, d) => (t <= 0 ? 1 : Math.exp(-t / d) * Math.cos(TAU * f * t)); // 1 -> damped wobble -> 0
const softmin = (a, b, k) => { const m = Math.min(a, b); return m - k * Math.log(Math.exp((m - a) / k) + Math.exp((m - b) / k)); };
const softplus = (x, k) => (x > 30 * k ? x : k * Math.log1p(Math.exp(x / k)));

// Pitch of the rocket: holds `lo` until the velocity direction climbs past it, then follows the velocity.
// Exactly `lo` when the velocity is horizontal, so it joins the wheelie pitch without a step.
export function rocketPitch(vx, vyUp, lo) {
  const k = 0.08;
  return lo + softplus(Math.atan2(vyUp, vx) - lo, k) - softplus(-lo, k);
}

/* ── Strokes ──────────────────────────────────────────────────────────── */

// Resample a polyline (flat [x0,y0,x1,y1..]) to a loop of N points. Open polylines go there and back.
// Every vertex is kept; the remaining points are shared out by length. u[i] = position along the open
// stroke (0..1, there-and-back folds back to 0) for draw-on effects.
function makeLoop(pts, closed) {
  const ring = pts.slice();
  const V = pts.length / 2;
  if (!closed) for (let i = V - 2; i >= 1; i--) ring.push(pts[2 * i], pts[2 * i + 1]);
  const M = ring.length / 2;
  const len = []; let tot = 0;
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    len.push(Math.hypot(ring[2 * j] - ring[2 * i], ring[2 * j + 1] - ring[2 * i + 1])); tot += len[i];
  }
  const extra = N - M, k = new Array(M).fill(0), rem = []; let used = 0;
  for (let i = 0; i < M; i++) { const e = tot > 0 ? (extra * len[i]) / tot : 0; k[i] = Math.floor(e); used += k[i]; rem.push([e - k[i], i]); }
  rem.sort((a, b) => b[0] - a[0]);
  for (let r = 0; r < extra - used; r++) k[rem[r][1]]++;
  const p = new Float64Array(2 * N), u = new Float64Array(N);
  let o = 0, acc = 0;
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M, n = k[i] + 1;
    for (let s = 0; s < n; s++) {
      const t = s / n;
      p[2 * o] = lerp(ring[2 * i], ring[2 * j], t); p[2 * o + 1] = lerp(ring[2 * i + 1], ring[2 * j + 1], t);
      const a = acc + len[i] * t;
      u[o] = closed ? a / tot : (a <= tot / 2 ? (2 * a) / tot : 2 - (2 * a) / tot);
      o++;
    }
    acc += len[i];
  }
  return { p, u };
}
function circle(cx, cy, r) {
  const a = [];
  for (let i = 0; i < N; i++) { const t = (i / N) * TAU + Math.PI / 2; a.push(cx + Math.cos(t) * r, cy + Math.sin(t) * r); }
  return makeLoop(a, true);
}

// Reorder b's points to best match a's (rotation offset + direction).
function align(a, b) {
  let best = Infinity, bo = 0, br = 0;
  for (let rev = 0; rev < 2; rev++) {
    for (let off = 0; off < N; off++) {
      let c = 0;
      for (let j = 0; j < N; j++) {
        const k = rev ? (off - j + N) % N : (off + j) % N;
        const dx = a.p[2 * j] - b.p[2 * k], dy = a.p[2 * j + 1] - b.p[2 * k + 1];
        c += dx * dx + dy * dy;
      }
      if (c < best) { best = c; bo = off; br = rev; }
    }
  }
  const p = new Float64Array(2 * N), u = new Float64Array(N);
  for (let j = 0; j < N; j++) {
    const k = br ? (bo - j + N) % N : (bo + j) % N;
    p[2 * j] = b.p[2 * k]; p[2 * j + 1] = b.p[2 * k + 1]; u[j] = b.u[k];
  }
  return { p, u };
}
function pointLoop(x, y) {
  const p = new Float64Array(2 * N), u = new Float64Array(N);
  for (let j = 0; j < N; j++) { p[2 * j] = x; p[2 * j + 1] = y; }
  return { p, u };
}

const SPREAD = 0.42; // share of a morph taken by the stagger wave
// A morph set pairs strokes of vehicle A with strokes of vehicle B. entry: [a | null, b | null, wheelIndex]
// a null: b grows out of its first point (draw-on). b null: a shrinks into the given point.
function makeMorph(entries, xMin, xMax) {
  return entries.map(([a, b, wheel, pt]) => {
    let A, Bl, delay = new Float64Array(N);
    if (!a) {
      // grows out of its first point: draw-on along the stroke, starting when the wave reaches it
      A = pointLoop(b.p[0], b.p[1]); Bl = b;
      const w0 = clamp((xMax - b.p[0]) / (xMax - xMin), 0, 1);
      for (let j = 0; j < N; j++) delay[j] = SPREAD * (0.5 * w0 + 0.5 * b.u[j]);
    } else if (!b) {
      A = a; Bl = pointLoop(pt[0], pt[1]);
      for (let j = 0; j < N; j++) delay[j] = SPREAD * clamp((xMax - a.p[2 * j]) / (xMax - xMin), 0, 1);
    } else {
      A = a; Bl = align(a, b);
      for (let j = 0; j < N; j++) delay[j] = SPREAD * clamp((xMax - Bl.p[2 * j]) / (xMax - xMin), 0, 1);
    }
    return { a: A.p, b: Bl.p, delay, wheel: wheel ?? -1 };
  });
}

/* ── Transform: vehicle-local (x forward, y down, origin = contact point) -> canvas ── */
// T = [ox, oy, cos, sin, sx, sy, scx, scy]: optional squash/stretch about local (scx, scy), then pitch
// (positive = nose up), then translate.
let TX = 0, TY = 0;
function tf(T, lx, ly) {
  const x = (lx - T[6]) * T[4] + T[6], y = (ly - T[7]) * T[5] + T[7];
  TX = T[0] + x * T[2] + y * T[3];
  TY = T[1] - x * T[3] + y * T[2];
}
function setT(T, ox, oy, th) { T[0] = ox; T[1] = oy; T[2] = Math.cos(th); T[3] = Math.sin(th); T[4] = 1; T[5] = 1; T[6] = 0; T[7] = 0; }
function placeT(T, lx, ly, wx, wy) { tf(T, lx, ly); T[0] += wx - TX; T[1] += wy - TY; }
const thetaOf = (T) => Math.atan2(T[3], T[2]);

/* ── Rider ────────────────────────────────────────────────────────────── */
// Pose: 0 hip, 2 neck, 4 shoulder, 6 head, 8 knee N, 10 foot N, 12 knee F, 14 foot F, 16 elbow N, 18 hand N,
// 20 elbow F, 22 hand F, 24 head r, 25 arm root N, 27 arm root F (same layout as timeline-figure.js)
const POSE = 29;
// Spec: 0 hx, 1 hy, 2 lean, 3 tilt, 4..7 feet N/F, 8..11 hands N/F (canvas px)
const SPEC = 13; // + 12: shoulder-yoke scale (wider = shoulders opened toward the viewer, a slight twist)
const lerpSpec = (o, a, b, t) => { for (let i = 0; i < SPEC; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o; };
const copySpec = (o, a) => { for (let i = 0; i < SPEC; i++) o[i] = a[i]; return o; };

function ik(o, i, hx, hy, fx, fy, L1, L2, bend) {
  let dx = fx - hx, dy = fy - hy;
  let d = Math.hypot(dx, dy);
  const max = (L1 + L2) * 0.9995, min = Math.abs(L1 - L2) + 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { dy = min; dx = 0; d = min; }
  const a = Math.atan2(dx, dy);
  const A = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const th = a + bend * A;
  o[i] = hx + Math.sin(th) * L1; o[i + 1] = hy + Math.cos(th) * L1;
  o[i + 2] = hx + dx; o[i + 3] = hy + dy;
}

/* ── Look ─────────────────────────────────────────────────────────────── */
const BODY_A = 0.42, FAR_K = 0.5, VEH_A = 0.32, GROUND_A = 0.16;
// after the counter hits 100, the rocket keeps climbing for this long before the dissolve starts [desktop, mobile]
export const REVEAL_HOLD = [0.3, 0.25];
const SKATE_YOKE = 1.5, SKATE_H = 0.72; // skate hip height above the deck (leg lengths)
const POP_T0 = 0.012; // mobile pop: launch speed ramp (p units, ~26 ms)
const GHOST_DP = 0.022, GHOST_A = [0, 0.15, 0.07];

export function createPreloaderFigure() {
  let w = 0, G = 0, D = 0, mobile = false, dur = 3.74, LW = 1.8;
  const X0 = 30;
  const P = {}; // body (px)
  const VIEW = { vh: 900, top: 558 };
  const V = {}; // vehicles + schedule
  let BOARD = [], BIKE = [], ROCKET = [], MBB = [], MBR = [], MKR = [];
  const figX = (p) => X0 + p * D;

  // scratch
  const pose = new Float64Array(POSE);
  const spA = new Float64Array(SPEC), spB = new Float64Array(SPEC), spC = new Float64Array(SPEC);
  let SX = 0, SY = 0; // shoulder

  const newScene = () => ({ sp: new Float64Array(SPEC), farA: 1, vk: 0, set: null, m: 0, T: new Float64Array(8),
    wheel: 0, crank: 0, crankK: 0, spokeK: 1, flame: 0, ghosts: 0 });
  const S = newScene();
  const GS = [newScene(), newScene(), newScene()];
  const lastPose = { stage: '', p: 0, anchor: { x: 0, y: 0 }, head: { x: 0, y: 0 }, hip: { x: 0, y: 0 }, vehicle: { x: 0, y: 0 } };

  /* ── Layout ─────────────────────────────────────────────────────────── */
  // view: { vh: viewport height, top: strip top in the viewport } (css px). The rocket climbs above the strip on an
  // overlay canvas that shares the strip's coordinates (offset by top).
  function layout(cw, ch, isMobile, view) {
    w = cw; mobile = isMobile; VIEW.vh = view?.vh || ch / 0.3; VIEW.top = view?.top ?? VIEW.vh * 0.62; dur = mobile ? 2.8 : 3.74; // keep in sync with preloader.js (mainDuration)
    G = ch * 0.75; D = cw - 60;
    // ~51 px at 1440x900, one size in every stage; on a phone it follows the canvas width (~46 px at 390)
    // (grows a little more on tall screens, so he isn't tiny at 2560x1440)
    const H = Math.min(clamp(24 + 0.1 * ch, 42, 68), Math.max(40, 0.118 * cw));
    LW = clamp(H * 0.035, 1.6, 2);
    const L = 0.52 * H;
    Object.assign(P, { H, L, L1: L / 2, L2: L / 2, r: H / 15, sho: 0.045 * H, yoke: 0.06 * H });
    P.spine = H - L * 0.985 - 2 * P.r;
    const arm = 0.41 * H; P.A1 = arm * 0.48; P.A2 = arm * 0.52;

    // Skateboard
    const B = 0.9 * L, rw = 0.085 * L, dk = -(2 * rw + 0.07 * L);
    Object.assign(V, { L, B, rw, dk, backX: -0.32 * B, frontX: 0.3 * B });
    BOARD = [
      makeLoop([-0.5 * B, dk - 0.11 * B, -0.39 * B, dk, 0.39 * B, dk, 0.5 * B, dk - 0.1 * B], false),
      circle(-0.3 * B, -rw, rw), circle(0.3 * B, -rw, rw),
    ];
    // Bike (wheel radius 0.4 leg, wheelbase 1.18 leg; hip on the saddle reaches the low pedal with a soft knee)
    const R = 0.4 * L, WB = 1.18 * L;
    const rA = [-WB / 2, -R], fA = [WB / 2, -R], BB = [-WB / 2 + 0.42 * WB, -R + 0.07 * L];
    const sT = [BB[0] - 0.21 * L, BB[1] - 0.68 * L];
    const hT = [fA[0] - 0.15 * L, sT[1] + 0.06 * L], hB = [fA[0] - 0.08 * L, -R - 0.27 * L];
    const grip = [hT[0] + 0.11 * L, hT[1] - 0.04 * L];
    Object.assign(V, { R, WB, rA, fA, BB, sT, grip, Lc: 0.2 * L, gear: 2.6,
      seatHip: [sT[0] + 0.01 * L, sT[1] - 0.07 * L], airHip: [sT[0] + 0.02 * L, sT[1] - 0.14 * L] });
    BIKE = [
      makeLoop([rA[0], rA[1], sT[0], sT[1], hT[0], hT[1], hB[0], hB[1], BB[0], BB[1]], true),
      circle(rA[0], rA[1], R), circle(fA[0], fA[1], R),
      makeLoop([BB[0], BB[1], sT[0], sT[1]], false),
      makeLoop([hB[0], hB[1], fA[0], fA[1]], false),
      makeLoop([hT[0], hT[1], grip[0], grip[1], grip[0] + 0.05 * L, grip[1] + 0.1 * L], false),
      makeLoop([sT[0] - 0.12 * L, sT[1] - 0.04 * L, sT[0] + 0.1 * L, sT[1] - 0.04 * L], false),
    ];
    // Rocket (same local frame as the bike: he sits where the saddle was)
    const ay = -R - 0.25 * L, rb = 0.22 * L, top = ay - rb, bot = ay + rb;
    const xt = -0.78 * L, xn = 0.52 * L, tip = 1.14 * L;
    Object.assign(V, { ay, rb, top, bot, xt,
      // he rides it standing, in his skate stance: back foot near the fins, front foot mid-body
      rBack: [-0.52 * L, top], rFront: [0.12 * L, top], rBase: [-0.2 * L, top], rHipH: 0.5 * L,
      nozzle: [-0.95 * L, ay], ref: [0, ay] });
    ROCKET = [
      makeLoop([xt, top, xn, top, xn, bot, xt, bot], true),
      makeLoop([xn, top, xn + 0.3 * L, top + 0.04 * L, xn + 0.5 * L, ay - 0.09 * L, tip, ay,
        xn + 0.5 * L, ay + 0.09 * L, xn + 0.3 * L, bot - 0.04 * L, xn, bot], true),
      makeLoop([xt, ay - 0.1 * L, -0.95 * L, ay - 0.17 * L, -0.95 * L, ay + 0.17 * L, xt, ay + 0.1 * L], true),
      makeLoop([-0.34 * L, top, -0.98 * L, top - 0.3 * L, xt, top], false),
      makeLoop([-0.34 * L, bot, -0.98 * L, bot + 0.3 * L, xt, bot], false),
    ];
    const seatPt = [V.rBase[0], top];
    MBB = makeMorph([[BOARD[0], BIKE[0]], [BOARD[1], BIKE[1], 0], [BOARD[2], BIKE[2], 1],
      [null, BIKE[3]], [null, BIKE[4]], [null, BIKE[5]], [null, BIKE[6]]], -WB / 2 - R, WB / 2 + R);
    // rear wheel collapses into the nozzle while the fins draw on from their roots (late: the wave runs nose to tail)
    MBR = makeMorph([[BIKE[0], ROCKET[0]], [BIKE[1], ROCKET[2], 0], [BIKE[2], ROCKET[1], 1], [null, ROCKET[3]],
      [null, ROCKET[4]], [BIKE[5], null, -1, [xn, top]], [BIKE[3], null, -1, seatPt], [BIKE[4], null, -1, [xn, ay]],
      [BIKE[6], null, -1, seatPt]], -1.0 * L, tip);
    MKR = makeMorph([[BOARD[0], ROCKET[0]], [BOARD[1], ROCKET[2]], [BOARD[2], ROCKET[1]], [null, ROCKET[3]],
      [null, ROCKET[4]]], -1.0 * L, tip);

    schedule();
  }

  /* ── Schedule (p) ───────────────────────────────────────────────────── */
  function schedule() {
    const L = V.L;
    V.reach = 0.7 * L; V.stroke = 0.85 * L; V.ret = 1.0 * L; V.plantRel = 0.25 * L;
    // The counter's last step lands on 100 at p = 19/20 (desktop) or 11/12 (mobile): that is when the rocket is
    // handed to the overlay, so the climb is timed to that instant (and simply continues past it).
    V.pEnd = mobile ? 11 / 12 : 19 / 20;
    V.pRev = V.pEnd + REVEAL_HOLD[mobile ? 1 : 0] / dur; // the dissolve starts here (after a short hold at 100)
    V.pFly = 2; // set below once the lift-off point is known
    V.runIn = !mobile || MOBILE_RUN_IN;
    V.preT = mobile ? 0.19 : 0.31; // pre-roll (p = 0) length: the ready crouch finishes as he sets off
    if (!mobile) Object.assign(V, { to: 0.074, hop: 0.1 });
    else Object.assign(V, { to: 0.132, hop: 0.168 });
    if (V.runIn) {
      // Run stride chosen so a foot toes off exactly at the hop. The run distance grows with the screen width, so the
      // number of stances adapts: j = 1 -> 2 stances (far foot leaps), j = 2 -> 3 stances (near foot leaps), ...,
      // picking the one whose bound (half a cycle) is closest to ~1.35 body heights. Without this a wide screen got
      // one giant 2-2.6 H bound.
      const dTo = V.to * D, bound = 1.35 * P.H;
      let best = null;
      for (let j = 1; j <= 4; j++) {
        let Sr = 4.4 * L, beta = 0;
        for (let i = 0; i < 8; i++) { beta = Math.min(0.36, (0.95 * L) / Sr); Sr = dTo / (0.5 * j + beta); }
        const err = Math.abs(Math.log(Sr / 2 / bound));
        if (!best || err < best.err) best = { err, Sr, beta };
      }
      const Sr = best.Sr; V.beta = best.beta;
      V.Sr = Sr; V.front = Sr * V.beta * 0.36; V.footLift = lerp(0.3, 0.46, clamp((Sr / L - 2) / 2, 0, 1)) * L;
    }
    if (!mobile) {
      Object.assign(V, { pop: 0.358, land: 0.492,
        w0: 0.668, w1: 0.692, w2: 0.738, m0: 0.706, m1: 0.786, ig: 0.77, sq0: 0.781, lift: 0.806, thW: 0.5 });
      // Kicker: lip where the board is at the pop, persistent in the ground line
      V.xLip = figX(V.pop); V.rampLen = clamp(0.06 * D, 2.4 * L, 3.4 * L); V.hR = 0.72 * L; V.xR0 = V.xLip - V.rampLen;
      V.d0 = V.hop * D; // skate distance origin
      V.pushes = [];
      const avail = V.xR0 - 1.6 * L - figX(V.hop);
      for (let s = 0.9 * L; s + V.reach + V.stroke + V.ret <= avail; s += 3.3 * L) { V.pushes.push(s); if (V.pushes.length === 2) break; }
      V.hpk = 1.4 * L; V.thLand = 0.09;
    } else {
      Object.assign(V, { pop: 0.43, apex: 0.49, m0: 0.448, m1: 0.51, ig: 0.497, dipT: 0.032, thW: 0.32 });
      V.xLip = -1e9;
      if (V.runIn) {
        // lands rolling from the run: one push if it fits before the crouch, else he just rides into the ollie
        V.d0 = V.hop * D; V.pushes = [];
        const avail = (V.pop - V.hop) * D - 1.6 * L;
        if (0.8 * L + V.reach + V.stroke + V.ret <= avail) V.pushes.push(0.8 * L);
      } else {
        V.d0 = 0; V.pushes = [-V.reach];
        const avail = (V.pop * D) - 1.0 * L;
        for (let s = 1.7 * L; s + V.reach + V.stroke + V.ret <= avail; s += 3.0 * L) V.pushes.push(s);
      }
      V.hpk = 1.05 * L;
    }
    // Cache the states the airborne phases start from / land on
    const tmp = newScene();
    skateScene(V.pop, 1, tmp);
    V.hipPop = [tmp.sp[0], tmp.sp[1]]; V.thPop = thetaOf(tmp.T); V.relPop = [V.relX, V.relY];
    if (!mobile) {
      const T = new Float64Array(8);
      setT(T, 0, 0, V.thLand); placeT(T, V.rA[0], V.rA[1], figX(V.land) + V.rA[0], G - V.R);
      tf(T, V.airHip[0], V.airHip[1]); V.hipLand = [TX, TY];
      // rocket: where its reference point is at lift-off (continuity for the climb)
      rocketScene(V.lift, 0, tmp); tf(tmp.T, V.ref[0], V.ref[1]); V.refLift = [TX, TY];
      climbSetup(V.lift, V.refLift[1], 0);
      V.pFly = V.lift;
    } else {
      airScene(V.m1, 0, tmp); tf(tmp.T, V.ref[0], V.ref[1]); V.refM = [TX, TY];
      // At m1 the hop is just past its apex (falling slowly). Thrust arrests the fall over dipT (constant
      // deceleration: velocity stays continuous, the small sag is the rocket's squat), then a constant
      // acceleration climbs to the hand-off height at pEnd. p units, up positive.
      const tpk = V.apex - V.pop, g = (2 * V.hpk) / (tpk * tpk);
      V.vM = g * (tpk - (V.m1 - V.pop)) - g * tpk * Math.exp(-(V.m1 - V.pop) / POP_T0);
      V.dip = (V.vM * V.dipT) / 2;
      climbSetup(V.m1 + V.dipT, V.refM[1] - V.dip, 0);
      V.pFly = V.m1;
    }
  }

  // Vertical climb: from p0 (reference at y0, at rest vertically) the rocket accelerates straight up while its
  // sideways drift dies away; it reaches ~70% of the viewport height when the dissolve starts and leaves through
  // the top during it.
  function climbSetup(p0, y0) {
    V.cp0 = p0; V.cy0 = y0;
    V.drift = (mobile ? 0.22 : 0.3) / dur; // sideways speed decays over ~0.3 s (p units)
    // Mobile: the rocket forms near the screen centre, under the counter. A smooth extra slide to the right early in
    // the climb (smootherstep: velocity and acceleration continuous) keeps its vertical climb clear of the digits.
    V.slide = mobile ? 0.16 * w : 0; V.slideT = 0.55 / dur;
    const yTarget = VIEW.vh * 0.3 - VIEW.top; // strip coordinates
    const tt = V.pRev - p0;
    V.aUp = (2 * Math.max(3 * V.L, y0 - yTarget)) / (tt * tt);
  }
  // reference point, velocity (p units, up positive) and pitch of the climbing rocket
  let CX = 0, CY = 0, CVX = 0, CVY = 0;
  function climbAt(p, x0) {
    const tt = Math.max(0, p - V.cp0), e = Math.exp(-tt / V.drift);
    CX = x0 + D * V.drift * (1 - e); CVX = D * e;
    if (V.slide) {
      const u = Math.min(1, tt / V.slideT);
      CX += V.slide * u * u * u * (u * (6 * u - 15) + 10);
      CVX += (V.slide * 30 * u * u * (u - 1) * (u - 1)) / V.slideT;
    }
    CY = V.cy0 - 0.5 * V.aUp * tt * tt; CVY = V.aUp * tt;
  }
  // a small natural wobble as it pitches up (eases in, rings down, then a slow sway)
  function wobble(p) {
    const s = Math.max(0, (p - V.cp0) * dur);
    return 0.06 * (1 - Math.exp(-s / 0.06)) * Math.exp(-s / 0.4) * Math.sin(TAU * 2.4 * s)
      + 0.018 * sstep(0.2, 0.5, s) * Math.sin(TAU * 1.1 * s + 0.6);
  }

  /* ── Spec helpers ───────────────────────────────────────────────────── */
  function shoulder(hx, hy, lean) {
    const s = P.spine - P.sho;
    SX = hx + Math.sin(lean) * s; SY = hy - Math.cos(lean) * s;
  }
  function rootN(hx, hy, lean) { shoulder(hx, hy, lean); SX += Math.cos(lean) * P.yoke * 0.5; SY += Math.sin(lean) * P.yoke * 0.5; }
  function rootF(hx, hy, lean) { shoulder(hx, hy, lean); SX -= Math.cos(lean) * P.yoke * 0.5; SY -= Math.sin(lean) * P.yoke * 0.5; }
  // hands relative to the shoulder (in leg lengths)
  function handsRel(o, nx, ny, fx, fy) {
    const L = V.L; shoulder(o[0], o[1], o[2]);
    if (!(o[12] > 0)) o[12] = 1;
    o[8] = SX + nx * L; o[9] = SY + ny * L; o[10] = SX + fx * L; o[11] = SY + fy * L;
  }

  function solve(o, sp) {
    const lean = sp[2], hx = sp[0], hy = sp[1];
    o[0] = hx; o[1] = hy;
    const sx = Math.sin(lean), cy = Math.cos(lean);
    o[2] = hx + sx * P.spine; o[3] = hy - cy * P.spine;
    const sd = P.spine - P.sho;
    o[4] = hx + sx * sd; o[5] = hy - cy * sd;
    const yk = sp[12] > 0 ? sp[12] : 1;
    const yx = cy * P.yoke * 0.5 * yk, yy = sx * P.yoke * 0.5 * yk;
    o[25] = o[4] + yx; o[26] = o[5] + yy; o[27] = o[4] - yx; o[28] = o[5] - yy;
    const ha = lean + sp[3];
    o[6] = o[2] + Math.sin(ha) * P.r; o[7] = o[3] - Math.cos(ha) * P.r; o[24] = P.r;
    ik(o, 8, hx, hy, sp[4], sp[5], P.L1, P.L2, 1);
    ik(o, 12, hx, hy, sp[6], sp[7], P.L1, P.L2, 1);
    ik(o, 16, o[25], o[26], sp[8], sp[9], P.A1, P.A2, -1);
    ik(o, 20, o[27], o[28], sp[10], sp[11], P.A1, P.A2, -1);
  }

  /* ── Run (desktop) ──────────────────────────────────────────────────── */
  let FX = 0, FY = 0;
  function runFoot(u) {
    const { beta, Sr, front, footLift: lift } = V;
    if (u < beta) { FX = front - u * Sr; FY = 0; return; }
    const s = (u - beta) / (1 - beta);
    FX = lerp(front - beta * Sr, front, smooth(s));
    FY = lift * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 0.85);
  }
  function gaitSpec(o, d) {
    const L = V.L, ph = d / V.Sr, k = L / 24;
    runFoot(frac(ph)); const xN = FX, yN = FY;
    runFoot(frac(ph + 0.5)); const xF = FX, yF = FY;
    const kL = L * 1.05;
    const hN = Math.sqrt(Math.max(0, kL * kL - xN * xN)) + 8 * yN;
    const hF = Math.sqrt(Math.max(0, kL * kL - xF * xF)) + 8 * yF;
    const c2 = Math.cos(TAU * 2 * (ph - V.beta / 2));
    const hip = softmin(softmin(hN, hF, 0.5 * k), L * (0.93 - 0.04 * c2), 0.6 * k);
    const hx = X0 + d, hy = G - hip;
    const lean = 0.34 + 0.025 * c2;
    o[0] = hx; o[1] = hy; o[2] = lean; o[3] = -0.55 * lean + 0.04 * Math.sin(TAU * 2 * (ph - 0.12));
    o[4] = hx + xN; o[5] = G - yN; o[6] = hx + xF; o[7] = G - yF; o[12] = 1;
    // arms: counter-swing, forearm lags (FK -> hand targets)
    const A = 0.56, base = 0.04 + lean * 0.3, cN = Math.cos(TAU * (ph - 0.05));
    const nu = base - A * cN, fu = base + A * cN;
    const nf = nu + 1.15 + 0.25 * (0.5 - 0.5 * Math.cos(TAU * (ph - 0.1)));
    const ff = fu + 1.15 + 0.25 * (0.5 - 0.5 * Math.cos(TAU * (ph + 0.5 - 0.1)));
    rootN(hx, hy, lean);
    o[8] = SX + Math.sin(nu) * P.A1 + Math.sin(nf) * P.A2; o[9] = SY + Math.cos(nu) * P.A1 + Math.cos(nf) * P.A2;
    rootF(hx, hy, lean);
    o[10] = SX + Math.sin(fu) * P.A1 + Math.sin(ff) * P.A2; o[11] = SY + Math.cos(fu) * P.A1 + Math.cos(ff) * P.A2;
    return ph;
  }
  // Pre-roll: staggered stance, sinks into a ready crouch (t = seconds since the loader started)
  function setSpec(o, t) {
    const L = V.L, c = sstep(0.04, V.preT, t);
    const xN = V.front, xF = -0.5 * L;
    const reach = Math.max(Math.abs(xN), Math.abs(xF));
    const hip = Math.sqrt(L * L * 0.985 - reach * reach) - 0.1 * L * c;
    const hx = X0, hy = G - hip, lean = 0.06 + 0.24 * c;
    o[0] = hx; o[1] = hy; o[2] = lean; o[3] = -0.5 * lean;
    o[4] = hx + xN; o[5] = G; o[6] = hx + xF; o[7] = G; o[12] = 1;
    handsRel(o, lerp(0.1, 0.32, c), lerp(0.74, 0.5, c), lerp(0.02, -0.42, c), lerp(0.76, 0.52, c));
  }

  // His board waits on the ground where he will land on it; he sprints two strides, leaps and lands on it.
  function runScene(p, t, Sc) {
    const L = V.L, d = p * D, sp = Sc.sp, T = Sc.T;
    Sc.vk = 1; Sc.set = BOARD; Sc.farA = 1;
    setT(T, figX(V.hop), G, 0);
    if (p < V.to) {
      gaitSpec(spA, d);
      const pb = 0.11 / dur; // set -> stride blend (~0.11 s)
      if (p < pb) { setSpec(spB, p > 0 ? 1 : t); lerpSpec(sp, spB, spA, sstep(0, pb, p)); } else copySpec(sp, spA);
      // last stride: arms start swinging up for the leap (anticipation)
      const k = sstep(V.to - 0.06 / dur, V.to, p);
      if (k > 0) {
        shoulder(sp[0], sp[1], sp[2]);
        sp[8] = lerp(sp[8], SX + 0.5 * L, k); sp[9] = lerp(sp[9], SY + 0.05 * L, k);
        sp[10] = lerp(sp[10], SX + 0.38 * L, k); sp[11] = lerp(sp[11], SY + 0.2 * L, k);
      }
      return;
    }
    // Leap: from the take-off pose to the landing crouch on the board, hip on an arc, knees tucked
    const wgt = lin(V.to, V.hop, p), e = smooth(wgt);
    gaitSpec(spA, V.to * D);
    shoulder(spA[0], spA[1], spA[2]);
    spA[8] = SX + 0.5 * L; spA[9] = SY + 0.05 * L; spA[10] = SX + 0.38 * L; spA[11] = SY + 0.2 * L;
    skateSpec(spB, T, (SKATE_H - 0.22) * L, 0.54, 0, Math.sin(-0.9), -1);
    const hx = figX(p) + lerp(0, spB[0] - figX(V.hop), e);
    const hy = lerp(spA[1], spB[1], e) - (mobile ? 0.24 : 0.36) * L * 16 * wgt * wgt * (1 - wgt) * (1 - wgt);
    sp[0] = hx; sp[1] = hy; sp[2] = lerp(spA[2], spB[2], e); sp[3] = lerp(spA[3], spB[3], e);
    sp[12] = lerp(spA[12], spB[12], e);
    const tuck = 0.36 * L * Math.sin(Math.PI * Math.pow(wgt, 0.8));
    for (let i = 4; i < 12; i += 2) {
      const ax = spA[i] - spA[0], ayy = spA[i + 1] - spA[1], bx = spB[i] - spB[0], by = spB[i + 1] - spB[1];
      sp[i] = hx + lerp(ax, bx, e); sp[i + 1] = hy + lerp(ayy, by, e) - (i < 8 ? tuck : 0);
    }
  }

  /* ── Skate ──────────────────────────────────────────────────────────── */
  // Rider on a board at transform T. hipH: hip height above the deck; push: -1 none, else near foot already in FX/FY
  // Relaxed skate stance: hips low over the board, soft knees, shoulders a little open, arms hanging loose
  // (they trail the body's bob a beat late: armSway)
  function skateSpec(o, T, hipH, lean, hipDx, armSway, push) {
    const L = V.L, th = thetaOf(T);
    tf(T, -0.02 * L + hipDx, V.dk - hipH); o[0] = TX; o[1] = TY;
    o[2] = lean - 0.6 * th; o[3] = -0.55 * o[2] - 0.04;
    if (push >= 0) { o[4] = FX; o[5] = FY; } else { tf(T, V.backX, V.dk); o[4] = TX; o[5] = TY; }
    tf(T, V.frontX, V.dk); o[6] = TX; o[7] = TY;
    o[12] = SKATE_YOKE;
    handsRel(o, -0.46 + 0.05 * armSway, 0.5 - 0.03 * armSway, 0.44 + 0.05 * armSway, 0.44 + 0.03 * armSway);
  }
  function rampY(x) {
    if (x <= V.xR0) return G;
    const u = (x - V.xR0) / V.rampLen;
    return u <= 1 ? G - V.hR * u * u : G - V.hR * (2 * u - 1);
  }
  // near-foot push: returns weight (0..1) and the foot in FX/FY
  // how far the rider is bent into a push (wider, softer window than the foot itself)
  function pushBend(ds) {
    const L = V.L; let k = 0;
    for (let i = 0; i < V.pushes.length; i++) {
      const a = V.pushes[i], c = a + V.reach + V.stroke, e = c + V.ret;
      k = Math.max(k, sstep(a - 0.9 * L, a + V.reach, ds) * (1 - sstep(c, e + 0.5 * L, ds)));
    }
    return k;
  }
  // after each push: a short rise as he straightens into the glide
  function pushRebound(ds) {
    const L = V.L; let k = 0;
    for (let i = 0; i < V.pushes.length; i++) {
      const e = V.pushes[i] + V.reach + V.stroke + V.ret;
      k = Math.max(k, bump(e - 0.4 * L, e + 1.4 * L, ds));
    }
    return k;
  }
  function pushFoot(ds, T) {
    const L = V.L;
    for (let i = 0; i < V.pushes.length; i++) {
      const a = V.pushes[i], b = a + V.reach, c = b + V.stroke, e = c + V.ret;
      if (ds < a || ds > e) continue;
      const plantX = X0 + V.d0 + b + V.plantRel; // board anchor moves 1:1 with distance
      tf(T, V.backX, V.dk); const dx = TX, dy = TY;
      if (ds < b) { const u = (ds - a) / (b - a); FX = lerp(dx, plantX, smooth(u)); FY = lerp(dy, G, u * u) - 0.1 * L * Math.sin(Math.PI * u); return smooth(u); }
      if (ds <= c) { FX = plantX; FY = G; return 1; }
      const u = (ds - c) / (e - c);
      FX = lerp(plantX, dx, smooth(u)); FY = lerp(G, dy, smooth(u)) - 0.24 * L * Math.sin(Math.PI * u);
      return 1 - smooth(u);
    }
    return 0;
  }
  function skateScene(p, t, Sc) {
    const L = V.L, d = p * D, ds = d - V.d0, T = Sc.T, sp = Sc.sp;
    Sc.vk = 1; Sc.set = BOARD; Sc.farA = 1;
    const ax = figX(p);
    if (!mobile && ax + 0.3 * V.B > V.xR0) {
      const yr = rampY(ax - 0.3 * V.B), yf = rampY(ax + 0.3 * V.B);
      setT(T, ax, (yr + yf) / 2, Math.atan2(yr - yf, 0.6 * V.B));
    } else setT(T, ax, G, 0);
    // landing absorb (desktop hop), pushes, crouch toward the pop
    const tau = V.runIn ? (p - V.hop) * dur : 1;
    const absorb = V.runIn ? spring0(tau, 2.2, 0.09) : 0;
    const pf = pushFoot(ds, T), pw = pushBend(ds), rb = pushRebound(ds);
    const cr = sstep(mobile ? figX(V.pop) - 1.8 * L : V.xR0 - 1.4 * L, mobile ? figX(V.pop) : V.xLip, ax);
    // small bob: dips into each push, rises a touch as he glides out of it, breathes gently while cruising
    const cruise = Math.sin(ds / (1.5 * L));
    let hipH = SKATE_H * L - 0.22 * L * absorb - 0.16 * L * pw + 0.05 * L * rb + 0.02 * L * cruise * (1 - pw);
    hipH = lerp(hipH, 0.42 * L, cr);
    let lean = 0.42 + 0.12 * absorb + 0.1 * pw + 0.28 * cr;
    // mobile pre-roll: sink before the first push
    if (!V.runIn && p <= 0) { const c = sstep(0, 0.18, t); hipH -= 0.05 * L * c; lean += 0.05 * c; }
    const sway = Math.sin(ds / (1.5 * L) - 0.9) - 1.5 * rb; // arms lag the bob (follow-through)
    skateSpec(sp, T, hipH, lean, 0.06 * L * pw, sway * (1 - cr), pf > 0 ? 1 : -1);
    if (pw > 0) {
      // arms counter the push: near arm swings forward as the foot drives back
      shoulder(sp[0], sp[1], sp[2]);
      sp[8] = lerp(sp[8], SX + 0.4 * L, pw); sp[9] = lerp(sp[9], SY + 0.44 * L, pw);
      sp[10] = lerp(sp[10], SX - 0.44 * L, pw); sp[11] = lerp(sp[11], SY + 0.42 * L, pw);
    }
    if (cr > 0) {
      shoulder(sp[0], sp[1], sp[2]);
      sp[8] = lerp(sp[8], SX - 0.52 * L, cr); sp[9] = lerp(sp[9], SY + 0.45 * L, cr);
      sp[10] = lerp(sp[10], SX - 0.2 * L, cr); sp[11] = lerp(sp[11], SY + 0.6 * L, cr);
    }
    // remember the hip relative to the board (local) for the pop
    V.relX = -0.02 * L + 0.06 * L * pw; V.relY = V.dk - hipH;
  }

  /* ── Bike ───────────────────────────────────────────────────────────── */
  function crankAt(p) {
    if (p <= V.land) return 0; // level pedals in the air
    // freewheel: cadence ramps up over ~1.5 leg lengths after the landing
    const x = (p - V.land) * D, a = 1.5 * V.L;
    const F = x < a ? (x * x) / (2 * a) : x - a / 2;
    return F / (V.R * V.gear);
  }
  function bikeSpec(o, T, hip, leanL, crank) {
    const th = thetaOf(T), Lc = V.Lc;
    tf(T, hip[0], hip[1]); o[0] = TX; o[1] = TY;
    o[2] = leanL - th; o[3] = -0.6 * o[2] + 0.05; o[12] = 1;
    tf(T, V.BB[0] + Math.cos(crank) * Lc, V.BB[1] + Math.sin(crank) * Lc); o[4] = TX; o[5] = TY;
    tf(T, V.BB[0] - Math.cos(crank) * Lc, V.BB[1] - Math.sin(crank) * Lc); o[6] = TX; o[7] = TY;
    tf(T, V.grip[0], V.grip[1]); o[8] = TX; o[9] = TY;
    tf(T, V.grip[0] - 0.03 * V.L, V.grip[1]); o[10] = TX; o[11] = TY;
  }
  // Standing on the rocket like on his board: feet on the top surface, hip above them (world-up, so he stays
  // balanced however steep it flies), leaning into it, arms out for balance.
  // As it pitches toward vertical he shifts to holding on: back foot on the top fin, front foot braced on the body,
  // near hand on the body, far arm out for balance.
  const spH = new Float64Array(SPEC);
  function rocketSpec(o, T) {
    const L = V.L;
    tf(T, V.rBase[0], V.rBase[1]); o[0] = TX + 0.05 * L; o[1] = TY - V.rHipH;
    o[2] = 0.5; o[3] = -0.32; o[12] = 1.3;
    tf(T, V.rBack[0], V.rBack[1]); o[4] = TX; o[5] = TY;
    tf(T, V.rFront[0], V.rFront[1]); o[6] = TX; o[7] = TY;
    handsRel(o, -0.58, 0.36, 0.6, 0.12);
    const v = sstep(0.8, 1.38, thetaOf(T));
    if (v <= 0) return;
    const h = spH;
    tf(T, -0.72 * L, V.top - 0.18 * L); h[4] = TX; h[5] = TY;
    tf(T, -0.3 * L, V.top - 0.02 * L); h[6] = TX; h[7] = TY;
    h[0] = h[4] + 0.1 * L; h[1] = h[5] - 0.8 * L; h[2] = 0.16; h[3] = -0.22; h[12] = 1.2;
    tf(T, 0.3 * L, V.top); h[8] = TX; h[9] = TY;
    shoulder(h[0], h[1], h[2]); h[10] = SX - 0.46 * L; h[11] = SY + 0.3 * L;
    lerpSpec(o, o, h, v);
  }
  // the same hip expressed in the rocket's local frame at pitch th (for the airborne, hip-driven phase)
  function rocketHipLocal(th) {
    const s = Math.sin(th), c = Math.cos(th), wx = 0.05 * V.L, wy = -V.rHipH;
    RLX = V.rBase[0] + wx * c - wy * s; RLY = V.rBase[1] + wx * s + wy * c;
  }
  let RLX = 0, RLY = 0;

  /* ── Air: ollie, board -> bike (desktop) / board -> rocket (mobile) ── */
  function airScene(p, _t, Sc) {
    const L = V.L, T = Sc.T, sp = Sc.sp;
    let hx, hy, s;
    if (!mobile) {
      s = lin(V.pop, V.land, p);
      hx = figX(p) + lerp(V.hipPop[0] - figX(V.pop), V.hipLand[0] - figX(V.land), s);
      // parabola to the landing, with the launch speed ramped in over ~25 ms (the legs extending), not a step
      const b0 = V.hipLand[1] - V.hipPop[1] - 4 * V.hpk, s0 = 0.05;
      hy = lerp(V.hipPop[1], V.hipLand[1], s) - V.hpk * 4 * s * (1 - s) - b0 * s0 * (1 - Math.exp(-s / s0)) * (1 - s);
    } else {
      s = ((p - V.pop) * dur) / 0.5; // same pose timings in seconds as the desktop ollie
      const tpk = V.apex - V.pop, g = (2 * V.hpk) / (tpk * tpk), tt = p - V.pop, v0 = g * tpk;
      hx = figX(p) + (V.hipPop[0] - figX(V.pop));
      hy = V.hipPop[1] - (v0 * tt - 0.5 * g * tt * tt - v0 * POP_T0 * (1 - Math.exp(-tt / POP_T0)));
    }
    // vehicle morph and rider blend (rider trails the vehicle a little: overlapping action)
    const m = mobile ? lin(V.m0, V.m1 - 0.012, p) : lin(0.36, 0.86, s);
    const mr = mobile ? smooth(lin(V.m0 + 0.01, V.m1 - 0.012, p)) : smooth(lin(0.42, 0.88, s));
    // pitch: pop spike, level out, then the target vehicle's attitude
    let th = V.thPop * (1 - sstep(0.0, 0.26, s)) + 0.14 * bump(0, 0.16, s);
    th += mobile ? V.thW * smooth(lin(V.m0, V.m1 - 0.012, p)) : V.thLand * sstep(0.62, 0.96, s);
    // hip relative to the vehicle (local): crouch -> extend (pop) -> tuck (board rises to the feet) -> target
    const ext = smooth(lin(0, 0.18, s)), tk = smooth(lin(0.15, 0.36, s));
    let rx = lerp(lerp(V.relPop[0], -0.02 * L, ext), 0.02 * L, tk);
    let ry = lerp(lerp(V.relPop[1], V.dk - 0.92 * L, ext), V.dk - 0.46 * L, tk);
    if (mobile) rocketHipLocal(th); else { RLX = V.airHip[0]; RLY = V.airHip[1]; }
    rx = lerp(rx, RLX, mr); ry = lerp(ry, RLY, mr);
    setT(T, 0, 0, th); placeT(T, rx, ry, hx, hy);
    // board-phase rider
    const fs = 0.12 * V.B * bump(0.0, 0.32, s); // front foot slides toward the nose during the pop
    tf(T, V.backX, V.dk); spA[4] = TX; spA[5] = TY;
    tf(T, V.frontX + fs, V.dk); spA[6] = TX; spA[7] = TY;
    spA[0] = hx; spA[1] = hy;
    const leanB = lerp(lerp(0.42 + 0.28 + 0.12, 0.32, ext), 0.42, tk);
    spA[2] = leanB - 0.4 * th; spA[3] = -0.5 * spA[2] - 0.08; spA[12] = SKATE_YOKE;
    const ax = lerp(-0.52, -0.5, ext), ayy = lerp(0.45, 0.42, ext), bx = lerp(-0.2, 0.55, ext), by = lerp(0.6, 0.3, ext);
    handsRel(spA, lerp(ax, -0.56, tk), lerp(ayy, 0.32, tk), lerp(bx, 0.58, tk), lerp(by, 0.18, tk));
    // target-vehicle rider
    if (mobile) rocketSpec(spB, T); else bikeSpec(spB, T, V.airHip, 0.78, 0);
    spB[0] = hx; spB[1] = hy;
    lerpSpec(sp, spA, spB, mr);
    Sc.farA = 1;
    Sc.vk = 4; Sc.set = mobile ? MKR : MBB; Sc.m = m;
    Sc.wheel = (p * D) / V.R; Sc.crank = 0;
    Sc.crankK = mobile ? 0 : sstep(0.55, 1, m); Sc.spokeK = mobile ? 0 : sstep(0.55, 1, m);
    if (m >= 1) { Sc.vk = mobile ? 3 : 2; Sc.set = mobile ? ROCKET : BIKE; }
    if (m <= 0) { Sc.vk = 1; Sc.set = BOARD; }
    Sc.flame = mobile ? sstep(V.ig, V.ig + 0.03, p) : 0;
    // ghosts at the top of the ollie
    // (desktop only: at phone speed the earlier instants sit a few px apart and just smear)
    Sc.ghosts = mobile ? 0 : bump(0.24, 0.6, s);
  }

  function bikeScene(p, _t, Sc) {
    const T = Sc.T, sp = Sc.sp;
    const tau = (p - V.land) * dur;
    // rear wheel lands first; the front slaps down with a small rebound
    const th = V.thLand * spring(tau, 4.5, 0.05) * (tau < 0.06 ? 1 : 1);
    setT(T, 0, 0, Math.max(-0.02, th));
    placeT(T, V.rA[0], V.rA[1], figX(p) + V.rA[0], G - V.R);
    const k = easeOut(lin(0, 0.1, tau));
    const hip = spC; // reuse as 2-vector
    hip[0] = lerp(V.airHip[0], V.seatHip[0], k); hip[1] = lerp(V.airHip[1], V.seatHip[1], k);
    const crank = crankAt(p);
    const leanL = lerp(0.78, 0.82, k) + 0.12 * bump(0, 0.22, tau) + 0.025 * Math.sin(2 * crank);
    bikeSpec(sp, T, hip, leanL, crank);
    Sc.vk = 2; Sc.set = BIKE; Sc.farA = 1; Sc.wheel = (p * D) / V.R; Sc.crank = crank; Sc.crankK = 1; Sc.spokeK = 1;
    Sc.flame = 0; Sc.ghosts = 0;
  }

  /* ── Wheelie -> rocket (desktop) ────────────────────────────────────── */
  function rocketScene(p, _t, Sc) {
    const L = V.L, T = Sc.T, sp = Sc.sp;
    const m = lin(V.m0, V.m1, p), mr = smooth(lin(V.m0 + 0.01, V.m1, p));
    // anticipation (dip over the bars), then the pull: pitch up about the rear axle, slight overshoot
    const dip = bump(V.w0, V.w1 + 0.01, p);
    const pull = lin(V.w1, V.w2, p);
    const thW = V.thW * (smooth(pull) + 0.08 * Math.sin(Math.PI * clamp((pull - 0.55) / 0.45, 0, 1)));
    // squat before lift-off: sinks a touch, squashes along its axis
    const sq = bump(V.sq0, V.lift + 0.004, p);
    const st = bump(V.lift, V.lift + 0.05, p); // stretch as it leaves
    let th = thW;
    if (p > V.lift) {
      climbAt(p, V.refLift[0]);
      th = rocketPitch(CVX, CVY, V.thW) + wobble(p);
    }
    setT(T, 0, 0, th);
    T[4] = 1 - 0.07 * sq + 0.07 * st; T[5] = 1 + 0.05 * sq - 0.03 * st; T[6] = V.xt; T[7] = V.ay;
    if (p <= V.lift) placeT(T, V.rA[0], V.rA[1], figX(p) + V.rA[0], G - V.R + 0.07 * L * sq);
    else placeT(T, V.ref[0], V.ref[1], CX, CY);
    // rider: pedalling on the bike -> astride the rocket
    const crank = crankAt(Math.min(p, V.m0 + 0.02));
    bikeSpec(spA, T, V.seatHip, 0.82 + 0.2 * dip - 0.04 * sstep(V.w1, V.w2, p) + 0.025 * Math.sin(2 * crank), crank);
    rocketSpec(spB, T);
    lerpSpec(sp, spA, spB, mr);
    // he stands up off the saddle and hops onto the top of the rocket as it forms
    const hop = Math.sin(Math.PI * mr);
    sp[1] -= 0.12 * L * hop; sp[5] -= 0.3 * L * hop; sp[7] -= 0.3 * L * hop;
    Sc.farA = 1;
    Sc.vk = m <= 0 ? 2 : m >= 1 ? 3 : 4; Sc.set = m <= 0 ? BIKE : m >= 1 ? ROCKET : MBR; Sc.m = m;
    Sc.wheel = (p * D) / V.R; Sc.crank = crank; Sc.crankK = 1 - sstep(0, 0.5, m); Sc.spokeK = 1 - sstep(0, 0.45, m);
    Sc.flame = sstep(V.ig, V.ig + 0.014, p) * (1 + 0.25 * bump(V.lift - 0.004, V.lift + 0.03, p));
    Sc.ghosts = 0;
  }

  function mobileFlight(p, _t, Sc) {
    const T = Sc.T, sp = Sc.sp;
    // the fall is arrested over dipT (the squat), then the vertical climb takes over
    const tt = p - V.m1;
    climbAt(p, V.refM[0] + D * Math.min(tt, V.dipT)); // full sideways speed until the climb starts
    let y = CY, vUp = CVY, vx = CVX;
    if (tt < V.dipT) { y = V.refM[1] - (V.vM * tt - (V.vM * tt * tt) / (2 * V.dipT)); vUp = V.vM * (1 - tt / V.dipT); vx = D; }
    const th = rocketPitch(vx, vUp, V.thW) + wobble(p);
    const st = bump(V.m1 + V.dipT - 0.005, V.m1 + V.dipT + 0.07, p);
    setT(T, 0, 0, th); T[4] = 1 + 0.06 * st; T[5] = 1 - 0.03 * st; T[6] = V.xt; T[7] = V.ay;
    placeT(T, V.ref[0], V.ref[1], tt < V.dipT ? V.refM[0] + D * tt : CX, y);
    rocketSpec(sp, T);
    Sc.farA = 1; Sc.vk = 3; Sc.set = ROCKET; Sc.m = 1; Sc.crankK = 0; Sc.spokeK = 0;
    Sc.flame = 1 + 0.2 * st; Sc.ghosts = 0;
  }

  function scene(p, t, Sc) {
    Sc.flame = 0; Sc.ghosts = 0; Sc.crankK = 0; Sc.spokeK = 0; Sc.m = 0;
    if (!mobile) {
      if (p < V.hop) runScene(p, t, Sc);
      else if (p < V.pop) skateScene(p, t, Sc);
      else if (p < V.land) airScene(p, t, Sc);
      else if (p < V.w0) bikeScene(p, t, Sc);
      else rocketScene(p, t, Sc);
    } else {
      if (V.runIn && p < V.hop) runScene(p, t, Sc);
      else if (p < V.pop) skateScene(p, t, Sc);
      else if (p < V.m1) airScene(p, t, Sc);
      else mobileFlight(p, t, Sc);
    }
  }

  /* ── Drawing ────────────────────────────────────────────────────────── */
  function pathLoop(ctx, T, lp) {
    tf(T, lp.p[0], lp.p[1]); ctx.moveTo(TX, TY);
    for (let j = 1; j < N; j++) { tf(T, lp.p[2 * j], lp.p[2 * j + 1]); ctx.lineTo(TX, TY); }
    ctx.closePath();
  }
  const wc = new Float64Array(6); // wheel centroids/radii from a morph: x, y, r per wheel
  function pathMorph(ctx, T, set, m) {
    wc.fill(0);
    for (let i = 0; i < set.length; i++) {
      const pr = set[i];
      for (let j = 0; j < N; j++) {
        const mj = clamp((m - pr.delay[j]) / (1 - SPREAD), 0, 1), e = backOut(mj, 1.25), arc = 0.14 * Math.sin(Math.PI * mj);
        tf(T, pr.a[2 * j], pr.a[2 * j + 1]); const ax = TX, ay = TY;
        tf(T, pr.b[2 * j], pr.b[2 * j + 1]);
        const dx = TX - ax, dy = TY - ay;
        const x = ax + dx * e - dy * arc, y = ay + dy * e + dx * arc;
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        if (pr.wheel >= 0) { wc[3 * pr.wheel] += x / N; wc[3 * pr.wheel + 1] += y / N; }
      }
      ctx.closePath();
    }
    // average radius from the (already drawn) centroid: second pass over wheel pairs only
    for (let i = 0; i < set.length; i++) {
      const pr = set[i]; if (pr.wheel < 0) continue;
      let r = 0; const cx = wc[3 * pr.wheel], cy = wc[3 * pr.wheel + 1];
      for (let j = 0; j < N; j++) {
        const mj = clamp((m - pr.delay[j]) / (1 - SPREAD), 0, 1), e = backOut(mj, 1.25);
        tf(T, pr.a[2 * j], pr.a[2 * j + 1]); const ax = TX, ay = TY;
        tf(T, pr.b[2 * j], pr.b[2 * j + 1]);
        r += Math.hypot(ax + (TX - ax) * e - cx, ay + (TY - ay) * e - cy) / N;
      }
      wc[3 * pr.wheel + 2] = r;
    }
  }
  function spokes(ctx, cx, cy, r, ang) {
    for (let k = 0; k < 3; k++) {
      const a = ang + (k * TAU) / 3;
      ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    }
  }

  function drawVehicle(ctx, Sc, alpha) {
    if (Sc.isGhost) alpha *= 0.45;
    const T = Sc.T;
    ctx.lineWidth = LW * 0.85;
    ctx.globalAlpha = VEH_A * alpha;
    ctx.beginPath();
    let bike = false;
    if (Sc.vk === 4) { pathMorph(ctx, T, Sc.set, Sc.m); bike = Sc.set !== MKR; }
    else if (Sc.vk) { for (let i = 0; i < Sc.set.length; i++) pathLoop(ctx, T, Sc.set[i]); bike = Sc.vk === 2; }
    // cranks + pedals
    if (bike && Sc.crankK > 0.01) {
      const Lc = V.Lc * Sc.crankK, c = Math.cos(Sc.crank) * Lc, s = Math.sin(Sc.crank) * Lc, pl = 0.07 * V.L * Sc.crankK;
      tf(T, V.BB[0] + c, V.BB[1] + s); const px = TX, py = TY;
      tf(T, V.BB[0] - c, V.BB[1] - s);
      ctx.moveTo(px, py); ctx.lineTo(TX, TY);
      ctx.moveTo(px - pl, py); ctx.lineTo(px + pl, py);
      ctx.moveTo(TX - pl, TY); ctx.lineTo(TX + pl, TY);
    }
    ctx.stroke();
    if (bike && Sc.spokeK > 0.01) {
      ctx.lineWidth = LW * 0.55; ctx.globalAlpha = VEH_A * 0.6 * alpha * Sc.spokeK;
      ctx.beginPath();
      if (Sc.vk === 4) { spokes(ctx, wc[0], wc[1], wc[2], Sc.wheel); spokes(ctx, wc[3], wc[4], wc[5], Sc.wheel); }
      else {
        tf(T, V.rA[0], V.rA[1]); spokes(ctx, TX, TY, V.R, Sc.wheel - thetaOf(T));
        tf(T, V.fA[0], V.fA[1]); spokes(ctx, TX, TY, V.R, Sc.wheel - thetaOf(T));
      }
      ctx.stroke();
    }
  }

  function drawFar(ctx, o, a) {
    ctx.lineWidth = LW; ctx.globalAlpha = BODY_A * FAR_K * a;
    ctx.beginPath();
    ctx.moveTo(o[0], o[1]); ctx.lineTo(o[12], o[13]); ctx.lineTo(o[14], o[15]);
    ctx.moveTo(o[27], o[28]); ctx.lineTo(o[20], o[21]); ctx.lineTo(o[22], o[23]);
    ctx.stroke();
  }
  function drawNear(ctx, o, a) {
    ctx.lineWidth = LW; ctx.globalAlpha = BODY_A * a;
    ctx.beginPath();
    ctx.moveTo(o[0], o[1]); ctx.lineTo(o[2], o[3]);
    ctx.moveTo(o[25], o[26]); ctx.lineTo(o[27], o[28]);
    ctx.moveTo(o[0], o[1]); ctx.lineTo(o[8], o[9]); ctx.lineTo(o[10], o[11]);
    ctx.moveTo(o[25], o[26]); ctx.lineTo(o[16], o[17]); ctx.lineTo(o[18], o[19]);
    ctx.moveTo(o[6] + o[24], o[7]); ctx.arc(o[6], o[7], o[24], 0, TAU);
    ctx.stroke();
  }

  // Exhaust: two nested teardrops behind the nozzle, length breathing on smooth noise (no random flicker)
  function drawFlame(ctx, T, k, t, alpha) {
    if (k <= 0.01) return;
    const L = V.L;
    const n = 0.5 * Math.sin(TAU * 5.3 * t) + 0.3 * Math.sin(TAU * 8.1 * t + 1.7) + 0.2 * Math.sin(TAU * 12.7 * t + 0.4);
    const n2 = 0.6 * Math.sin(TAU * 6.7 * t + 2.1) + 0.4 * Math.sin(TAU * 10.3 * t + 0.9);
    const x0 = V.nozzle[0], y0 = V.nozzle[1];
    ctx.lineWidth = LW * 0.8;
    for (let layer = 0; layer < 2; layer++) {
      const len = (layer ? 0.5 : 0.95) * L * k * (1 + (layer ? 0.16 * n2 : 0.12 * n));
      const half = (layer ? 0.08 : 0.15) * L * Math.min(1, k);
      ctx.globalAlpha = (layer ? 0.5 : 0.34) * alpha * Math.min(1, k);
      ctx.beginPath();
      tf(T, x0, y0 - half); ctx.moveTo(TX, TY);
      tf(T, x0 - len * 0.45, y0 - half * 1.15); const c1x = TX, c1y = TY;
      tf(T, x0 - len, y0 + 0.02 * L * n); ctx.quadraticCurveTo(c1x, c1y, TX, TY);
      tf(T, x0 - len * 0.45, y0 + half * 1.15); const c2x = TX, c2y = TY;
      tf(T, x0, y0 + half); ctx.quadraticCurveTo(c2x, c2y, TX, TY);
      ctx.stroke();
    }
  }

  function renderScene(ctx, Sc, a, t) {
    solve(pose, Sc.sp);
    drawFar(ctx, pose, a * Sc.farA);
    drawVehicle(ctx, Sc, a);
    if (Sc.flame > 0) drawFlame(ctx, Sc.T, Sc.flame, t, a);
    drawNear(ctx, pose, a);
  }

  /* ── Ground + effects ───────────────────────────────────────────────── */
  const groundY = (x) => (mobile || x > V.xLip ? G : rampY(x));
  function drawGround(ctx, p) {
    const L = V.L, fx = figX(Math.min(p, V.pFly));
    const end = Math.min(w, Math.max(fx + 0.6 * L, V.runIn ? figX(V.hop) + 0.62 * V.B : 0));
    ctx.lineWidth = 1.3; ctx.globalAlpha = GROUND_A;
    ctx.beginPath(); ctx.moveTo(0, G);
    const lead = 1.8 * L;
    let x = 0;
    if (!mobile && end + lead > V.xR0) {
      // kicker: curve up to the lip, straight back down (persistent once drawn)
      const xe = Math.min(end, V.xLip);
      ctx.lineTo(Math.min(V.xR0, end), G);
      for (x = V.xR0; x < xe; x += 3) ctx.lineTo(x, rampY(x));
      if (end > V.xR0) ctx.lineTo(xe, rampY(xe));
      if (end > V.xLip) { ctx.lineTo(V.xLip, G); ctx.lineTo(end, G); }
    } else ctx.lineTo(end, G);
    ctx.stroke();
    // a short fading lead ahead of him (so the kicker shows up just before he reaches it)
    for (let i = 0; i < 3; i++) {
      const x0 = end + (i * lead) / 3, x1 = end + ((i + 1) * lead) / 3;
      if (x0 >= w) break;
      ctx.globalAlpha = GROUND_A * (0.55 - 0.17 * i);
      ctx.beginPath();
      ctx.moveTo(x0, groundY(x0));
      for (let xx = x0 + 3; xx < x1; xx += 3) ctx.lineTo(xx, groundY(xx));
      ctx.lineTo(x1, groundY(x1));
      if (!mobile && x0 < V.xLip && x1 >= V.xLip) { ctx.moveTo(V.xLip, G - V.hR); ctx.lineTo(V.xLip, G); }
      ctx.stroke();
    }
    // faint body for the kicker
    if (!mobile && end > V.xR0) {
      ctx.globalAlpha = 0.025; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(V.xR0, G);
      const xe = Math.min(end, V.xLip);
      for (x = V.xR0; x < xe; x += 3) ctx.lineTo(x, rampY(x));
      ctx.lineTo(xe, rampY(xe)); ctx.lineTo(xe, G); ctx.closePath(); ctx.fill();
    }
  }

  // Dust: little cartoon puffs (semi-circles) kicked out along the ground
  function dust(ctx, p, pe, x, y, strength, life) {
    const age = (p - pe) * dur / life;
    if (age <= 0 || age >= 1) return;
    const L = V.L, e = easeOut(age);
    ctx.globalAlpha = 0.22 * strength * (1 - age) * (1 - age);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 2; i++) {
        const cx = x + side * (0.12 + (0.7 - 0.25 * i) * e * strength) * L;
        const r = (0.05 + (0.15 - 0.05 * i) * e) * L * (0.6 + 0.4 * strength);
        const cy = y - r * 0.2 - 0.12 * L * e * (0.5 + i);
        ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI, true);
      }
    }
    ctx.stroke();
  }

  // Exhaust smoke: a few puffs emitted from the nozzle at fixed p steps and aged in seconds (deterministic). Each
  // grows and fades fast, drifts back along the exhaust and a little down, and is drawn as 2-3 broken arcs, so the
  // trail stays short and reads as puffs of smoke rather than a string of beads.
  const smokeScene = newScene();
  const hash = (i) => frac(Math.sin(i * 127.1 + 311.7) * 43758.5453);
  function smoke(ctx, p, t) {
    const L = V.L, life = 0.3, step = 0.045 / dur; // one puff every 45 ms
    const pStart = V.ig;
    if (p <= pStart) return;
    ctx.lineWidth = 1;
    const first = Math.max(0, Math.floor((p - life / dur - pStart) / step));
    for (let i = first; ; i++) {
      const pe = pStart + i * step;
      if (pe > p) break;
      const age = ((p - pe) * dur) / life;
      if (age >= 1) continue;
      scene(pe, t, smokeScene);
      const T = smokeScene.T;
      tf(T, V.nozzle[0], V.nozzle[1]); const nx = TX, ny = TY;
      const c = T[2], sn = T[3]; // exhaust leaves along -axis: (-c, +sn)
      const h1 = hash(i), h2 = hash(i + 0.5), e = easeOut(age);
      const travel = (0.55 + (0.6 + 0.3 * h1) * e) * L;
      const r = (0.12 + (0.34 + 0.12 * h2) * e) * L;
      let x = nx - c * travel - 0.1 * L * e, y = ny + sn * travel + 0.12 * L * e;
      if (y > G - r * 0.7) { x -= (y - (G - r * 0.7)) * 0.5; y = G - r * 0.7; } // spreads along the ground
      ctx.globalAlpha = 0.2 * (1 - age) * (1 - age) * Math.min(1, smokeScene.flame) * sstep(0, 0.1, age);
      const n = h1 < 0.5 ? 2 : 3, seg = TAU / n, a0 = h2 * TAU + age * 1.2;
      ctx.beginPath();
      for (let k = 0; k < n; k++) {
        const a = a0 + k * seg, span = seg * (0.5 + 0.2 * hash(i + k));
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.arc(x, y, r, a, a + span);
      }
      ctx.stroke();
    }
  }

  // Ignition: a cloud that rolls out both ways along the ground line
  function groundCloud(ctx, p, pe, x, life, size) {
    const age = ((p - pe) * dur) / life;
    if (age <= 0 || age >= 1) return;
    const L = V.L, e = easeOut(age);
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = 0.15 * (1 - age) * (1 - age);
    ctx.beginPath();
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 3; i++) {
        const k = (i + 1) / 3;
        const cx = x + side * (0.15 + (1.6 - 0.4 * i) * e * size) * L * (side < 0 ? 1.25 : 0.8);
        const r = (0.08 + (0.36 - 0.08 * i) * e * size) * L;
        const cy = G - r * 0.55 - 0.1 * L * e * k;
        ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI, true);
      }
    }
    // shock lines skimming the ground
    const sl = 0.4 * L * (1 - age);
    for (let side = -1; side <= 1; side += 2) {
      const x0 = x + side * (0.3 + 2.4 * e * size) * L;
      ctx.moveTo(x0, G - 0.04 * L); ctx.lineTo(x0 + side * sl, G - 0.04 * L);
    }
    ctx.stroke();
  }

  // Two faint speed lines trailing the cyclist; their length breathes with distance (no flicker)
  function speedLines(ctx, p) {
    if (mobile) return;
    const k = sstep(V.land + 0.02, V.land + 0.06, p) * (1 - sstep(V.w0 - 0.03, V.w0, p));
    if (k <= 0.01) return;
    const L = V.L, d = p * D, x0 = figX(p) + V.rA[0] - V.R - 0.12 * L;
    ctx.lineWidth = 1; ctx.globalAlpha = 0.13 * k;
    ctx.beginPath();
    for (let i = 0; i < 2; i++) {
      const y = G - (i ? 1.12 : 0.45) * L, len = (0.6 + 0.3 * Math.sin(d / (2.3 * L) + i * 2.1)) * L * k;
      const gap = (i ? 0.2 : 0) * L;
      ctx.moveTo(x0 - gap, y); ctx.lineTo(x0 - gap - len, y);
    }
    ctx.stroke();
  }

  function effects(ctx, p) {
    const L = V.L;
    speedLines(ctx, p);
    if (!mobile) {
      dust(ctx, p, V.hop, figX(V.hop), G, 0.6, 0.32);
      dust(ctx, p, V.pop, V.xLip, G - V.hR, 0.4, 0.28);
      dust(ctx, p, V.land, figX(V.land) + V.rA[0], G, 0.9, 0.36);
      dust(ctx, p, V.land + 0.014, figX(V.land + 0.014) + V.fA[0], G, 0.55, 0.3);
      groundCloud(ctx, p, V.ig, figX(V.ig) + V.rA[0] - 0.6 * L, 0.55, 0.9);
    } else {
      if (V.runIn) dust(ctx, p, V.hop, figX(V.hop), G, 0.6, 0.3);
      dust(ctx, p, V.pop, figX(V.pop) - 0.3 * V.B, G, 0.4, 0.28);
      groundCloud(ctx, p, V.ig + 0.01, figX(V.ig + 0.01) - 0.6 * L, 0.5, 0.7);
    }
  }

  /* ── Public ─────────────────────────────────────────────────────────── */
  // layer 'strip': ground line, ground effects and (until lift-off) the figure, on the loader canvas.
  // layer 'fly':   from lift-off on, the rocket, rider, flame and smoke, on the full-viewport overlay canvas
  //                (translated so it shares the strip's coordinates). p may run past 1 while the rocket climbs out.
  function draw(ctx, p, t, layer = 'strip') {
    const flying = p >= V.pFly;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff';
    if (layer === 'strip') {
      drawGround(ctx, p);
      effects(ctx, p);
    }
    if ((layer === 'fly') === flying) {
      smoke(ctx, p, t);
      scene(p, t, S);
      if (S.ghosts > 0.01) {
        // chronophotograph: the same jump a beat earlier, left behind in space
        for (let k = 2; k >= 1; k--) {
          scene(p - k * GHOST_DP, t, GS[k - 1]); GS[k - 1].isGhost = true;
          renderScene(ctx, GS[k - 1], S.ghosts * GHOST_A[k], t);
        }
      }
      renderScene(ctx, S, 1, t);
      // dev pose
      lastPose.p = p;
      lastPose.hip.x = pose[0]; lastPose.hip.y = pose[1];
      lastPose.head.x = pose[6]; lastPose.head.y = pose[7];
      lastPose.anchor.x = pose[0]; lastPose.anchor.y = pose[1];
      tf(S.T, 0, -0.5 * V.L); lastPose.vehicle.x = TX; lastPose.vehicle.y = TY;
    }
    ctx.restore();
  }
  const isFlying = (p) => p >= V.pFly;
  // true once the whole rocket (and its rider) is above the top of the viewport
  function offTop(p) {
    scene(p, 0, S);
    tf(S.T, V.xt, V.ay);
    return TY + VIEW.top < -3 * V.L;
  }

  return { layout, draw, isFlying, offTop, pose: lastPose,
    get pReveal() { return V.pRev; }, get holdSeconds() { return REVEAL_HOLD[mobile ? 1 : 0]; } };
}
