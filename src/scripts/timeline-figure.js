/**
 * Timeline walker figure — procedural line-art stickman drawn into an SVG.
 *
 * CONTRACT (shared with timeline.js and timeline-globe.js — keep stable):
 *   createFigure(svgEl) -> { update(state) }
 *   svgEl: <svg viewBox="0 0 32 48" overflow="visible">. Feet anchor = (16, 48). Draw upward (negative y allowed).
 *   update(state) is called every animation frame while the timeline is near the viewport:
 *     state.p      0..1   scroll progress of the pinned timeline (smoothed)
 *     state.year   number fractional year being "lived" (2000 .. 2026.9: the walk ends at "now", late 2026)
 *     state.age    number years since 2000 (state.year - 2000), drives growth
 *     state.dist   px     cumulative walked distance (monotonic in p) — drives gait phase
 *     state.speed  px/s   smoothed walking speed (>=0); 0 when the user stops scrolling
 *     state.jump   null | { t: 0..1, height: px, from: year, to: year }  — airborne during a big time gap.
 *                  t is linear in time (fixed 0.62 s airtime). height = apex in screen px, about
 *                  (90 + 6 * gapYears) * globeWidth / 170, capped so the walker stays on screen.
 *     state.mode   'walk' | 'run'  — gait requested by the driver ('run' on the last stretch to "now",
 *                  which eases to a stop: speed -> 0, he ends idle facing right, toward 2027)
 *     state.time   s      wall-clock seconds (for idle breathing etc.)
 *   Optional (safe defaults when absent):
 *     state.charge 0..1   anticipation before a jump (the friction phase); held at 1 while the reader sits
 *                         at the start of the jump window; 0 otherwise
 *     state.turn   rev    globe orientation, same at every viewport: the disc centre faces longitude
 *                         360 * turn (positive = eastward, the face slides left). -16/360 at the start
 *                         (Portugal under his feet) to 4 - 12/360 at "now" (Stockholm under his feet);
 *                         walked turns spread over the non-jump distance, plus 1 eased turn in each jump.
 *   Sizes: the walker box is 0.19 x 0.285 of the globe width (2:3, viewBox 32x48), globe width =
 *   --tl-globe = clamp(120px, min(17vw, 28vh), 260px); feet overlap the globe by 2.5% of its width.
 *
 * How it works
 *   - One skeleton (hip, neck, shoulder, head, knees, feet, elbows, hands) in viewBox units, rebuilt every
 *     frame from pose generators (sit / crawl / stand / walk / run / jump) blended joint by joint.
 *   - Proportions come from age through monotone curves (height 45% -> 98% of the box, head 1:4 -> 1:7.5).
 *     Coordinates are computed at the final size, so the stroke width never scales with growth.
 *   - Gait phase integrates |Δdist| / stride; a planted foot is pinned to the walked distance (odometer), so
 *     it never skates, even while stride, cadence or gait change. Stride/cadence adapt to speed and leg
 *     length; above ~4-5 leg lengths/s (or mode 'run') he jogs. Legs are 2-bone IK, knees forward.
 *   - Age < 1: sits when idle, crawls when moving, gets up around his first birthday; toddles with arms up.
 *   - Scrolling back for a moment turns him around (walks left). Idle: breathing, weight shift, glances.
 *   - Optional state.charge (0..1, the friction before a jump) builds anticipation: child/adult crouch
 *     deeper with arms drawing back and a small pump near 1; the baby kneels up, rocks, stands wobbling,
 *     then crouches. The jump takes off from that crouch (seamless hand-off) and charge is latched while
 *     the reader waits at the start of the jump window.
 *   - Jumps are a pure function of jump.t (scroll can scrub them both ways); a faint chronophotograph
 *     trail of younger selves shows the years passing mid-air. Airborne distance is not walked.
 *   - prefers-reduced-motion: a static mid-stride pose (still grows with scroll), no breathing, no jumps.
 *   - Scale: the box may be drawn bigger than 32x48 CSS px (it grows with the globe). A ResizeObserver
 *     measures the box and the globe (sphere r = 95/200 of its width): dist, speed and jump.height (CSS px)
 *     are converted to viewBox units, the feet follow the true globe curvature, and the stroke is
 *     compensated to ~1.5-1.75 CSS px.
 *   - DOM: 3 live elements (far limbs, body + near limbs, head) + 3 ghost groups; attribute writes only,
 *     no layout reads in update(). ~6 µs per update().
 */

const NS = 'http://www.w3.org/2000/svg';
const CX = 16;
const GROUND = 48;
const TAU = Math.PI * 2;
// Radius of the globe under the feet, in viewBox units. Measured by the figure (ResizeObserver on the globe and
// on its own box) so the feet follow the true curvature at any size; 80 is the fallback without a globe.
let groundR = 80;
const FAR_OPACITY = 0.5; // far-side arm/leg drawn lighter: reads as depth, keeps the legs distinguishable

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const sstep = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));
const frac = (x) => x - Math.floor(x);
const groundAt = (x) => GROUND + ((x - CX) * (x - CX)) / (2 * groundR);
const softmin = (a, b, k) => {
  const m = Math.min(a, b);
  return m - k * Math.log(Math.exp((m - a) / k) + Math.exp((m - b) / k));
};

/* ── Growth ─────────────────────────────────────────────────────────────── */

