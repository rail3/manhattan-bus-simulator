import { PI, clamp, lerp, randInt } from "./math.js";
import { setCollisionHandler } from "./events.js";
import { sound } from "./sound.js";
import { Renderer } from "./renderer.js";
import { ROUTE_STOPS, streetLamps, plutoLandmarks } from "./city/corridor.js";
import { buildManhattan } from "./city/build-manhattan.js";
import { Bus } from "./entities/bus.js";
import { updateTrafficLights, drawTrafficLights, TrafficSystem } from "./entities/traffic.js";
import { PedestrianSystem } from "./entities/pedestrians.js";
import { routeState, triggerStopRequest, updateRouteAndRules, drawActiveStopAndGPS } from "./route.js";
import { AutoDriver } from "./autopilot.js";
import { showToast, formatDistUS, detectCurrentStreet } from "./ui/hud-utils.js";
import { mmCanvas, mmWrap, mmState, drawMinimap } from "./ui/minimap.js";
import { dcState, syncDoorCamActors, drawDoorCamVideo } from "./ui/door-cam.js";
import { simOps, formatVariance } from "./sim/operations.js";
import { initWeatherFX, renderWeatherFX } from "./ui/weather-fx.js";
import {
  initDispatchPanel, updateDispatchPanel, toggleDispatchPanel,
  syncSelectedScenarioCards, isDispatchOpen
} from "./ui/dispatch-panel.js";

// =========================================================================
// 11. MAIN APPLICATION LOOP, CAMERAS & INPUT
// =========================================================================
const canvas = document.getElementById('gl-canvas');
const renderer = new Renderer(canvas);
buildManhattan(renderer);
updateTrafficLights(0);
initWeatherFX();

const bus = new Bus();
const trafficSys = new TrafficSystem();
const pedSys = new PedestrianSystem();
const autoDriver = new AutoDriver();

const input = {
  up: false, down: false, left: false, right: false, space: false, horn: false,
  autoActive: true, autoSteerTarget: 0, autoGas: 0, autoBrake: 0, autoRev: 0, autoHold: false
};
const camModes = ['Chase', 'Driver', 'Drone'];
let camIdx = 0, doorCamAngle = 0, showGps = true, simTime = 0, lastTickHalf = -1;
const camState = { x: bus.x - 0.45, y: 4.15, z: bus.z + 11.8, lx: bus.x, ly: 2.35, lz: bus.z - 12.5 };

const dom = {
  speed: document.getElementById('speed-val'),
  speedArc: document.getElementById('speed-arc'),
  plutoText: document.getElementById('pluto-text'),
  gear: document.getElementById('gear-val'),
  barGas: document.getElementById('bar-gas'),
  barBrk: document.getElementById('bar-brk'),
  barCmf: document.getElementById('bar-cmf'),
  curStreet: document.getElementById('cur-street'),
  busLane: document.getElementById('bus-lane-ind'),
  autoStatusTag: document.getElementById('auto-status-tag'),
  autoStatusText: document.getElementById('auto-status-text'),
  doorcamMonitor: document.getElementById('doorcam-monitor'),
  doorcamViewport: document.getElementById('doorcam-viewport'),
  dcCamLabel: document.getElementById('dc-cam-label'),
  btnDcAngle: document.getElementById('btn-dc-angle'),
  dcClock: document.getElementById('dc-clock'),
  dcStopLabel: document.getElementById('dc-stop-label'),
  dcDoorState: document.getElementById('dc-door-state'),
  dcInCount: document.getElementById('dc-in-count'),
  dcOutCount: document.getElementById('dc-out-count'),
  dcStatus: document.getElementById('dc-status'),
  routeSubBadge: document.getElementById('route-sub-badge'),
  runIdTag: document.getElementById('run-id-tag'),
  routeDir: document.getElementById('route-dir'),
  stopCounter: document.getElementById('stop-counter'),
  lapCounter: document.getElementById('lap-counter'),
  nextStopName: document.getElementById('next-stop-name'),
  nextStopDist: document.getElementById('next-stop-dist'),
  schedStatus: document.getElementById('sched-status'),
  headwayPill: document.getElementById('headway-pill'),
  wxHotspotPill: document.getElementById('wx-hotspot-pill'),
  paxWaiting: document.getElementById('pax-waiting'),
  stopReqBanner: document.getElementById('stop-req-banner'),
  stopReqDetail: document.getElementById('stop-req-detail'),
  stopReqPill: document.getElementById('stop-req-pill'),
  rushPill: document.getElementById('rush-pill'),
  statPax: document.getElementById('stat-pax'),
  statServed: document.getElementById('stat-served'),
  statOtp: document.getElementById('stat-otp'),
  statComfort: document.getElementById('stat-comfort'),
  statScore: document.getElementById('stat-score'),
  indLeft: document.getElementById('ind-left'),
  indRight: document.getElementById('ind-right'),
  indDoor: document.getElementById('ind-door'),
  indLights: document.getElementById('ind-lights'),
  indHorn: document.getElementById('ind-horn'),
  indPbrk: document.getElementById('ind-pbrk'),
  btnTod: document.getElementById('btn-tod'),
  todIcon: document.getElementById('tod-icon'),
  todClock: document.getElementById('tod-clock'),
  todPhase: document.getElementById('tod-phase'),
  todPopover: document.getElementById('tod-popover'),
  todPopTime: document.getElementById('tod-pop-time'),
  todPopPhase: document.getElementById('tod-pop-phase'),
  todSlider: document.getElementById('tod-slider'),
  btnAuto: document.getElementById('btn-auto'),
  btnCam: document.getElementById('btn-cam'),
  btnGps: document.getElementById('btn-gps'),
  btnAudio: document.getElementById('btn-audio'),
  modal: document.getElementById('overlay-modal'),
  cockpit: document.getElementById('cockpit-overlay'),
  wheel: document.getElementById('steering-wheel-wrap'),
};

