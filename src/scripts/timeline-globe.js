/**
 * Timeline globe — line-art Earth the walker stands on.
 *
 * CONTRACT (shared with timeline.js and timeline-figure.js — keep stable):
 *   createGlobe(svgEl) -> { update(state) }
 *   svgEl: <svg viewBox="0 0 200 200" overflow="visible">, sphere centred at (100,100), radius 95.
 *   The walker's feet touch the top of the sphere (100, 5).
 *   update(state) gets the same state object as the figure (see timeline-figure.js), every frame.
 *
 * ROTATION — optional state.turn (number, revolutions, continuous; same at every viewport size):
 *   The disc centre shows (lon0 + 360 * turn, lat0), with lon0 = 0 (Greenwich) and lat0 = 28 N (variant A).
 *   - turn = 0 faces longitude 0 (Europe + Africa; same view as reduced motion).
 *   - turn > 0 turns the Earth eastward: the face slides left, east comes into view (he walks east).
 *   - to face longitude `lon`:  turn = lon / 360 + k   (k = any whole number of extra revolutions).
 *     The axis leans 23.4 deg (north pole toward the upper left), so the column right under his feet runs
 *     east of the centre meridian: at y = 40 (of 200) it shows (lon + 31, 61 N), at y = 60 (lon + 15, 50 N).
 *   If state.turn is not a number, it falls back to state.dist (px walked, so it differs per viewport).
 *   Either way it only renders when the value changes: no idle work, no drift.
 *
 * Reduced motion: static view (turn 0).
 *
 * Rendering: true orthographic 3D on a solid disc in the page colour (nothing shows through).
 *   Natural Earth 50m coastlines (timeline-globe-data.js, built by scripts/generate-globe-data.cjs)
 *   + a 30 deg graticule, clipped exactly at the horizon; the back hemisphere is hidden.
 *   Lines fade toward the limb (soft sphere shading); the limb is a fixed crisp circle,
 *   so its top stays exactly at (100, 5) whatever the rotation. Line weights are in screen px.
 *   Cost: ~0.1 ms JS per render in a hot loop, ~0.2-0.5 ms per frame in situ (incl. 4 `d` writes).
 *
 * Variants (pick with VARIANT):
 *   A  spin  (recommended) Earth turns about its own axis, tilted 23.4 deg and pitched 28 deg toward
 *            the viewer (Arctic + Europe visible). The face slides left as he walks right, so the world
 *            passes under him: he walks east.
 *   B  roll  Treadmill ball: turns about a fixed screen axis so the ground at his feet moves back at
 *            exactly his walking speed. Feet stay planted, but the continents tumble (Africa on its side
 *            after a quarter turn), so it reads as a ball with a map, not as Earth.
 *   C  sun   A + fixed sunlight from the upper left: the lower-right crescent dims, continents come out
 *            of shade as they turn. More volume on retina; at 1x the dim side gets faint.
 */

import { LAND, Q } from './timeline-globe-data.js';

const NS = 'http://www.w3.org/2000/svg';
const CX = 100, CY = 100, R = 95;
const DEG = Math.PI / 180;

// lon0/lat0: point facing the viewer at turn 0. roll: lean of the polar axis (deg, + = north pole leans right).
// mode 'spin': turns about the Earth's own polar axis (dir -1 = surface slides left, i.e. the walker heads east).
// mode 'roll': turns about a fixed screen axis tilted `tilt` deg from the view axis (treadmill ball).
// ground: surface speed (px) per px walked, at the reference point (face centre for spin, feet for roll).
const VARIANTS = {
  A: { mode: 'spin', lon0: 0, lat0: 28, roll: -23.4, dir: -1, ground: 0.909 }, // ground: only for the state.dist fallback
  B: { mode: 'roll', lon0: -9, lat0: 22, roll: 0, tilt: 28, ground: 1 },
  C: { mode: 'spin', lon0: 0, lat0: 28, roll: -23.4, dir: -1, ground: 0.62,
    style: { light: [-0.55, 0.5, 0.67], rimZ: 0.12, rimFade: 0.4 } },
};
const VARIANT = 'A';