// Monotone cubic (Fritsch–Carlson) through (xs, ys): smooth, no overshoot, constant outside the range.
function curve(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// Standing height (units, feet -> top of head) follows a real growth chart, mapped to 45%..98% of the box.
// The teen stays visibly shorter than the adult (2015 -> 2018 has to read as growing up), adult at ~19.
const HEIGHT = curve([0, 1, 2, 4, 6, 8, 10, 12, 14, 15, 16, 17, 18, 19, 21],
  [21.6, 26.4, 28.6, 31.8, 34.4, 36.8, 38.6, 40.2, 41.9, 42.8, 43.9, 45.2, 46.3, 46.9, 47]);
// Heads per body height: 4 (baby) -> 7.5 (adult)
const HEADS = curve([0, 1, 2, 4, 6, 8, 10, 12, 14, 15, 16, 17, 18, 19], [4.0, 4.3, 4.6, 5.0, 5.4, 5.8, 6.1, 6.3, 6.5, 6.6, 6.8, 7.1, 7.4, 7.5]);
// Hip height / body height
const LEGS = curve([0, 1, 2, 4, 8, 12, 15, 18], [0.34, 0.37, 0.4, 0.44, 0.47, 0.49, 0.5, 0.51]);
// Arm length / body height
const ARMS = curve([0, 2, 8, 18], [0.36, 0.38, 0.4, 0.41]);

function proportions(P, age) {
  const H = HEIGHT(age);
  P.age = age;
  P.H = H;
  P.r = H / HEADS(age) / 2;
  P.L = LEGS(age) * H;
  P.L1 = P.L * 0.5;
  P.L2 = P.L * 0.5;
  P.spine = H - P.L * 0.985 - 2 * P.r;
  P.sho = H * lerp(0.06, 0.045, sstep(0, 10, age)); // shoulder drop below the neck
  const arm = ARMS(age) * H;
  P.A1 = arm * 0.48;
  P.A2 = arm * 0.52;
  P.tod = 1 - sstep(1.6, 4.2, age); // toddler-ness: guard arms, bouncy short steps
  P.baby = 1 - sstep(0.75, 1.15, age); // first year: sits when idle, crawls when moving
  // Teen -> adult: the teen carries his head forward with a softer upper back; the adult stands tall and
  // fills out through the chest (a short shoulder yoke: the arm roots sit either side of the spine).
  P.teen = sstep(11, 13.5, age) * (1 - sstep(16.5, 19, age));
  P.yoke = H * lerp(0, 0.06, sstep(13, 19, age));
  return P;
}

/* ── Gait parameters ────────────────────────────────────────────────────── */

// Speeds are in leg lengths per second (Froude-like), so a child switches gait at a lower px/s than an adult.
// Walk below RUN_FROM, jog above RUN_FULL (continuous wheel scrolling is ~150 px/s ≈ 6 adult legs/s).
const RUN_FROM = 7, RUN_FULL = 9; // normal scrolling walks; the 2026→2027 stretch runs via mode 'run'

// Stride = ground covered per full gait cycle (two steps). Grows with speed, so cadence rises gently.
function walkStride(P, v) {
  return P.L * clamp(0.6 + 0.9 * Math.sqrt(Math.max(0, v) / (2 * P.L)), 0.6, 1.9 - 0.4 * P.tod);
}
function runStride(P, v) {
  return P.L * clamp(1.4 + 1.1 * Math.sqrt(Math.max(0, v) / (3 * P.L)), 1.4, 4.0);
}
function maxCadence(P, runW) {
  return lerp(lerp(2.4, 3.8, P.tod), 3.4, runW); // cycles / s; beyond this the feet slip rather than blur
}

/* ── Pose buffer: 12 joints x (x, y) + head radius ──────────────────────── */
// 0 hip, 2 neck, 4 shoulder, 6 head centre, 8 knee N, 10 foot N, 12 knee F, 14 foot F,
// 16 elbow N, 18 hand N, 20 elbow F, 22 hand F, 24 head r, 25 arm root N, 27 arm root F (N near, F far side)
const POSE_LEN = 29;
const newPose = () => new Float64Array(POSE_LEN);

function lerpPose(o, a, b, t) {
  for (let i = 0; i < POSE_LEN; i++) o[i] = a[i] + (b[i] - a[i]) * t;
  return o;
}

// 2-bone IK, knee bends forward (+x). Writes knee at o[i], foot at o[i+2].
function ik(o, i, hx, hy, fx, fy, L1, L2, bend = 1) {
  let dx = fx - hx, dy = fy - hy;
  let d = Math.hypot(dx, dy);
  const max = (L1 + L2) * 0.9995, min = Math.abs(L1 - L2) + 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  if (d < min) { dy = min; dx = 0; d = min; }
  const a = Math.atan2(dx, dy);
  const A = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const th = a + bend * A;
  o[i] = hx + Math.sin(th) * L1;
  o[i + 1] = hy + Math.cos(th) * L1;
  o[i + 2] = hx + dx;
  o[i + 3] = hy + dy;
}
// Forward kinematics, angles from straight-down, + = forward
function fk(o, i, x, y, a1, a2, L1, L2) {
  o[i] = x + Math.sin(a1) * L1;
  o[i + 1] = y + Math.cos(a1) * L1;
  o[i + 2] = o[i] + Math.sin(a2) * L2;
  o[i + 3] = o[i + 1] + Math.cos(a2) * L2;
}

function torso(o, P, hx, hy, lean, headTilt, breathe) {
  o[0] = hx; o[1] = hy;
  lean += 0.03 * P.teen;
  const s = P.spine * (1 + breathe);
  const sx = Math.sin(lean), cy = Math.cos(lean);
  o[2] = hx + sx * s; o[3] = hy - cy * s;
  const sd = s - P.sho;
  o[4] = hx + sx * sd; o[5] = hy - cy * sd;
  // arm roots either side of the spine: near arm hangs in front of the torso, far arm behind it, so the
  // chest reads as having depth instead of every line stacking on the spine
  const yx = cy * P.yoke * 0.5, yy = sx * P.yoke * 0.5;
  o[25] = o[4] + yx; o[26] = o[5] + yy; o[27] = o[4] - yx; o[28] = o[5] - yy;
  const ha = lean + headTilt + 0.16 * P.teen;
  o[6] = o[2] + Math.sin(ha) * P.r; o[7] = o[3] - Math.cos(ha) * P.r;
  o[24] = P.r;
}
function arms(o, P, nu, nf, fu, ff) {
  fk(o, 16, o[25], o[26], nu, nf, P.A1, P.A2);
  fk(o, 20, o[27], o[28], fu, ff, P.A1, P.A2);
}

/* ── Stand (idle) ───────────────────────────────────────────────────────── */

function standPose(o, P, time, still, xN, xF) {
  const br = still ? 0 : Math.sin(time * TAU / 3.6); // breathing
  const sway = still ? 0 : Math.sin(time * TAU / 7.7 + 1);
  const look = still ? 0 : Math.sin(time * TAU / 10.3);
  const bounce = still ? 0 : 0.5 + 0.5 * Math.sin(time * TAU * 0.75);
  const s = P.L / 24, tod = P.tod;
  const hx = CX + 0.3 * sway * s;
  const reach = Math.max(Math.abs(xN), Math.abs(xF));
  const hip = Math.min(P.L * (0.985 - 0.07 * tod), Math.sqrt(Math.max(0, P.L * P.L * 0.99 - reach * reach)));
  const hy = GROUND - hip + tod * 0.35 * bounce;
  torso(o, P, hx, hy, 0.025 + 0.01 * br - 0.04 * tod, 0.05 * look - 0.03, 0.012 * br);
  ik(o, 8, hx, hy, CX + xN, groundAt(CX + xN), P.L1, P.L2);
  ik(o, 12, hx, hy, CX + xF, groundAt(CX + xF), P.L1, P.L2);
  const a = 0.03 * br;
  arms(o, P,
    lerp(0.14 + a, 0.55, tod), lerp(0.4 + a, 1.25, tod),
    lerp(0.0 + a, 0.35, tod), lerp(0.2 + a, 1.05, tod));
}

/* ── Walk & run ─────────────────────────────────────────────────────────── */

// Gait shape for run weight w (0 walk .. 1 run): stride, stance fraction, landing reach, foot lift.
function gaitShape(G, P, v, w) {
  const Sw = walkStride(P, v), Sr = runStride(P, v);
  const bw = 0.61 + 0.06 * P.tod, br = Math.min(0.36, (0.95 * P.L) / Sr);
  G.w = w;
  G.S = lerp(Sw, Sr, w);
  G.beta = lerp(bw, br, w);
  G.front = lerp(Sw * (bw * 0.5 + 0.03), Sr * br * 0.36, w);
  G.lift = P.L * lerp(0.13 + 0.07 * P.tod, 0.2 + 0.26 * sstep(1.5 * P.L, 6 * P.L, v), w); // slow jog: low heel
  G.back = -P.L * lerp(0.8, 0.78, w); // furthest a planted foot can trail before it has to slip
  return G;
}
// Swing path: the foot comes forward on an ease-in-out while it rises (peak lift early), then reaches
// down to the landing spot. In the run the lift is much higher: the heel folds up behind the hip, the knee
// drives through, the shin unfolds forward ("figure 4" at passing).
function swingE(s) {
  return smooth(s);
}
function swingLift(s, w) {
  return lerp(Math.sin(Math.PI * Math.pow(s, 0.8)), Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 0.85), w);
}

