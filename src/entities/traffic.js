import { PI, clamp, lerp, rand, randRange, randInt } from "../math.js";
import { sound } from "../sound.js";
import { TEX } from "../textures.js";
import { AVENUES, Z_BOT, WORLD_Z_HALF, STREETS, intersections, parkedHazards } from "../city/corridor.js";
import { simOps } from "../sim/operations.js";

// =========================================================================
// 7. TRAFFIC LIGHTS & DENSE MULTI-PART NYC TRAFFIC (155 VEHICLES!)
// =========================================================================
export function updateTrafficLights(time) {
  for (const inter of intersections) {
    const t = (time + inter.phaseOffset) % 34.0;
    if (t < 14.0) {
      inter.nsState = 'GREEN'; inter.ewState = 'RED';
      inter.walkNS = t < 9.5; inter.walkNSFlash = t >= 9.5;
      inter.walkEW = false; inter.walkEWFlash = false;
    } else if (t < 16.2) {
      inter.nsState = 'YELLOW'; inter.ewState = 'RED';
      inter.walkNS = false; inter.walkNSFlash = false;
      inter.walkEW = false; inter.walkEWFlash = false;
    } else if (t < 17.0) {
      inter.nsState = 'RED'; inter.ewState = 'RED';
      inter.walkNS = false; inter.walkNSFlash = false;
      inter.walkEW = false; inter.walkEWFlash = false;
    } else if (t < 31.0) {
      inter.nsState = 'RED'; inter.ewState = 'GREEN';
      inter.walkNS = false; inter.walkNSFlash = false;
      inter.walkEW = t < 26.5; inter.walkEWFlash = t >= 26.5;
    } else if (t < 33.2) {
      inter.nsState = 'RED'; inter.ewState = 'YELLOW';
      inter.walkNS = false; inter.walkNSFlash = false;
      inter.walkEW = false; inter.walkEWFlash = false;
    } else {
      inter.nsState = 'RED'; inter.ewState = 'RED';
      inter.walkNS = false; inter.walkNSFlash = false;
      inter.walkEW = false; inter.walkEWFlash = false;
    }
  }
}

export function drawTrafficLights(renderer, bus, time = 0) {
  // Pure ACES-proof primary LED colors (stay vividly RED, AMBER, and EMERALD GREEN even under bright golden-hour sunlight!)
  const LIT_RED   = [1.0,  0.012, 0.008];
  const LIT_YEL   = [1.0,  0.54,  0.004];
  const LIT_GRN   = [0.008, 1.0,  0.22];
  const OFF_RED   = [0.16, 0.025, 0.025];
  const OFF_YEL   = [0.16, 0.11,  0.015];
  const OFF_GRN   = [0.02, 0.13,  0.045];
  const pedBlink  = Math.floor(time * 2.4) % 2 === 0;

  for (const inter of intersections) {
    const dist = Math.hypot(inter.x - bus.x, inter.z - bus.z);
    if (dist > 260) continue;

    // Render all 3 circular 12-inch LED lenses (RED top, YELLOW middle, GREEN bottom) on each directional signal head!
    for (const h of inter.heads) {
      const st = h.axis === 'NS' ? inter.nsState : inter.ewState;
      const alongZ = Math.abs(h.nz) > 0.5;
      const rLit = st === 'RED', yLit = st === 'YELLOW', gLit = st === 'GREEN';
      const lenses = [
        { dy:  0.39, lit: rLit, col: rLit ? LIT_RED : OFF_RED },
        { dy:  0.00, lit: yLit, col: yLit ? LIT_YEL : OFF_YEL },
        { dy: -0.39, lit: gLit, col: gLit ? LIT_GRN : OFF_GRN },
      ];
      for (const ln of lenses) {
        const push = ln.lit ? 0.135 : 0.112;
        const dia  = ln.lit ? 0.36 : 0.32;
        const dep  = ln.lit ? 0.14 : 0.08;
        const em   = ln.lit ? 2.15 : 0.0;
        const rgh  = ln.lit ? 0.05 : 0.14;
        if (alongZ) {
          renderer.addSphere(h.x, h.y + ln.dy, h.z + h.nz * push, 0, 0, 0, dia, dia, dep, ln.col[0], ln.col[1], ln.col[2], em, TEX.SOLID, 1, 1, rgh);
        } else {
          renderer.addSphere(h.x + h.nx * push, h.y + ln.dy, h.z, 0, 0, 0, dep, dia, dia, ln.col[0], ln.col[1], ln.col[2], em, TEX.SOLID, 1, 1, rgh);
        }
      }
    }

    // Crisp directional pedestrian WALK (white) / Flashing Countdown (amber) / DON'T WALK (orange-red) signal faces!
    if (dist < 140) {
      for (const ps of inter.pedSignals) {
        const walk = ps.axis === 'NS' ? inter.walkNS : inter.walkEW;
        const flash = ps.axis === 'NS' ? inter.walkNSFlash : inter.walkEWFlash;
        let col, em;
        if (walk) { col = [0.92, 0.98, 1.0]; em = 1.65; }
        else if (flash) { col = pedBlink ? [1.0, 0.24, 0.01] : [0.16, 0.05, 0.01]; em = pedBlink ? 1.85 : 0.0; }
        else { col = [1.0, 0.14, 0.01]; em = 1.55; }
        renderer.addRBox(ps.x, ps.y, ps.z, 0, 0, 0, 0.24, 0.30, 0.05, col[0], col[1], col[2], em, TEX.SOLID, 1, 1, 0.12);
      }
    }
  }
}

