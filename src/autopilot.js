import { PI, clamp, lerp, angleDiff } from "./math.js";
import { Z_TOP, Z_BOT, ROUTE_STOPS, intersections, parkedHazards } from "./city/corridor.js";
import { idmAccel } from "./entities/traffic.js";
import { routeState } from "./route.js";
import { simOps } from "./sim/operations.js";

// =========================================================================
// 10B. OPEN-SOURCE FRENET OPTIMAL TRAJECTORY PLANNER + STANLEY CONTROLLER
// Ported from AtsushiSakai/PythonRobotics (MIT License) + Farama HighwayEnv IDM (MIT)
// Ref: Werling et al. (2010) Optimal Trajectory Generation in a Frenet Frame;
//      Hoffmann et al. (2007) Stanley Steering Controller (DARPA Grand Challenge)
// =========================================================================
export class QuinticPolynomial {
  constructor(xs, vxs, axs, xe, vxe, axe, T) {
    this.a0 = xs;
    this.a1 = vxs;
    this.a2 = 0.5 * axs;
    const T2 = T * T, T3 = T2 * T, T4 = T3 * T, T5 = T4 * T;
    const b0 = xe - (this.a0 + this.a1 * T + this.a2 * T2);
    const b1 = vxe - (this.a1 + 2.0 * this.a2 * T);
    const b2 = axe - 2.0 * this.a2;
    // Analytical closed-form 3x3 inverse for minimum-jerk quintic boundary conditions
    this.a3 = (20.0 * b0 - 8.0 * b1 * T + b2 * T2) / (2.0 * T3);
    this.a4 = (-30.0 * b0 + 14.0 * b1 * T - 2.0 * b2 * T2) / (2.0 * T4);
    this.a5 = (12.0 * b0 - 6.0 * b1 * T + b2 * T2) / (2.0 * T5);
  }
  p(t)   { const t2 = t * t, t3 = t2 * t; return this.a0 + this.a1 * t + this.a2 * t2 + this.a3 * t3 + this.a4 * t3 * t + this.a5 * t3 * t2; }
  d1(t)  { const t2 = t * t, t3 = t2 * t; return this.a1 + 2 * this.a2 * t + 3 * this.a3 * t2 + 4 * this.a4 * t3 + 5 * this.a5 * t3 * t; }
  d2(t)  { const t2 = t * t; return 2 * this.a2 + 6 * this.a3 * t + 12 * this.a4 * t2 + 20 * this.a5 * t2 * t; }
  d3(t)  { return 6 * this.a3 + 24 * this.a4 * t + 60 * this.a5 * t * t; }
}

export class QuarticPolynomial {
  constructor(xs, vxs, axs, vxe, axe, T) {
    this.a0 = xs;
    this.a1 = vxs;
    this.a2 = 0.5 * axs;
    const T2 = T * T, T3 = T2 * T;
    const b0 = vxe - this.a1 - 2.0 * this.a2 * T;
    const b1 = axe - 2.0 * this.a2;
    // Analytical closed-form 2x2 inverse for velocity-keeping quartic boundary conditions
    this.a3 = (3.0 * b0 - b1 * T) / (3.0 * T2);
    this.a4 = (-2.0 * b0 + b1 * T) / (4.0 * T3);
  }
  p(t)   { const t2 = t * t, t3 = t2 * t; return this.a0 + this.a1 * t + this.a2 * t2 + this.a3 * t3 + this.a4 * t3 * t; }
  d1(t)  { const t2 = t * t; return this.a1 + 2 * this.a2 * t + 3 * this.a3 * t2 + 4 * this.a4 * t2 * t; }
  d2(t)  { return 2 * this.a2 + 6 * this.a3 * t + 12 * this.a4 * t * t; }
  d3(t)  { return 6 * this.a3 + 24 * this.a4 * t; }
}

export class AutoDriver {
  constructor() {
    this.enabled = true;
    this.status = 'CRUISING';
    this.laneOffset = 0;         // Active Frenet lateral target d (0 = Bus Only, -4.05 = Lane 2, -8.05 = Lane 3)
    this.doorCloseTimer = 0;
    this.departBlinkTimer = 0;
    this.pedYieldTimer = 0;
    this.replanTimer = 0;
    this.backingUp = false;
    this.backupTimer = 0;
    this.bestTraj = null;
    this.lastChosenD = 0;
    this.lastPathIdx = 0;
    this.totalS = 0;
    this.path = this.buildLoopPath();
  }

