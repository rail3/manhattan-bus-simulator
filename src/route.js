import { clamp, angleDiff, rand, randRange, randInt } from "./math.js";
import { sound } from "./sound.js";
import { TEX } from "./textures.js";
import { ROUTE_STOPS, ROUTE_POLY, intersections } from "./city/corridor.js";
import { showToast } from "./ui/hud-utils.js";
import { simOps } from "./sim/operations.js";

// =========================================================================
// 9. ROUTE, ALL-DOOR BOARDING, RED-LIGHT CAMERA & SCORING
// =========================================================================
export const routeState = {
  stopIdx: 0, lap: 1, score: 0, totalServed: 0,
  stopTimer: ROUTE_STOPS[0].schedSec, inStopZone: false,
  boardingActive: false, boardingDone: false, boardedThisStop: 0,
  alightRemaining: 0, alightTimer: 0, boardDispatchTimer: 0,
  stopRequested: false, stopReqCount: 0, stopReqEvaluatedIdx: -1,
  stopReqWillRing: true, stopReqTriggerDist: 34, stopReqHonoredThisStop: false,
  lastRedLightTime: -10, prevInterInside: new Set(),
  gameOver: false, collisionReason: '',
};
export function addScore(pts) { routeState.score = Math.max(0, routeState.score + pts); }

export function triggerStopRequest(bus, countOverride = null, isRush = false) {
  if (routeState.stopRequested || bus.passengers <= 0) return false;
  const stop = ROUTE_STOPS[routeState.stopIdx];
  routeState.stopRequested = true;
  const minEx = isRush ? Math.min(4, bus.passengers) : 1;
  const maxEx = isRush ? Math.min(11, bus.passengers) : Math.min(4, bus.passengers);
  routeState.stopReqCount = clamp(countOverride || randInt(minEx, maxEx), 1, bus.passengers);
  sound.playStopBell();
  showToast(`🔔 STOP REQUESTED — ${routeState.stopReqCount} passenger${routeState.stopReqCount > 1 ? 's' : ''} exiting at ${stop.name}`, 'warn');
  return true;
}