// =========================================================================
// 8B. OPEN-SOURCE IDM + MOBIL TRAFFIC MODELS (Ported from HighwayEnv, MIT)
// Ref: Treiber, Hennecke & Helbing (2000) IDM; Kesting, Treiber & Helbing (2007) MOBIL
// =========================================================================
export function idmAccel(v, v0, gap, dv, aMax = 2.6, bComf = 3.4, d0 = 2.6, T = 1.15) {
  const vDes = Math.max(v0, 0.5);
  const vRatio = v / vDes;
  const freeTerm = 1.0 - vRatio * vRatio * vRatio * vRatio;
  if (gap > 1e5) return clamp(aMax * freeTerm, -7.8, aMax);
  const dStar = d0 + Math.max(0, T * v + (v * dv) / (2.0 * Math.sqrt(aMax * bComf)));
  const sEff = Math.max(gap, 0.22);
  const intTerm = (dStar / sEff) * (dStar / sEff);
  return clamp(aMax * (freeTerm - intTerm), -8.2, aMax);
}

export class TrafficSystem {
  constructor() {
    this.cars = [];
    this.spawnInitial(210); // Full Manhattan rush-hour pool (scaled dynamically by time of day!)
  }

  reset() {
    this.cars = [];
    this.spawnInitial(210);
  }

  spawnInitial(count) {
    const carPaints = [
      [0.08, 0.09, 0.12], // NYC Gloss Black Town Car
      [0.86, 0.89, 0.92], // Pearl White
      [0.12, 0.22, 0.38], // Midnight Navy
      [0.48, 0.10, 0.12], // Deep Burgundy
      [0.26, 0.30, 0.36], // Gunmetal Metallic
      [0.10, 0.28, 0.22], // Forest Emerald
      [0.54, 0.58, 0.64], // Silver Metallic
      [0.16, 0.14, 0.18], // Charcoal
    ];

    // Distribute cleanly across lanes with non-overlapping spacing!
    const lanes = [];
    for (let ai = 0; ai < AVENUES.length; ai++) {
      const ave = AVENUES[ai];
      const allOffs = [-6, -2, 2, 6];
      for (let li = 0; li < allOffs.length; li++) {
        const lo = allOffs[li];
        const isBus = (lo === ave.busLaneOff);
        lanes.push({ axis: 'Z', dir: ave.dir, fixed: ave.x + lo, busOnly: isBus, aveIdx: ai, laneIdx: li });
      }
    }
    for (let si = 0; si < STREETS.length; si++) {
      const st = STREETS[si];
      if (st.twoWay) {
        lanes.push({ axis: 'X', dir: 1, fixed: st.z + 2, busOnly: false, aveIdx: -1, laneIdx: 0 });
        lanes.push({ axis: 'X', dir: -1, fixed: st.z - 2, busOnly: false, aveIdx: -1, laneIdx: 1 });
      } else {
        lanes.push({ axis: 'X', dir: st.dir, fixed: st.z - 1.9, busOnly: false, aveIdx: -1, laneIdx: 0 });
        lanes.push({ axis: 'X', dir: st.dir, fixed: st.z + 1.9, busOnly: false, aveIdx: -1, laneIdx: 1 });
      }
    }

    const aveRegularLanes = lanes.filter(l => !l.busOnly && l.axis === 'Z');
    const stRegularLanes  = lanes.filter(l => !l.busOnly && l.axis === 'X');
    const busLanes = lanes.filter(l => l.busOnly);

    for (let i = 0; i < count; i++) {
      const typeRoll = rand();
      let kind = 'sedan', len = 4.65, wid = 1.92, col = carPaints[randInt(0, carPaints.length - 1)], tex = TEX.SOLID;
      if (typeRoll < 0.38) {
        kind = 'taxi'; len = 4.68; wid = 1.92; col = [1, 1, 1]; tex = TEX.TAXI_SIDE;
      } else if (typeRoll < 0.62) {
        kind = 'suv'; len = 5.05; wid = 2.06; col = carPaints[rand() < 0.55 ? 0 : randInt(1, 5)];
      } else if (typeRoll < 0.78) {
        kind = 'sedan'; len = 4.58; wid = 1.88;
      } else if (typeRoll < 0.90) {
        kind = 'truck'; len = 6.5; wid = 2.26; col = rand() < 0.35 ? [0.28, 0.16, 0.10] : [0.92, 0.93, 0.95];
      } else if (typeRoll < 0.94) {
        kind = 'fdny'; len = 6.2; wid = 2.24; col = [0.88, 0.12, 0.10];
      } else {
        kind = 'aibus'; len = 10.9; wid = 2.48; col = [1, 1, 1]; tex = TEX.BUS_SIDE;
      }

      // Weight 65% of traffic onto North-South avenues & 35% onto East-West cross streets; seed near E 14th..E 26th + corridor!
      const lane = kind === 'aibus'
        ? busLanes[randInt(0, busLanes.length - 1)]
        : (rand() < 0.65 ? aveRegularLanes[randInt(0, aveRegularLanes.length - 1)] : stRegularLanes[randInt(Math.max(0, stRegularLanes.length - 26), stRegularLanes.length - 1)]);
      let x, z, yaw;
      for (let tries = 0; tries < 14; tries++) {
        x = lane.axis === 'Z' ? lane.fixed : randRange(-196, 196);
        z = lane.axis === 'Z' ? randRange(Z_BOT - 480, Z_BOT + 36) : lane.fixed;
        if (Math.hypot(x - 174, z - (Z_BOT + 20)) < 34) continue;
        let clash = false;
        for (const o of this.cars) {
          if (Math.hypot(o.x - x, o.z - z) < 11.5) { clash = true; break; }
        }
        if (!clash) break;
      }
      yaw = lane.axis === 'Z' ? (lane.dir === -1 ? 0 : PI) : (lane.dir === 1 ? -PI * 0.5 : PI * 0.5);

      this.cars.push({
        x, z, yaw, baseYaw: yaw, axis: lane.axis, dir: lane.dir,
        aveIdx: lane.aveIdx, laneIdx: lane.laneIdx, homeLaneIdx: lane.laneIdx,
        baseFixed: lane.fixed, targetFixed: lane.fixed, laneOff: 0, lcCooldown: randRange(0.2, 1.2),
        kind, len, wid, col, tex,
        rad: wid * 0.54,
        speed: randRange(4.5, 10),
        maxSpeed: kind === 'truck' || kind === 'aibus' ? randRange(8.8, 10.6) : randRange(10.8, 14.2),
        braking: false, wheelSpin: 0, honkCd: 0, active: true
      });
    }
  }