// Foot tracker. A planted foot is pinned to the ground odometer (exactly zero slip, even while stride and
// gait change); a swinging foot travels from where it actually lifted to the next landing spot.
const newFoot = () => ({ planted: false, plantX: 0, plantOdo: 0, liftX: 0, x: 0, y: 0 });
function stepFoot(f, u, G, odo, fresh) {
  if (u < G.beta) {
    if (fresh || !f.planted) { f.planted = true; f.plantOdo = odo; f.plantX = fresh ? G.front - u * G.S : f.x; }
    f.x = Math.max(f.plantX - (odo - f.plantOdo), G.back);
    f.y = 0;
  } else {
    if (fresh || f.planted) { f.planted = false; f.liftX = fresh ? G.front - G.beta * G.S : f.x; }
    const s = (u - G.beta) / (1 - G.beta);
    f.x = f.liftX + (G.front - f.liftX) * swingE(s);
    f.y = G.lift * swingLift(s, G.w);
  }
}

function gaitPose(o, P, ph, v, run, G, fN, fF) {
  const L = P.L, tod = P.tod, beta = G.beta;
  const vn = clamp(v / (4 * L), 0, 1.6);

  // Hip height: soft-min of what each planted foot allows (inverted pendulum), capped.
  // A lifted foot stops constraining smoothly (penalty grows with its lift), so there are no pops.
  const kL = L * (run ? 1.05 : 0.995); // run: the IK lets the toe leave a hair early at push-off
  const hN = Math.sqrt(Math.max(0, kL * kL - fN.x * fN.x)) + 8 * fN.y;
  const hF = Math.sqrt(Math.max(0, kL * kL - fF.x * fF.x)) + 8 * fF.y;
  let cap;
  if (run) cap = L * (0.93 - 0.04 * Math.cos(TAU * 2 * (ph - beta / 2)));
  else cap = L * (0.975 - 0.06 * tod - 0.025 * vn);
  const hip = softmin(softmin(hN, hF, 0.5), cap, 0.6);
  const hx = CX, hy = GROUND - hip;

  // Torso, head (head lags the bob a touch: overlapping action)
  let lean, tilt;
  if (run) {
    lean = 0.14 + 0.05 * vn + 0.02 * Math.cos(TAU * 2 * (ph - beta / 2));
    tilt = -0.55 * lean + 0.04 * Math.sin(TAU * 2 * (ph - 0.12));
  } else {
    lean = 0.05 + 0.05 * vn + 0.012 * Math.cos(TAU * 2 * ph) + tod * (0.05 + 0.06 * Math.sin(TAU * 2 * ph));
    tilt = -0.45 * lean + 0.03 * Math.sin(TAU * 2 * (ph - 0.1)) + tod * 0.12 * Math.sin(TAU * 2 * (ph - 0.2));
  }
  torso(o, P, hx, hy, lean, tilt, 0);
  ik(o, 8, hx, hy, hx + fN.x, groundAt(hx + fN.x) - fN.y, P.L1, P.L2);
  ik(o, 12, hx, hy, hx + fF.x, groundAt(hx + fF.x) - fF.y, P.L1, P.L2);

  // Arms counter-swing (near arm back when near foot lands). Forearm lags and flexes on the forward swing.
  let nu, nf, fu, ff;
  if (run) {
    const A = 0.48 + 0.08 * vn, base = 0.04 + lean * 0.3;
    const cN = Math.cos(TAU * (ph - 0.05)), cF = -cN;
    nu = base - A * cN; fu = base - A * cF;
    nf = nu + 1.15 + 0.25 * (0.5 - 0.5 * Math.cos(TAU * (ph - 0.1)));
    ff = fu + 1.15 + 0.25 * (0.5 - 0.5 * Math.cos(TAU * (ph + 0.5 - 0.1)));
  } else {
    // a clear back-swing, so the near arm doesn't linger along the spine at the back of the arc
    const A = 0.3 + 0.12 * vn, base = 0.06 + lean * 0.5;
    nu = base - A * Math.cos(TAU * (ph - 0.04));
    fu = base - A * Math.cos(TAU * (ph + 0.5 - 0.04));
    nf = nu + 0.14 + (0.28 + 0.16 * vn) * (0.5 - 0.5 * Math.cos(TAU * (ph - 0.1)));
    ff = fu + 0.14 + (0.28 + 0.16 * vn) * (0.5 - 0.5 * Math.cos(TAU * (ph + 0.5 - 0.1)));
  }
  if (tod > 0) {
    // Toddler: arms up and forward for balance, flapping a little with each step
    const w = Math.sin(TAU * 2 * ph);
    nu = lerp(nu, 1.35 + 0.12 * w, tod); nf = lerp(nf, 2.35 + 0.2 * w, tod);
    fu = lerp(fu, 1.1 - 0.12 * w, tod); ff = lerp(ff, 2.1 - 0.2 * w, tod);
  }
  arms(o, P, nu, nf, fu, ff);
}