export function updateRouteAndRules(dt, bus, pedSys, now, tod = null) {
  const rushFactor = tod ? tod.rushFactor : 0.85;
  const isRush = tod ? tod.isRush : true;
  const stop = ROUTE_STOPS[routeState.stopIdx];
  routeState.stopTimer -= dt;
  const dist = Math.hypot(bus.x - stop.x, bus.z - stop.z);
  const aligned = dist < 9.8 && Math.abs(angleDiff(bus.yaw, stop.yaw)) < 0.44;
  routeState.inStopZone = aligned;

  // Decide once per stop approach whether onboard passengers pull the cord for "STOP REQUESTED"!
  if (routeState.stopReqEvaluatedIdx !== routeState.stopIdx) {
    routeState.stopReqEvaluatedIdx = routeState.stopIdx;
    routeState.stopReqHonoredThisStop = false;
    // 96% chance during AM/PM Rush Hour (guaranteed on Stop 1 & 2), 80% midday, 55% late night!
    const reqProb = isRush ? 0.96 : (rushFactor >= 0.35 ? 0.80 : 0.55);
    routeState.stopReqWillRing = routeState.stopIdx <= 1 ? true : (rand() < reqProb);
    routeState.stopReqTriggerDist = routeState.stopIdx === 0 ? 44 : randRange(95, 220);
  }
  if (!routeState.stopRequested && !routeState.boardingDone && !routeState.boardingActive &&
      routeState.stopReqWillRing && bus.passengers > 0 && dist <= routeState.stopReqTriggerDist && dist > 11 && Math.abs(bus.v) > 0.6) {
    triggerStopRequest(bus, null, isRush);
  }

  // Detect if driver blew past an active STOP REQUESTED stop without stopping!
  if (routeState.stopRequested && !routeState.boardingDone && !routeState.boardingActive && !aligned) {
    const stopFx = -Math.sin(stop.yaw), stopFz = -Math.cos(stop.yaw);
    const passedAlong = (bus.x - stop.x) * stopFx + (bus.z - stop.z) * stopFz;
    const latOff = Math.abs((bus.x - stop.x) * Math.cos(stop.yaw) - (bus.z - stop.z) * Math.sin(stop.yaw));
    if (passedAlong > 24 && latOff < 18) {
      addScore(-120);
      bus.comfort = Math.max(15, bus.comfort - 15);
      showToast(`Missed Stop Request at ${stop.name}! (-120 pts) — Must stop at next stop!`, 'bad');
      const prevStop = routeState.stopIdx;
      routeState.stopIdx = (routeState.stopIdx + 1) % ROUTE_STOPS.length;
      pedSys.populateStop(prevStop, pedSys.rushStopCount(rushFactor));
      routeState.stopTimer = ROUTE_STOPS[routeState.stopIdx].schedSec;
      routeState.stopReqEvaluatedIdx = routeState.stopIdx;
      // Carry the passenger's stop request forward and re-ring the bell!
      sound.playStopBell();
      return;
    }
  }

  if (!updateRouteAndRules._dom) {
    updateRouteAndRules._dom = {
      promptEl: document.getElementById('stop-prompt'),
      promptTxt: document.getElementById('stop-prompt-text'),
      barWrap: document.getElementById('boarding-bar-wrap'),
      barFill: document.getElementById('boarding-bar-fill'),
      lastDisp: '', lastBoard: null, lastBarDisp: '', lastPct: -1, lastHtml: ''
    };
  }
  const pd = updateRouteAndRules._dom;
  const setPrompt = (disp, isBoard, barDisp, pct, html) => {
    if (pd.lastDisp !== disp) { pd.promptEl.style.display = disp; pd.lastDisp = disp; }
    if (pd.lastBoard !== isBoard) { pd.promptEl.classList.toggle('boarding', !!isBoard); pd.lastBoard = isBoard; }
    if (pd.lastBarDisp !== barDisp) { pd.barWrap.style.display = barDisp; pd.lastBarDisp = barDisp; }
    if (pct >= 0 && pd.lastPct !== pct) { pd.barFill.style.width = `${pct}%`; pd.lastPct = pct; }
    if (html !== null && pd.lastHtml !== html) { pd.promptTxt.innerHTML = html; pd.lastHtml = html; }
  };

  if (aligned) {
    if (Math.abs(bus.v) < 0.75) {
      if (!bus.doorsOpen && !routeState.boardingDone) {
        const reqNote = routeState.stopRequested ? ' &bull; <strong>Stop Requested!</strong>' : '';
        setPrompt('flex', false, 'none', -1, `Stopped at <strong>${stop.name}</strong>${reqNote} &mdash; Press <span class="kbd">E</span> to Open Doors`);
      } else if (bus.doorsOpen) {
        if (!routeState.boardingActive && !routeState.boardingDone) {
          routeState.boardingActive = true; routeState.boardedThisStop = 0; routeState.alightedThisStop = 0;
          simOps.onStopBoardingStart(routeState.stopIdx, bus);
          if (routeState.stopRequested) {
            routeState.stopReqHonoredThisStop = true;
            routeState.alightRemaining = Math.min(bus.passengers, Math.max(1, routeState.stopReqCount));
            routeState.stopRequested = false; // Opening doors resets the MTA STOP REQUESTED light!
            routeState.stopReqCount = 0;
          } else {
            const maxAl = isRush ? Math.min(9, bus.passengers) : Math.min(4, bus.passengers);
            routeState.alightRemaining = Math.min(bus.passengers, randInt(isRush ? 3 : 1, Math.max(1, maxAl)));
          }
          routeState.alightTimer = 0.28; routeState.boardDispatchTimer = 0.16;
          if (pedSys.countWaitingAt(routeState.stopIdx) === 0) pedSys.populateStop(routeState.stopIdx, pedSys.rushStopCount(rushFactor, routeState.stopIdx));
        }
        if (routeState.boardingActive) {
          if (routeState.alightRemaining > 0) {
            routeState.alightTimer -= dt;
            if (routeState.alightTimer <= 0) {
              routeState.alightRemaining--; routeState.alightedThisStop = (routeState.alightedThisStop || 0) + 1;
              bus.passengers = Math.max(0, bus.passengers - 1);
              pedSys.spawnAlightingPassenger(bus);
              routeState.alightTimer = isRush ? 0.28 : 0.44;
            }
          }
          const seatsFree = Math.max(0, bus.maxPassengers - bus.passengers - pedSys.countBoardingAt(routeState.stopIdx));
          routeState.boardDispatchTimer -= dt;
          if (routeState.boardDispatchTimer <= 0 && seatsFree > 0) {
            let dispatched = 0;
            const batchCap = Math.min(seatsFree, isRush ? 3 : 2);
            for (const p of pedSys.peds) {
              if (p.alive && p.role === 'waiting' && p.stopIdx === routeState.stopIdx) {
                p.role = 'boarding'; dispatched++;
                if (dispatched >= batchCap) break;
              }
            }
            routeState.boardDispatchTimer = isRush ? 0.32 : 0.46;
          }
          const rem = pedSys.countWaitingAt(routeState.stopIdx);
          const boardingNow = pedSys.countBoardingAt(routeState.stopIdx);
          const busFull = (bus.passengers >= bus.maxPassengers) && (boardingNow === 0);
          const pct = simOps.adaActive
            ? clamp(1 - simOps.adaTimer / 7.5, 0.15, 0.96)
            : (busFull ? 1 : clamp(routeState.boardedThisStop / Math.max(1, rem + routeState.alightRemaining + routeState.boardedThisStop), 0.12, 1));
          const boardHtml = simOps.adaActive
            ? `♿ <strong>ADA Wheelchair Ramp Deployed</strong> at <strong>${stop.name}</strong> (${Math.ceil(simOps.adaTimer)}s)...`
            : isRush
              ? `Rush-hour all-door SBS boarding at <strong>${stop.name}</strong> (${bus.passengers}/${bus.maxPassengers})...`
              : `All-door SBS boarding at <strong>${stop.name}</strong>...`;
          setPrompt('flex', true, 'block', Math.round(pct * 100), boardHtml);

          if ((rem === 0 || busFull) && routeState.alightRemaining === 0 && !simOps.adaActive) {
            routeState.boardingActive = false; routeState.boardingDone = true;
            simOps.onStopComplete(routeState.stopIdx, routeState.boardedThisStop, routeState.alightedThisStop || 0);
            sound.playChime(784, 1046, 0.22);
            const precBonus = Math.round(clamp((1 - dist / 9.8) * 120, 30, 120));
            const tt = simOps.timetable[routeState.stopIdx];
            const timeBonus = (tt && tt.status === 'ON_TIME') ? 100 : (routeState.stopTimer >= -5 ? 80 : 30);
            const cmfBonus = Math.round(bus.comfort * 0.5);
            const reqBonus = routeState.stopReqHonoredThisStop ? 100 : 0;
            const rushBonus = (isRush && routeState.boardedThisStop >= 10) ? 40 : 0;
            const totalPts = precBonus + timeBonus + cmfBonus + reqBonus + rushBonus;
            addScore(totalPts);
            const tag = busFull ? `BUS FULL ${bus.maxPassengers}/${bus.maxPassengers}`
                      : (tt && tt.status === 'ON_TIME') ? 'On-Time Schedule +100'
                      : rushBonus > 0 ? 'Rush Surge +40'
                      : reqBonus > 0 ? 'Stop Request Honored +100'
                      : (precBonus >= 85 ? 'Pinpoint Curb Dock' : 'Good Stop');
            showToast(`Stop Complete! +${totalPts} pts (${tag})`, 'good');
          }
        } else if (routeState.boardingDone) {
          const doneHtml = simOps.earlyHoldRemaining > 0.5
            ? `<strong>EARLY — HOLD AT TIMEPOINT</strong> (${Math.ceil(simOps.earlyHoldRemaining)}s) or Press <span class="kbd">E</span> to Depart`
            : bus.passengers >= bus.maxPassengers
              ? `<strong>BUS FULL (${bus.maxPassengers}/${bus.maxPassengers})</strong> &mdash; Press <span class="kbd">E</span> to Close Doors &amp; Depart`
              : `All aboard! Press <span class="kbd">E</span> to Close Doors &amp; Depart`;
          setPrompt('flex', false, 'none', -1, doneHtml);
        }
      } else if (!bus.doorsOpen && routeState.boardingDone) {
        const prevStop = routeState.stopIdx;
        routeState.stopIdx = (routeState.stopIdx + 1) % ROUTE_STOPS.length;
        if (routeState.stopIdx === 0) {
          routeState.lap++; addScore(400);
          simOps.onTripComplete(tod ? tod.hours : simOps.conditions.hour);
          showToast(`M15 SBS Trip ${routeState.lap - 1} Complete! +400 pts (OTP ${simOps.getOtpPct()}%)`, 'good');
        }
        if (pedSys.countWaitingAt(prevStop) < 3) pedSys.populateStop(prevStop, pedSys.rushStopCount(rushFactor, prevStop));
        routeState.boardingDone = false; routeState.boardingActive = false;
        routeState.stopTimer = ROUTE_STOPS[routeState.stopIdx].schedSec;
        setPrompt('none', false, 'none', -1, null);
      }
    } else {
      setPrompt('flex', true, 'none', -1, `Entering <strong>${stop.name}</strong>${routeState.stopRequested ? ' (Stop Requested)' : ''} &mdash; Brake smoothly to stop`);
    }
  } else {
    setPrompt('none', false, 'none', -1, null);
    if (routeState.boardingDone) {
      const prevStop = routeState.stopIdx;
      routeState.stopIdx = (routeState.stopIdx + 1) % ROUTE_STOPS.length;
      if (pedSys.countWaitingAt(prevStop) < 3) pedSys.populateStop(prevStop, pedSys.rushStopCount(rushFactor, prevStop));
      routeState.boardingDone = false; routeState.stopTimer = ROUTE_STOPS[routeState.stopIdx].schedSec;
    }
  }

  const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
  for (let idx = 0; idx < intersections.length; idx++) {
    const inter = intersections[idx];
    const inBox = Math.abs(bus.x - inter.x) < inter.aveHalfW - 0.5 && Math.abs(bus.z - inter.z) < inter.stHalfW - 0.5;
    if (inBox && !routeState.prevInterInside.has(idx)) {
      routeState.prevInterInside.add(idx);
      if (bus.v > 2.0 && now - routeState.lastRedLightTime > 4.0) {
        const myLight = Math.abs(fz) > Math.abs(fx) ? inter.nsState : inter.ewState;
        if (myLight === 'RED') {
          routeState.lastRedLightTime = now; addScore(-150);
          showToast('Red Light Camera Violation! (-150 pts)', 'bad');
        }
      }
    } else if (!inBox) routeState.prevInterInside.delete(idx);
  }
}

