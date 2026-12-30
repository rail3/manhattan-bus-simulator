// =========================================================================
// 1. MATH & DETERMINISTIC RNG
// =========================================================================
export const PI = Math.PI, TWO_PI = Math.PI * 2;
export const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function angleDiff(a, b) {
  let d = (b - a) % TWO_PI;
  if (d > PI) d -= TWO_PI;
  if (d < -PI) d += TWO_PI;
  return d;
}

let rngSeed = 782194;
export function rand() {
  rngSeed = (rngSeed * 1664525 + 1013904223) >>> 0;
  return rngSeed / 4294967296;
}
export const randRange = (a, b) => a + rand() * (b - a);
export const randInt = (a, b) => Math.floor(randRange(a, b + 1));

export function mat4Perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / aspect; out[5] = f;
  out[10] = (far + near) * nf; out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}
export function mat4Ortho(out, l, r, b, t, n, f) {
  out.fill(0);
  const rl = 1 / (r - l), tb = 1 / (t - b), fn = 1 / (f - n);
  out[0] = 2 * rl; out[5] = 2 * tb; out[10] = -2 * fn;
  out[12] = -(r + l) * rl; out[13] = -(t + b) * tb; out[14] = -(f + n) * fn; out[15] = 1;
  return out;
}
export function mat4LookAt(out, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
  let zx = ex - cx, zy = ey - cy, zz = ez - cz;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
  return out;
}
export function mat4Mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function writeInstance(buf, idx, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, emissive, texLayer, uvX, uvY, rough) {
  const o = idx * 24;
  const cy = Math.cos(yaw), sy_ = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r00 = cy * cr + sy_ * sp * sr, r10 = cp * sr, r20 = -sy_ * cr + cy * sp * sr;
  const r01 = -cy * sr + sy_ * sp * cr, r11 = cp * cr, r21 = sy_ * sr + cy * sp * cr;
  const r02 = sy_ * cp, r12 = -sp, r22 = cy * cp;
  buf[o + 0] = r00 * sx; buf[o + 1] = r10 * sx; buf[o + 2] = r20 * sx; buf[o + 3] = 0;
  buf[o + 4] = r01 * sy; buf[o + 5] = r11 * sy; buf[o + 6] = r21 * sy; buf[o + 7] = 0;
  buf[o + 8] = r02 * sz; buf[o + 9] = r12 * sz; buf[o + 10] = r22 * sz; buf[o + 11] = 0;
  buf[o + 12] = px;      buf[o + 13] = py;      buf[o + 14] = pz;      buf[o + 15] = 1;
  buf[o + 16] = r;       buf[o + 17] = g;       buf[o + 18] = b;       buf[o + 19] = emissive;
  buf[o + 20] = texLayer;buf[o + 21] = uvX;     buf[o + 22] = uvY;     buf[o + 23] = rough;
}