function focusGame() {
  if (document.activeElement && document.activeElement !== canvas) document.activeElement.blur();
  canvas.focus({ preventScroll: true });
}
let lastAutoNight = renderer.currentTod.nightFactor > 0.5;
let lastRushBand = renderer.currentTod.rushLabel;
function syncTodUI() {
  const tod = renderer.currentTod;
  const cond = simOps.conditions;
  dom.todIcon.textContent = cond.weatherId !== 'clear' ? cond.weather.icon : tod.icon;
  dom.todClock.textContent = tod.clockStr;
  dom.todPhase.textContent = cond.servicePeriod;
  dom.todPopTime.textContent = tod.clockStr;
  dom.todPopPhase.textContent = `${cond.dayLabel} ${cond.servicePeriod} • ${tod.name}`;
  if (document.activeElement !== dom.todSlider) {
    dom.todSlider.value = Math.floor(tod.hours * 60) % 1440;
  }
  const isNightNow = tod.nightFactor > 0.50 || simOps.weatherId !== 'clear';
  if (isNightNow !== lastAutoNight) {
    lastAutoNight = isNightNow;
    if (isNightNow) bus.headlights = true;
  }
  if (tod.rushLabel !== lastRushBand) {
    lastRushBand = tod.rushLabel;
    pedSys.syncRushCrowds(cond.ridership, routeState.stopIdx, bus, routeState.boardingActive);
  }
}
function setTodHour(h, showMsg = true) {
  if (renderer.timeSpeedMode === 3) setTodSpeed(1); // leave Live NYC when manually scrubbing
  renderer.setTimeOfDay(h);
  const tod = renderer.currentTod;
  simOps.syncHour(tod.hours, routeState.totalServed === 0, routeState.stopIdx);
  const cond = simOps.conditions;
  pedSys.syncRushCrowds(cond.ridership, routeState.stopIdx, bus, routeState.boardingActive);
  if (routeState.totalServed === 0 && !routeState.boardingActive) {
    bus.passengers = cond.isRush ? randInt(32, 42) : (cond.ridership >= 0.40 ? randInt(12, 20) : randInt(4, 9));
  }
  syncTodUI();
  updateHUD(simTime);
  updateDispatchPanel(simOps, routeState, pedSys, bus);
  if (showMsg) showToast(`Manhattan Time: ${tod.clockStr} (${cond.servicePeriod} • ${cond.headwayMin}m headway)`, cond.isRush ? 'warn' : 'good');
}
function setTodSpeed(mode) {
  renderer.timeSpeedMode = mode;
  document.querySelectorAll('[data-tod-speed]').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.todSpeed) === mode);
  });
  if (mode === 3) {
    renderer.updateTimeOfDay(0);
    simOps.syncHour(renderer.timeOfDay, routeState.totalServed === 0, routeState.stopIdx);
    pedSys.syncRushCrowds(simOps.conditions.ridership, routeState.stopIdx, bus, routeState.boardingActive);
    syncTodUI();
    updateHUD(simTime);
    updateDispatchPanel(simOps, routeState, pedSys, bus);
    showToast(`Synced to Live NYC Time: ${renderer.currentTod.clockStr}`, 'good');
  }
}
function cycleTod() {
  const cur = renderer.timeOfDay;
  const nextH = renderer.todStops.find(s => s > cur + 0.35) ?? renderer.todStops[0];
  setTodHour(nextH, true);
}
function cycleCam() {
  camIdx = (camIdx + 1) % camModes.length;
  dom.btnCam.textContent = camModes[camIdx];
  dom.cockpit.classList.toggle('active', camIdx === 1);
}
function toggleAudio() {
  sound.init(); sound.setEnabled(!sound.enabled);
  dom.btnAudio.textContent = sound.enabled ? 'Sound' : 'Muted';
  dom.btnAudio.classList.toggle('active', sound.enabled);
}
function toggleGps() { showGps = !showGps; dom.btnGps.classList.toggle('active', showGps); }
function setAutoDrive(on, mode = 'toast') {
  const next = !!on;
  if (next && routeState.gameOver) return;
  if (next && dom.modal && !dom.modal.classList.contains('hidden')) {
    dom.modal.classList.add('hidden');
    sound.init();
    dom.btnAudio.classList.add('active');
  }
  const changed = autoDriver.enabled !== next;
  autoDriver.enabled = next;
  input.autoActive = next;
  if (next) {
    input.up = input.down = input.left = input.right = input.space = false;
    autoDriver.status = 'CRUISING';
  } else {
    input.autoGas = input.autoBrake = input.autoRev = input.autoSteerTarget = 0;
    input.autoHold = false;
    bus.blinkLeft = false; bus.blinkRight = false;
    autoDriver.status = 'STANDBY';
  }
  if (dom.btnAuto) dom.btnAuto.classList.toggle('active-auto', next);
  if (dom.autoStatusTag) dom.autoStatusTag.classList.toggle('on', next);
  if (changed) {
    if (mode === 'toast') {
      showToast(next ? 'Auto Drive ON — M15 SBS Autopilot active (WASD or P for manual)' : 'Auto Drive OFF — Manual control active', next ? 'good' : 'warn');
    } else if (mode === 'manual') {
      showToast('Manual takeover — Auto Drive disengaged', 'warn');
    }
  }
}
function toggleAutoDrive() { sound.init(); setAutoDrive(!autoDriver.enabled, 'toast'); }

