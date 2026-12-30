import { PI, TWO_PI, clamp, lerp, rand, randRange, randInt } from "../math.js";
import { sound } from "../sound.js";
import { TEX } from "../textures.js";
import { AVENUES, Z_BOT, WORLD_Z_HALF, STREETS, ROUTE_STOPS, intersections } from "../city/corridor.js";
import { routeState } from "../route.js";
import { triggerCollisionGameOver } from "../events.js";
import { simOps } from "../sim/operations.js";
import { M15_STOP_META } from "../data/m15-schedule.js";

// =========================================================================
// 8. BUSTLING MANHATTAN PEDESTRIANS (~340 NEW YORKERS WITH ARMS, HAIR & BAGS!)
// =========================================================================
export class PedestrianSystem {
  constructor() {
    this.peds = [];
    this.coatColors = [
      [0.10, 0.13, 0.20], [0.64, 0.16, 0.16], [0.14, 0.34, 0.26], [0.74, 0.56, 0.34],
      [0.09, 0.10, 0.12], [0.42, 0.24, 0.18], [0.16, 0.34, 0.58], [0.72, 0.74, 0.78],
      [0.72, 0.40, 0.12], [0.34, 0.16, 0.34], [0.24, 0.30, 0.22], [0.56, 0.12, 0.24]
    ];
    this.skinColors = [
      [0.88, 0.71, 0.58], [0.74, 0.54, 0.40], [0.48, 0.33, 0.24], [0.92, 0.77, 0.66], [0.62, 0.44, 0.32]
    ];
    this.hairColors = [
      [0.08, 0.07, 0.07], [0.24, 0.16, 0.10], [0.55, 0.40, 0.22], [0.42, 0.22, 0.12], [0.68, 0.68, 0.70]
    ];
    this.walkerCount = 340;
    this.spawnSidewalkWalkers(this.walkerCount); // Dense NYC rush-hour sidewalks & crosswalks!
    this.spawnStopPassengers(0.95);              // Starts in PM Rush Hour (13-20 commuters per stop!)
  }

  reset(rushFactor = 0.95) {
    this.peds = [];
    this.spawnSidewalkWalkers(this.walkerCount);
    this.spawnStopPassengers(rushFactor);
  }

  rushStopCount(rushFactor = 0.85, stopIdx = -1) {
    const w = (stopIdx >= 0 && M15_STOP_META[stopIdx]) ? M15_STOP_META[stopIdx].demandW : 1.0;
    const base = rushFactor >= 0.72 ? randInt(11, 17) : (rushFactor >= 0.35 ? randInt(5, 9) : randInt(1, 4));
    return clamp(Math.round(base * w), 1, 22);
  }

  makePed(x, z, yaw, role, stopIdx = -1) {
    return {
      x, z, yaw, role, stopIdx,
      coat: this.coatColors[randInt(0, this.coatColors.length - 1)],
      skin: this.skinColors[randInt(0, this.skinColors.length - 1)],
      hair: this.hairColors[randInt(0, this.hairColors.length - 1)],
      pants: rand() > 0.45 ? [0.12, 0.16, 0.24] : [0.16, 0.16, 0.18],
      hasBag: rand() < 0.55,
      bagCol: rand() > 0.5 ? [0.18, 0.14, 0.12] : [0.76, 0.58, 0.30],
      speed: randRange(1.25, 1.82),
      phase: randRange(0, TWO_PI),
      height: randRange(1.60, 1.86),
      axis: 'Z', dir: 1, crossing: false, active: true,
      targetX: x, targetZ: z, alive: true, hitCd: 0
    };
  }

  spawnSidewalkWalkers(count) {
    for (let i = 0; i < count; i++) {
      const alongAve = rand() < 0.68;
      let x, z, axis, dir, yaw;
      if (alongAve) {
        const ave = rand() < 0.65 ? AVENUES[rand() < 0.5 ? 3 : 4] : AVENUES[randInt(0, AVENUES.length - 1)];
        const side = rand() < 0.5 ? -1 : 1;
        x = ave.x + side * (ave.halfW + randRange(1.3, 3.6));
        z = randRange(Z_BOT - 380, Z_BOT + 36);
        axis = 'Z'; dir = rand() < 0.5 ? 1 : -1;
        yaw = dir === -1 ? 0 : PI;
      } else {
        const st = STREETS[randInt(Math.max(0, STREETS.length - 10), STREETS.length - 1)];
        const side = rand() < 0.5 ? -1 : 1;
        z = st.z + side * (st.halfW + randRange(1.2, 3.2));
        x = randRange(-188, 188);
        axis = 'X'; dir = rand() < 0.5 ? 1 : -1;
        yaw = dir === 1 ? -PI * 0.5 : PI * 0.5;
      }
      const p = this.makePed(x, z, yaw, 'walker');
      p.axis = axis; p.dir = dir;
      this.peds.push(p);
    }
  }