/* ── Baby (age < ~1): sits when idle, crawls when moving ────────────────── */

function crawlStride(P, v) {
  return P.H * clamp(0.3 + 0.2 * Math.sqrt(Math.max(0, v) / P.H), 0.3, 0.6);
}

function sitPose(o, P, time, still) {
  const br = still ? 0 : Math.sin(time * TAU / 2.6);
  const look = still ? 0 : Math.sin(time * TAU / 5.3);
  const sway = still ? 0 : Math.sin(time * TAU / 3.9);
  const hx = CX - 2, hy = GROUND - 1.4;
  torso(o, P, hx, hy, -0.04 + 0.05 * sway, 0.14 * look + 0.06, 0.025 * br);
  fk(o, 8, hx, hy, 1.75, 1.25, P.L1, P.L2); // legs out in front, knees soft
  fk(o, 12, hx, hy, 1.62, 1.42, P.L1, P.L2);
  arms(o, P, 0.5 + 0.04 * br, 1.35, 0.35 + 0.04 * br, 1.15);
}

function crawlFoot(out, u, beta, S, front, liftH) {
  if (u < beta) { out[0] = front - u * S; out[1] = 0; return; }
  const s = (u - beta) / (1 - beta), back = front - beta * S;
  out[0] = back + (front - back) * smooth(s);
  out[1] = liftH * Math.sin(Math.PI * s);
}

// Diagonal crawl: near hand with far knee, then far hand with near knee. Hands and knees plant (no slide).
const tmpH = [0, 0];
function crawlPose(o, P, ph, v, rock = 0) {
  const S = crawlStride(P, v), beta = 0.68;
  const hipH = P.L1 * 0.95, shH = (P.A1 + P.A2) * 0.93;
  const Ls = P.spine - P.sho, dz = shH - hipH;
  const dx = Math.sqrt(Math.max(1, Ls * Ls - dz * dz));
  const bob = 0.35 * Math.cos(TAU * 2 * ph);
  const bx = CX - dx * 0.45, hx = bx + rock, hy = GROUND - hipH + bob * 0.6 + Math.abs(rock) * 0.25;
  const lean = Math.atan2(dx, dz + bob * 0.4);
  torso(o, P, hx, hy, lean, -lean + 0.85 + 0.08 * Math.sin(TAU * 2 * (ph - 0.15)), 0);
  const sx = o[25] - rock;
  const front = S * beta * 0.5, lift = P.H * 0.06;
  // knees (leg drawn hip -> knee on the floor -> foot trailing behind)
  for (const [i, u] of [[8, frac(ph + 0.55)], [12, frac(ph + 0.05)]]) {
    crawlFoot(tmpH, u, beta, S, front, lift);
    const kx = bx + tmpH[0] - 0.3, ky = GROUND - tmpH[1];
    const a = Math.atan2(kx - hx, ky - hy);
    o[i] = hx + Math.sin(a) * P.L1; o[i + 1] = hy + Math.cos(a) * P.L1;
    const sa = -1.72 + 0.35 * tmpH[1] / lift;
    o[i + 2] = o[i] + Math.sin(sa) * P.L2; o[i + 3] = o[i + 1] + Math.cos(sa) * P.L2;
  }
  // hands
  for (const [i, u] of [[16, frac(ph)], [20, frac(ph + 0.5)]]) {
    crawlFoot(tmpH, u, beta, S, front, lift);
    ik(o, i, o[i === 16 ? 25 : 27], o[i === 16 ? 26 : 28], sx + tmpH[0] + 0.4, GROUND - tmpH[1], P.A1, P.A2, -1);
  }
}