const btnMmRot = document.getElementById('btn-mm-rot');
const btnMmZoom = document.getElementById('btn-mm-zoom');
const btnMmExp = document.getElementById('btn-mm-exp');
function toggleMapRot() {
  mmState.headingUp = !mmState.headingUp;
  btnMmRot.textContent = mmState.headingUp ? 'HDG' : 'N↑';
  btnMmRot.classList.toggle('active', mmState.headingUp);
  drawMinimap(bus, trafficSys.cars, simTime);
}
function cycleMapZoom() {
  mmState.zoomIdx = (mmState.zoomIdx + 1) % mmState.zooms.length;
  btnMmZoom.textContent = mmState.zooms[mmState.zoomIdx].label;
  btnMmZoom.classList.toggle('active', mmState.zoomIdx !== 0);
  drawMinimap(bus, trafficSys.cars, simTime);
}
function toggleMapExpand() {
  mmState.expanded = !mmState.expanded;
  mmWrap.classList.toggle('expanded', mmState.expanded);
  btnMmExp.classList.toggle('active', mmState.expanded);
  btnMmExp.innerHTML = mmState.expanded ? '&#x2921;' : '&#x2922;';
  drawMinimap(bus, trafficSys.cars, simTime);
}
btnMmRot.addEventListener('click', () => { toggleMapRot(); focusGame(); });
btnMmZoom.addEventListener('click', () => { cycleMapZoom(); focusGame(); });
btnMmExp.addEventListener('click', () => { toggleMapExpand(); focusGame(); });
mmCanvas.addEventListener('click', () => { toggleMapExpand(); focusGame(); });

dom.btnTod.addEventListener('click', (e) => {
  e.stopPropagation();
  const open = dom.todPopover.classList.toggle('open');
  dom.btnTod.classList.toggle('active', open);
  syncTodUI();
  if (!open) focusGame();
});
dom.todSlider.addEventListener('input', () => {
  setTodHour(Number(dom.todSlider.value) / 60, false);
});
dom.todSlider.addEventListener('change', () => focusGame());
document.querySelectorAll('[data-tod-hour]').forEach(btn => {
  btn.addEventListener('click', () => { setTodHour(Number(btn.dataset.todHour), true); focusGame(); });
});
document.querySelectorAll('[data-tod-speed]').forEach(btn => {
  btn.addEventListener('click', () => { setTodSpeed(Number(btn.dataset.todSpeed)); focusGame(); });
});
document.addEventListener('click', (e) => {
  if (dom.todPopover.classList.contains('open') && !dom.todPopover.contains(e.target) && !dom.btnTod.contains(e.target)) {
    dom.todPopover.classList.remove('open');
    dom.btnTod.classList.remove('active');
  }
});

const colOverlay = document.getElementById('collision-overlay');
const colReasonEl = document.getElementById('collision-reason');
const colScoreEl = document.getElementById('co-score');
const colServedEl = document.getElementById('co-served');
const colTripEl = document.getElementById('co-trip');
const colSpeedEl = document.getElementById('co-speed');

function triggerCollisionGameOver(reason, impactMph = 0) {
  if (routeState.gameOver) return;
  if (dom.modal && !dom.modal.classList.contains('hidden')) return;
  routeState.gameOver = true;
  routeState.collisionReason = reason;
  setAutoDrive(false, 'silent');
  input.up = input.down = input.left = input.right = input.space = input.horn = false;
  bus.v = 0; bus.throttle = 0; bus.brake = 1; bus.horn = false;
  sound.setHorn(false);
  sound.updateEngine(0, 0, 0.12);
  sound.playCrash();
  sound.playCabHonk();

  const loc = detectCurrentStreet(bus);
  if (colReasonEl) colReasonEl.textContent = `${reason} at ${loc.name}`;
  if (colScoreEl) colScoreEl.textContent = routeState.score;
  if (colServedEl) colServedEl.textContent = routeState.totalServed;
  if (colTripEl) colTripEl.textContent = routeState.lap;
  if (colSpeedEl) colSpeedEl.textContent = `${Math.max(1, Math.round(impactMph))} MPH`;
  if (colOverlay) colOverlay.classList.add('active');
  const promptEl = document.getElementById('stop-prompt');
  if (promptEl) promptEl.style.display = 'none';
}