export function drawActiveStopAndGPS(renderer, bus, time, showGps, autoDriver = null) {
  const stop = ROUTE_STOPS[routeState.stopIdx];
  const pulse = 0.5 + 0.5 * Math.sin(time * (routeState.stopRequested ? 7.5 : 4.2));
  const col = routeState.inStopZone ? [0.15, 0.96, 0.58] : (routeState.stopRequested ? [1.0, 0.48, 0.14] : [0.22, 0.74, 0.98]);
  renderer.addAlphaQuad(stop.x, 0.036, stop.z, stop.yaw, 3.6, 14.5, col[0], col[1], col[2], routeState.inStopZone ? 0.34 : (0.18 + pulse * 0.18), 0);
  renderer.addBox(stop.x + Math.cos(stop.yaw) * 2.55, 5.2 + pulse * 0.38, stop.z - Math.sin(stop.yaw) * 2.55, stop.yaw, 0, 0, 0.48, 0.48, 0.48, col[0], col[1], col[2], 2.4, TEX.SOLID, 1, 1, 0.1);
  if (!showGps) return;
  // Live Frenet Optimal Trajectory ribbon on the asphalt when Auto Drive is active!
  if (autoDriver && autoDriver.enabled && autoDriver.bestTraj && !bus.doorsOpen) {
    const tr = autoDriver.bestTraj;
    const isPass = Math.abs(tr.dTarget) > 1.5;
    const cr = isPass ? 0.16 : 0.14, cg = isPass ? 0.96 : 0.88, cb = isPass ? 0.66 : 0.92;
    for (let k = 1; k <= tr.steps; k++) {
      const px = tr.x[k], pz = tr.z[k];
      if (Math.hypot(px - bus.x, pz - bus.z) < 6.5) continue;
      const fade = clamp(1.0 - (k / (tr.steps + 1)) * 0.72, 0.14, 0.62);
      renderer.addAlphaQuad(px, 0.042, pz, tr.yaw[k], 0.95, 1.85, cr, cg, cb, fade * 0.55, 1);
    }
  }
  for (let i = 0; i < ROUTE_POLY.length - 1; i++) {
    const [x0, z0] = ROUTE_POLY[i], [x1, z1] = ROUTE_POLY[i + 1];
    const dx = x1 - x0, dz = z1 - z0, segLen = Math.hypot(dx, dz), yaw = Math.atan2(-dx, -dz);
    for (let d = 10; d < segLen - 8; d += 18) {
      const px = x0 + (dx / segLen) * d, pz = z0 + (dz / segLen) * d;
      const db = Math.hypot(px - bus.x, pz - bus.z);
      if (db > 88 || db < 6) continue;
      const wave = 0.5 + 0.5 * Math.sin(time * 5.0 - d * 0.18);
      renderer.addAlphaQuad(px, 0.034, pz, yaw, 1.15, 2.2, 0.22, 0.78, 1.0, 0.14 + wave * 0.24, 1);
    }
  }
}