/* ── Jump (pure function of t) ──────────────────────────────────────────── */
// Grounded keys: [t, hip/L, lean, headTilt, footN x/L, footF x/L, armN up, armN fore, armF up, armF fore]
// Air keys:      [t, lean, headTilt, thighN, shinN, thighF, shinF, armN up, armN fore, armF up, armF fore]
const T_OFF = 0.17, T_LAND = 0.8;
const G_PRE = [
  [0.0, 0.975, 0.05, 0.0, 0.08, -0.04, 0.06, 0.25, -0.04, 0.14],
  [0.11, 0.64, 0.6, -0.4, 0.14, 0.02, -1.15, -0.85, -1.25, -0.95],
  [T_OFF, 0.965, 0.22, -0.15, -0.1, -0.22, 2.3, 2.55, 2.05, 2.35],
];
// Airborne: a forward stride leap, both arms reaching ahead (not straight up: at 30 px that reads as ears)
const A_KEYS = [
  [0.34, 0.14, -0.2, 1.05, 0.45, -0.4, -1.55, 2.4, 2.55, 2.15, 2.4],
  [0.52, 0.1, -0.25, 1.3, 0.35, -0.15, -1.35, 2.45, 2.6, 2.25, 2.45],
  [0.68, 0.16, -0.05, 0.75, 0.2, 0.5, 0.05, 1.75, 2.0, 1.5, 1.85],
];
const G_POST = [
  [T_LAND, 0.93, 0.18, -0.05, 0.24, 0.12, 1.45, 1.75, 1.25, 1.6],
  [0.88, 0.6, 0.55, -0.35, 0.2, 0.08, 1.05, 1.55, 0.9, 1.45],
  [1.0, 0.975, 0.05, 0.0, 0.1, -0.02, 0.06, 0.25, -0.04, 0.14],
];
const easeIO = smooth;
const easeIn = (t) => t * t;
const easeOut = (t) => 1 - (1 - t) * (1 - t);

function segment(keys, t, eases) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  const span = b[0] - a[0];
  const k = span > 0 ? (eases[i] || easeIO)(clamp((t - a[0]) / span, 0, 1)) : 0;
  return [a, b, k];
}
const kv = (a, b, k, j) => a[j] + (b[j] - a[j]) * k;

function groundedJump(o, P, keys, t, eases) {
  const [a, b, k] = segment(keys, t, eases);
  const L = P.L, hx = CX, hy = GROUND - kv(a, b, k, 1) * L;
  torso(o, P, hx, hy, kv(a, b, k, 2), kv(a, b, k, 3), 0);
  const fn = hx + kv(a, b, k, 4) * L, ffx = hx + kv(a, b, k, 5) * L;
  ik(o, 8, hx, hy, fn, groundAt(fn), P.L1, P.L2);
  ik(o, 12, hx, hy, ffx, groundAt(ffx), P.L1, P.L2);
  arms(o, P, kv(a, b, k, 6), kv(a, b, k, 7), kv(a, b, k, 8), kv(a, b, k, 9));
}

// Air key from a grounded key (so takeoff/touchdown poses match exactly)
const gAngles = newPose();
function airKeyFromGround(P, g) {
  groundedJump(gAngles, P, [g, g], g[0], []);
  const o = gAngles, hx = o[0], hy = o[1];
  return [g[0], g[2], g[3],
    Math.atan2(o[8] - hx, o[9] - hy), Math.atan2(o[10] - o[8], o[11] - o[9]),
    Math.atan2(o[12] - hx, o[13] - hy), Math.atan2(o[14] - o[12], o[15] - o[13]),
    g[6], g[7], g[8], g[9]];
}
function footDepth(P, k) {
  return Math.max(P.L1 * Math.cos(k[3]) + P.L2 * Math.cos(k[4]), P.L1 * Math.cos(k[5]) + P.L2 * Math.cos(k[6]));
}

const CROUCH = G_PRE[1]; // the loaded crouch: the charge builds up to it, the jump extends out of it
const preCharged = [[0, ...CROUCH.slice(1)], G_PRE[2]];

// pre: optional pre-takeoff keys (after a charge the jump starts already crouched, on the charged feet)
function jumpPose(o, P, t, height, pre) {
  if (t <= T_OFF) { if (pre) groundedJump(o, P, pre, t, [easeIn]); else groundedJump(o, P, G_PRE, t, [easeIO, easeIn]); return; }
  if (t >= T_LAND) { groundedJump(o, P, G_POST, t, [easeOut, easeIO]); return; }
  const k0 = airKeyFromGround(P, G_PRE[2]);
  const k1 = airKeyFromGround(P, G_POST[0]);
  const keys = [k0, A_KEYS[0], A_KEYS[1], A_KEYS[2], k1];
  const [a, b, k] = segment(keys, t, [easeOut, easeIO, easeIO, easeIn]);
  const s = (t - T_OFF) / (T_LAND - T_OFF);
  const y0 = GROUND - footDepth(P, k0), y1 = GROUND - footDepth(P, k1);
  const hx = CX, hy = lerp(y0, y1, s) - height * 4 * s * (1 - s);
  torso(o, P, hx, hy, kv(a, b, k, 1), kv(a, b, k, 2), 0);
  fk(o, 8, hx, hy, kv(a, b, k, 3), kv(a, b, k, 4), P.L1, P.L2);
  fk(o, 12, hx, hy, kv(a, b, k, 5), kv(a, b, k, 6), P.L1, P.L2);
  arms(o, P, kv(a, b, k, 7), kv(a, b, k, 8), kv(a, b, k, 9), kv(a, b, k, 10));
}
// In from the gait over the first 5%; out of the landing squash straight into the gait (no stop to stand)
const jumpWeight = (t) => sstep(0, 0.05, t) * (1 - sstep(0.885, 1, t));