function resetFullShift(silentToast = false) {
  routeState.gameOver = false;
  routeState.collisionReason = '';
  routeState.stopIdx = 0;
  routeState.lap = 1;
  routeState.score = 0;
  routeState.totalServed = 0;
  routeState.stopTimer = ROUTE_STOPS[0].schedSec;
  routeState.inStopZone = false;
  routeState.boardingActive = false;
  routeState.boardingDone = false;
  routeState.boardedThisStop = 0;
  routeState.alightRemaining = 0;
  routeState.alightTimer = 0;
  routeState.boardDispatchTimer = 0;
  routeState.stopRequested = false;
  routeState.stopReqCount = 0;
  routeState.stopReqEvaluatedIdx = -1;
  routeState.stopReqWillRing = true;
  routeState.stopReqHonoredThisStop = false;
  routeState.lastRedLightTime = -10;
  routeState.prevInterInside.clear();

  simOps.resetShiftMetrics(renderer.timeOfDay);

  autoDriver.reset();
  setAutoDrive(true, 'silent');
  input.up = input.down = input.left = input.right = input.space = input.horn = false;
  bus.resetToStart();
  const cond = simOps.conditions;
  bus.headlights = (renderer.currentTod.nightFactor > 0.45 || simOps.weatherId !== 'clear');
  bus.passengers = cond.isRush ? randInt(32, 42) : (cond.ridership >= 0.40 ? randInt(12, 20) : randInt(4, 9));
  trafficSys.reset();
  pedSys.reset(cond.ridership);

  camState.x = bus.x - 0.45; camState.y = 4.15; camState.z = bus.z + 11.8;
  camState.lx = bus.x; camState.ly = 2.35; camState.lz = bus.z - 12.5;
  if (colOverlay) colOverlay.classList.remove('active');
  const promptEl = document.getElementById('stop-prompt');
  if (promptEl) promptEl.style.display = 'none';
  syncTodUI();
  updateHUD(simTime);
  updateDispatchPanel(simOps, routeState, pedSys, bus);
  drawMinimap(bus, trafficSys.cars, simTime);
  if (!silentToast) {
    focusGame();
    showToast(`${simOps.conditions.serviceCode} Shift Reset — Auto Drive active (WASD or P for manual)`, 'good');
  }
}

function applyScenarioShift(scenarioId, resetBus = true, silent = false) {
  const sc = simOps.applyScenario(scenarioId, silent);
  if (renderer.timeSpeedMode === 3) setTodSpeed(1);
  renderer.setTimeOfDay(sc.hour);
  renderer.setWeather(sc.weather);
  syncSelectedScenarioCards(sc.id);
  if (resetBus) {
    resetFullShift(true);
  } else {
    const cond = simOps.conditions;
    bus.headlights = (renderer.currentTod.nightFactor > 0.45 || sc.weather !== 'clear');
    bus.passengers = cond.isRush ? randInt(32, 42) : (cond.ridership >= 0.40 ? randInt(12, 20) : randInt(4, 9));
    pedSys.reset(cond.ridership);
    syncTodUI();
    updateHUD(simTime);
  }
  updateDispatchPanel(simOps, routeState, pedSys, bus);
  return sc;
}

initDispatchPanel({
  initialScenarioId: simOps.scenarioId,
  onScenarioChange: (scId, fromDrawer) => {
    applyScenarioShift(scId, true, false);
    if (!fromDrawer) {
      const startBtn = document.getElementById('btn-start');
      if (startBtn) startBtn.textContent = `Start ${simOps.conditions.serviceCode} Shift (${simOps.runId})`;
    }
  },
  onDayChange: (dayType) => {
    simOps.setDayType(dayType, renderer.timeOfDay);
    pedSys.syncRushCrowds(simOps.conditions.ridership, routeState.stopIdx, bus, routeState.boardingActive);
    syncTodUI();
    updateHUD(simTime);
    updateDispatchPanel(simOps, routeState, pedSys, bus);
  },
  onWeatherChange: (wxId) => {
    simOps.setWeather(wxId, renderer.timeOfDay);
    renderer.setWeather(wxId);
    if (wxId !== 'clear') bus.headlights = true;
    syncTodUI();
    updateHUD(simTime);
    updateDispatchPanel(simOps, routeState, pedSys, bus);
  },
  onFocusGame: () => focusGame(),
});

// Sync initial default scenario (PM Rush & Queensboro Gridlock) on load
applyScenarioShift(simOps.scenarioId, false, true);

document.getElementById('btn-collision-reset').addEventListener('click', () => { sound.init(); resetFullShift(); });

dom.btnAuto.addEventListener('click', () => { toggleAutoDrive(); focusGame(); });
dom.btnCam.addEventListener('click', () => { cycleCam(); focusGame(); });
dom.btnGps.addEventListener('click', () => { toggleGps(); focusGame(); });
dom.btnAudio.addEventListener('click', () => { toggleAudio(); focusGame(); });
document.getElementById('btn-reset').addEventListener('click', () => {
  if (routeState.gameOver) resetFullShift(); else bus.snapToNearestLane();
  focusGame();
});
document.getElementById('btn-help').addEventListener('click', () => { dom.modal.classList.toggle('hidden'); focusGame(); });
document.getElementById('btn-start').addEventListener('click', () => {
  dom.modal.classList.add('hidden'); sound.init(); dom.btnAudio.classList.add('active');
  setAutoDrive(autoDriver.enabled, 'silent');
  focusGame();
  showToast(`${simOps.conditions.serviceCode} ${simOps.runId} Started — Press Tab for Dispatch & Timetable`, 'good');
});

dom.indDoor.addEventListener('click', () => { if (routeState.gameOver) return; sound.init(); bus.toggleDoors(); focusGame(); });
dom.indLeft.addEventListener('click', () => { bus.blinkLeft = !bus.blinkLeft; if (bus.blinkLeft) bus.blinkRight = false; focusGame(); });
dom.indRight.addEventListener('click', () => { bus.blinkRight = !bus.blinkRight; if (bus.blinkRight) bus.blinkLeft = false; focusGame(); });
dom.indLights.addEventListener('click', () => { bus.headlights = !bus.headlights; focusGame(); });
dom.indHorn.addEventListener('mousedown', () => { if (routeState.gameOver) return; sound.init(); input.horn = true; });
dom.indHorn.addEventListener('mouseup', () => { input.horn = false; focusGame(); });
dom.indHorn.addEventListener('mouseleave', () => { input.horn = false; });