  spawnStopPassengers(rushFactor = 0.95) {
    for (let i = 0; i < ROUTE_STOPS.length; i++) this.populateStop(i, this.rushStopCount(rushFactor, i));
  }

  syncRushCrowds(rushFactor, activeStopIdx, bus, boardingActive) {
    for (let i = 0; i < ROUTE_STOPS.length; i++) {
      const s = ROUTE_STOPS[i];
      if (i === activeStopIdx && (boardingActive || (bus && Math.hypot(bus.x - s.x, bus.z - s.z) < 22))) continue;
      const cur = this.countWaitingAt(i);
      const target = this.rushStopCount(rushFactor, i);
      if (cur < target - 2) {
        this.populateStop(i, target - cur);
      } else if (cur > target + 2) {
        let toTrim = cur - target;
        for (const p of this.peds) {
          if (toTrim <= 0) break;
          if (p.alive && p.role === 'waiting' && p.stopIdx === i) { p.alive = false; toTrim--; }
        }
      }
    }
    this.peds = this.peds.filter(p => p.alive);
  }

  populateStop(stopIdx, count) {
    const s = ROUTE_STOPS[stopIdx];
    const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    for (let k = 0; k < count; k++) {
      const px = s.x + rx * randRange(2.2, 4.1) + fx * randRange(-6.4, 6.4);
      const pz = s.z + rz * randRange(2.2, 4.1) + fz * randRange(-6.4, 6.4);
      this.peds.push(this.makePed(px, pz, s.yaw + PI * 0.5, 'waiting', stopIdx));
    }
  }

  spawnAlightingPassenger(bus) {
    const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
    const rx = Math.cos(bus.yaw), rz = -Math.sin(bus.yaw);
    const sx = bus.x + rx * 1.32 - fx * (0.65 + randRange(-0.22, 0.22));
    const sz = bus.z + rz * 1.32 - fz * (0.65 + randRange(-0.22, 0.22));
    const p = this.makePed(sx, sz, bus.yaw - PI * 0.5, 'alighting');
    p.targetX = sx + rx * randRange(2.8, 4.0) + fx * randRange(-3.4, 3.4);
    p.targetZ = sz + rz * randRange(2.8, 4.0) + fz * randRange(-3.4, 3.4);
    this.peds.push(p);
  }

  countWaitingAt(stopIdx) {
    let c = 0;
    for (const p of this.peds) if (p.alive && (p.role === 'waiting' || p.role === 'boarding') && p.stopIdx === stopIdx) c++;
    return c;
  }

  countBoardingAt(stopIdx) {
    let c = 0;
    for (const p of this.peds) if (p.alive && p.role === 'boarding' && p.stopIdx === stopIdx) c++;
    return c;
  }

  countAlighting() {
    let c = 0;
    for (const p of this.peds) if (p.alive && p.role === 'alighting') c++;
    return c;
  }

