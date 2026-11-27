#!/usr/bin/env node
/**
 * Generates src/scripts/timeline-globe-data.js: simplified world coastlines for the timeline globe.
 *
 * Source: Natural Earth 1:50m land (public domain), as TopoJSON from the `world-atlas` npm package.
 * (50m, simplified, stays smooth up to the 260 px globe; 110m gets visibly angular above ~170 px.)
 * The package is NOT a dependency of this repo. Install it in a scratch dir and pass the file path:
 *
 *   mkdir -p /tmp/geo && (cd /tmp/geo && npm i world-atlas@2)
 *   node scripts/generate-globe-data.cjs /tmp/geo/node_modules/world-atlas/land-50m.json
 *
 * Pipeline: decode TopoJSON arcs -> land rings -> drop antimeridian seam segments (fake vertical lines)
 * -> Douglas-Peucker on the unit sphere (chord tolerance, so it is correct near the poles)
 * -> drop islands too small to read on a ~170 px globe -> quantise to 0.1 deg, delta-encode.
 *
 * Output format (see decode in timeline-globe.js): LAND is an array of open polylines,
 * each a flat int array [lon0, lat0, dlon1, dlat1, ...] in tenths of a degree.
 */
const fs = require('node:fs');
const path = require('node:path');

const SRC = process.argv[2];
const OUT = process.argv[3] || path.join(__dirname, '..', 'src', 'scripts', 'timeline-globe-data.js');
const TOL_DEG = +(process.env.TOL || 0.3);   // simplification tolerance (great-circle deg)
const MIN_EXTENT_DEG = +(process.env.MIN_EXTENT || 3.2); // drop polylines whose extent is smaller
const Q = 10;                                  // quantisation: 1/Q degree
if (!SRC) { console.error('usage: generate-globe-data.cjs <land-50m.json> [out.js]'); process.exit(1); }

const topo = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;

// 1. Decode delta-encoded quantised arcs.
const arcs = topo.arcs.map((arc) => {
  let x = 0, y = 0;
  return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; });
});
const arcPoints = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());

// 2. Rings of the land MultiPolygon(s).
const rings = [];
for (const geom of topo.objects.land.geometries) {
  const polys = geom.type === 'MultiPolygon' ? geom.arcs : [geom.arcs];
  for (const poly of polys) for (const ring of poly) {
    const pts = [];
    for (const a of ring) { const p = arcPoints(a); pts.push(...(pts.length ? p.slice(1) : p)); }
    rings.push(pts);
  }
}

// 3. Split rings into polylines at antimeridian seam segments (both ends on +-180).
const onSeam = ([lon]) => Math.abs(Math.abs(lon) - 180) < 0.02;
const lines = [];
for (const ring of rings) {
  let cur = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (cur.length && onSeam(cur[cur.length - 1]) && onSeam(p) && Math.abs(cur[cur.length - 1][1] - p[1]) > 1e-6) {
      if (cur.length > 1) lines.push(cur);
      cur = [];
    }
    cur.push(p);
  }
  if (cur.length > 1) lines.push(cur);
}

// 4. Douglas-Peucker on the unit sphere.
const toV = ([lon, lat]) => {
  const l = (lon * Math.PI) / 180, b = (lat * Math.PI) / 180;
  return [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
// angular distance of p from the great-circle arc a-b
function arcDist(p, a, b) {
  const n = cross(a, b), nn = norm(n);
  if (nn < 1e-12) return Math.acos(Math.min(1, Math.max(-1, dot(p, a))));
  const d = Math.abs(Math.asin(Math.min(1, dot(p, n) / nn)));
  // outside the segment span: distance to nearest endpoint
  const inA = dot(cross(a, p), n) >= 0, inB = dot(cross(p, b), n) >= 0;
  if (inA && inB) return d;
  return Math.min(Math.acos(Math.min(1, dot(p, a))), Math.acos(Math.min(1, dot(p, b))));
}
function simplify(pts, tol) {
  const v = pts.map(toV);
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const closed = norm(sub(v[0], v[v.length - 1])) < 1e-9;
  const stack = [];
  if (closed && pts.length > 3) {
    // split a closed ring at its farthest point from the start so DP has a real chord
    let far = 1, fd = -1;
    for (let i = 1; i < v.length - 1; i++) { const d = norm(sub(v[i], v[0])); if (d > fd) { fd = d; far = i; } }
    keep[far] = 1; stack.push([0, far], [far, v.length - 1]);
  } else stack.push([0, v.length - 1]);
  while (stack.length) {
    const [i, j] = stack.pop();
    let md = -1, mi = -1;
    for (let k = i + 1; k < j; k++) { const d = arcDist(v[k], v[i], v[j]); if (d > md) { md = d; mi = k; } }
    if (md > tol) { keep[mi] = 1; stack.push([i, mi], [mi, j]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const tol = (TOL_DEG * Math.PI) / 180;

// 5. Simplify, drop small pieces.
const extentDeg = (pts) => {
  const v = pts.map(toV); let m = 0;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) m = Math.max(m, norm(sub(v[i], v[j])));
  return (2 * Math.asin(Math.min(1, m / 2)) * 180) / Math.PI;
};
const out = [];
let nPts = 0;
for (const l of lines) {
  if (extentDeg(l) < MIN_EXTENT_DEG) continue;
  const s = simplify(l, tol);
  if (s.length < 3 && extentDeg(s) < MIN_EXTENT_DEG * 2) continue;
  // quantise + delta encode
  const flat = [];
  let px = 0, py = 0;
  for (let i = 0; i < s.length; i++) {
    const qx = Math.round(s[i][0] * Q), qy = Math.round(s[i][1] * Q);
    if (i && qx === px && qy === py) continue;
    flat.push(i ? qx - px : qx, i ? qy - py : qy);
    px = qx; py = qy;
  }
  if (flat.length >= 4) { out.push(flat); nPts += flat.length / 2; }
}

const body = out.map((f) => `[${f.join(',')}]`).join(',\n');
const file = `// GENERATED by scripts/generate-globe-data.cjs — do not edit by hand.
// Natural Earth ${path.basename(SRC).replace(/^land-|\.json$/g, '')} land (public domain), via world-atlas. Simplified for a 120-260 px line-art globe.
// ${out.length} coastline polylines, ${nPts} points. Each: [lon0, lat0, dlon, dlat, ...] in 1/${Q} degree.
export const Q = ${Q};
export const LAND = [
${body}
];
`;
fs.writeFileSync(OUT, file);
console.log(`wrote ${OUT}: ${out.length} polylines, ${nPts} points, ${(file.length / 1024).toFixed(1)} KB (tol ${TOL_DEG} deg, min extent ${MIN_EXTENT_DEG} deg)`);