function bindTouch(id, key) {
  const el = document.getElementById(id); if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (routeState.gameOver) return; sound.init();
    if (autoDriver.enabled) setAutoDrive(false, 'manual');
    input[key] = true;
  });
  el.addEventListener('pointerup', () => { input[key] = false; });
  el.addEventListener('pointercancel', () => { input[key] = false; });
  el.addEventListener('pointerleave', () => { input[key] = false; });
}
bindTouch('tc-left', 'left'); bindTouch('tc-right', 'right'); bindTouch('tc-gas', 'up'); bindTouch('tc-brake', 'down');
document.getElementById('tc-doors').addEventListener('pointerdown', (e) => { e.preventDefault(); if (routeState.gameOver) return; sound.init(); bus.toggleDoors(); });

window.addEventListener('keydown', (e) => {
  const k = (e.key || '').toLowerCase();
  if (routeState.gameOver) {
    if ((e.code === 'Enter' || e.code === 'KeyR' || k === 'enter' || k === 'r') && !e.repeat) {
      sound.init(); resetFullShift(); e.preventDefault();
    }
    return;
  }
  if (e.code === 'Tab' || k === 'tab') {
    e.preventDefault();
    if (!dom.modal.classList.contains('hidden')) return;
    toggleDispatchPanel();
    updateDispatchPanel(simOps, routeState, pedSys, bus);
    if (!isDispatchOpen()) focusGame();
    return;
  }
  if (e.code === 'Escape' || k === 'escape') {
    if (isDispatchOpen()) { toggleDispatchPanel(false); focusGame(); return; }
    dom.modal.classList.toggle('hidden'); return;
  }
  if (!dom.modal.classList.contains('hidden') && (e.code === 'Enter' || e.code === 'Space' || k === 'enter' || k === ' ')) {
    dom.modal.classList.add('hidden'); sound.init(); dom.btnAudio.classList.add('active'); focusGame(); e.preventDefault(); return;
  }
  sound.init();
  if ((e.code === 'KeyP' || k === 'p') && !e.repeat) { toggleAutoDrive(); e.preventDefault(); return; }
  const manualDriveKey =
    e.code === 'KeyW' || e.code === 'ArrowUp' || k === 'w' || k === 'arrowup' ||
    e.code === 'KeyS' || e.code === 'ArrowDown' || k === 's' || k === 'arrowdown' ||
    e.code === 'KeyA' || e.code === 'ArrowLeft' || k === 'a' || k === 'arrowleft' ||
    e.code === 'KeyD' || e.code === 'ArrowRight' || k === 'd' || k === 'arrowright' ||
    e.code === 'Space' || k === ' ';
  if (manualDriveKey && autoDriver.enabled) setAutoDrive(false, 'manual');

  if (e.code === 'KeyW' || e.code === 'ArrowUp' || k === 'w' || k === 'arrowup') { input.up = true; e.preventDefault(); }
  else if (e.code === 'KeyS' || e.code === 'ArrowDown' || k === 's' || k === 'arrowdown') { input.down = true; e.preventDefault(); }
  else if (e.code === 'KeyA' || e.code === 'ArrowLeft' || k === 'a' || k === 'arrowleft') { input.left = true; e.preventDefault(); }
  else if (e.code === 'KeyD' || e.code === 'ArrowRight' || k === 'd' || k === 'arrowright') { input.right = true; e.preventDefault(); }
  else if (e.code === 'Space' || k === ' ') { input.space = true; e.preventDefault(); }
  else if (e.code === 'KeyH' || k === 'h') { input.horn = true; }
  else if ((e.code === 'KeyE' || k === 'e') && !e.repeat) bus.toggleDoors();
  else if ((e.code === 'KeyQ' || k === 'q') && !e.repeat) { bus.blinkLeft = !bus.blinkLeft; if (bus.blinkLeft) bus.blinkRight = false; }
  else if ((e.code === 'KeyZ' || k === 'z') && !e.repeat) { bus.blinkRight = !bus.blinkRight; if (bus.blinkRight) bus.blinkLeft = false; }
  else if ((e.code === 'KeyL' || k === 'l') && !e.repeat) bus.headlights = !bus.headlights;
  else if ((e.code === 'KeyC' || k === 'c') && !e.repeat) cycleCam();
  else if ((e.code === 'KeyT' || k === 't') && !e.repeat) cycleTod();
  else if ((e.code === 'KeyG' || k === 'g') && !e.repeat) toggleGps();
  else if ((e.code === 'KeyM' || k === 'm') && !e.repeat) toggleAudio();
  else if ((e.code === 'KeyN' || k === 'n') && !e.repeat) toggleMapExpand();
  else if ((e.code === 'KeyR' || k === 'r') && !e.repeat) bus.snapToNearestLane();
});
window.addEventListener('keyup', (e) => {
  const k = (e.key || '').toLowerCase();
  if (e.code === 'KeyW' || e.code === 'ArrowUp' || k === 'w' || k === 'arrowup') input.up = false;
  else if (e.code === 'KeyS' || e.code === 'ArrowDown' || k === 's' || k === 'arrowdown') input.down = false;
  else if (e.code === 'KeyA' || e.code === 'ArrowLeft' || k === 'a' || k === 'arrowleft') input.left = false;
  else if (e.code === 'KeyD' || e.code === 'ArrowRight' || k === 'd' || k === 'arrowright') input.right = false;
  else if (e.code === 'Space' || k === ' ') input.space = false;
  else if (e.code === 'KeyH' || k === 'h') input.horn = false;
});