  // Helper: find closest leader & follower in a specific avenue lane coordinate `laneX` for MOBIL evaluation
  findLaneNeighbors(carIdx, c, laneX, activeCount, bus, fx, fz) {
    let leadGap = 1e6, leadSp = c.maxSpeed;
    let follGap = 1e6, follSp = 0, follMaxSp = 11.0;
    const latTol = 2.05;
    // 1. Static parked hazards
    for (const h of parkedHazards) {
      if (Math.abs(h.x - laneX) > latTol) continue;
      const along = (h.z - c.z) * c.dir;
      const gap = along - (c.len + h.l) * 0.5;
      if (along > -2.0 && gap < leadGap) { leadGap = gap; leadSp = 0; }
    }
    // 2. Other active AI vehicles
    for (let j = 0; j < activeCount; j++) {
      if (j === carIdx) continue;
      const o = this.cars[j];
      if (Math.abs(o.x - laneX) > latTol || Math.abs(o.z - c.z) > 65) continue;
      const along = (o.z - c.z) * c.dir;
      const halfSum = (c.len + o.len) * 0.5;
      if (along >= 0) {
        const gap = along - halfSum;
        if (gap < leadGap) { leadGap = gap; leadSp = (o.axis === 'Z' && o.dir === c.dir) ? o.speed : 0; }
      } else {
        const gap = (-along) - halfSum;
        if (gap < follGap && o.axis === 'Z' && o.dir === c.dir) {
          follGap = gap; follSp = o.speed; follMaxSp = o.maxSpeed;
        }
      }
    }
    // 3. Player bus
    if (Math.abs(bus.x - laneX) < latTol + 0.55 && Math.abs(bus.z - c.z) < 65) {
      const along = (bus.z - c.z) * c.dir;
      const halfSum = (c.len + bus.length) * 0.5;
      const bDot = (-Math.cos(bus.yaw)) * c.dir;
      const bSp = bDot > 0.5 ? Math.max(0, bus.v) : 0;
      if (along >= 0) {
        const gap = along - halfSum;
        if (gap < leadGap) { leadGap = gap; leadSp = bSp; }
      } else {
        const gap = (-along) - halfSum;
        if (gap < follGap) { follGap = gap; follSp = bSp; follMaxSp = 12.0; }
      }
    }
    return { leadGap, leadSp, follGap, follSp, follMaxSp };
  }