const STYLE = {
  back: 'hidden',         // 'hidden' | 'grid' (faint back graticule only) | 'faint' (back graticule + coastlines)
  land: true,
  limb: { opacity: 0.22, width: 1 },
  coast: { opacity: 0.26, width: 0.8 },
  grid: { opacity: 0.09, width: 0.75 },
  backOpacity: 0.035,
  rimZ: 0.3,              // lines fade where P.light < rimZ (near the limb); 0 = no fade
  light: [0, 0, 1],       // fade direction (view space); tilt it for a lit side / night side
  rimFade: 0.45,          // opacity factor in that rim band
  gridStep: 30,           // deg between meridians / parallels
  gridPoleCut: 10,        // stop meridians this many deg before the poles (keeps the pole from knotting)
};

// ---------- geometry (built once) ----------
function toXYZ(lon, lat, out, i) {
  const l = lon * DEG, b = lat * DEG, cb = Math.cos(b);
  out[i] = cb * Math.cos(l); out[i + 1] = cb * Math.sin(l); out[i + 2] = Math.sin(b);
}
// A "layer" = many polylines packed in one Float32Array of xyz, with start offsets (in points).
function packLines(lines) {
  let n = 0;
  for (const l of lines) n += l.length / 2;
  const xyz = new Float32Array(n * 3), starts = new Uint32Array(lines.length + 1);
  let k = 0;
  lines.forEach((l, li) => {
    starts[li] = k;
    for (let i = 0; i < l.length; i += 2, k++) toXYZ(l[i], l[i + 1], xyz, k * 3);
  });
  starts[lines.length] = k;
  return { xyz, starts, count: lines.length };
}
function decodeLand() {
  return LAND.map((f) => {
    const out = new Array(f.length);
    let x = 0, y = 0;
    for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; out[i] = x / Q; out[i + 1] = y / Q; }
    return out;
  });
}
function graticule(step, poleCut) {
  // sampled every 8 deg: < 0.2 px from the true circle at 170 px, and ~40% fewer points than 5 deg
  const lines = [];
  const lim = 90 - poleCut, n = Math.ceil((2 * lim) / 8);
  for (let lon = -180; lon < 180; lon += step) {
    const l = [];
    for (let i = 0; i <= n; i++) l.push(lon, -lim + (2 * lim * i) / n);
    lines.push(l);
  }
  for (let lat = -90 + step; lat < 90; lat += step) {
    const l = [];
    for (let lon = -180; lon <= 180; lon += 8) l.push(lon, lat);
    lines.push(l);
  }
  return lines;
}

const GEO = {};
function geometry(style) {
  const key = `${style.gridStep}/${style.gridPoleCut}`;
  GEO.land ||= packLines(decodeLand());
  GEO[key] ||= packLines(graticule(style.gridStep, style.gridPoleCut));
  return { land: GEO.land, grid: GEO[key] };
}