function updateHUD(time) {
  const mph = Math.abs(bus.v) * 2.23694;
  dom.speed.textContent = Math.round(mph);
  if (dom.speedArc) {
    const arcLen = clamp(mph / 40, 0, 1) * 127;
    dom.speedArc.setAttribute('stroke-dasharray', `${arcLen.toFixed(1)} 170`);
    dom.speedArc.setAttribute('stroke', mph > 28 ? '#f87171' : mph > 24 ? '#fbbf24' : '#38bdf8');
  }
  dom.gear.textContent = bus.gear;
  dom.barGas.style.width = `${Math.round(bus.throttle * 100)}%`;
  dom.barBrk.style.width = `${Math.round(bus.brake * 100)}%`;
  dom.barCmf.style.width = `${Math.round(bus.comfort)}%`;
  if (camIdx === 1) dom.wheel.style.transform = `rotate(${(-bus.steer * 175).toFixed(1)}deg)`;

  const st = detectCurrentStreet(bus);
  dom.curStreet.textContent = st.name;
  dom.busLane.classList.toggle('on', st.onBusLane);
  if (dom.autoStatusTag) {
    dom.autoStatusTag.classList.toggle('on', autoDriver.enabled);
    if (autoDriver.enabled && dom.autoStatusText) {
      dom.autoStatusText.textContent = `AUTO • ${autoDriver.status}`;
    }
  }

  if (dom.plutoText && plutoLandmarks.length) {
    let bestText = 'NYC Open Data • M15 SBS Corridor (PLUTO / DOB / DOHMH)';
    let bestD2 = 52 * 52;
    for (let i = 0; i < plutoLandmarks.length; i++) {
      const lm = plutoLandmarks[i];
      const dx = lm.x - bus.x, dz = lm.z - bus.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; bestText = lm.text; }
    }
    dom.plutoText.textContent = bestText;
  }

  const cond = simOps.conditions;
  const stop = ROUTE_STOPS[routeState.stopIdx];
  const distM = Math.max(0, Math.hypot(bus.x - stop.x, bus.z - stop.z));
  if (dom.routeSubBadge) dom.routeSubBadge.textContent = cond.isSBS ? 'SBS' : 'OWL';
  if (dom.runIdTag) dom.runIdTag.textContent = simOps.runId;
  dom.routeDir.textContent = stop.dirLabel;
  dom.stopCounter.textContent = `${routeState.stopIdx + 1} / ${ROUTE_STOPS.length}`;
  dom.lapCounter.textContent = `TRIP ${routeState.lap}`;
  dom.nextStopName.textContent = stop.name;
  dom.nextStopDist.textContent = distM < 10 ? 'AT STOP' : formatDistUS(distM);
  dom.paxWaiting.textContent = `${pedSys.countWaitingAt(routeState.stopIdx)} waiting`;
  if (dom.stopReqBanner) {
    dom.stopReqBanner.classList.toggle('active', routeState.stopRequested);
    if (routeState.stopRequested) {
      const n = routeState.stopReqCount || 1;
      dom.stopReqDetail.textContent = `${stop.name} • ${n} exiting`;
    }
  }
  if (dom.stopReqPill) dom.stopReqPill.classList.toggle('active', routeState.stopRequested);
  if (dom.rushPill) {
    const showBadge = cond.isRush || !cond.isSBS;
    dom.rushPill.classList.toggle('active', showBadge);
    if (cond.isRush) dom.rushPill.textContent = `⚡ ${cond.servicePeriod}`;
    else if (!cond.isSBS) dom.rushPill.textContent = `🦉 M15 OWL`;
  }

  // Real MTA timetable deviation & Leader headway telemetry!
  const dev = simOps.currentStopDevSec;
  dom.schedStatus.textContent = formatVariance(dev);
  if (Math.abs(dev) <= 25) dom.schedStatus.className = 'pill-sched sched-ok';
  else if (dev < -25 || dev <= 90) dom.schedStatus.className = 'pill-sched sched-warn';
  else dom.schedStatus.className = 'pill-sched sched-late';

  if (dom.headwayPill) {
    const schedHw = Math.max(2, cond.headwayMin);
    const bunchRisk = simOps.leaderGapMin < schedHw * 0.5 || simOps.followerGapMin < schedHw * 0.5;
    dom.headwayPill.textContent = `LDR ${simOps.leaderGapMin.toFixed(1)}m`;
    dom.headwayPill.classList.toggle('warn', bunchRisk);
  }
  if (dom.wxHotspotPill) {
    if (simOps.activeHotspot) {
      const hsLabel = simOps.activeHotspot.id === 'queensboro' ? 'QUEENSBORO'
        : simOps.activeHotspot.id === 'un_plaza' ? 'UN PLAZA'
        : simOps.activeHotspot.id === 'midtown_tunnel' ? 'MIDTOWN TUN'
        : 'ABLE ZONE';
      dom.wxHotspotPill.textContent = `⚠ ${hsLabel}`;
      dom.wxHotspotPill.className = 'pill-wx active warn';
    } else if (simOps.weatherId !== 'clear') {
      dom.wxHotspotPill.textContent = `${cond.weather.icon} ${cond.weather.label.toUpperCase()}`;
      dom.wxHotspotPill.className = 'pill-wx active';
    } else {
      dom.wxHotspotPill.className = 'pill-wx';
    }
  }

  dom.statPax.textContent = `${bus.passengers} / ${bus.maxPassengers}`;
  dom.statPax.classList.toggle('pax-full', bus.passengers >= bus.maxPassengers * 0.92);
  dom.statPax.classList.toggle('pax-busy', bus.passengers >= bus.maxPassengers * 0.70 && bus.passengers < bus.maxPassengers * 0.92);
  dom.statServed.textContent = routeState.totalServed;
  if (dom.statOtp) dom.statOtp.textContent = `${simOps.getOtpPct()}%`;
  dom.statComfort.textContent = `${Math.round(bus.comfort)}%`;
  dom.statScore.textContent = routeState.score;

  const blinkOn = Math.floor(time * 2.8) % 2 === 0;
  if ((bus.blinkLeft || bus.blinkRight) && Math.floor(time * 2.8) !== lastTickHalf) {
    lastTickHalf = Math.floor(time * 2.8);
    if (blinkOn) sound.playTick();
  }
  dom.indLeft.classList.toggle('lit-amber', bus.blinkLeft && blinkOn);
  dom.indRight.classList.toggle('lit-amber', bus.blinkRight && blinkOn);
  dom.indDoor.classList.toggle('lit-green', bus.doorsOpen);
  dom.indDoor.textContent = bus.doorsOpen ? 'OPEN [E]' : 'DOORS [E]';
  dom.indLights.classList.toggle('lit-blue', bus.headlights);
  dom.indHorn.classList.toggle('lit-amber', bus.horn);
  dom.indPbrk.classList.toggle('lit-red', bus.handbrake || bus.brake > 0.25);

  // Live MTA Bus Door-Cam CCTV Monitor HUD & Telemetry (auto-pops whenever doors are open!)
  const modalHidden = !dom.modal || dom.modal.classList.contains('hidden');
  const showDoorCam = modalHidden && !routeState.gameOver && (bus.doorsOpen || bus.doorAnim > 0.04);
  if (dom.doorcamMonitor) {
    dom.doorcamMonitor.classList.toggle('active', showDoorCam);
    if (showDoorCam) {
      const boardingNow = pedSys.countBoardingAt(routeState.stopIdx);
      const waitingNow = pedSys.countWaitingAt(routeState.stopIdx);
      const exitingNow = pedSys.countAlighting() + (routeState.boardingActive ? routeState.alightRemaining : 0);
      const inCount = routeState.inStopZone ? Math.max(boardingNow, waitingNow) : boardingNow;
      const recDot = document.getElementById('dc-rec-dot');
      if (recDot) recDot.classList.toggle('dim', Math.floor(simTime * 1.8) % 2 === 1);
      const setTxt = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
      setTxt(dom.dcClock, renderer.currentTod.clockStr);
      setTxt(dom.dcStopLabel, routeState.inStopZone ? stop.name.split('(')[0].trim().toUpperCase() : 'CURBSIDE FEED');
      setTxt(dom.dcDoorState, simOps.adaActive ? '♿ ADA RAMP DEPLOYED' : (bus.doorsOpen ? (bus.doorAnim > 0.85 ? 'DOORS OPEN • KNEELING' : 'DOORS OPENING...') : 'DOORS CLOSING...'));
      setTxt(dom.dcInCount, `↑ ${inCount} BOARDING`);
      setTxt(dom.dcOutCount, `↓ ${exitingNow} EXITING`);
      setTxt(dom.dcStatus, simOps.adaActive ? 'ADA RAMP' : (routeState.boardingDone ? 'CLEAR' : (routeState.boardingActive ? 'BOARDING' : (bus.doorsOpen ? 'OPEN' : 'CLOSING'))));
    }
  }
}