  update(dt, bus, peds, rushFactor = 0.85) {
    const cond = simOps.conditions;
    const trafVol = cond ? cond.trafficVolume : rushFactor;
    const activeCount = Math.round(lerp(0.18, 1.0, trafVol) * this.cars.length);
    const speedScale = cond ? clamp(cond.speedFactor, 0.48, 1.24) : lerp(1.08, 0.84, rushFactor);
    const AVE_OFFS = [-6, -2, 2, 6];

    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      c.active = (i < activeCount);
      if (!c.active) continue;

      // Stream traffic smoothly around the player bus so EVERY 78m block from E 14th to E 57th stays bustling!
      if (Math.abs(c.z - bus.z) > 420) {
        if (c.axis === 'Z') {
          c.z = clamp(bus.z + (c.z > bus.z ? -randRange(260, 400) : randRange(260, 400)), -WORLD_Z_HALF + 8, WORLD_Z_HALF - 8);
          c.laneIdx = c.homeLaneIdx;
          c.baseFixed = AVENUES[c.aveIdx].x + AVE_OFFS[c.laneIdx];
          c.targetFixed = c.baseFixed; c.x = c.baseFixed; c.laneOff = 0; c.yaw = c.baseYaw;
        } else {
          const nearSts = STREETS.filter(s => Math.abs(s.z - bus.z) < 340);
          if (nearSts.length) {
            const st = nearSts[randInt(0, nearSts.length - 1)];
            c.dir = st.twoWay ? (rand() < 0.5 ? 1 : -1) : st.dir;
            c.baseFixed = st.z + (st.twoWay ? (c.dir > 0 ? 2 : -2) : (rand() < 0.5 ? -1.9 : 1.9));
            c.targetFixed = c.baseFixed; c.z = c.baseFixed; c.laneOff = 0;
            c.baseYaw = c.dir === 1 ? -PI * 0.5 : PI * 0.5; c.yaw = c.baseYaw;
            c.x = randRange(-196, 196);
          }
        }
      }

      const fx = c.axis === 'X' ? c.dir : 0, fz = c.axis === 'Z' ? c.dir : 0;
      const hotspotMult = simOps.getLocalTrafficMult(c.x, c.z);
      const v0 = c.maxSpeed * speedScale * hotspotMult;
      const aMax = (c.kind === 'aibus' || c.kind === 'truck') ? 2.2 : 2.9;
      const bComf = cond && cond.weatherId === 'rain' ? 2.8 : 3.4;
      c.honkCd = Math.max(0, c.honkCd - dt);
      c.lcCooldown = Math.max(0, c.lcCooldown - dt);

      // 0. MOBIL MULTI-LANE OVERTAKING (Farama HighwayEnv MIT model) for North-South avenues!
      if (c.axis === 'Z' && c.aveIdx >= 0) {
        const ave = AVENUES[c.aveIdx];
        const curLaneX = ave.x + AVE_OFFS[c.laneIdx];
        const settled = Math.abs(c.x - c.targetFixed) < 0.25;

        if (settled && c.lcCooldown <= 0) {
          const curN = this.findLaneNeighbors(i, c, curLaneX, activeCount, bus, fx, fz);
          const aEgoNow = idmAccel(c.speed, v0, curN.leadGap, c.speed - curN.leadSp, aMax, bComf, 2.8, 1.15);
          const aOldNow = curN.follGap < 1e5 ? idmAccel(curN.follSp, curN.follMaxSp, curN.follGap, curN.follSp - c.speed, 2.5, bComf, 2.6, 1.1) : 0;
          const aOldAfter = curN.follGap < 1e5 ? idmAccel(curN.follSp, curN.follMaxSp, curN.follGap + c.len + curN.leadGap, curN.follSp - curN.leadSp, 2.5, bComf, 2.6, 1.1) : 0;

          const minLane = (c.kind === 'aibus') ? 0 : (ave.dir === -1 ? 0 : 1);
          const maxLane = (c.kind === 'aibus') ? 3 : (ave.dir === -1 ? 2 : 3);
          let bestCand = -1, bestGain = 0.42; // MOBIL threshold Δa_th = 0.42 m/s²

          for (const cand of [c.laneIdx - 1, c.laneIdx + 1]) {
            if (cand < minLane || cand > maxLane) continue;
            const candX = ave.x + AVE_OFFS[cand];
            const newN = this.findLaneNeighbors(i, c, candX, activeCount, bus, fx, fz);
            // Physical non-overlap & safe cut-in guard
            if (newN.leadGap < 3.4 || newN.follGap < 3.8) continue;
            // Extra buffer around the player bus (center + angled front nose) so AI never cuts across an overtaking player!
            const bFrontX = bus.x - Math.sin(bus.yaw) * 4.2;
            const bAlong = (bus.z - c.z) * c.dir;
            const halfBusSum = (c.len + bus.length) * 0.5;
            const busNearCand = (Math.abs(bus.x - candX) < 3.4 || Math.abs(bFrontX - candX) < 3.4);
            if (busNearCand && bAlong > -(halfBusSum + 18.0) && bAlong < (halfBusSum + 6.5)) continue;
            // Do not initiate a standstill sideways lane change right in front of an approaching player bus
            if (c.speed < 0.8 && bAlong < 0 && bAlong > -(halfBusSum + 24.0) && Math.abs(bus.x - c.x) < 9.0 && bus.v > 1.2) continue;

            const aNewAfter = newN.follGap < 1e5 ? idmAccel(newN.follSp, newN.follMaxSp, newN.follGap, newN.follSp - c.speed, 2.5, bComf, 2.6, 1.1) : 0;
            // MOBIL Safety Criterion: do not force new follower to brake harder than -bSafe (-3.0 m/s²)
            if (aNewAfter < -3.0) continue;

            const aNewBefore = newN.follGap < 1e5 ? idmAccel(newN.follSp, newN.follMaxSp, newN.follGap + c.len + newN.leadGap, newN.follSp - newN.leadSp, 2.5, bComf, 2.6, 1.1) : 0;
            const aEgoAfter = idmAccel(c.speed, v0, newN.leadGap, c.speed - newN.leadSp, aMax, bComf, 2.8, 1.15);

            // Politeness p = 0.22; AI buses get a +0.60 m/s² bias to return to their BUS ONLY lane when clear!
            const homeBias = (c.kind === 'aibus' && cand === c.homeLaneIdx) ? 0.60 : (c.kind === 'aibus' && c.laneIdx === c.homeLaneIdx ? -0.15 : 0);
            const gain = (aEgoAfter - aEgoNow) + 0.22 * ((aNewAfter - aNewBefore) + (aOldAfter - aOldNow)) + homeBias;
            if (gain > bestGain) {
              bestGain = gain;
              bestCand = cand;
            }
          }

          if (bestCand !== -1) {
            c.laneIdx = bestCand;
            c.targetFixed = ave.x + AVE_OFFS[bestCand];
            c.lcCooldown = 1.6;
          } else {
            c.lcCooldown = 0.35;
          }
        }

        // Smooth kinematic lateral lane-change motion (no standstill crab-walking into player bus!)
        const dxLat = c.targetFixed - c.x;
        let maxLatSp = (c.speed < 0.4) ? 0.95 : clamp(c.speed * 0.48, 0.95, 2.45);
        let latStep = clamp(dxLat, -maxLatSp * dt, maxLatSp * dt);
        if (Math.abs(latStep) > 1e-4) {
          const bfx = -Math.sin(bus.yaw), bfz = -Math.cos(bus.yaw);
          let sideSwipeRisk = false;
          for (const so of [-4.2, 0.0, 4.2]) {
            const bx = bus.x + bfx * so, bz = bus.z + bfz * so;
            if (Math.abs(bz - c.z) < (c.len * 0.5 + 4.8)) {
              const curLat = Math.abs(bx - c.x);
              const nxtLat = Math.abs(bx - (c.x + latStep));
              if (nxtLat < (1.38 + c.rad + 1.15) && nxtLat <= curLat) { sideSwipeRisk = true; break; }
            }
          }
          if (sideSwipeRisk) latStep = 0;
        }
        c.x += latStep;
        c.laneOff = Math.abs(c.x - c.baseFixed);
        const steerDir = (c.dir === -1) ? -1 : 1; // Left shift increases yaw for both N and S
        c.yaw = c.baseYaw + clamp(steerDir * latStep * 12, -0.22, 0.22);
      } else {
        // Cross-streets (E-W): pass parked hazards cleanly if any sit on E 57th St
        const leftZ = -fx;
        let hzBlock = false;
        for (const h of parkedHazards) {
          const along = (h.x - c.x) * fx;
          if (along > -(c.len * 0.5 + 6) && along < 36 && Math.abs(h.z - c.baseFixed) < 2.5) { hzBlock = true; break; }
        }
        const tgtZ = c.baseFixed + (hzBlock ? leftZ * 3.8 : 0);
        const dzLat = clamp(tgtZ - c.z, -2.2 * dt, 2.2 * dt);
        c.z += dzLat;
        c.yaw = c.baseYaw + clamp(dzLat * (c.dir === -1 ? 10 : -10), -0.2, 0.2);
      }

      // 1. UNIFIED IDM LONGITUDINAL CONTROLLER (Most restrictive of: lights, AI cars, player bus, parked trucks, peds)
      let acc = idmAccel(c.speed, v0, 1e6, 0, aMax, bComf);

      // 1a. Traffic Light obedience (virtual stopped leader at stop bar)
      for (const inter of intersections) {
        if (Math.abs(inter.z - c.z) > 36 || Math.abs(inter.x - c.x) > 36) continue;
        const distAlong = c.axis === 'Z' ? (inter.z - c.z) * c.dir : (inter.x - c.x) * c.dir;
        const latDist = c.axis === 'Z' ? Math.abs(inter.x - c.x) : Math.abs(inter.z - c.z);
        if (latDist < 10.5 && distAlong > 0 && distAlong < 32) {
          const stopDist = (c.axis === 'Z' ? inter.stHalfW : inter.aveHalfW) + 3.8 + c.len * 0.5;
          const light = c.axis === 'Z' ? inter.nsState : inter.ewState;
          const gap = distAlong - stopDist;
          if (light !== 'GREEN' && gap > -1.2) {
            acc = Math.min(acc, idmAccel(c.speed, v0, gap, c.speed, aMax, 3.8, 1.4, 0.9));
          }
        }
      }

      // 1b. Other active AI vehicles ahead
      for (let j = 0; j < activeCount; j++) {
        if (i === j) continue;
        const o = this.cars[j];
        const dx = o.x - c.x, dz = o.z - c.z;
        if (Math.abs(dx) > 32 || Math.abs(dz) > 32) continue;
        const along = dx * fx + dz * fz;
        const lat = Math.abs(dx * (-fz) + dz * fx);
        if (along > 0 && along < 30 && lat < (c.wid + o.wid) * 0.54) {
          const gap = along - (c.len + o.len) * 0.5;
          const oSame = (o.axis === c.axis && o.dir === c.dir);
          const dv = c.speed - (oSame ? o.speed : 0);
          acc = Math.min(acc, idmAccel(c.speed, v0, gap, dv, aMax, bComf, 2.7, 1.15));
        }
      }

      // 1c. Player Bus ahead (3-sphere check + NYS Yield-to-Signaling-Bus courtesy for clean van overtakes!)
      if (Math.abs(bus.x - c.x) < 42 && Math.abs(bus.z - c.z) < 42) {
        const bfx = -Math.sin(bus.yaw), bfz = -Math.cos(bus.yaw);
        const bAlign = bfx * fx + bfz * fz;
        const bProj = bAlign * bus.v;
        const dv = c.speed - Math.max(0, bProj);
        for (const so of [-4.2, 0.0, 4.2]) {
          const dx = (bus.x + bfx * so) - c.x, dz = (bus.z + bfz * so) - c.z;
          const along = dx * fx + dz * fz;
          const lat = Math.abs(dx * (-fz) + dz * fx);
          if (along > 0 && along < 34 && lat < c.rad + 1.38 + 0.65) {
            const gap = along - (c.len * 0.5 + 1.65);
            acc = Math.min(acc, idmAccel(c.speed, v0, gap, dv, aMax, 4.2, 2.8, 1.2));
            if (gap < 3.0 && Math.abs(bus.v) < 0.4 && c.honkCd <= 0 && rand() < 0.008 && Math.hypot(dx, dz) < 22) {
              sound.playCabHonk(); c.honkCd = 7;
            }
          }
        }
        // Cooperative NYC Yield-to-Bus (NYS VTL §1142-a): cars 5..30m behind a left-signaling bus smoothly open a 7.5m merge pocket!
        // Cars closer than 5m pass through briskly so they never camp in the bus's blind spot.
        if (bus.blinkLeft && bAlign > 0.65) {
          const dxB = bus.x - c.x, dzB = bus.z - c.z;
          const alongB = dxB * fx + dzB * fz;
          const brx = Math.cos(bus.yaw), brz = -Math.sin(bus.yaw);
          const carLeftOfBus = -((c.x - bus.x) * brx + (c.z - bus.z) * brz);
          if (carLeftOfBus > 1.8 && carLeftOfBus < 6.4 && alongB > 12.0 && alongB < 42.0) {
            const yieldGap = alongB - (c.len + bus.length) * 0.5;
            if (yieldGap > 5.0) {
              acc = Math.min(acc, idmAccel(c.speed, v0, yieldGap, dv, aMax, 3.2, 7.5, 1.2));
            }
          }
        }
      }

      // 1d. Parked hazards ahead
      for (const h of parkedHazards) {
        const dx = h.x - c.x, dz = h.z - c.z;
        const along = dx * fx + dz * fz, lat = Math.abs(dx * (-fz) + dz * fx);
        if (along > 0 && along < 24 && lat < 2.75) {
          const gap = along - (c.len + h.l) * 0.5;
          acc = Math.min(acc, idmAccel(c.speed, v0, gap, c.speed, aMax, 4.0, 3.0, 1.1));
        }
      }

      // 1e. Yield to crossing pedestrians actually entering or occupying our lane
      for (let p = 0; p < peds.length; p++) {
        const ped = peds[p];
        if (!ped.crossing || ped.active === false) continue;
        const dx = ped.x - c.x, dz = ped.z - c.z;
        if (Math.abs(dx) > 15 || Math.abs(dz) > 15) continue;
        const along = dx * fx + dz * fz;
        const signedLat = dx * (-fz) + dz * fx;
        const lat = Math.abs(signedLat);
        if (along <= 1.5 || along >= 13.0) continue;
        const pvx = ped.axis === 'X' ? ped.dir : 0, pvz = ped.axis === 'Z' ? ped.dir : 0;
        const parallel = Math.abs(pvx * fx + pvz * fz) > 0.65;
        if (parallel && lat > 1.35) continue;
        const latVel = pvx * (-fz) + pvz * fx;
        const movingAway = (signedLat * latVel > 0.2);
        if (lat < (movingAway ? 1.25 : 1.95)) {
          const gap = along - c.len * 0.5 - 1.5;
          acc = Math.min(acc, idmAccel(c.speed, v0, gap, c.speed, aMax, 4.5, 1.5, 0.9));
        }
      }

      c.braking = (acc < -1.1) || (c.speed < 0.3 && acc <= 0.05);
      c.speed = clamp(c.speed + acc * dt, 0, c.maxSpeed);
      if (c.speed < 0.08 && acc <= 0) c.speed = 0;

      c.x += fx * c.speed * dt; c.z += fz * c.speed * dt;
      c.wheelSpin += (c.speed / 0.35) * dt;

      if (c.axis === 'Z') { if (c.z < -WORLD_Z_HALF) c.z = WORLD_Z_HALF; else if (c.z > WORLD_Z_HALF) c.z = -WORLD_Z_HALF; }
      else { if (c.x < -202) c.x = 202; else if (c.x > 202) c.x = -202; }
    }
  }

  draw(renderer, bus, time) {
    const nf = renderer.currentTod.nightFactor;
    const headEm = 0.35 + nf * 1.65;
    const flashA = Math.floor(time * 7.0) % 2 === 0;

    for (const c of this.cars) {
      if (c.active === false) continue;
      const dist = Math.hypot(c.x - bus.x, c.z - bus.z);
      if (dist > 205) continue;
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
      const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
      const hiDetail = dist < 115;

      // Grounded Contact Shadow
      renderer.addAlphaQuad(c.x, 0.028, c.z, c.yaw, c.wid * 1.24, c.len * 1.12, 0.01, 0.02, 0.04, 0.56, 1);

      if (c.kind === 'aibus') {
        renderer.addRBox(c.x, 1.56, c.z, c.yaw, 0, 0, c.wid, 2.48, c.len, 1, 1, 1, 0, TEX.BUS_SIDE, 1, 1, 0.20);
        renderer.addCabin(c.x - fx * 0.4, 2.94, c.z - fz * 0.4, c.yaw, 0, 0, c.wid * 0.82, 0.26, c.len * 0.74, 0.92, 0.94, 0.97, 0, TEX.SOLID, 1, 1, 0.26);
        renderer.addRBox(c.x + fx * (c.len * 0.5 + 0.01), 1.56, c.z + fz * (c.len * 0.5 + 0.01), c.yaw, 0, 0, c.wid * 0.96, 2.40, 0.12, 1, 1, 1, 0, TEX.BUS_FRONT, 1, 1, 0.14);
      } else if (c.kind === 'truck' || c.kind === 'fdny') {
        const isFdny = c.kind === 'fdny';
        const boxCol = isFdny ? [0.95, 0.96, 0.98] : c.col;
        // Beveled cargo body + sculpted aerodynamic cab & sloped windshield
        renderer.addRBox(c.x - fx * 0.72, 1.72, c.z - fz * 0.72, c.yaw, 0, 0, c.wid, 2.26, 4.45, boxCol[0], boxCol[1], boxCol[2], 0, TEX.SOLID, 1, 1, 0.34);
        if (isFdny) {
          renderer.addRBox(c.x - fx * 0.72, 1.62, c.z - fz * 0.72, c.yaw, 0, 0, c.wid + 0.04, 0.42, 4.48, 0.88, 0.10, 0.10, 0, TEX.SOLID, 1, 1, 0.24);
          // Pulsing Red & White FDNY Emergency Lightbar Pods!
          renderer.addSphere(c.x + fx * 1.9 + rx * 0.45, 2.22, c.z + fz * 1.9 + rz * 0.45, c.yaw, 0, 0, 0.68, 0.20, 0.28, 1.0, 0.08, 0.08, flashA ? 3.2 : 0.3, TEX.SOLID, 1, 1, 0.1);
          renderer.addSphere(c.x + fx * 1.9 - rx * 0.45, 2.22, c.z + fz * 1.9 - rz * 0.45, c.yaw, 0, 0, 0.68, 0.20, 0.28, 1.0, 0.96, 0.92, flashA ? 0.3 : 3.0, TEX.SOLID, 1, 1, 0.1);
          if (dist < 42) renderer.addLight(c.x + fx * 1.9, 2.6, c.z + fz * 1.9, 14, 1.0, 0.12, 0.10, flashA ? 1.3 : 0.2);
        } else {
          renderer.addCabin(c.x - fx * 0.25, 2.94, c.z - fz * 0.25, c.yaw, 0, 0, c.wid * 0.90, 0.24, 3.60, 0.80, 0.82, 0.86, 0, TEX.SOLID, 1, 1, 0.38);
        }
        const cabC = isFdny ? [0.88, 0.10, 0.10] : c.col;
        renderer.addRBox(c.x + fx * 2.08, 0.96, c.z + fz * 2.08, c.yaw, 0, 0, 2.08, 0.98, 1.78, cabC[0], cabC[1], cabC[2], 0, TEX.SOLID, 1, 1, 0.22);
        renderer.addCabin(c.x + fx * 2.02, 1.72, c.z + fz * 2.02, c.yaw, 0, 0, 2.00, 0.72, 1.66, cabC[0] * 0.96, cabC[1] * 0.96, cabC[2] * 0.96, 0, TEX.SOLID, 1, 1, 0.20);
        renderer.addCabin(c.x + fx * 2.08, 1.69, c.z + fz * 2.08, c.yaw, 0, 0, 2.03, 0.56, 1.56, 0.06, 0.11, 0.19, 0, TEX.SOLID, 1, 1, 0.05);
        renderer.addRBox(c.x + fx * 2.98, 0.64, c.z + fz * 2.98, c.yaw, 0, 0, 2.12, 0.28, 0.22, 0.14, 0.16, 0.19, 0, TEX.SOLID, 1, 1, 0.34);
      } else {
        // Sculpted Aerodynamic Sedan / Gloss Black NYC SUV / Authentic NYC Yellow Cab!
        const isTaxi = c.kind === 'taxi', isSuv = c.kind === 'suv';
        const paint = isTaxi ? [0.95, 0.68, 0.02] : c.col;
        const bodyH = isSuv ? 0.80 : 0.62;
        const cabH = isSuv ? 0.74 : 0.60;
        const cabL = isSuv ? c.len * 0.68 : c.len * 0.56;
        const cabShift = isSuv ? -0.34 : -0.16;

        // Beveled sculpted lower body (catches smooth specular highlights along hood, fenders & trunk!)
        renderer.addRBox(c.x, 0.36 + bodyH * 0.5, c.z, c.yaw, 0, 0, c.wid, bodyH, c.len, isTaxi ? 1 : paint[0], isTaxi ? 1 : paint[1], isTaxi ? 1 : paint[2], 0, c.tex, 1, 1, 0.14);
        // Crisp glossy shoulder deck (keeps taxi checker strictly on side doors!)
        renderer.addRBox(c.x, 0.36 + bodyH - 0.01, c.z, c.yaw, 0, 0, c.wid * 0.94, 0.08, c.len * 0.95, paint[0], paint[1], paint[2], 0, TEX.SOLID, 1, 1, 0.12);
        // Wrap-around dark reflective sloped windshield, fastback rear glass & side greenhouse!
        renderer.addCabin(c.x + fx * cabShift, 0.36 + bodyH + cabH * 0.44, c.z + fz * cabShift, c.yaw, 0, 0, c.wid * 0.88, cabH * 0.92, cabL, 0.05, 0.10, 0.18, 0, TEX.SOLID, 1, 1, 0.04);
        // Sleek beveled painted roof panel capping the aerodynamic glass greenhouse
        renderer.addRBox(c.x + fx * (cabShift - cabL * 0.04), 0.36 + bodyH + cabH * 0.91, c.z + fz * (cabShift - cabL * 0.04), c.yaw, 0, 0, c.wid * 0.70, 0.09, cabL * 0.51, paint[0] * 0.98, paint[1] * 0.98, paint[2] * 0.98, 0, TEX.SOLID, 1, 1, 0.12);

        if (hiDetail) {
          // Rounded front grille + sculpted front & rear bumpers + aerodynamic sphere side mirrors!
          renderer.addRBox(c.x + fx * (c.len * 0.5 + 0.01), 0.58, c.z + fz * (c.len * 0.5 + 0.01), c.yaw, 0, 0, c.wid * 0.52, 0.24, 0.10, 0.10, 0.11, 0.14, 0, TEX.SOLID, 1, 1, 0.20);
          renderer.addRBox(c.x + fx * (c.len * 0.5 + 0.02), 0.37, c.z + fz * (c.len * 0.5 + 0.02), c.yaw, 0, 0, c.wid * 0.96, 0.18, 0.14, 0.12, 0.13, 0.16, 0, TEX.SOLID, 1, 1, 0.36);
          renderer.addRBox(c.x - fx * (c.len * 0.5 + 0.02), 0.37, c.z - fz * (c.len * 0.5 + 0.02), c.yaw, 0, 0, c.wid * 0.96, 0.18, 0.14, 0.12, 0.13, 0.16, 0, TEX.SOLID, 1, 1, 0.36);
          for (const s of [-1, 1]) {
            renderer.addSphere(c.x + rx * (s * (c.wid * 0.53)) + fx * 0.44, 0.36 + bodyH + 0.12, c.z + rz * (s * (c.wid * 0.53)) + fz * 0.44, c.yaw, 0, 0, 0.18, 0.11, 0.15, paint[0], paint[1], paint[2], 0, TEX.SOLID, 1, 1, 0.16);
          }
        }
        // Sleek Glowing NYC Yellow Cab Roof Medallion Pod!
        if (isTaxi) {
          renderer.addRBox(c.x + fx * (cabShift + 0.08), 0.36 + bodyH + cabH + 0.07, c.z + fz * (cabShift + 0.08), c.yaw, 0, 0, 0.56, 0.20, 0.26, 1.0, 0.92, 0.48, 1.0 + nf * 1.4, TEX.SOLID, 1, 1, 0.14);
        }
      }

      // Smooth Rounded LED Headlights & Glowing Red Brake/Tail Light Lenses
      const brkEm = c.braking ? 2.5 : (0.24 + nf * 0.55);
      for (const s of [-1, 1]) {
        const lx = s * (c.wid * 0.36);
        renderer.addSphere(c.x + rx * lx + fx * (c.len * 0.5 + 0.01), 0.68, c.z + rz * lx + fz * (c.len * 0.5 + 0.01), c.yaw, 0, 0, 0.32, 0.15, 0.09, 1.0, 0.97, 0.88, headEm, TEX.SOLID, 1, 1, 0.08);
        renderer.addSphere(c.x + rx * lx - fx * (c.len * 0.5 + 0.01), 0.74, c.z + rz * lx - fz * (c.len * 0.5 + 0.01), c.yaw, 0, 0, 0.36, 0.17, 0.09, 1.0, 0.10, 0.08, brkEm, TEX.SOLID, 1, 1, 0.08);
      }

      // Rotating 3D Wheels + Metallic Alloy Rims (20-segment smooth cylinders!)
      if (hiDetail) {
        const wzOff = c.len * 0.31, wxOff = c.wid * 0.47;
        for (const sx of [-wxOff, wxOff]) for (const sz of [-wzOff, wzOff]) {
          const wx = c.x + rx * sx + fx * sz, wz = c.z + rz * sx + fz * sz;
          renderer.addCyl(wx, 0.35, wz, c.yaw, c.wheelSpin, PI * 0.5, 0.70, 0.26, 0.70, 0.09, 0.10, 0.12, 0, TEX.SOLID, 1, 1, 0.88);
          if (dist < 62) {
            renderer.addCyl(wx, 0.35, wz, c.yaw, c.wheelSpin, PI * 0.5, 0.38, 0.29, 0.38, 0.76, 0.79, 0.84, 0, TEX.SOLID, 1, 1, 0.18);
          }
        }
      }
    }

    // Blinking hazards on double-parked delivery trucks
    const hazOn = Math.floor(time * 2.6) % 2 === 0;
    for (const h of parkedHazards) {
      if (Math.hypot(h.x - bus.x, h.z - bus.z) > 150) continue;
      const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw), rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw);
      const em = hazOn ? 2.8 : 0.1;
      for (const s of [-0.88, 0.88]) {
        renderer.addSphere(h.x + rx * s - fx * 2.9, 0.92, h.z + rz * s - fz * 2.9, h.yaw, 0, 0, 0.24, 0.22, 0.10, 1.0, 0.62, 0.04, em, TEX.SOLID, 1, 1, 0.15);
        renderer.addSphere(h.x + rx * s + fx * 3.02, 0.92, h.z + rz * s + fz * 3.02, h.yaw, 0, 0, 0.24, 0.22, 0.10, 1.0, 0.62, 0.04, em, TEX.SOLID, 1, 1, 0.15);
      }
    }
  }
}
