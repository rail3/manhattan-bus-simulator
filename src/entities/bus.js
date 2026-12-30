import { PI, clamp, lerp } from "../math.js";
import { sound } from "../sound.js";
import { TEX } from "../textures.js";
import { AVENUES, Z_BOT, WORLD_Z_HALF, STREETS, buildingColliders, parkedHazards } from "../city/corridor.js";
import { showToast } from "../ui/hud-utils.js";
import { triggerCollisionGameOver } from "../events.js";
import { simOps } from "../sim/operations.js";

// =========================================================================
// 6. HIGH-QUALITY BUS PHYSICS & DETAILED MULTI-PART MTA M15 SBS BUS
// =========================================================================
export class Bus {
  constructor() {
    this.length = 12.1; this.width = 2.55; this.height = 3.15;
    this.wheelbase = 6.5; this.maxSpeedFwd = 17.88; this.maxSpeedRev = -5.2; // 17.88 m/s = 40.0 MPH exact
    this.resetToStart();
  }

  resetToStart() {
    this.x = 174.0; this.z = Z_BOT + 20.0; this.yaw = 0.0;
    this.v = 0; this.steer = 0; this.wheelSpin = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = false;
    this.gear = 'D1'; this.rpmNorm = 0.12;
    this.pitch = 0; this.pitchVel = 0; this.roll = 0; this.rollVel = 0; this.heave = 0; this.heaveVel = 0;
    this.doorsOpen = false; this.doorAnim = 0;
    this.blinkLeft = false; this.blinkRight = false; this.headlights = true; this.horn = false;
    this.comfort = 100; this.lastHardBrakeToast = 0; this.lastCurbToast = 0; this.lastBumpToast = 0;
    this.wasMoving = false; this.passengers = 34; this.maxPassengers = 60; this.airHissCooldown = 0;
  }

  snapToNearestLane() {
    let best = { d: 1e9, x: this.x, z: this.z, yaw: this.yaw };
    for (const a of AVENUES) {
      const d = Math.abs(this.x - (a.x + a.busLaneOff));
      if (d < best.d) best = { d, x: a.x + a.busLaneOff, z: clamp(this.z, -WORLD_Z_HALF + 20, WORLD_Z_HALF - 20), yaw: a.dir === -1 ? 0 : PI };
    }
    for (const s of STREETS) {
      if (!s.twoWay) continue;
      const d = Math.abs(this.z - (s.z + s.busLanePos));
      if (d < best.d) best = { d, x: clamp(this.x, -190, 190), z: s.z + s.busLanePos, yaw: -PI * 0.5 };
      const d2 = Math.abs(this.z - (s.z + s.busLaneNeg));
      if (d2 < best.d) best = { d: d2, x: clamp(this.x, -190, 190), z: s.z + s.busLaneNeg, yaw: PI * 0.5 };
    }
    this.x = best.x; this.z = best.z; this.yaw = best.yaw; this.v = 0; this.steer = 0;
    showToast('Bus realigned to nearest Bus Lane', 'good');
  }

  toggleDoors() {
    if (Math.abs(this.v) > 1.2) { showToast('Come to a complete stop before opening doors!', 'warn'); return; }
    this.doorsOpen = !this.doorsOpen;
    sound.playAirHiss(this.doorsOpen ? 0.65 : 0.42, 0.24);
  }