/* ── Charge: anticipation before a jump (state.charge, the friction scroll) ── */

// Crouch a pose in place by cc (0..1) toward the loaded crouch: hip drops, torso pitches over the hip, head
// keeps looking ahead, arms draw back. Feet stay exactly where they are (legs re-solved), so it layers on
// any idle or gait without skating. dLean / dArm / dy add wobble or a bounce on top.
const ang = (x0, y0, x1, y1) => Math.atan2(x1 - x0, y1 - y0);
function crouchPose(o, P, cc, dLean, dArm, dy) {
  const hx = o[0], hip0 = GROUND - o[1];
  const lean0 = ang(o[0], -o[1], o[2], -o[3]) , tilt0 = ang(o[2], -o[3], o[6], -o[7]) - lean0;
  const nu = ang(o[25], o[26], o[16], o[17]), nf = ang(o[16], o[17], o[18], o[19]);
  const fu = ang(o[27], o[28], o[20], o[21]), ff = ang(o[20], o[21], o[22], o[23]);
  const hip = lerp(hip0, Math.min(hip0, CROUCH[1] * P.L), cc);
  const hy = GROUND - hip + dy;
  torso(o, P, hx, hy, lerp(lean0, CROUCH[2], cc) + dLean, lerp(tilt0, CROUCH[3], cc) - 0.5 * dLean, 0);
  ik(o, 8, hx, hy, o[10], o[11], P.L1, P.L2);
  ik(o, 12, hx, hy, o[14], o[15], P.L1, P.L2);
  arms(o, P, lerp(nu, CROUCH[6], cc) + dArm, lerp(nf, CROUCH[7], cc) + 1.3 * dArm,
    lerp(fu, CROUCH[8], cc) - dArm, lerp(ff, CROUCH[9], cc) - 1.3 * dArm);
}

/* ── Rendering ──────────────────────────────────────────────────────────── */

const f2 = (v) => Math.round(v * 100) / 100;
function limbs(o, face, near) {
  const X = (x) => f2(CX + (x - CX) * face), Y = f2;
  const k = near ? 8 : 12, e = near ? 16 : 20;
  return `M${X(o[0])} ${Y(o[1])}L${X(o[k])} ${Y(o[k + 1])}L${X(o[k + 2])} ${Y(o[k + 3])}`
    + `M${X(o[near ? 25 : 27])} ${Y(o[near ? 26 : 28])}L${X(o[e])} ${Y(o[e + 1])}L${X(o[e + 2])} ${Y(o[e + 3])}`;
}
function spine(o, face) {
  const X = (x) => f2(CX + (x - CX) * face);
  const yoke = Math.abs(o[27] - o[25]) + Math.abs(o[28] - o[26]) > 0.1
    ? `M${X(o[25])} ${f2(o[26])}L${X(o[27])} ${f2(o[28])}` : '';
  return `M${X(o[0])} ${f2(o[1])}L${X(o[2])} ${f2(o[3])}` + yoke;
}

const GHOSTS = [
  { dt: 0.075, op: 0.34, dx: 9 },
  { dt: 0.15, op: 0.21, dx: 18 },
  { dt: 0.225, op: 0.11, dx: 27 },
];

/** Stride length (viewBox units per full cycle, box at 1:1) for a state — lets a test page set an exact phase. */
export function figureStride(state) {
  const P = proportions({}, Math.max(0, state.age || 0));
  const runW = state.mode === 'run' ? 1 : sstep(RUN_FROM * P.L, RUN_FULL * P.L, state.speed || 0);
  return lerp(walkStride(P, state.speed || 0), runStride(P, state.speed || 0), runW);
}