setCollisionHandler(triggerCollisionGameOver);

if (dom.btnDcAngle) {
  dom.btnDcAngle.addEventListener('click', () => {
    doorCamAngle = (doorCamAngle + 1) % 2;
    dom.btnDcAngle.textContent = doorCamAngle === 0 ? 'Front Door' : 'Rear Door';
    if (dom.dcCamLabel) dom.dcCamLabel.textContent = doorCamAngle === 0 ? 'CAM 02 • FRONT DOOR' : 'CAM 03 • REAR DOOR';
    drawDoorCamVideo(simTime, { bus, pedSys, renderer, dom, doorCamAngle });
    focusGame();
  });
}

function updateCamera(dt) {
  const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw);
  const rx = Math.cos(bus.yaw), rz = -Math.sin(bus.yaw);
  const speedNorm = clamp(Math.abs(bus.v) / bus.maxSpeedFwd, 0, 1);
  const rumble = (speedNorm * speedNorm) * 0.032 * (Math.sin(simTime * 37) * 0.6 + Math.sin(simTime * 61) * 0.4);

  if (camIdx === 0) {
    // Lower, closer true-to-life chase camera + dynamic 62°->78° wide driving FOV for authentic Manhattan speed feel!
    const distBack = 11.8 + speedNorm * 1.4, height = 4.15 + speedNorm * 0.22 + rumble;
    const tx = bus.x - fx * distBack + rx * (-bus.steer * 2.1 - 0.45);
    const tz = bus.z - fz * distBack + rz * (-bus.steer * 2.1 - 0.45);
    const lx = bus.x + fx * (12.5 + speedNorm * 7.5) + rx * (-bus.steer * 4.2);
    const lz = bus.z + fz * (12.5 + speedNorm * 7.5) + rz * (-bus.steer * 4.2);
    const k = 1 - Math.exp(-dt * 8.5);
    camState.x = lerp(camState.x, tx, k); camState.y = lerp(camState.y, height, k); camState.z = lerp(camState.z, tz, k);
    camState.lx = lerp(camState.lx, lx, k); camState.ly = lerp(camState.ly, 2.35 + rumble * 0.6, k); camState.lz = lerp(camState.lz, lz, k);
    return { ex: camState.x, ey: camState.y, ez: camState.z, cx: camState.lx, cy: camState.ly, cz: camState.lz, fov: (62 + speedNorm * 16) * PI / 180 };
  } else if (camIdx === 1) {
    const ex = bus.x - rx * 0.68 + fx * 5.85;
    const ey = 2.40 + bus.heave + bus.pitch * 3.5 + rumble * 0.85;
    const ez = bus.z - rz * 0.68 + fz * 5.85;
    return { ex, ey, ez, cx: ex + fx * 28 - rx * (bus.steer * 5.5), cy: ey - 1.05 + bus.pitch * 16, cz: ez + fz * 28 - rz * (bus.steer * 5.5), fov: (70 + speedNorm * 14) * PI / 180 };
  } else {
    const tx = bus.x - fx * 21 - rx * 5.0, ty = 26, tz = bus.z - fz * 21 - rz * 5.0;
    const k = 1 - Math.exp(-dt * 4.5);
    camState.x = lerp(camState.x, tx, k); camState.y = lerp(camState.y, ty, k); camState.z = lerp(camState.z, tz, k);
    return { ex: camState.x, ey: camState.y, ez: camState.z, cx: bus.x + fx * 7, cy: 1.5, cz: bus.z + fz * 7, fov: 50 * PI / 180 };
  }
}