  update(dt, input, traffic, now) {
    const speedAbs = Math.abs(this.v);
    const maxSteer = lerp(0.68, 0.24, clamp(speedAbs / 16, 0, 1));
    if (input.autoActive) {
      const target = clamp(input.autoSteerTarget || 0, -maxSteer, maxSteer);
      const diff = target - this.steer;
      const maxDelta = 2.8 * dt;
      this.steer += clamp(diff, -maxDelta, maxDelta);
    } else {
      const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      if (steerInput !== 0) {
        const rate = lerp(2.2, 1.3, clamp(speedAbs / 15, 0, 1));
        this.steer = clamp(this.steer + steerInput * rate * dt, -maxSteer, maxSteer);
      } else {
        const recenter = (1.6 + speedAbs * 0.42) * dt;
        if (Math.abs(this.steer) <= recenter) this.steer = 0;
        else this.steer -= Math.sign(this.steer) * recenter;
      }
    }

    let reqGas = input.autoActive ? clamp(input.autoGas || 0, 0, 1) : (input.up ? 1 : 0);
    let reqBrk = input.autoActive ? clamp(input.autoBrake || 0, 0, 1) : (input.down ? 1 : 0);
    this.handbrake = input.autoActive ? !!input.autoHold : !!input.space;
    if (this.doorsOpen) {
      if (!input.autoActive && reqGas > 0 && now - this.lastCurbToast > 2.2) {
        showToast('Close doors [E] before departing!', 'warn'); this.lastCurbToast = now;
      }
      reqGas = 0; this.handbrake = true;
    }

    let accel = 0;
    const massFactor = 1.0 / (1.0 + this.passengers * 0.0052);
    const grip = simOps.conditions ? simOps.conditions.weather.gripMult : 1.0;
    if (this.handbrake) {
      this.throttle = 0; this.brake = 1;
      accel = speedAbs > 0.05 ? -Math.sign(this.v) * (9.8 * lerp(0.84, 1.0, grip)) : 0;
      if (speedAbs <= 0.05) this.v = 0;
    } else if (reqGas > 0) {
      if (this.v < -0.25) { this.throttle = 0; this.brake = 0.85; accel = 8.8 * grip; }
      else {
        this.throttle = lerp(this.throttle, reqGas, dt * 6); this.brake = 0;
        accel = this.throttle * lerp(4.9, 1.85, clamp(this.v / this.maxSpeedFwd, 0, 1)) * massFactor * lerp(0.90, 1.0, grip);
      }
    } else if (reqBrk > 0) {
      if (this.v > 0.15) {
        this.throttle = 0; this.brake = lerp(this.brake, reqBrk, dt * 9);
        accel = -this.brake * (8.4 * grip);
      } else if (input.autoActive) {
        this.throttle = 0; this.brake = reqBrk; this.v = 0; accel = 0;
      } else {
        this.throttle = lerp(this.throttle, 0.55, dt * 5); this.brake = 0; accel = -2.8 * massFactor;
      }
    } else if (input.autoActive && input.autoRev > 0) {
      if (this.v > 0.15) {
        this.throttle = 0; this.brake = 0.7; accel = -6.5 * grip;
      } else if (this.v > -2.1) {
        this.throttle = lerp(this.throttle, 0.35, dt * 5); this.brake = 0; accel = -2.2 * massFactor;
      } else {
        this.throttle = 0; this.brake = 0; accel = 0;
      }
    } else {
      this.throttle = lerp(this.throttle, 0, dt * 7); this.brake = lerp(this.brake, 0, dt * 9);
      if (speedAbs > 0.06) accel = -Math.sign(this.v) * (0.68 + 0.014 * speedAbs * speedAbs);
      else this.v = 0;
    }

    this.airHissCooldown = Math.max(0, this.airHissCooldown - dt);
    if (this.wasMoving && speedAbs < 0.18 && (this.brake > 0.3 || this.handbrake) && this.airHissCooldown <= 0) {
      sound.playAirHiss(0.36, 0.14); this.airHissCooldown = 2.4;
    }
    this.wasMoving = speedAbs > 1.8;

    const prevV = this.v;
    this.v = clamp(this.v + accel * dt, this.maxSpeedRev, this.maxSpeedFwd);
    const actualAccel = (this.v - prevV) / Math.max(dt, 1e-4);

    const yawRate = (this.v / this.wheelbase) * Math.tan(this.steer);
    const latAccel = this.v * yawRate;
    const maxLat = 5.4 * lerp(0.80, 1.0, grip);
    const clampedYawRate = Math.abs(latAccel) > maxLat ? Math.sign(yawRate) * (maxLat / Math.max(speedAbs, 1)) : yawRate;
    this.yaw += clampedYawRate * dt;
    this.x += -Math.sin(this.yaw) * this.v * dt;
    this.z += -Math.cos(this.yaw) * this.v * dt;
    this.wheelSpin += (this.v / 0.52) * dt;
    this.x = clamp(this.x, -206, 206); this.z = clamp(this.z, -WORLD_Z_HALF, WORLD_Z_HALF);

    if (this.v < -0.15) { this.gear = 'R'; this.rpmNorm = clamp(0.2 + Math.abs(this.v) / 6, 0.15, 0.85); }
    else if (speedAbs < 0.1 && this.handbrake) { this.gear = 'N'; this.rpmNorm = 0.12; }
    else {
      const mph = speedAbs * 2.23694;
      const gIdx = mph < 7 ? 1 : mph < 14 ? 2 : mph < 22 ? 3 : mph < 30 ? 4 : 5;
      this.gear = 'D' + gIdx;
      const gMin = [0, 0, 6, 13, 21, 29][gIdx], gMax = [0, 9, 16, 24, 32, 42][gIdx];
      this.rpmNorm = clamp(0.18 + ((mph - gMin) / (gMax - gMin)) * 0.72, 0.14, 0.96);
    }

    const targetPitch = clamp(actualAccel * 0.0046, -0.045, 0.032);
    const targetRoll = clamp(-latAccel * 0.011, -0.065, 0.065) + (this.doorsOpen ? -0.036 : 0);
    const targetHeave = this.doorsOpen ? -0.13 : 0;
    this.pitchVel += ((targetPitch - this.pitch) * 28 - this.pitchVel * 7.2) * dt; this.pitch += this.pitchVel * dt;
    this.rollVel += ((targetRoll - this.roll) * 24 - this.rollVel * 6.5) * dt; this.roll += this.rollVel * dt;
    this.heaveVel += ((targetHeave - this.heave) * 22 - this.heaveVel * 7.5) * dt; this.heave += this.heaveVel * dt;
    this.doorAnim = lerp(this.doorAnim, this.doorsOpen ? 1 : 0, dt * 5.5);

    const harshBrake = actualAccel < -6.4 && prevV > 4.5, harshTurn = Math.abs(latAccel) > 4.5;
    if (harshBrake || harshTurn) {
      this.comfort = Math.max(25, this.comfort - dt * 24);
      if (harshBrake && now - this.lastHardBrakeToast > 4.0) {
        showToast('Hard braking! Brake smoothly for passenger comfort', 'warn'); this.lastHardBrakeToast = now;
      }
    } else this.comfort = Math.min(100, this.comfort + dt * 2.4);

    this.resolveCollisions(traffic, now);
    sound.updateEngine(speedAbs, this.throttle, this.rpmNorm);
    this.horn = !!input.horn; sound.setHorn(this.horn);
  }