export function createFigure(svgEl) {
  svgEl.innerHTML = '';
  const mk = (tag, attrs, parent = svgEl) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  };
  const ghostEls = GHOSTS.map(() => {
    const g = mk('g', { opacity: 0, display: 'none' });
    return { g, path: mk('path', {}, g), head: mk('circle', {}, g), on: false };
  });
  const far = mk('path', { 'stroke-opacity': FAR_OPACITY });
  const body = mk('path', {});
  const head = mk('circle', {});

  // Box scale (CSS px per viewBox unit) and the globe's radius, measured off the frame loop. The box may be
  // scaled with the globe: distances, speeds and jump heights arrive in CSS px and are converted to units,
  // and the stroke is compensated so the visible line weight stays ~1.5-1.75 CSS px.
  let pxPerUnit = 1, globePx = 0;
  const globeEl = typeof document.querySelector === 'function' ? document.querySelector('[data-timeline-globe]') : null;
  const applyGeo = () => { groundR = (globePx > 0 ? globePx * (95 / 200) : 80) / pxPerUnit; };
  const r0 = svgEl.getBoundingClientRect?.(), g0 = globeEl?.getBoundingClientRect?.();
  if (r0 && r0.width > 0) pxPerUnit = r0.width / 32;
  if (g0 && g0.width > 0) globePx = g0.width;
  applyGeo();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        const w = e.contentRect.width;
        if (!(w > 0)) continue;
        if (e.target === svgEl) pxPerUnit = w / 32; else globePx = w;
      }
      applyGeo();
    });
    ro.observe(svgEl);
    if (globeEl) ro.observe(globeEl);
  }

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let still = !!reduce?.matches;
  reduce?.addEventListener?.('change', (e) => { still = e.matches; });

  const P = {}, PG = {};
  const pBabyA = newPose(), pBabyB = newPose();
  const pStand = newPose(), pGait = newPose(), pRun = newPose(), pJump = newPose(), pOut = newPose(), pG = newPose();
  const G = {}, footN = newFoot(), footF = newFoot();
  let jumpEnd = -1e9;
  let odo = 0, cLatch = 0, latchDist = 0, lastJumpT = -1, jc = 0, capN = 0.14, capF = 0.02;
  let inited = false, phase = 0, lastDist = 0, lastTime = 0, runW = 0, face = 1, back = 0, sw = 0;

  function draw(o, f, pathEl, farEl, headEl) {
    if (farEl) {
      farEl.setAttribute('d', limbs(o, f, false));
      pathEl.setAttribute('d', spine(o, f) + limbs(o, f, true));
    } else {
      pathEl.setAttribute('d', spine(o, f) + limbs(o, f, true) + limbs(o, f, false));
    }
    headEl.setAttribute('cx', f2(CX + (o[6] - CX) * f));
    headEl.setAttribute('cy', f2(o[7]));
    headEl.setAttribute('r', f2(o[24]));
  }

  return {
    update(state) {
      const age = clamp(state.age || 0, 0, 40);
      proportions(P, age);
      const k = 1 / pxPerUnit; // CSS px -> viewBox units
      const dist = (state.dist || 0) * k, time = state.time || 0;
      const jump = still ? null : state.jump;
      // Airborne distance is not walking: the feet don't step, and the speed the jump leaves behind in the
      // driver's smoothed state.speed is faded back in over ~0.4 s after landing (no sprint out of a landing).
      const airborne = !!(state.jump && state.jump.t > 0 && state.jump.t < 1);
      if (airborne) jumpEnd = time;
      const v = Math.max(0, state.speed || 0) * k * (airborne ? 0 : sstep(0.05, 0.4, time - jumpEnd));

      // Charge (0..1) builds during the friction before a jump. The driver reports 0 while the reader waits
      // at the very start of the jump window, so hold the last charge until the walker actually moves on.
      const cIn = still ? 0 : clamp(state.charge || 0, 0, 1);
      if (cIn > 0) { cLatch = cIn; latchDist = state.dist || 0; }
      else if (!jump && Math.abs((state.dist || 0) - latchDist) > 1.5) cLatch = 0;
      const charge = cIn > 0 ? cIn : jump ? 0 : cLatch;

      // Run weight: requested mode, or fast scrolling (eased over ~0.3 s)
      const runTarget = state.mode === 'run' ? 1 : sstep(RUN_FROM * P.L, RUN_FULL * P.L, v);
      const strideNow = () => lerp(lerp(walkStride(P, v), runStride(P, v), runW), crawlStride(P, v), P.baby);
      const S = strideNow();
      let fresh = !inited;
      const dt = clamp(time - lastTime, 0, 0.1);
      if (!inited) {
        inited = true; runW = runTarget; phase = dist / strideNow();
      } else {
        runW += (runTarget - runW) * (1 - Math.exp(-dt / 0.3));
        const dd = dist - lastDist;
        const raw = Math.abs(dd) / S;
        const adv = dt > 0 ? Math.min(raw, lerp(maxCadence(P, runW), 3.2, P.baby) * dt) : raw;
        if (!airborne) {
          phase += adv;
          odo += Math.abs(dd);
          if (raw > 0.5 || adv > 0.25) fresh = true; // a jump in the data (anchor link, tab switch): re-seat the feet
        }
        // Turn around when walking back (scrolling up) for a moment; never mid-jump
        if (!jump && dt > 0) {
          back = clamp(back + (dd < -0.05 ? dt : dd > 0.05 ? -dt : 0) * 4, 0, 1);
          const target = back > 0.6 ? -1 : back < 0.2 ? 1 : face > 0 ? 1 : -1;
          face += (target - face) * (1 - Math.exp(-dt / 0.07));
          if (Math.abs(face - target) < 0.01) face = target;
        }
      }
      lastDist = dist; lastTime = time;
      const ph = still ? 0.12 : phase;

      // Idle <-> moving
      const amp = still ? 1 : sstep(0.05 * P.L, 0.9 * P.L, v);
      const vg = still ? lerp(2, 6, runW) * P.L : v;
      gaitShape(G, P, vg, runW);
      stepFoot(footN, frac(ph), G, odo, fresh || still);
      stepFoot(footF, frac(ph + 0.5), G, odo, fresh || still);
      gaitPose(pGait, P, ph, vg, false, G, footN, footF);
      if (runW > 0.001) { gaitPose(pRun, P, ph, vg, true, G, footN, footF); lerpPose(pGait, pGait, pRun, runW); }
      // Idle stance keeps the feet where the last steps put them (no sliding when he stops), within reason
      const lo = -0.3 * P.L, hi = 0.34 * P.L, sep = lerp(0.42, 0.2, P.tod) * P.L; // relaxed, legs apart
      // (feet straddle the hip, at least `sep` apart: a relaxed stance, not a "1" with a head)
      const xN0 = clamp(footN.x, lo, hi), xF0 = clamp(footF.x, lo, hi);
      const m = clamp((xN0 + xF0) / 2, -0.05 * P.L, 0.08 * P.L);
      const d = Math.abs(xN0 - xF0) < sep ? (xN0 >= xF0 ? sep / 2 : -sep / 2) : (xN0 - xF0) / 2;
      const xN = m + d, xF = m - d;
      standPose(pStand, P, time, still, xN, xF);
      lerpPose(pOut, pStand, pGait, amp);
      if (amp > 0 && amp < 1) {
        // re-solve the legs so the blend never shortens them
        ik(pOut, 8, pOut[0], pOut[1], pOut[10], pOut[11], P.L1, P.L2);
        ik(pOut, 12, pOut[0], pOut[1], pOut[14], pOut[15], P.L1, P.L2);
      }
      // Anticipation. Child/adult: the crouch deepens with charge, arms draw back, a small pumping bounce
      // near the end. Baby: sits up onto hands and knees, rocks, pushes up to stand wobbling, then crouches.
      const babyUp = sstep(0.6, 0.8, charge); // baby: how far he has got up off the floor
      if (charge > 0) {
        const cc = lerp(sstep(0.03, 0.95, charge), sstep(0.8, 1, charge), P.baby);
        const near1 = sstep(0.82, 1, charge), s = P.L / 24;
        const pump = 0.5 - 0.5 * Math.cos(time * TAU * 2.3);
        const wob = P.baby * sstep(0.6, 0.72, charge) * (1 - sstep(0.85, 1, charge));
        const wl = Math.sin(time * TAU * 1.9), wa = Math.sin(time * TAU * 1.9 + 1.3);
        crouchPose(pOut, P, cc, wob * 0.13 * wl, wob * 0.35 * wa + 0.1 * near1 * (pump - 0.5),
          0.55 * s * near1 * pump + wob * 0.4 * Math.abs(wl));
      }
      if (P.baby > 0.001 && babyUp < 1) {
        const kneel = Math.max(amp, sstep(0.02, 0.2, charge));
        const rock = sstep(0.15, 0.35, charge) * P.H * 0.07 * Math.sin(time * TAU * 1.5);
        sitPose(pBabyA, P, time, still);
        crawlPose(pBabyB, P, ph, still ? P.H : v, rock);
        lerpPose(pBabyA, pBabyA, pBabyB, kneel);
        lerpPose(pOut, pOut, pBabyA, P.baby * (1 - babyUp));
      }

      let ghostsOn = false;
      if (jump && jump.t > 0 && jump.t < 1) {
        // Walking back through a gap (facing left) plays the jump from its far end, so it is still a jump
        const rev = face < 0;
        const t = rev ? 1 - clamp(jump.t, 0, 1) : clamp(jump.t, 0, 1), h = Math.max(0, jump.height || 0) * k;
        if (lastJumpT < 0) {
          // jump starts: if it was charged, take off from that crouch, on the feet it was standing on;
          // if it is entered from its far end (scrolling back), it ends in the crouch the friction resumes from
          jc = cLatch > 0.5 || t > 0.5 ? 1 : 0;
          capN = (pOut[10] - CX) / P.L; capF = (pOut[14] - CX) / P.L;
        }
        lastJumpT = t;
        let pre = null;
        if (jc) { pre = preCharged; pre[0][4] = clamp(capN, -0.3, 0.35); pre[0][5] = clamp(capF, -0.3, 0.35); }
        jumpPose(pJump, P, t, h, pre);
        lerpPose(pOut, pOut, pJump, jc ? 1 - sstep(0.885, 1, t) : jumpWeight(t));
        // Chronophotograph trail: earlier instants of the same jump, younger, left behind in space
        const ageA = Math.max(0, (jump.from ?? 2000) - 2000), ageB = Math.max(0, (jump.to ?? 2000) - 2000);
        const span = ageB - ageA;
        const fadeIn = sstep(T_OFF - 0.04, T_OFF + 0.08, t), fadeOut = 1 - sstep(T_LAND - 0.1, T_LAND + 0.04, t);
        GHOSTS.forEach((gh, i) => {
          const tk = t - gh.dt, ge = ghostEls[i];
          const op = gh.op * fadeIn * fadeOut * sstep(T_OFF - 0.08, T_OFF, tk);
          if (op > 0.005) {
            const ak = span ? clamp(age - (rev ? -1 : 1) * span * gh.dt, Math.min(ageA, ageB), Math.max(ageA, ageB)) : age;
            proportions(PG, ak);
            jumpPose(pG, PG, tk, h, pre);
            for (let j = 0; j < 24; j += 2) pG[j] -= gh.dx;
            pG[25] -= gh.dx; pG[27] -= gh.dx;
            draw(pG, face, ge.path, null, ge.head);
            ge.g.setAttribute('opacity', f2(op));
            if (!ge.on) { ge.g.setAttribute('display', 'inline'); ge.on = true; }
            ghostsOn = true;
          } else if (ge.on) { ge.g.setAttribute('display', 'none'); ge.on = false; }
        });
      }
      if (!jump || !(jump.t > 0 && jump.t < 1)) {
        // a jump scrubbed back to its start ends in the crouch: stay loaded until the walker moves on
        if (lastJumpT >= 0 && lastJumpT < 0.5) { cLatch = 1; latchDist = state.dist || 0; }
        lastJumpT = -1;
      }
      if (!ghostsOn) ghostEls.forEach((ge) => { if (ge.on) { ge.g.setAttribute('display', 'none'); ge.on = false; } });

      // Stroke: same visual weight at every age (slightly finer on the baby so the small head stays open),
      // in CSS px whatever the box scale: 1.5 at 1:1, up to ~1.75 when the figure is drawn bigger
      const css = (1.5 + 0.25 * sstep(1, 1.6, pxPerUnit)) * lerp(0.87, 1, sstep(0, 6, age));
      const w = Math.round((css / pxPerUnit) * 1000) / 1000;
      if (w !== sw) { sw = w; svgEl.setAttribute('stroke-width', w); }

      draw(pOut, face, body, far, head);
    },
  };
}