let lastFrameTime = performance.now(), accum = 0, hudAccum = 0;
const FIXED_DT = 1 / 60;

function loop(nowMs) {
  // Allow up to 0.12s catch-up so 1 real wall-clock second ALWAYS equals 1.0s of true 1:1 physics (no slow-mo on heavy frames!)
  const rawDt = Math.min((nowMs - lastFrameTime) / 1000, 0.12);
  lastFrameTime = nowMs;
  accum += rawDt;

  const modalHidden = !dom.modal || dom.modal.classList.contains('hidden');

  while (accum >= FIXED_DT) {
    if (!routeState.gameOver) {
      simTime += FIXED_DT;
      const todNow = renderer.currentTod;
      updateTrafficLights(simTime);
      if (autoDriver.enabled && modalHidden) {
        autoDriver.update(FIXED_DT, bus, trafficSys.cars, pedSys.peds, input, simTime);
      } else {
        input.autoActive = false;
      }
      bus.update(FIXED_DT, input, trafficSys.cars, simTime);
      if (!routeState.gameOver) {
        const rushVal = simOps.conditions.ridership;
        trafficSys.update(FIXED_DT, bus, pedSys.peds, rushVal);
        pedSys.update(FIXED_DT, bus, simTime, rushVal);
        updateRouteAndRules(FIXED_DT, bus, pedSys, simTime, todNow);
        if (modalHidden) simOps.update(FIXED_DT, bus, pedSys, routeState, renderer.timeOfDay);
        syncDoorCamActors(FIXED_DT, bus, pedSys);
      }
    }
    accum -= FIXED_DT;
  }

  renderer.beginFrame();
  drawActiveStopAndGPS(renderer, bus, simTime, showGps, autoDriver);
  drawTrafficLights(renderer, bus, simTime);
  bus.draw(renderer, simTime, camIdx === 1);
  trafficSys.draw(renderer, bus, simTime);
  pedSys.draw(renderer, bus);

  if (!routeState.gameOver && modalHidden) renderer.updateTimeOfDay(rawDt);

  const nf = renderer.currentTod.nightFactor;
  if (nf > 0.25) {
    const lampInt = nf * 1.15;
    let added = 0;
    for (const lm of streetLamps) {
      if (added >= 10) break;
      if (Math.hypot(lm.x - bus.x, lm.z - bus.z) < 48) {
        renderer.addLight(lm.x, lm.y, lm.z, 24, 1.0, 0.76, 0.44, lampInt);
        added++;
      }
    }
  }

  const cam = updateCamera(rawDt);
  renderer.render(cam.ex, cam.ey, cam.ez, cam.cx, cam.cy, cam.cz, cam.fov, bus.x, bus.z, simTime);
  renderWeatherFX(rawDt, simOps.weatherId, bus.v);

  hudAccum += rawDt;
  if (hudAccum >= 0.085) {
    updateHUD(simTime);
    syncTodUI();
    updateDispatchPanel(simOps, routeState, pedSys, bus);
    drawDoorCamVideo(simTime, { bus, pedSys, renderer, dom, doorCamAngle });
    drawMinimap(bus, trafficSys.cars, simTime);
    hudAccum = 0;
  }
  requestAnimationFrame(loop);
}

window.__SIM = {
  bus, trafficSys, pedSys, autoDriver, routeState, renderer, simOps,
  cycleTod, setTodHour, setTodSpeed, cycleCam, toggleAutoDrive, setAutoDrive,
  toggleMapExpand, cycleMapZoom, toggleMapRot,
  applyScenarioShift, toggleDispatchPanel,
  triggerStopRequest: (n) => triggerStopRequest(bus, n, simOps.conditions.isRush),
  triggerCollisionGameOver, resetFullShift
};
requestAnimationFrame(loop);