// ---------- rotation ----------
// Earth frame: x -> (lon 0, lat 0), y -> (lon 90E), z -> north.  View frame: X right, Y up, Z toward viewer.
function mul(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
const rotX = (t) => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotZ = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
function rotAxis(ax, ay, az, t) {
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  return [
    c + ax * ax * C, ax * ay * C - az * s, ax * az * C + ay * s,
    ay * ax * C + az * s, c + ay * ay * C, ay * az * C - ax * s,
    az * ax * C - ay * s, az * ay * C + ax * s, c + az * az * C,
  ];
}
// Base attitude: (lon0, lat0) faces the viewer, north up, then lean by roll.
function baseAttitude(v) {
  // earth -> view with lon0 facing, north up: X = east(lon0+90), Y = north, Z = (lon0, 0)
  const l = v.lon0 * DEG;
  const face = [
    -Math.sin(l), Math.cos(l), 0,
    0, 0, 1,
    Math.cos(l), Math.sin(l), 0,
  ];
  return mul(rotZ(-v.roll * DEG), mul(rotX(v.lat0 * DEG), face));
}

// Attitude for a spin of `turn` revolutions. Spin mode: facing longitude = lon0 + 360 * turn
// (turn > 0 = eastward = the face slides left). Roll mode: turn revolutions about the roll axis.
function attitudeTurn(v, turn) {
  const M0 = baseAttitude(v);
  if (v.mode === 'spin') return mul(M0, rotZ(-2 * Math.PI * turn));
  // roll: axis in the Y-Z plane, tilted from the view axis toward -Y, so top + face both move left
  const t = v.tilt * DEG;
  return mul(rotAxis(0, -Math.sin(t), Math.cos(t), 2 * Math.PI * turn), M0);
}

// Fallback when the driver gives no state.turn: turn from px walked (depends on viewport size).
function distToTurn(v, dist, radiusPx) {
  if (v.mode === 'spin') return (-v.dir * dist * v.ground) / (radiusPx * Math.max(0.2, Math.cos(v.lat0 * DEG)) * 2 * Math.PI);
  return (dist * v.ground) / (radiusPx * Math.cos(v.tilt * DEG) * 2 * Math.PI);
}

// ---------- projection to path strings ----------
// Bands: 0 = back (Z <= 0), 1 = dim (front, P.L < tau), 2 = core (P.L >= tau).
// With L = view axis this is a soft fade toward the limb; with L tilted it reads as light from one side.
// Each polyline is split exactly where it crosses a band edge; crossings at Z = 0 land on the limb circle.
// Paths are written in tenths of a viewBox unit as integers (they live in a <g transform="scale(.1)">):
// integer -> string is much cheaper than formatting decimals, and 0.1 unit precision keeps motion smooth.
const SX = CX * 10, SY = CY * 10, SR = R * 10;
function project(M, layer, L, tau, wantBack, out) {
  const { xyz, starts, count } = layer;
  const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
  const lx = L[0], ly = L[1], lz = L[2];
  let s0 = '', s1 = '', s2 = '';
  for (let li = 0; li < count; li++) {
    const a = starts[li], b = starts[li + 1];
    let pX = 0, pY = 0, pZ = 0, pW = 0, pb = -1, cb = -1;
    for (let k = a; k < b; k++) {
      const i = k * 3, x = xyz[i], y = xyz[i + 1], z = xyz[i + 2];
      const Z = m6 * x + m7 * y + m8 * z;
      if (Z <= 0 && pb === 0 && !wantBack) { pZ = Z; continue; } // hidden run: nothing to draw yet
      const X = m0 * x + m1 * y + m2 * z, Y = m3 * x + m4 * y + m5 * z;
      const W = lx * X + ly * Y + lz * Z;
      const band = Z <= 0 ? 0 : W < tau ? 1 : 2;
      if (pb >= 0 && band !== pb) {
        if (pb === 0 && !wantBack) {
          // previous point was skipped above: recompute its projection for the crossing
          const j = i - 3, qx = xyz[j], qy = xyz[j + 1], qz = xyz[j + 2];
          pX = m0 * qx + m1 * qy + m2 * qz; pY = m3 * qx + m4 * qy + m5 * qz;
          pW = lx * pX + ly * pY + lz * pZ;
        }
        // band edges crossed by this segment, in order along it
        let t1 = 2, t2 = 2;
        if ((pZ > 0) !== (Z > 0)) t1 = pZ / (pZ - Z);
        if ((pW < tau) !== (W < tau)) t2 = (tau - pW) / (W - pW);
        if (t2 < t1) { const tt = t1; t1 = t2; t2 = tt; }
        cb = pb;
        for (let e = 0; e < 2; e++) {
          const t = e ? t2 : t1;
          if (t > 1) break;
          let hx = pX + (X - pX) * t, hy = pY + (Y - pY) * t, hz = pZ + (Z - pZ) * t;
          const hn = Math.hypot(hx, hy, hz) || 1; hx /= hn; hy /= hn; hz /= hn;
          // band just after this edge
          const nZ = hz + (Z - pZ) * 1e-4, nW = lx * hx + ly * hy + lz * hz + (W - pW) * 1e-4;
          const nb = nZ <= 0 ? 0 : nW < tau ? 1 : 2;
          if (nb === cb) continue;
          const p = ((SX + SR * hx + 0.5) | 0) + ' ' + ((SY - SR * hy + 0.5) | 0);
          if (cb === 2) s2 += 'L' + p; else if (cb === 1) s1 += 'L' + p; else if (wantBack) s0 += 'L' + p;
          if (nb === 2) s2 += 'M' + p; else if (nb === 1) s1 += 'M' + p; else if (wantBack) s0 += 'M' + p;
          cb = nb;
        }
      }
      // continue the pen if we were already in this band (directly or via an edge point)
      const p = (pb === band || cb === band ? 'L' : 'M') + ((SX + SR * X + 0.5) | 0) + ' ' + ((SY - SR * Y + 0.5) | 0);
      if (band === 2) s2 += p; else if (band === 1) s1 += p; else if (wantBack) s0 += p;
      pb = band; cb = -1; pX = X; pY = Y; pZ = Z; pW = W;
    }
  }
  out[0] = s0; out[1] = s1; out[2] = s2;
  return out;
}

// ---------- component ----------
// opts (optional, for tuning): { variant, params, style } override VARIANT / VARIANTS / STYLE.
export function createGlobe(svgEl, opts = {}) {
  const v = { ...VARIANTS[opts.variant || VARIANT], ...(opts.params || {}) };
  const style = { ...STYLE, ...(v.style || {}), ...(opts.style || {}) };
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const geo = geometry(style);
  const tau = style.rimZ > 0 ? style.rimZ : -2;
  const L = (() => { const l = style.light || [0, 0, 1], n = Math.hypot(l[0], l[1], l[2]); return [l[0] / n, l[1] / n, l[2] / n]; })();

  svgEl.innerHTML = '';
  const el = (tag, attrs, parent = svgEl) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, String(attrs[k]));
    parent.appendChild(e);
    return e;
  };
  // solid body: a disc in the page colour, so nothing behind the globe shows through
  const disc = el('circle', { cx: CX, cy: CY, r: R, stroke: 'none' });
  disc.style.setProperty('fill', 'var(--color-surface, #f0efeb)');
  const group = el('g', { transform: 'scale(0.1)' });
  const line = (opacity, width, tag = 'path', parent = group) => el(tag, {
    fill: 'none', stroke: 'black', 'stroke-opacity': Math.round(opacity * 1000) / 1000, 'stroke-width': width,
    'vector-effect': 'non-scaling-stroke', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }, parent);
  const gridBack = style.back !== 'hidden';
  const landBack = style.back === 'faint' && style.land;
  const fade = style.rimZ > 0 ? style.rimFade : 1;
  // paint order: disc, back, grid (rim, core), land (rim, core), limb
  const els = {
    grid: [gridBack ? line(style.backOpacity, style.grid.width) : null,
      line(style.grid.opacity * fade, style.grid.width), line(style.grid.opacity, style.grid.width)],
    land: style.land ? [landBack ? line(style.backOpacity * 1.4, style.coast.width) : null,
      line(style.coast.opacity * fade, style.coast.width), line(style.coast.opacity, style.coast.width)] : null,
  };
  const limb = line(style.limb.opacity, style.limb.width, 'circle', svgEl);
  limb.setAttribute('cx', String(CX)); limb.setAttribute('cy', String(CY)); limb.setAttribute('r', String(R));

  // rendered radius in px (only for the state.dist fallback); read on resize only, never per frame
  let radiusPx = 81;
  let turn = NaN;

  const buf = ['', '', ''];
  const set = (e, d) => { if (e) e.setAttribute('d', d); };
  function render(T) {
    turn = T;
    const M = attitudeTurn(v, T);
    project(M, geo.grid, L, tau, gridBack, buf);
    set(els.grid[0], buf[0]); set(els.grid[1], buf[1]); set(els.grid[2], buf[2]);
    if (els.land) {
      project(M, geo.land, L, tau, landBack, buf);
      set(els.land[0], buf[0]); set(els.land[1], buf[1]); set(els.land[2], buf[2]);
    }
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w > 0 && Math.abs((w * R) / 200 - radiusPx) > 0.5) { radiusPx = (w * R) / 200; turn = NaN; }
    }).observe(svgEl);
  }

  render(0);
  return {
    update(state) {
      if (reduced) return; // static Europe/Africa view
      // state.turn (revolutions, viewport-independent) wins; else fall back to px walked
      const T = typeof state.turn === 'number' && Number.isFinite(state.turn) ? state.turn : distToTurn(v, state.dist || 0, radiusPx);
      if (!(Math.abs(T - turn) < 2e-5)) render(T); // stopped -> no work, no drift
    },
  };
}