  update(dt, bus, now, rushFactor = 0.85) {
    const fxBus = -Math.sin(bus.yaw), fzBus = -Math.cos(bus.yaw);
    const rxBus = Math.cos(bus.yaw), rzBus = -Math.sin(bus.yaw);
    const fDoorX = bus.x + rxBus * 1.55 + fxBus * 4.65, fDoorZ = bus.z + rzBus * 1.55 + fzBus * 4.65;
    const rDoorX = bus.x + rxBus * 1.55 - fxBus * 0.65, rDoorZ = bus.z + rzBus * 1.55 - fzBus * 0.65;
    const pedFactor = simOps.conditions ? simOps.conditions.pedDensity : rushFactor;
    const activeWalkers = Math.round(lerp(0.18, 1.0, pedFactor) * this.walkerCount);
    let walkerSeen = 0;

    for (let i = 0; i < this.peds.length; i++) {
      const p = this.peds[i];
      if (!p.alive) continue;
      if (p.role === 'walker') {
        p.active = (walkerSeen++ < activeWalkers);
        if (!p.active) continue;
      } else {
        p.active = true;
      }
      p.hitCd = Math.max(0, p.hitCd - dt);

      if (p.role === 'waiting') { p.phase += dt * 0.8; continue; }
      if (p.role === 'boarding') {
        const df = Math.hypot(fDoorX - p.x, fDoorZ - p.z), dr = Math.hypot(rDoorX - p.x, rDoorZ - p.z);
        const tx = df <= dr ? fDoorX : rDoorX, tz = df <= dr ? fDoorZ : rDoorZ;
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.72) {
          p.alive = false;
          if (bus.passengers < bus.maxPassengers) {
            bus.passengers++; routeState.totalServed++; routeState.boardedThisStop++;
            sound.playChime(920, 1240, 0.14);
          }
        } else {
          p.yaw = Math.atan2(-dx, -dz);
          p.x += (dx / d) * 2.25 * dt; p.z += (dz / d) * 2.25 * dt; p.phase += dt * 9.5;
        }
        continue;
      }
      if (p.role === 'alighting') {
        const dx = p.targetX - p.x, dz = p.targetZ - p.z, d = Math.hypot(dx, dz);
        if (d < 0.6) {
          p.role = 'walker'; p.axis = Math.abs(Math.sin(bus.yaw)) > 0.5 ? 'X' : 'Z';
          p.dir = rand() < 0.5 ? 1 : -1;
          p.yaw = p.axis === 'Z' ? (p.dir === -1 ? 0 : PI) : (p.dir === 1 ? -PI * 0.5 : PI * 0.5);
        } else {
          p.yaw = Math.atan2(-dx, -dz);
          p.x += (dx / d) * 1.8 * dt; p.z += (dz / d) * 1.8 * dt; p.phase += dt * 8.0;
        }
        continue;
      }

      const vx = p.axis === 'X' ? p.dir : 0, vz = p.axis === 'Z' ? p.dir : 0;
      let canWalk = true; p.crossing = false;

      for (const inter of intersections) {
        if (Math.abs(inter.x - p.x) > 16 || Math.abs(inter.z - p.z) > 16) continue;
        const along = p.axis === 'Z' ? (inter.z - p.z) * p.dir : (inter.x - p.x) * p.dir;
        const perp = p.axis === 'Z' ? Math.abs(inter.x - p.x) : Math.abs(inter.z - p.z);
        const roadHalf = p.axis === 'Z' ? inter.stHalfW : inter.aveHalfW;
        const otherHalf = p.axis === 'Z' ? inter.aveHalfW : inter.stHalfW;
        if (perp > otherHalf - 0.5 && perp < otherHalf + 4.5) {
          if (Math.abs(along) < roadHalf + 0.5) p.crossing = true;
          else if (along > roadHalf + 0.5 && along < roadHalf + 2.4) {
            if (!(p.axis === 'Z' ? inter.walkNS : inter.walkEW)) canWalk = false;
          }
        }
      }

      let hurry = 1.0;
      const dbx = p.x - bus.x, dbz = p.z - bus.z;
      if (Math.abs(dbx) < 13 && Math.abs(dbz) < 13) {
        const blon = dbx * fxBus + dbz * fzBus, blat = dbx * rxBus + dbz * rzBus;
        const walkLat = vx * rxBus + vz * rzBus;
        if (p.crossing && blon > 5.8 && blon < 12.0 && Math.abs(blat) < 3.0) {
          // Crossing ahead of a yielding/approaching bus: briskly clear the crosswalk in their own crossing direction!
          hurry = bus.horn ? 2.1 : 1.65;
        }
        if (blon > -6.5 && blon < 8.5 && Math.abs(blat) < 2.2) {
          // Only push sideways if the bus is moving or the pedestrian is alongside/inside the bus body.
          // Never shove a crossing pedestrian backward against their own walk vector in front of a stopped bus!
          if (Math.abs(bus.v) > 0.7 || blon < 6.2) {
            let sideSign = blat >= 0 ? 1 : -1;
            if (Math.abs(walkLat) > 0.5 && blat * walkLat > -0.65) {
              sideSign = Math.sign(walkLat);
            }
            const dodgeSp = bus.horn ? 4.2 : 2.8;
            p.x += rxBus * sideSign * dodgeSp * dt; p.z += rzBus * sideSign * dodgeSp * dt;
            p.phase += dt * 11;
          }
          if (blon > -5.8 && blon < 6.0 && Math.abs(blat) < 1.38 && Math.abs(bus.v) > 2.2 && p.hitCd <= 0) {
            const impactMph = Math.round(Math.abs(bus.v) * 2.23694);
            p.hitCd = 4.0; bus.v = 0;
            triggerCollisionGameOver('Struck a pedestrian in the crosswalk', impactMph);
            return;
          }
        }
      }

      if (canWalk) {
        const sp = (p.crossing ? p.speed * 1.25 : p.speed) * hurry;
        p.x += vx * sp * dt; p.z += vz * sp * dt; p.phase += dt * sp * 5.2;
      }
      if (Math.abs(p.z - bus.z) > 260) {
        if (p.axis === 'Z') {
          p.z = clamp(bus.z + (p.z > bus.z ? -randRange(140, 240) : randRange(140, 240)), -WORLD_Z_HALF + 14, WORLD_Z_HALF - 14);
        } else {
          const nearSts = STREETS.filter(s => Math.abs(s.z - bus.z) < 230);
          if (nearSts.length) {
            const st = nearSts[randInt(0, nearSts.length - 1)];
            p.z = st.z + (rand() < 0.5 ? -1 : 1) * (st.halfW + randRange(1.2, 3.2));
          }
        }
      }
      if (p.axis === 'Z') { if (p.z < -WORLD_Z_HALF) p.z = WORLD_Z_HALF; else if (p.z > WORLD_Z_HALF) p.z = -WORLD_Z_HALF; }
      else { if (p.x < -196) p.x = 196; else if (p.x > 196) p.x = -196; }
    }
    if (this.peds.length > 640) this.peds = this.peds.filter(p => p.alive);
  }

  draw(renderer, bus) {
    for (const p of this.peds) {
      if (!p.alive || p.active === false) continue;
      const dist = Math.hypot(p.x - bus.x, p.z - bus.z);
      if (dist > 130) continue;

      const isMoving = p.role !== 'waiting';
      const swing = isMoving ? Math.sin(p.phase) * 0.48 : 0;
      const bob = isMoving ? Math.abs(Math.sin(p.phase)) * 0.045 : 0;
      const y0 = p.crossing ? 0.0 : 0.16;
      const sc = p.height / 1.75;
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);

      // Contact Shadow
      renderer.addAlphaQuad(p.x, y0 + 0.02, p.z, 0, 0.72, 0.72, 0.01, 0.02, 0.03, 0.45, 1);

      // Rounded Sculpted Torso / Coat + Smooth Spherical Shoulders
      renderer.addRBox(p.x, y0 + (1.06 + bob) * sc, p.z, p.yaw, 0, 0, 0.37 * sc, 0.58 * sc, 0.24 * sc, p.coat[0], p.coat[1], p.coat[2], 0, TEX.SOLID, 1, 1, 0.72);
      // Smooth Spherical Head + Organic Hair/Beanie Cap
      renderer.addSphere(p.x, y0 + (1.51 + bob) * sc, p.z, p.yaw, 0, 0, 0.23 * sc, 0.25 * sc, 0.23 * sc, p.skin[0], p.skin[1], p.skin[2], 0, TEX.SOLID, 1, 1, 0.66);
      renderer.addSphere(p.x - fx * (0.015 * sc), y0 + (1.60 + bob) * sc, p.z - fz * (0.015 * sc), p.yaw, 0, 0, 0.245 * sc, 0.16 * sc, 0.245 * sc, p.hair[0], p.hair[1], p.hair[2], 0, TEX.SOLID, 1, 1, 0.74);

      if (dist < 72) {
        // Animated Smooth Cylindrical Striding Legs + Swinging Arms + Rounded Shoulders!
        for (const side of [-1, 1]) {
          const ls = side * swing;
          renderer.addSphere(p.x + rx * (side * 0.21 * sc), y0 + (1.29 + bob) * sc, p.z + rz * (side * 0.21 * sc), p.yaw, 0, 0, 0.15 * sc, 0.15 * sc, 0.16 * sc, p.coat[0] * 0.96, p.coat[1] * 0.96, p.coat[2] * 0.96, 0, TEX.SOLID, 1, 1, 0.74);
          renderer.addCyl(p.x + rx * (side * 0.10 * sc) + fx * (ls * 0.22), y0 + 0.39 * sc, p.z + rz * (side * 0.10 * sc) + fz * (ls * 0.22), p.yaw, ls * 0.7, 0, 0.13 * sc, 0.74 * sc, 0.14 * sc, p.pants[0], p.pants[1], p.pants[2], 0, TEX.SOLID, 1, 1, 0.82);
          renderer.addCyl(p.x + rx * (side * 0.24 * sc) - fx * (ls * 0.16), y0 + (1.03 + bob) * sc, p.z + rz * (side * 0.24 * sc) - fz * (ls * 0.16), p.yaw, -ls * 0.55, 0, 0.105 * sc, 0.50 * sc, 0.11 * sc, p.coat[0] * 0.92, p.coat[1] * 0.92, p.coat[2] * 0.92, 0, TEX.SOLID, 1, 1, 0.75);
        }
        // Rounded Backpack or Briefcase / Tote Bag
        if (p.hasBag) {
          renderer.addRBox(p.x - fx * (0.18 * sc), y0 + (1.08 + bob) * sc, p.z - fz * (0.18 * sc), p.yaw, 0, 0, 0.28 * sc, 0.38 * sc, 0.14 * sc, p.bagCol[0], p.bagCol[1], p.bagCol[2], 0, TEX.SOLID, 1, 1, 0.65);
        }
      } else {
        renderer.addCyl(p.x, y0 + 0.39 * sc, p.z, p.yaw, 0, 0, 0.26 * sc, 0.74 * sc, 0.20 * sc, p.pants[0], p.pants[1], p.pants[2], 0, TEX.SOLID, 1, 1, 0.82);
      }
    }
  }
}