  resolveCollisions(traffic, now) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const offsets = [-4.2, 0, 4.2], busRad = 1.38;
    const impactMph = Math.round(Math.abs(this.v) * 2.23694);
    const kindNames = {
      taxi: 'NYC Yellow Cab',
      suv: 'Manhattan SUV',
      sedan: 'passenger sedan',
      truck: 'commercial box truck',
      fdny: 'FDNY emergency vehicle',
      aibus: 'MTA transit bus',
    };
    for (const b of buildingColliders) {
      for (const off of offsets) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        const dx = cx - clamp(cx, b.x0, b.x1), dz = cz - clamp(cz, b.z0, b.z1);
        const d2 = dx * dx + dz * dz;
        if (d2 < busRad * busRad && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          this.x += (dx / d) * (busRad - d); this.z += (dz / d) * (busRad - d);
          this.v = 0; this.heaveVel += 0.35;
          triggerCollisionGameOver('Crashed into a Manhattan building facade', impactMph);
          return;
        }
      }
    }
    for (const h of parkedHazards) {
      for (const off of offsets) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        const dx = cx - h.x, dz = cz - h.z, minD = busRad + 1.8;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          this.x += (dx / d) * (minD - d); this.z += (dz / d) * (minD - d); this.v = 0;
          triggerCollisionGameOver('Collided with a double-parked delivery van', impactMph);
          return;
        }
      }
    }
    for (const car of traffic) {
      if (car.active === false) continue;
      if (Math.hypot(car.x - this.x, car.z - this.z) > 12) continue;
      for (const off of offsets) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        const dx = cx - car.x, dz = cz - car.z, minD = busRad + car.rad;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD * minD && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.65;
          this.x += (dx / d) * push; this.z += (dz / d) * push;
          car.x -= (dx / d) * push * 0.6; car.z -= (dz / d) * push * 0.6;
          const relMph = Math.max(impactMph, Math.round(car.speed * 2.23694));
          this.v = 0; car.speed = 0;
          triggerCollisionGameOver(`Collided with a ${kindNames[car.kind] || 'Manhattan vehicle'}`, relMph);
          return;
        }
      }
    }
  }

  draw(renderer, time, hideBody = false) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);

    // Soft contact shadow directly under bus
    renderer.addAlphaQuad(this.x, 0.032, this.z, this.yaw, this.width * 1.24, this.length * 1.07, 0.01, 0.02, 0.04, 0.62, 1);

    // Dynamic Headlight Illumination
    if (this.headlights) {
      const nf = renderer.currentTod.nightFactor;
      const pInt = 0.65 + nf * 1.65;
      renderer.addLight(this.x + fx * 11, 1.5, this.z + fz * 11, 24, 1.0, 0.95, 0.84, pInt);
      renderer.addLight(this.x + fx * 24, 1.8, this.z + fz * 24, 22, 0.96, 0.92, 0.82, pInt * 0.72);
      if (nf > 0.25) renderer.addAlphaQuad(this.x + fx * 13, 0.04, this.z + fz * 13, this.yaw, 5.4, 16, 1.0, 0.95, 0.80, nf * 0.22, 1);
    }
    if (this.brake > 0.05 || this.handbrake) {
      renderer.addLight(this.x - fx * 7.2, 1.1, this.z - fz * 7.2, 9.5, 1.0, 0.12, 0.08, 1.05);
    }
    if (hideBody) return;

    const baseY = 1.62 + this.heave;
    const cy = Math.cos(this.yaw), sy_ = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    const l2w = (lx, ly, lz) => {
      const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
      const y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp;
      return [this.x + x1 * cy + z2 * sy_, baseY + y2, this.z - x1 * sy_ + z2 * cy];
    };

    // Main MTA New Flyer Xcelsior Sculpted Beveled Body
    let p = l2w(0, 0.08, 0);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width, 2.58, this.length, 1, 1, 1, 0, TEX.BUS_SIDE, 1, 1, 0.16);
    // Aerodynamic tapered roof fairing + sculpted HVAC pods (no blocky roof!)
    p = l2w(0, 1.37, 0);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 0.96, 0.12, this.length * 0.98, 0.92, 0.95, 0.98, 0, TEX.SOLID, 1, 1, 0.22);
    p = l2w(0, 1.56, -0.7);
    renderer.addCabin(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 2.04, 0.36, 7.6, 0.91, 0.94, 0.97, 0, TEX.SOLID, 1, 1, 0.26);
    p = l2w(0, 1.54, 4.0);
    renderer.addCabin(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 1.84, 0.30, 2.7, 0.74, 0.78, 0.84, 0, TEX.SOLID, 1, 1, 0.34);
    // Sculpted Front Face + Rounded Bumpers + Rounded Rear Bulkhead & Backlit Rear Window
    p = l2w(0, 0.08, -this.length * 0.5 - 0.01);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 0.96, 2.48, 0.16, 1, 1, 1, 0, TEX.BUS_FRONT, 1, 1, 0.14);
    p = l2w(0, -1.04, -this.length * 0.5 - 0.08);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 1.01, 0.32, 0.26, 0.12, 0.14, 0.18, 0, TEX.SOLID, 1, 1, 0.38);
    p = l2w(0, 0.08, this.length * 0.5 + 0.01);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 0.96, 2.46, 0.16, 0.88, 0.91, 0.95, 0, TEX.SOLID, 1, 1, 0.24);
    p = l2w(0, -0.34, this.length * 0.5 + 0.08);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 0.94, 0.40, 0.06, 0.01, 0.24, 0.66, 0, TEX.SOLID, 1, 1, 0.22); // Rear MTA blue stripe
    p = l2w(0, 0.72, this.length * 0.5 + 0.08);
    const occRatio = clamp(this.passengers / Math.max(1, this.maxPassengers), 0, 1);
    const cabinGlow = 0.12 + renderer.currentTod.nightFactor * 0.45 + occRatio * 0.18;
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 1.92, 0.78, 0.06, 0.14 + cabinGlow * 0.45, 0.18 + cabinGlow * 0.40, 0.22 + cabinGlow * 0.28, cabinGlow * 0.65, TEX.SOLID, 1, 1, 0.06);
    // Visible smooth passenger head & shoulder silhouettes across the rear window!
    const rearSil = Math.min(5, Math.floor(this.passengers / 9));
    for (let si = 0; si < rearSil; si++) {
      const sx = (si - (rearSil - 1) * 0.5) * 0.36;
      const standing = (this.passengers > 28 && si % 2 === 1);
      const sy = standing ? 0.60 : 0.50;
      const ps = l2w(sx, sy, this.length * 0.5 + 0.105);
      renderer.addRBox(ps[0], ps[1], ps[2], this.yaw, this.pitch, this.roll, 0.24, standing ? 0.40 : 0.28, 0.04, 0.05, 0.07, 0.10, 0, TEX.SOLID, 1, 1, 0.6);
      const ph = l2w(sx, sy + (standing ? 0.28 : 0.21), this.length * 0.5 + 0.105);
      renderer.addSphere(ph[0], ph[1], ph[2], this.yaw, this.pitch, this.roll, 0.16, 0.17, 0.06, 0.05, 0.07, 0.10, 0, TEX.SOLID, 1, 1, 0.6);
    }
    p = l2w(0, -1.04, this.length * 0.5 + 0.08);
    renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, this.width * 1.01, 0.30, 0.24, 0.12, 0.14, 0.18, 0, TEX.SOLID, 1, 1, 0.38);

    // Extended Transit Side Mirrors on Arms
    for (const s of [-1, 1]) {
      p = l2w(s * 1.38, 0.66, -this.length * 0.48);
      renderer.addCyl(p[0], p[1], p[2], this.yaw, 0, PI * 0.5, 0.06, 0.32, 0.06, 0.14, 0.16, 0.20, 0, TEX.SOLID, 1, 1, 0.3);
      p = l2w(s * 1.50, 0.46, -this.length * 0.49);
      renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.14, 0.46, 0.16, 0.10, 0.12, 0.16, 0, TEX.SOLID, 1, 1, 0.2);
    }

    // Animated Right-Side Front & Rear Bi-Fold Doors + Warm Illuminated Vestibule & Yellow MTA Grab Rails!
    const dShift = this.doorAnim * 0.72, dOut = this.doorAnim * 0.16;
    for (const dz of [-4.65, 0.65]) {
      if (this.doorAnim > 0.04) {
        // Warm glowing interior vestibule backing + bright stepwell threshold + vertical MTA yellow handrail!
        const v = l2w(this.width * 0.5 + 0.015, -0.06, dz);
        renderer.addRBox(v[0], v[1], v[2], this.yaw, this.pitch, this.roll, 0.05, 2.08, 1.18 * this.doorAnim, 0.98, 0.90, 0.70, 0.55 + this.doorAnim * 0.65, TEX.SOLID, 1, 1, 0.32);
        const step = l2w(this.width * 0.5 + 0.05, -1.04, dz);
        renderer.addRBox(step[0], step[1], step[2], this.yaw, this.pitch, this.roll, 0.16, 0.09, 1.24, 0.96, 0.78, 0.10, 0.45 * this.doorAnim, TEX.SOLID, 1, 1, 0.35);
        const rail = l2w(this.width * 0.5 + 0.04, -0.08, dz);
        renderer.addCyl(rail[0], rail[1], rail[2], this.yaw, this.pitch, this.roll, 0.06, 1.98, 0.06, 0.98, 0.78, 0.06, 0.15, TEX.SOLID, 1, 1, 0.25);
      }
      let d1 = l2w(this.width * 0.5 + 0.03 + dOut, -0.08, dz - 0.34 - dShift * 0.5);
      let d2 = l2w(this.width * 0.5 + 0.03 + dOut, -0.08, dz + 0.34 + dShift * 0.5);
      renderer.addRBox(d1[0], d1[1], d1[2], this.yaw, this.pitch, this.roll, 0.08, 2.15, 0.62, 0.12, 0.22, 0.34, this.doorAnim * 0.25, TEX.SOLID, 1, 1, 0.12);
      renderer.addRBox(d2[0], d2[1], d2[2], this.yaw, this.pitch, this.roll, 0.08, 2.15, 0.62, 0.12, 0.22, 0.34, this.doorAnim * 0.25, TEX.SOLID, 1, 1, 0.12);
    }
    if (this.doorAnim > 0.15) {
      renderer.addLight(this.x + rx * 2.4 + fx * 1.8, 2.4, this.z + rz * 2.4 + fz * 1.8, 12, 1.0, 0.92, 0.74, 0.85 * this.doorAnim);
    }

    // Headlights, Brake Lights, Reverse & Turn Signals (rounded LED housings!)
    const blinkOn = Math.floor(time * 2.8) % 2 === 0;
    const headEm = this.headlights ? 2.2 : 0.05;
    const brkEm = (this.brake > 0.05 || this.handbrake) ? 2.5 : 0.35;
    const revEm = this.v < -0.15 ? 2.0 : 0.05;
    for (const s of [-1, 1]) {
      p = l2w(s * 0.94, -0.78, -this.length * 0.5 - 0.06);
      renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.40, 0.20, 0.08, 1.0, 0.97, 0.88, headEm, TEX.SOLID, 1, 1, 0.08);
      p = l2w(s * 0.96, -0.58, this.length * 0.5 + 0.09);
      renderer.addRBox(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.34, 0.44, 0.08, 1.0, 0.10, 0.08, brkEm, TEX.SOLID, 1, 1, 0.12);
      p = l2w(s * 0.66, -0.68, this.length * 0.5 + 0.09);
      renderer.addSphere(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.18, 0.18, 0.08, 0.96, 0.98, 1.0, revEm, TEX.SOLID, 1, 1, 0.12);
      const isSig = (s < 0 && this.blinkLeft) || (s > 0 && this.blinkRight);
      const sigEm = (isSig && blinkOn) ? 2.6 : 0.05;
      p = l2w(s * 1.16, -0.78, -this.length * 0.5 - 0.05);
      renderer.addSphere(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.16, 0.18, 0.12, 1.0, 0.62, 0.04, sigEm, TEX.SOLID, 1, 1, 0.15);
      p = l2w(s * 1.15, -0.26, this.length * 0.5 + 0.08);
      renderer.addSphere(p[0], p[1], p[2], this.yaw, this.pitch, this.roll, 0.16, 0.24, 0.10, 1.0, 0.62, 0.04, sigEm, TEX.SOLID, 1, 1, 0.15);
    }

    // 4 Steerable Rotating 3D Wheels + Polished Chrome Rims
    for (const w of [{ lx: -1.16, lz: -3.4, st: true }, { lx: 1.16, lz: -3.4, st: true }, { lx: -1.16, lz: 3.1, st: false }, { lx: 1.16, lz: 3.1, st: false }]) {
      const wx = this.x + rx * w.lx + fx * (-w.lz), wz = this.z + rz * w.lx + fz * (-w.lz);
      const wYaw = this.yaw + (w.st ? this.steer : 0);
      renderer.addCyl(wx, 0.52, wz, wYaw, this.wheelSpin, PI * 0.5, 1.04, 0.38, 1.04, 0.09, 0.10, 0.12, 0, TEX.SOLID, 1, 1, 0.88);
      renderer.addCyl(wx, 0.52, wz, wYaw, this.wheelSpin, PI * 0.5, 0.58, 0.42, 0.58, 0.80, 0.83, 0.88, 0, TEX.SOLID, 1, 1, 0.16);
    }
  }
}