  buildLoopPath() {
    // Closed M15 SBS reference spline with 11.5m rounded 90-degree corners & cumulative Frenet arc-length s:
    // 1st Ave Uptown (x=174) -> E 57th St West (z=Z_TOP-6) -> 2nd Ave Downtown (x=78) -> E 14th St East (z=Z_BOT+6)
    const R = 11.5;
    const xE = 174, xW = 78;
    const zN = Z_TOP - 6, zS = Z_BOT + 6;
    const pts = [];
    const addLine = (x0, z0, x1, z1, step = 5.0) => {
      const dx = x1 - x0, dz = z1 - z0, dist = Math.hypot(dx, dz);
      const n = Math.max(1, Math.round(dist / step));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        pts.push({ x: x0 + dx * t, z: z0 + dz * t, isCorner: false });
      }
    };
    const addArc = (cx, cz, a0, a1, segs = 12) => {
      for (let i = 0; i < segs; i++) {
        const a = a0 + (a1 - a0) * (i / segs);
        pts.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, isCorner: true });
      }
    };

    addLine(xE, zS - R, xE, zN + R, 5.0);
    addArc(xE - R, zN + R, 0, -PI * 0.5, 12);
    addLine(xE - R, zN, xW + R, zN, 4.5);
    addArc(xW + R, zN + R, -PI * 0.5, -PI, 12);
    addLine(xW, zN + R, xW, zS - R, 5.0);
    addArc(xW + R, zS - R, PI, PI * 0.5, 12);
    addLine(xW + R, zS, xE - R, zS, 4.5);
    addArc(xE - R, zS - R, PI * 0.5, 0, 12);

    const N = pts.length;
    let accS = 0;
    for (let i = 0; i < N; i++) {
      const cur = pts[i], nxt = pts[(i + 1) % N];
      const dx = nxt.x - cur.x, dz = nxt.z - cur.z;
      const len = Math.hypot(dx, dz) || 1;
      cur.s = accS;
      cur.tx = dx / len;
      cur.tz = dz / len;
      cur.rx = -cur.tz;
      cur.rz = cur.tx;
      cur.yaw = Math.atan2(-cur.tx, -cur.tz);
      cur.segLen = len;
      accS += len;
    }
    this.totalS = accS;
    for (let i = 0; i < N; i++) {
      const prv = pts[(i - 1 + N) % N], cur = pts[i], nxt = pts[(i + 1) % N];
      cur.kappa = angleDiff(prv.yaw, nxt.yaw) / Math.max(prv.segLen + cur.segLen, 0.5);
    }
    return pts;
  }

  reset() {
    this.laneOffset = 0;
    this.doorCloseTimer = 0;
    this.departBlinkTimer = 0;
    this.pedYieldTimer = 0;
    this.replanTimer = 0;
    this.backingUp = false;
    this.backupTimer = 0;
    this.bestTraj = null;
    this.lastChosenD = 0;
    this.lastPathIdx = 0;
    this.status = this.enabled ? 'CRUISING' : 'STANDBY';
  }

  findClosestPathIndex(bus) {
    const N = this.path.length;
    const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
    let bestIdx = 0, bestScore = 1e12;
    for (let i = 0; i < N; i++) {
      const p = this.path[i];
      const dx = p.x - bus.x, dz = p.z - bus.z;
      const d2 = dx * dx + dz * dz;
      const align = p.tx * fx + p.tz * fz;
      const score = d2 + (align < 0 ? 4000 : (1 - align) * 45);
      if (score < bestScore) { bestScore = score; bestIdx = i; }
    }
    this.lastPathIdx = bestIdx;
    return bestIdx;
  }

  // O(log N) closed-loop Frenet spline evaluation at arbitrary arc-length s
  sampleAtS(sQuery) {
    const N = this.path.length;
    let s = sQuery % this.totalS;
    if (s < 0) s += this.totalS;
    let lo = 0, hi = N - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.path[mid].s <= s) lo = mid;
      else hi = mid - 1;
    }
    const p0 = this.path[lo], p1 = this.path[(lo + 1) % N];
    const t = clamp((s - p0.s) / Math.max(p0.segLen, 0.01), 0, 1);
    const yaw = p0.yaw + angleDiff(p0.yaw, p1.yaw) * t;
    const tx = -Math.sin(yaw), tz = -Math.cos(yaw);
    return {
      x: p0.x + (p1.x - p0.x) * t,
      z: p0.z + (p1.z - p0.z) * t,
      tx, tz, rx: -tz, rz: tx,
      yaw,
      kappa: lerp(p0.kappa, p1.kappa, t),
      isCorner: p0.isCorner || p1.isCorner,
    };
  }

  // Collect nearby static & dynamic obstacles with red-light-aware velocity prediction for Frenet collision checks
  gatherPredictedObstacles(bus, cars, peds, nearPt) {
    const obs = [];
    // 1. Static double-parked delivery trucks (96m visibility; 3.18m exact collision + 0.20m margin = 3.38m)
    for (const h of parkedHazards) {
      if (Math.abs(h.x - bus.x) > 96 || Math.abs(h.z - bus.z) > 96) continue;
      obs.push({ x: h.x, z: h.z, vx: 0, vz: 0, minD: 3.38, kind: 'van', len: h.l });
    }
    // 2. Dynamic AI vehicles predicted forward in time (including active MOBIL lateral merges!)
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.active === false) continue;
      if (Math.abs(c.x - bus.x) > 72 || Math.abs(c.z - bus.z) > 72) continue;
      const cfx = -Math.sin(c.yaw), cfz = -Math.cos(c.yaw);
      const effSp = c.braking ? c.speed * 0.45 : c.speed;
      const extraLen = c.kind === 'aibus' ? 1 : 0;
      const minD = 1.38 + c.rad + 0.48;
      let vx = cfx * effSp, vz = cfz * effSp;
      if (c.axis === 'Z' && Math.abs(c.targetFixed - c.x) > 0.35) {
        const latDir = Math.sign(c.targetFixed - c.x);
        const latSp = (c.speed < 0.4) ? 0.95 : clamp(c.speed * 0.48, 0.95, 2.45);
        vx += latDir * latSp;
        // Reserve target lane so Frenet never darts into a lane an AI vehicle is mid-merge into
        obs.push({ x: c.targetFixed, z: c.z, vx: 0, vz: cfz * effSp, minD, kind: c.kind, len: c.len, extraLen, cfx: 0, cfz: c.dir });
      }
      obs.push({ x: c.x, z: c.z, vx, vz, minD, kind: c.kind, len: c.len, extraLen, cfx, cfz });
    }
    // 3. Actively crossing pedestrians (direction-aware: ignore parallel sidewalk walkers)
    const ptx = nearPt.tx, ptz = nearPt.tz;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p.alive || p.active === false || !p.crossing) continue;
      if (Math.abs(p.x - bus.x) > 30 || Math.abs(p.z - bus.z) > 30) continue;
      const pvx = p.axis === 'X' ? p.dir : 0, pvz = p.axis === 'Z' ? p.dir : 0;
      const parallel = Math.abs(pvx * ptx + pvz * ptz) > 0.65;
      const rLat = Math.abs((p.x - nearPt.x) * nearPt.rx + (p.z - nearPt.z) * nearPt.rz);
      if (parallel && rLat > 1.72) continue;
      const sp = p.speed * 1.35;
      obs.push({ x: p.x, z: p.z, vx: pvx * sp, vz: pvz * sp, minD: 2.25, kind: 'ped', len: 1.0 });
    }
    return obs;
  }

  // Core PythonRobotics Frenet Optimal Trajectory Lattice Planner (Werling et al., MIT)
  // Uses LowSpeedLateralMovementStrategy d = d(s) so S-curves remain smooth & curvature-valid from 0 to 26 MPH!
  planFrenetTrajectory(s0, sDot0, d0, dDot0, vCap, dSamples, obs, nearPt, bus, cars, speed) {
    const DT = 0.28;
    const horizons = [2.6, 3.6];
    const vMid = Math.min(vCap, Math.max(speed + 4.2, vCap * 0.65));
    const vLow = Math.min(vCap, Math.max(5.2, vCap * 0.42));
    const vSamples = vCap < 1.5
      ? [0.0, Math.max(0.8, vCap)]
      : [vCap, vMid, vLow, 0.0];

    const K_J_LAT = 0.25, K_J_LON = 0.06, K_T = 0.35, K_D = 0.24, K_V = 3.8;
    const MAX_KAPPA = 0.145; // Matches New Flyer Xcelsior wheelbase=6.2m, maxSteer=0.62rad
    const MAX_LAT_ACC = 3.9;
    const sphereOffs = [-4.2, 0.0, 4.2];
    const ptx = nearPt.tx, ptz = nearPt.tz, prx = nearPt.rx, prz = nearPt.rz;
    const dPrime0 = clamp(dDot0 / Math.max(sDot0, 2.5), -0.32, 0.32);

    // Detect if a double-parked van is ahead in our current lane within 82m (triggers assertive cooperative merge!)
    let vanAheadInCurLane = false;
    for (const h of parkedHazards) {
      const dx = h.x - bus.x, dz = h.z - bus.z;
      const rAl = dx * ptx + dz * ptz;
      const rLat = (h.x - nearPt.x) * prx + (h.z - nearPt.z) * prz;
      if (rAl > 0 && rAl < 82 && Math.abs(rLat - d0) < 2.6) { vanAheadInCurLane = true; break; }
    }

    // Pre-check MOBIL rear cut-in safety for each candidate target lane di
    const mobilBrkLim = vanAheadInCurLane ? -4.4 : -3.2;
    const laneCutInSafe = new Map();
    for (const di of dSamples) {
      let safe = true;
      if (Math.abs(di - d0) > 1.75) {
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          if (c.active === false) continue;
          const dx = c.x - bus.x, dz = c.z - bus.z;
          if (Math.abs(dx) > 42 || Math.abs(dz) > 42) continue;
          const rLat = (c.x - nearPt.x) * prx + (c.z - nearPt.z) * prz;
          if (Math.abs(rLat - di) > 2.25) continue;
          const rAlong = dx * ptx + dz * ptz;
          const halfSum = (bus.length + c.len) * 0.5;
          const rearBuf = (c.speed < 2.0) ? 1.4 : 2.8;
          const frontBuf = (c.speed < 2.0) ? 2.6 : 3.8;
          if (rAlong > -(halfSum + rearBuf) && rAlong < (halfSum + frontBuf)) { safe = false; break; }
          // Only run MOBIL rear-braking guard if the rear car is actively closing faster than us (never block on a yielding/stopped car!)
          if (rAlong <= -(halfSum + rearBuf) && rAlong > -(halfSum + 24) && c.speed > Math.max(speed + 0.8, 2.0)) {
            const gap = (-rAlong) - halfSum;
            const aFoll = idmAccel(c.speed, c.maxSpeed, gap, c.speed - Math.max(speed, 2.2), 2.5, 3.4, 2.6, 1.1);
            if (aFoll < mobilBrkLim) { safe = false; break; } // MOBIL safety criterion
          }
        }
        if (safe) {
          for (const h of parkedHazards) {
            const dx = h.x - bus.x, dz = h.z - bus.z;
            if (Math.abs(dx) > 36 || Math.abs(dz) > 36) continue;
            const rLat = (h.x - nearPt.x) * prx + (h.z - nearPt.z) * prz;
            if (Math.abs(rLat - di) > 2.6) continue;
            const rAlong = dx * ptx + dz * ptz;
            const halfSum = (bus.length + h.l) * 0.5;
            if (rAlong > -(halfSum + 4.5) && rAlong < (halfSum + 6.5)) { safe = false; break; }
          }
        }
      }
      laneCutInSafe.set(di, safe);
    }

    let best = null, bestCost = 1e12;

    for (let hi = 0; hi < horizons.length; hi++) {
      const Ti = horizons[hi];
      const steps = Math.max(5, Math.round(Ti / DT));
      for (let vi = 0; vi < vSamples.length; vi++) {
        const tv = vSamples[vi];
        const lonP = new QuarticPolynomial(s0, Math.max(0, sDot0), 0.0, tv, 0.0, Ti);
        const sArr = new Float64Array(steps + 1);
        const sdArr = new Float64Array(steps + 1);
        let Js = 0, lonOk = true;
        for (let k = 0; k <= steps; k++) {
          const t = k * DT;
          const sk = lonP.p(t), sdk = lonP.d1(t), sdddk = lonP.d3(t);
          if (sdk < -0.45 || sdk > 14.5) { lonOk = false; break; }
          sArr[k] = sk; sdArr[k] = Math.max(0, sdk);
          Js += sdddk * sdddk;
        }
        if (!lonOk) continue;

        const travelS = Math.max(0, sArr[steps] - s0);

        for (let diIdx = 0; diIdx < dSamples.length; diIdx++) {
          const di = dSamples[diIdx];
          if (!laneCutInSafe.get(di)) continue;
          // Disallow stationary zero-motion "lane change" fakes
          if (tv < 0.5 && Math.abs(di - d0) > 1.2) continue;
          // True remaining-deltaD curvature-safe span (eliminates receding-horizon Zeno flattening mid-merge!)
          const deltaD = Math.abs(di - d0);
          const minSpan = Math.max(7.5, Math.sqrt(5.85 * deltaD / 0.125));
          const smoothSpan = clamp(Math.max(travelS, minSpan + 7.0), minSpan, 34.0);
          const spanList = (deltaD > 0.6 && vanAheadInCurLane)
            ? [minSpan]
            : ((deltaD > 0.6 && smoothSpan > minSpan + 2.5) ? [minSpan, smoothSpan] : [smoothSpan]);

          for (let spIdx = 0; spIdx < spanList.length; spIdx++) {
            const sSpan = spanList[spIdx];
            // Arc-length parameterized quintic polynomial d(ds) (PythonRobotics LowSpeedLateralMovementStrategy!)
            const latP = new QuinticPolynomial(d0, dPrime0, 0.0, di, 0.0, 0.0, sSpan);

            const gx = new Float64Array(steps + 1);
            const gz = new Float64Array(steps + 1);
            const gyaw = new Float64Array(steps + 1);
            const gkap = new Float64Array(steps + 1);
            let Jp = 0, valid = true;

            for (let k = 0; k <= steps; k++) {
              const ds = clamp(sArr[k] - s0, 0, sSpan);
              const dk = latP.p(ds), dpk = latP.d1(ds), dppk = latP.d2(ds), dpppk = latP.d3(ds);
              Jp += dpppk * dpppk * 100.0;
              const ref = this.sampleAtS(sArr[k]);
              gx[k] = ref.x + ref.rx * dk;
              gz[k] = ref.z + ref.rz * dk;
              // Exact Frenet heading & curvature from d(s): heading = ref.yaw - atan(d'(s)), kappa ≈ ref.kappa - d''(s)/(1+d'^2)^1.5
              gyaw[k] = ref.yaw - Math.atan(dpk);
              const denom = Math.pow(1.0 + dpk * dpk, 1.5);
              const kap = ref.kappa - dppk / denom;
              gkap[k] = kap;
              const vk = sdArr[k];
              if (Math.abs(kap) > MAX_KAPPA || (vk * vk * Math.abs(kap) > MAX_LAT_ACC)) {
                valid = false; break;
              }
            }
            if (!valid) continue;

          // Exact 3-sphere dynamic collision check at every future timestamp t!
          for (let k = 1; k <= steps; k++) {
            const t = k * DT;
            const cfx = -Math.sin(gyaw[k]), cfz = -Math.cos(gyaw[k]);
            for (let oi = 0; oi < obs.length; oi++) {
              const o = obs[oi];
              const ox = o.x + o.vx * t, oz = o.z + o.vz * t;
              const r2 = o.minD * o.minD;
              const cdx = gx[k] - ox, cdz = gz[k] - oz;
              if (cdx * cdx + cdz * cdz > 144) continue;
              for (let si = 0; si < 3; si++) {
                const sx = gx[k] + cfx * sphereOffs[si];
                const sz = gz[k] + cfz * sphereOffs[si];
                const ddx = sx - ox, ddz = sz - oz;
                if (ddx * ddx + ddz * ddz < r2) { valid = false; break; }
                if (o.extraLen) {
                  const d1x = sx - (ox + o.cfx * 3.8), d1z = sz - (oz + o.cfz * 3.8);
                  const d2x = sx - (ox - o.cfx * 3.8), d2z = sz - (oz - o.cfz * 3.8);
                  if (d1x * d1x + d1z * d1z < r2 || d2x * d2x + d2z * d2z < r2) { valid = false; break; }
                }
              }
              if (!valid) break;
            }
            if (!valid) break;
          }
          if (!valid) continue;

          // Look ahead 10m..76m along target lane di using exact lane-corridor (longitudinal × lateral) checks
          // so a van in Bus Only (d=0) NEVER falsely flags adjacent Lane 2 (d=-4.05) as blocked!
          const vf = sdArr[steps];
          let laneBlockedPenalty = 0;
          const probes = [10, 18, 26, 36, 46, 56, 66, 76];
          for (let pi = 0; pi < probes.length && laneBlockedPenalty < 1000; pi++) {
            const pS = s0 + probes[pi];
            const probeRef = this.sampleAtS(pS);
            const prxP = probeRef.x + probeRef.rx * di, przP = probeRef.z + probeRef.rz * di;
            const tProbe = clamp(probes[pi] / Math.max(vf, 5.0), 0.5, 4.2);
            for (let oi = 0; oi < obs.length; oi++) {
              const o = obs[oi];
              if (o.kind === 'ped') continue;
              const oSp = Math.hypot(o.vx, o.vz);
              if (o.kind === 'van') {
                const dxO = o.x - prxP, dzO = o.z - przP;
                const alongO = Math.abs(dxO * probeRef.tx + dzO * probeRef.tz);
                const latO = Math.abs(dxO * probeRef.rx + dzO * probeRef.rz);
                if (alongO < 6.8 && latO < 2.65) {
                  laneBlockedPenalty = 1600.0; // Decisive: NEVER stay behind or return into a van-blocked lane!
                  break;
                }
              } else if (probes[pi] <= 46 && oSp <= 3.2) {
                const ox = o.x + o.vx * Math.min(tProbe, 2.0), oz = o.z + o.vz * Math.min(tProbe, 2.0);
                const dxO = ox - prxP, dzO = oz - przP;
                const alongO = Math.abs(dxO * probeRef.tx + dzO * probeRef.tz);
                const latO = Math.abs(dxO * probeRef.rx + dzO * probeRef.rz);
                if (alongO < 6.5 && latO < 2.35) {
                  laneBlockedPenalty = Math.max(laneBlockedPenalty, oSp < 0.8 ? 380.0 : 120.0);
                  break;
                }
              }
            }
          }

          // Werling et al. minimum-jerk + speed efficiency + lane-preference cost
          const hyst = (Math.abs(di - this.lastChosenD) > 1.2) ? 4.2 : 0.0;
          const lane3Bias = (di < -6.0) ? 10.0 : 0.0; // Prefer Bus Only (0) > Lane 2 (-4) > Lane 3 (-8)
          const cost = K_J_LAT * Jp + K_J_LON * Js + K_T * Ti + K_D * (di * di) + K_V * (vCap - vf) * (vCap - vf) + hyst + lane3Bias + laneBlockedPenalty;
          if (cost < bestCost) {
            bestCost = cost;
            best = { x: gx, z: gz, yaw: gyaw, kappa: gkap, v: sdArr, sArr, latP, s0, sSpan, dTarget: di, vTarget: tv, Ti, DT, steps };
          }
          }
        }
      }
    }
    return best;
  }

  // Stanley Front-Axle Steering Controller (Ported from PythonRobotics, MIT)
  stanleySteer(bus, tx, tz, tyaw, tkappa, speed) {
    const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
    // Bus front axle position
    const ax = bus.x + fx * (bus.wheelbase * 0.5);
    const az = bus.z + fz * (bus.wheelbase * 0.5);
    // Heading error ψ_e (positive = target points LEFT of bus -> positive steer turns LEFT)
    const psiE = angleDiff(bus.yaw, tyaw);
    // Front-axle cross-track error signed RIGHT of path tangent (eRight > 0 -> steer LEFT > 0)
    const trx = Math.cos(tyaw), trz = -Math.sin(tyaw);
    const eRight = (ax - tx) * trx + (az - tz) * trz;
    const kGain = 1.35, kSoft = 2.6;
    const ctTerm = Math.atan2(kGain * eRight, speed + kSoft);
    const ffTerm = Math.atan(bus.wheelbase * clamp(tkappa, -0.14, 0.14));
    return clamp(psiE + ctTerm + ffTerm, -bus.maxSteer, bus.maxSteer);
  }

  update(dt, bus, cars, peds, input, now) {
    if (!this.enabled) {
      input.autoActive = false;
      this.status = 'STANDBY';
      return;
    }

    input.autoActive = true;
    input.autoHold = false;
    input.autoGas = 0;
    input.autoBrake = 0;
    input.autoRev = 0;
    input.autoSteerTarget = 0;

    const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
    const rx = Math.cos(bus.yaw), rz = -Math.sin(bus.yaw);
    const speed = Math.max(0, bus.v);

    // 1. AUTOMATIC SBS STOP DOCKING, KNEELING, ALL-DOOR BOARDING & DEPARTURE
    const stop = ROUTE_STOPS[routeState.stopIdx];
    const stopDx = stop.x - bus.x, stopDz = stop.z - bus.z;
    const stopDist = Math.hypot(stopDx, stopDz);
    const stopAlong = stopDx * fx + stopDz * fz;
    const stopLat = Math.abs(stopDx * rx + stopDz * rz);
    const stopHeadingOk = Math.abs(angleDiff(bus.yaw, stop.yaw)) < 0.55;

    if (routeState.inStopZone && Math.abs(bus.v) < 0.65) {
      this.backingUp = false; this.backupTimer = 0; this.bestTraj = null;
      if (!bus.doorsOpen && !routeState.boardingDone) {
        input.autoHold = true; bus.toggleDoors(); this.doorCloseTimer = 0; this.status = 'BOARDING'; return;
      }
      if (bus.doorsOpen && !routeState.boardingDone) {
        input.autoHold = true; this.status = simOps.adaActive ? 'ADA RAMP' : 'BOARDING'; return;
      }
      if (bus.doorsOpen && routeState.boardingDone) {
        input.autoHold = true;
        if (simOps.earlyHoldRemaining > 0.5) {
          this.status = `HOLD EARLY (${Math.ceil(simOps.earlyHoldRemaining)}s)`;
          return;
        }
        this.doorCloseTimer += dt; this.status = 'DEPARTING';
        if (this.doorCloseTimer >= 0.72) {
          bus.toggleDoors(); this.doorCloseTimer = 0; this.departBlinkTimer = 2.2; this.replanTimer = 1.0;
        }
        return;
      }
    }
    if (bus.doorsOpen && (!routeState.inStopZone || routeState.boardingDone)) {
      bus.toggleDoors(); input.autoHold = true; this.status = 'DEPARTING'; return;
    }

    // 2. FRENET COORDINATE PROJECTION & CORRIDOR CONSTRAINTS
    const nearIdx = this.findClosestPathIndex(bus);
    const nearPt = this.path[nearIdx];
    const ptx = nearPt.tx, ptz = nearPt.tz, prx = nearPt.rx, prz = nearPt.rz;
    const rawD = (bus.x - nearPt.x) * prx + (bus.z - nearPt.z) * prz;
    const alongSeg = (bus.x - nearPt.x) * ptx + (bus.z - nearPt.z) * ptz;
    const s0 = (nearPt.s + clamp(alongSeg, -6, 6) + this.totalS) % this.totalS;

    const lookMid = this.sampleAtS(s0 + 18);
    const lookFar = this.sampleAtS(s0 + 38);
    const isAvenue = Math.abs(ptz) > 0.85;
    const inCorner = isAvenue ? (nearPt.isCorner || lookMid.isCorner) : nearPt.isCorner;
    const approachingCorner = lookFar.isCorner || nearPt.isCorner || lookMid.isCorner;
    const onSpawnApproach = (bus.z > Z_BOT + 4 && bus.x > 160);
    const minRoadD = (isAvenue && !inCorner && !onSpawnApproach) ? -8.2 : -4.4;
    const physD = clamp(rawD, minRoadD, 0.0);

    // Current Frenet velocities (sDot0, dDot0)
    const vxBus = fx * speed, vzBus = fz * speed;
    const sDot0 = Math.max(0, vxBus * ptx + vzBus * ptz);
    const dDot0 = clamp(vxBus * prx + vzBus * prz, -3.0, 3.0);

    // Base speed cap & status (adapts cautiously to NYC Rain / Marine Fog traction!)
    const wxCapMult = simOps.weatherId === 'rain' ? 0.86 : (simOps.weatherId === 'fog' ? 0.90 : 1.0);
    let vCap = (approachingCorner ? (inCorner ? 5.6 : 7.8) : 11.8) * wxCapMult;
    let status = inCorner ? 'TURNING' : 'CRUISING';
    const dockingSoon = (!routeState.boardingDone && stopHeadingOk && stopAlong > -2 && stopAlong < 44 && stopLat < 12);

    // 3. BUS STOP APPROACH, TRAFFIC LIGHTS (WITH SMART YELLOW COMMITMENT) & CROSS-TRAFFIC
    if (!routeState.boardingDone && stopHeadingOk && stopAlong > -1.5 && stopAlong < 74 && stopLat < 12) {
      const stopGap = Math.max(0, stopAlong - 0.4);
      const dockSp = stopGap < 1.6 ? 0 : Math.sqrt(2 * 2.1 * stopGap);
      if (dockSp < vCap) { vCap = dockSp; status = stopGap < 20 ? 'DOCKING' : 'STOP AHEAD'; }
    }

    let redOrYelAhead = false;
    for (const inter of intersections) {
      const dx = inter.x - bus.x, dz = inter.z - bus.z;
      if (Math.abs(dx) > 66 || Math.abs(dz) > 66) continue;
      const along = dx * fx + dz * fz;
      const lat = Math.abs(dx * rx + dz * rz);
      if (lat < 12.5 && along > 0 && along < 64) {
        const alongZ = Math.abs(fz) > Math.abs(fx);
        const roadHalf = alongZ ? inter.stHalfW : inter.aveHalfW;
        const stopDist = roadHalf + 4.5 + bus.length * 0.5;
        const light = alongZ ? inter.nsState : inter.ewState;
        const gap = along - stopDist;
        if (light === 'RED' && gap > -5.5) {
          redOrYelAhead = true;
          const redSp = gap <= 0.8 ? 0 : Math.sqrt(2 * 2.5 * gap);
          if (redSp < vCap) { vCap = redSp; status = 'RED LIGHT'; }
        } else if (light === 'YELLOW' && gap > -1.0) {
          const stopNeed = (speed * speed) / (2 * 3.8) + 1.2;
          if (gap >= stopNeed * 0.72) {
            redOrYelAhead = true;
            const yelSp = gap <= 0.8 ? 0 : Math.sqrt(2 * 3.4 * Math.max(0, gap));
            if (yelSp < vCap) { vCap = yelSp; status = 'YELLOW LIGHT'; }
          }
        }
      }
    }

    // Cross-traffic clearing intersection
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.active === false) continue;
      const dx = c.x - bus.x, dz = c.z - bus.z;
      if (Math.abs(dx) > 34 || Math.abs(dz) > 34) continue;
      const cfx = -Math.sin(c.yaw), cfz = -Math.cos(c.yaw);
      if (Math.abs(cfx * fx + cfz * fz) < 0.45 && c.speed > 0.45) {
        const along = dx * fx + dz * fz, lat = Math.abs(dx * rx + dz * rz);
        if (along > 7.5 && along < 28 && lat < 9.5) {
          const approach = (bus.x - c.x) * cfx + (bus.z - c.z) * cfz;
          if (approach > -2.5 && approach < 15.0) {
            const gap = Math.max(0, along - bus.length * 0.5 - 3.8);
            const crossSp = gap <= 1.5 ? 0 : Math.sqrt(2 * 3.2 * gap);
            if (crossSp < vCap) { vCap = crossSp; status = 'CROSS TRAFFIC'; }
          }
        }
      }
    }

    // 4. FRENET OPTIMAL TRAJECTORY REPLANNING (10 Hz + Immediate on Blockage!)
    this.replanTimer += dt;
    const useFrenet = !inCorner && !onSpawnApproach && !dockingSoon && vCap > 0.5;
    if (useFrenet) {
      if (this.replanTimer >= 0.10 || !this.bestTraj) {
        this.replanTimer = 0;
        const dSamples = isAvenue ? [0.0, -4.30, -8.05] : [0.0, -4.35];
        const obs = this.gatherPredictedObstacles(bus, cars, peds, nearPt);
        const plan = this.planFrenetTrajectory(s0, sDot0, physD, dDot0, vCap, dSamples, obs, nearPt, bus, cars, speed);
        if (plan) {
          this.bestTraj = plan;
          this.lastChosenD = plan.dTarget;
          this.laneOffset = plan.dTarget;
        } else {
          this.bestTraj = null;
        }
      }
    } else {
      this.bestTraj = null;
      // Never blindly snap right to d=0 if an AI vehicle or parked van is beside us in the Bus Only lane!
      let rightBlocked = false;
      if (physD < -1.1) {
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          if (c.active === false) continue;
          const dx = c.x - bus.x, dz = c.z - bus.z;
          if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue;
          const rLatC = (c.x - nearPt.x) * prx + (c.z - nearPt.z) * prz;
          const rAlC = dx * ptx + dz * ptz;
          const halfSum = (bus.length + c.len) * 0.5;
          if (rLatC > physD + 0.9 && rLatC < 2.2 && rAlC > -(halfSum + 3.5) && rAlC < (halfSum + 6.5)) {
            rightBlocked = true; break;
          }
        }
        if (!rightBlocked) {
          for (const h of parkedHazards) {
            const rLatH = (h.x - nearPt.x) * prx + (h.z - nearPt.z) * prz;
            const rAlH = (h.x - bus.x) * ptx + (h.z - bus.z) * ptz;
            const halfSum = (bus.length + h.l) * 0.5;
            if (rLatH > physD + 0.9 && rLatH < 2.2 && rAlH > -(halfSum + 2.5) && rAlH < (halfSum + 5.0)) {
              rightBlocked = true; break;
            }
          }
        }
      }
      if (rightBlocked) {
        this.laneOffset = physD;
        this.lastChosenD = physD;
        vCap = Math.min(vCap, 3.2);
        if (status === 'CRUISING' || status === 'STOP AHEAD' || status === 'DOCKING') status = 'YIELD MERGE';
      } else {
        this.lastChosenD = 0;
        this.laneOffset = 0;
      }
    }

    // 5. CONTROLLED REVERSE POCKET (If boxed in nose-to-tail < 6.0m behind a stalled obstacle with no forward Frenet path!)
    let closestFrontObs = 1e9;
    for (const h of parkedHazards) {
      const al = (h.x - bus.x) * fx + (h.z - bus.z) * fz, lt = Math.abs((h.x - bus.x) * rx + (h.z - bus.z) * rz);
      if (al > 0 && al < 20 && lt < 3.65) closestFrontObs = Math.min(closestFrontObs, al - (bus.length + h.l) * 0.5);
    }
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.active === false || c.speed > 0.8) continue;
      const dx = c.x - bus.x, dz = c.z - bus.z;
      if (Math.abs(dx) > 22 || Math.abs(dz) > 22) continue;
      const al = dx * fx + dz * fz, lt = Math.abs(dx * rx + dz * rz);
      if (al > 0 && al < 20 && lt < 1.38 + c.rad + 0.55) closestFrontObs = Math.min(closestFrontObs, al - (bus.length + c.len) * 0.5);
    }

    const rearClearForBackup = () => {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (c.active === false) continue;
        const dx = c.x - bus.x, dz = c.z - bus.z;
        if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
        const al = dx * fx + dz * fz, lt = Math.abs(dx * rx + dz * rz);
        if (al < 0 && al > -(bus.length * 0.5 + c.len * 0.5 + 7.5) && lt < 2.6) return false;
      }
      return true;
    };

    const frenetStuck = (!this.bestTraj || this.bestTraj.vTarget < 0.45 || (this.yieldMergeTimer || 0) > 1.1);
    if (frenetStuck && useFrenet && !redOrYelAhead && closestFrontObs < 6.0 && speed < 0.8 && rearClearForBackup() && this.backupTimer < 3.6) {
      this.backingUp = true;
      this.yieldMergeTimer = 0;
    }
    if (this.backingUp) {
      this.backupTimer += dt;
      if (closestFrontObs >= 9.0 || !rearClearForBackup() || this.backupTimer > 3.6 || redOrYelAhead) {
        this.backingUp = false;
        this.replanTimer = 1.0;
      } else {
        input.autoRev = 0.55;
        input.autoSteerTarget = -0.22; // Slight right steer in reverse angles bus nose LEFT into open passing lane
        bus.blinkLeft = true; bus.blinkRight = false;
        this.status = 'BACKING UP';
        return;
      }
    } else {
      this.backupTimer = Math.max(0, this.backupTimer - dt * 0.5);
    }

    // 6. STANLEY FRONT-AXLE STEERING CONTROLLER (Tracks Optimal Frenet Trajectory or Reference Route!)
    let targetSpeed = vCap;
    const frenetPassing = !!(this.bestTraj && Math.abs(this.bestTraj.dTarget - physD) > 1.35 && this.bestTraj.vTarget > 1.0);
    if (this.bestTraj) {
      const tr = this.bestTraj;
      // Textbook PythonRobotics Stanley Controller: evaluate Frenet d(ds) at the ACTUAL front axle (s_front = s0 + L/2)!
      let progS = (s0 - tr.s0 + this.totalS) % this.totalS;
      if (progS > this.totalS * 0.5) progS = 0;
      const dsFront = clamp(progS + bus.wheelbase * 0.5, 0.8, tr.sSpan);
      const dL = tr.latP.p(dsFront), dpL = tr.latP.d1(dsFront), dppL = tr.latP.d2(dsFront);
      const refL = this.sampleAtS(tr.s0 + dsFront);
      const tx = refL.x + refL.rx * dL;
      const tz = refL.z + refL.rz * dL;
      const tyaw = refL.yaw - Math.atan(dpL);
      const tkap = refL.kappa - dppL / Math.pow(1 + dpL * dpL, 1.5);
      input.autoSteerTarget = this.stanleySteer(bus, tx, tz, tyaw, tkap, speed);
      targetSpeed = Math.min(targetSpeed, Math.max(tr.vTarget, tr.v[Math.min(2, tr.steps)]));
      if (status === 'CRUISING') {
        if (tr.dTarget < -6.0) status = 'FRENET LANE 3';
        else if (tr.dTarget < -2.0) status = 'FRENET PASS';
        else if (physD < -1.5) status = 'MERGING RIGHT';
      }
    } else {
      // Track reference route spline (or directly into active SBS stop box) using Stanley steering!
      let refPt;
      if (!routeState.boardingDone && stopHeadingOk && stopAlong > 2 && stopAlong < 30 && stopLat < 10 && this.laneOffset > -1.0) {
        refPt = { x: stop.x, z: stop.z, yaw: stop.yaw, kappa: 0 };
      } else if (onSpawnApproach) {
        refPt = { x: 174, z: bus.z - 10, yaw: 0, kappa: 0 };
      } else {
        const refLook = this.sampleAtS(s0 + clamp(5.0 + speed * 0.45, 5.0, 12.0));
        refPt = { x: refLook.x + refLook.rx * this.laneOffset, z: refLook.z + refLook.rz * this.laneOffset, yaw: refLook.yaw, kappa: refLook.kappa };
      }
      input.autoSteerTarget = this.stanleySteer(bus, refPt.x, refPt.z, refPt.yaw, refPt.kappa, speed);
    }

    // 7. AUTOMATIC TURN SIGNALS (Early Van-Pass Signal, Frenet Lane Changes, Corners, Stop Docking & Departure)
    if (this.departBlinkTimer > 0) this.departBlinkTimer = Math.max(0, this.departBlinkTimer - dt);
    let vanAheadSignal = false;
    for (const h of parkedHazards) {
      const alH = (h.x - bus.x) * ptx + (h.z - bus.z) * ptz;
      const ltH = (h.x - nearPt.x) * prx + (h.z - nearPt.z) * prz;
      if (alH > 4 && alH < 78 && Math.abs(ltH - physD) < 2.6) { vanAheadSignal = true; break; }
    }
    const dockingSignal = (!routeState.boardingDone && stopHeadingOk && stopAlong > -2 && stopAlong < 46 && stopLat < 12);
    if (physD > this.laneOffset + 0.55 || vanAheadSignal || approachingCorner || this.departBlinkTimer > 0) {
      bus.blinkLeft = true; bus.blinkRight = false;
    } else if (physD < this.laneOffset - 0.55 || dockingSignal) {
      bus.blinkRight = true; bus.blinkLeft = false;
    } else {
      bus.blinkLeft = false; bus.blinkRight = false;
    }

    // 8. UNIFIED IDM + 3-SPHERE SAFETY ENVELOPE (Zero-Collision Final Arbiter!)
    const steerMargin = Math.abs(bus.steer) * 0.85;
    const frontSphereX = bus.x + fx * 4.2, frontSphereZ = bus.z + fz * 4.2;
    let idmA = idmAccel(speed, Math.max(targetSpeed, 0.2), 1e6, 0, 2.3, 3.0);

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.active === false) continue;
      const dx = c.x - bus.x, dz = c.z - bus.z;
      if (Math.abs(dx) > 52 || Math.abs(dz) > 52) continue;
      const along = dx * fx + dz * fz;
      const lat = Math.abs(dx * rx + dz * rz);
      const cfx = -Math.sin(c.yaw), cfz = -Math.cos(c.yaw);
      const exactMinD = 1.38 + c.rad;
      const sameDir = (cfx * fx + cfz * fz > 0.55);
      if (sameDir) {
        const rLatC = (c.x - nearPt.x) * prx + (c.z - nearPt.z) * prz;
        const inOldLane = frenetPassing && Math.abs(rLatC - this.bestTraj.dTarget) > 2.35;
        const latGuard = inOldLane ? (exactMinD + 0.15) : (exactMinD + 0.45 + steerMargin);
        if (along > 0 && along < 46 && lat < latGuard) {
          const gap = along - (bus.length + c.len) * 0.5;
          if (!inOldLane || gap < 2.4) {
            const aFollow = idmAccel(speed, Math.max(targetSpeed, 0.2), gap, speed - c.speed, 2.3, 3.2, inOldLane ? 2.0 : 3.4, 1.2);
            if (aFollow < idmA) {
              idmA = aFollow;
              if (aFollow < -1.0 && status === 'CRUISING') status = speed < 1.2 ? 'TRAFFIC HOLD' : 'IDM FOLLOW';
            }
          }
        }
      } else if (inCorner && along > 1.5 && along < 24 && lat < exactMinD + 1.35) {
        const gap = along - (bus.length * 0.5 + c.len * 0.5);
        const aTurn = idmAccel(speed, Math.max(targetSpeed, 0.2), gap, speed, 2.3, 3.8, 3.2, 1.1);
        if (aTurn < idmA) { idmA = aTurn; status = 'CROSS TRAFFIC'; }
      }
      const fd = Math.hypot(c.x - frontSphereX, c.z - frontSphereZ);
      if (fd < exactMinD + (sameDir ? 0.45 : 0.70) && along > 1.2) {
        idmA = Math.min(idmA, -6.8);
        targetSpeed = 0;
        status = sameDir ? 'YIELD MERGE' : 'CROSS TRAFFIC';
      }
    }

    for (const h of parkedHazards) {
      const dx = h.x - bus.x, dz = h.z - bus.z;
      const along = dx * fx + dz * fz, lat = Math.abs(dx * rx + dz * rz);
      const rLatH = (h.x - nearPt.x) * prx + (h.z - nearPt.z) * prz;
      const inOldLaneH = frenetPassing && Math.abs(rLatH - this.bestTraj.dTarget) > 2.4;
      const vanGuard = inOldLaneH ? 3.22 : (3.55 + steerMargin * 0.65);
      if (along > 0 && along < 42 && lat < vanGuard) {
        const gap = along - (bus.length + h.l) * 0.5;
        // Keep a 10.5m forward turning stand-off when waiting in-lane behind a van so we NEVER need to reverse!
        if (!inOldLaneH || gap < 1.2) {
          idmA = Math.min(idmA, idmAccel(speed, Math.max(targetSpeed, 0.2), gap, speed, 2.3, 3.4, inOldLaneH ? 1.5 : 10.5, 1.15));
          if (status === 'CRUISING') status = 'PASSING VAN';
        }
      }
      const fd = Math.hypot(h.x - frontSphereX, h.z - frontSphereZ);
      const md = Math.hypot(h.x - bus.x, h.z - bus.z);
      if ((fd < 3.38 && along > 1.5) || (md < 3.28 && along > -1.0)) {
        idmA = Math.min(idmA, -7.2); targetSpeed = 0; status = 'YIELD MERGE';
      }
    }

    if (useFrenet && !redOrYelAhead && closestFrontObs < 6.0 && speed < 0.35 && status !== 'PEDESTRIANS') {
      this.yieldMergeTimer = (this.yieldMergeTimer || 0) + dt;
    } else {
      this.yieldMergeTimer = 0;
    }

    // 9. PEDESTRIAN CROSSWALK SAFETY YIELDING (Direction-aware & Deadlock-free)
    let pedBlocking = false;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p.alive || p.active === false || !p.crossing) continue;
      const dx = p.x - bus.x, dz = p.z - bus.z;
      if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue;
      const along = dx * fx + dz * fz;
      const signedLat = dx * rx + dz * rz;
      const lat = Math.abs(signedLat);
      if (along <= 5.2 || along >= 24) continue;
      const pvx = p.axis === 'X' ? p.dir : 0, pvz = p.axis === 'Z' ? p.dir : 0;
      const parallel = Math.abs(pvx * fx + pvz * fz) > 0.65;
      if (parallel && lat > 1.72) continue;
      const latVel = pvx * rx + pvz * rz;
      const movingAway = (signedLat * latVel > 0.2);
      if (lat < (parallel ? 1.72 : (movingAway ? 1.68 : 2.35))) {
        const gap = along - bus.length * 0.5 - 2.6;
        const pedSp = gap <= 1.0 ? 0 : Math.sqrt(2 * 3.2 * gap);
        if (pedSp < targetSpeed) {
          targetSpeed = pedSp;
          status = 'PEDESTRIANS';
          if (pedSp < 0.8) pedBlocking = true;
        }
      }
    }
    if (pedBlocking && speed < 0.8) {
      this.pedYieldTimer += dt;
      if (this.pedYieldTimer > 3.5) {
        for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (!p.alive || !p.crossing) continue;
          const dx = p.x - bus.x, dz = p.z - bus.z;
          const along = dx * fx + dz * fz, lat = Math.abs(dx * rx + dz * rz);
          if (along > 5.0 && along < 18 && lat < 3.0) {
            const pvx = p.axis === 'X' ? p.dir : 0, pvz = p.axis === 'Z' ? p.dir : 0;
            p.x += pvx * 3.2 * dt; p.z += pvz * 3.2 * dt;
          }
        }
      }
    } else {
      this.pedYieldTimer = 0;
    }

    // 10. SMOOTH IDM + COMFORT LONGITUDINAL PEDAL CONTROLLER
    this.status = status;
    const desiredV = clamp(speed + idmA * 0.55, 0, targetSpeed);
    const err = desiredV - speed;
    if ((targetSpeed < 0.25 || (idmA < -1.5 && desiredV < 0.35)) && speed < 0.65) {
      input.autoHold = true;
      input.autoBrake = 0.6;
      input.autoGas = 0;
    } else if (err > 0.18 && idmA > -0.25) {
      input.autoGas = clamp(err * 0.40 + Math.max(0, idmA) * 0.14, 0.14, 0.88);
      input.autoBrake = 0;
    } else if (err < -0.28 || idmA < -0.75) {
      const brkCmd = Math.max((-err) * 0.28, (-idmA) * 0.14);
      input.autoBrake = clamp(brkCmd, 0.12, 0.82);
      input.autoGas = 0;
    } else {
      input.autoGas = 0;
      input.autoBrake = 0;
    }
  }
}
