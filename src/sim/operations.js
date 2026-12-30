import { clamp, rand } from "../math.js";
import { ROUTE_STOPS, streetZ, parkedHazards } from "../city/corridor.js";
import {
  M15_STOP_META, SIM_SCENARIOS, WEATHER_MODES, CORRIDOR_HOTSPOTS,
  sampleCorridorConditions, formatClock12, formatVariance
} from "../data/m15-schedule.js";
import { showToast } from "../ui/hud-utils.js";

// =========================================================================
// REAL-TIME TRANSIT OPERATIONS, TIMETABLE, HEADWAY & DISPATCH ENGINE
// Simulates real MTA M15 SBS operations:
// - Scheduled timepoints & On-Time Performance (OTP) tracking
// - Leader & Follower bus headway physics & bus-bunching feedback loop
// - Dynamic passenger accumulation driven by headway gap & stop demand
// - ABLE (Automated Bus Lane Enforcement) camera violator logging
// - ADA wheelchair ramp boarding events & UN/Queensboro/Midtown hotspots
// =========================================================================

export class SimOperations {
  constructor() {
    this.scenarioId = 'pm_rush';
    this.dayType = 'weekday';
    this.weatherId = 'clear';
    this.extraEvent = 'queensboro_spillback';
    this.runId = 'M15-214';
    this.busNum = '5942';
    this.depot = 'Mother Clara Hale Depot';

    this.conditions = sampleCorridorConditions(17.35, 'weekday', 'clear', 'queensboro_spillback');
    this.tripElapsedSec = 0;       // Real simulation seconds elapsed on current trip
    this.shiftElapsedSec = 0;      // Total shift seconds
    this.tripStartHour = 17.35;    // Wall-clock hour when current trip started
    this.totalDistM = 0;           // Cumulative distance driven for commercial speed KPI
    this.prevBusX = null;
    this.prevBusZ = null;

    // Schedule table for current trip (12 timepoints)
    this.timetable = [];
    this.currentStopDevSec = 0;    // Live projected deviation at next stop (+ = late, - = early)
    this.stopArrivalSimSec = 0;
    this.curStopDwellSec = 0;
    this.earlyHoldRemaining = 0;   // Seconds to hold at timepoint if running >25s early

    // Headway & Bus Bunching simulation (Leader ahead, Follower behind in minutes!)
    this.leaderGapMin = 5.5;
    this.followerGapMin = 5.5;
    this.bunchingAlertCd = 0;
    this.headwaySamples = [];

    // Real-World Situations & Events
    this.adaActive = false;
    this.adaTimer = 0;
    this.adaAssists = 0;
    this.ableCitations = 0;
    this.loggedHazards = new Set();
    this.activeHotspot = null;
    this.lastHotspotId = '';
    this.paxAccumTimers = new Float32Array(ROUTE_STOPS.length);

    // Operational KPIs
    this.stopsEvaluated = 0;
    this.stopsOnTime = 0;
    this.totalBoarded = 0;
    this.totalAlighted = 0;
    this.radioLog = [];

    this.applyScenario('pm_rush', true);
  }

  logRadio(code, msg, tone = 'info', clockStr = null) {
    const ts = clockStr || formatClock12(this.conditions.hour);
    this.radioLog.unshift({ ts, code, msg, tone });
    if (this.radioLog.length > 28) this.radioLog.pop();
  }

  applyScenario(scenarioId, silent = false) {
    const sc = SIM_SCENARIOS.find(s => s.id === scenarioId) || SIM_SCENARIOS[0];
    this.scenarioId = sc.id;
    this.dayType = sc.dayType;
    this.weatherId = sc.weather;
    this.extraEvent = sc.extraEvent;
    this.runId = sc.runId;
    this.busNum = sc.busNum;
    this.depot = sc.depot;
    this.conditions = sampleCorridorConditions(sc.hour, sc.dayType, sc.weather, sc.extraEvent);
    this.tripStartHour = sc.hour;
    this.resetShiftMetrics(sc.hour);
    this.logRadio('DISPATCH', `Assigned ${sc.runId} (Bus #${sc.busNum}, ${sc.depot}) — ${sc.name}`, 'good', formatClock12(sc.hour));
    if (sc.weather === 'rain') {
      this.logRadio('WEATHER', 'NYC Storm Advisory: Wet asphalt grip reduced 30%. Increase following distance.', 'warn', formatClock12(sc.hour));
    } else if (sc.weather === 'fog') {
      this.logRadio('WEATHER', 'East River Marine Fog: Reduced visibility along 1st & 2nd Ave.', 'warn', formatClock12(sc.hour));
    }
    if (sc.extraEvent === 'un_motorcade') {
      this.logRadio('NYPD', 'UN General Assembly security lane squeeze on 1st Ave (E 42–48 St). Expect delays.', 'warn', formatClock12(sc.hour));
    } else if (sc.extraEvent === 'delivery_surge') {
      this.logRadio('ABLE CAM', 'Midday commercial loading active — ABLE bus-lane cameras armed.', 'info', formatClock12(sc.hour));
    } else if (sc.extraEvent === 'queensboro_spillback') {
      this.logRadio('NYC DOT', 'PM Peak Queensboro Bridge spillback approaching E 57th St (>1,800 veh/hr).', 'warn', formatClock12(sc.hour));
    }
    if (!silent) showToast(`Scenario Loaded: ${sc.name}`, 'good');
    return sc;
  }

  setDayType(dayType, currentHour) {
    if (!['weekday', 'saturday', 'sunday'].includes(dayType)) return;
    this.dayType = dayType;
    this.conditions = sampleCorridorConditions(currentHour, this.dayType, this.weatherId, this.extraEvent);
    this.rebuildTimetable(currentHour, 0);
    this.logRadio('SCHEDULE', `Switched timetable to ${this.conditions.dayLabel} (${this.conditions.headwayMin}m headway)`, 'info');
  }

  setWeather(weatherId, currentHour) {
    if (!WEATHER_MODES[weatherId]) return;
    this.weatherId = weatherId;
    this.conditions = sampleCorridorConditions(currentHour, this.dayType, this.weatherId, this.extraEvent);
    this.logRadio('WEATHER', `${this.conditions.weather.label}: ${this.conditions.weather.advisory}`, weatherId === 'clear' ? 'good' : 'warn');
  }

  syncHour(currentHour, rebuildTimetable = false, stopIdx = 0) {
    this.conditions = sampleCorridorConditions(currentHour, this.dayType, this.weatherId, this.extraEvent);
    if (rebuildTimetable) this.rebuildTimetable(currentHour, stopIdx);
  }

  resetShiftMetrics(startHour) {
    this.tripElapsedSec = 0;
    this.shiftElapsedSec = 0;
    this.totalDistM = 0;
    this.prevBusX = null;
    this.prevBusZ = null;
    this.stopsEvaluated = 0;
    this.stopsOnTime = 0;
    this.totalBoarded = 0;
    this.totalAlighted = 0;
    this.adaActive = false;
    this.adaTimer = 0;
    this.adaAssists = 0;
    this.ableCitations = 0;
    this.loggedHazards.clear();
    this.activeHotspot = null;
    this.lastHotspotId = '';
    this.earlyHoldRemaining = 0;
    this.headwaySamples = [];
    this.paxAccumTimers.fill(0);
    this.leaderGapMin = this.conditions.headwayMin;
    this.followerGapMin = this.conditions.headwayMin;
    this.rebuildTimetable(startHour, 0);
  }

  // Generate realistic scheduled arrival times (in sim-seconds & formatted wall clock) for all 12 M15 SBS stops
  rebuildTimetable(startHour, startStopIdx = 0) {
    this.tripStartHour = startHour;
    this.tripElapsedSec = 0;
    this.timetable = [];
    // Adjust segment run times smoothly for current traffic congestion & weather
    const congMult = clamp(1.0 / Math.max(0.58, this.conditions.speedFactor), 0.82, 1.55);
    let cumSec = 0;
    for (let i = 0; i < ROUTE_STOPS.length; i++) {
      const meta = M15_STOP_META[i];
      const segSec = Math.round(meta.baseRunSec * (i === 0 ? 1.0 : congMult));
      cumSec += segSec;
      // Display realistic MTA timetable minutes scaled cleanly (1 sim-minute ~= 1 real corridor minute on schedule board)
      const wallHour = startHour + (cumSec / 3600);
      this.timetable.push({
        stopIdx: i,
        code: meta.code,
        name: ROUTE_STOPS[i].name,
        short: meta.short,
        transfers: meta.transfers,
        schedSimSec: cumSec,
        schedClock: formatClock12(wallHour, true),
        schedShort: formatClock12(wallHour, false),
        actualSimSec: null,
        actualClock: null,
        varSec: null,
        dwellSec: 0,
        boarded: 0,
        alighted: 0,
        status: i < startStopIdx ? 'DONE' : (i === startStopIdx ? 'NEXT' : 'UPCOMING')
      });
    }
  }

  // Spatial bottleneck multiplier for traffic & bus at world Z / X position
  getLocalTrafficMult(x, z) {
    let mult = 1.0;
    const h = this.conditions.hour;
    const is1st = x > 125, is2nd = x < 125 && x > 35;
    for (const hs of CORRIDOR_HOTSPOTS) {
      if (hs.ave === '1st' && !is1st) continue;
      if (hs.ave === '2nd' && !is2nd) continue;
      const zMin = streetZ(hs.stMax) - 20;
      const zMax = streetZ(hs.stMin) + 20;
      if (z < zMin || z > zMax) continue;

      let active = false;
      if (hs.id === 'un_plaza' && this.extraEvent === 'un_motorcade') active = true;
      else if (hs.id === 'queensboro' && this.extraEvent === 'queensboro_spillback') active = true;
      else if (hs.id === 'able_2nd' && this.extraEvent === 'delivery_surge') active = true;
      else if (this.dayType === 'weekday') {
        const ah = hs.activeHours;
        if (ah.length === 2) active = (h >= ah[0] && h <= ah[1]);
        else if (ah.length === 4) active = ((h >= ah[0] && h <= ah[1]) || (h >= ah[2] && h <= ah[3]));
      }
      if (active) mult = Math.min(mult, hs.severity);
    }
    return mult;
  }

  // Check if a bus-lane double-parked hazard is active for the current time/scenario
  isHazardActive() {
    return true;
  }

  // Called when bus opens doors to start boarding at stopIdx
  onStopBoardingStart(stopIdx, bus) {
    const entry = this.timetable[stopIdx];
    this.stopArrivalSimSec = this.tripElapsedSec;
    this.curStopDwellSec = 0;

    if (entry && entry.actualSimSec === null) {
      entry.actualSimSec = this.tripElapsedSec;
      entry.actualClock = formatClock12(this.tripStartHour + this.tripElapsedSec / 3600, true);
      entry.varSec = Math.round(this.tripElapsedSec - entry.schedSimSec);
      this.stopsEvaluated++;
      // MTA On-Time Performance window: no more than 35s early and no more than 90s late
      if (entry.varSec >= -35 && entry.varSec <= 90) {
        entry.status = 'ON_TIME';
        this.stopsOnTime++;
      } else if (entry.varSec < -35) {
        entry.status = 'EARLY';
        // Recommend holding briefly to prevent bus bunching!
        this.earlyHoldRemaining = clamp(Math.min(-entry.varSec - 10, 14), 0, 14);
        this.logRadio('HOLD', `Running ${Math.abs(entry.varSec)}s early at ${entry.short}. Hold briefly to maintain ${this.conditions.headwayMin}m headway.`, 'warn');
      } else {
        entry.status = 'LATE';
        this.logRadio('DELAY', `Arrived ${entry.varSec}s behind schedule at ${entry.short}.`, 'bad');
      }
    }

    // Realistic ADA Wheelchair Ramp Deployment check!
    const meta = M15_STOP_META[stopIdx];
    const adaChance = meta ? meta.adaProb * (0.55 + this.conditions.ridership * 0.6) : 0.15;
    if (rand() < adaChance && bus.passengers < bus.maxPassengers - 2) {
      this.adaActive = true;
      this.adaTimer = 7.5; // Realistic ramp deploy + secure + stow cycle
      this.adaAssists++;
      this.logRadio('ADA RAMP', `Wheelchair ramp deployed at ${meta.short} — Priority boarding in progress.`, 'info');
      showToast(`♿ ADA Wheelchair Ramp Deployed at ${meta.short}`, 'good');
    } else {
      this.adaActive = false;
      this.adaTimer = 0;
    }
  }

  onStopComplete(stopIdx, boarded, alighted) {
    const entry = this.timetable[stopIdx];
    if (entry) {
      entry.dwellSec = Math.round(this.curStopDwellSec);
      entry.boarded = boarded;
      entry.alighted = alighted;
    }
    this.totalBoarded += boarded;
    this.totalAlighted += alighted;
    this.adaActive = false;
    this.adaTimer = 0;
    this.earlyHoldRemaining = 0;
    const nextIdx = (stopIdx + 1) % ROUTE_STOPS.length;
    if (this.timetable[nextIdx]) this.timetable[nextIdx].status = 'NEXT';
  }

  onTripComplete(currentHour) {
    const otp = this.getOtpPct();
    const mph = this.getAvgCommMph();
    this.logRadio('TRIP END', `Trip complete! OTP ${otp}% • Avg ${mph.toFixed(1)} MPH • ${this.totalBoarded} riders served.`, 'good');
    this.loggedHazards.clear();
    this.rebuildTimetable(currentHour, 0);
  }

  getOtpPct() {
    if (this.stopsEvaluated === 0) return 100;
    return Math.round((this.stopsOnTime / this.stopsEvaluated) * 100);
  }

  getAvgCommMph() {
    if (this.shiftElapsedSec < 4) return 0;
    return (this.totalDistM / this.shiftElapsedSec) * 2.23694;
  }

  getHeadwayRegularityPct() {
    if (this.headwaySamples.length === 0) return 100;
    let sum = 0;
    for (const v of this.headwaySamples) sum += v;
    return Math.round(sum / this.headwaySamples.length);
  }

  update(dt, bus, pedSys, routeState, currentHour) {
    this.conditions = sampleCorridorConditions(currentHour, this.dayType, this.weatherId, this.extraEvent);
    this.tripElapsedSec += dt;
    this.shiftElapsedSec += dt;

    if (this.prevBusX !== null) {
      const stepD = Math.hypot(bus.x - this.prevBusX, bus.z - this.prevBusZ);
      if (stepD < 25) this.totalDistM += stepD;
    }
    this.prevBusX = bus.x;
    this.prevBusZ = bus.z;

    // Update dwell / ADA ramp / early-hold timers
    if (bus.doorsOpen && routeState.inStopZone) {
      this.curStopDwellSec += dt;
    }
    if (this.adaActive) {
      this.adaTimer = Math.max(0, this.adaTimer - dt);
      if (this.adaTimer <= 0) {
        this.adaActive = false;
        this.logRadio('ADA RAMP', 'Wheelchair secured & ramp stowed — ready to depart.', 'good');
      }
    }
    if (this.earlyHoldRemaining > 0 && bus.doorsOpen) {
      this.earlyHoldRemaining = Math.max(0, this.earlyHoldRemaining - dt);
    }

    // Live projected schedule deviation at next timepoint!
    const nextStop = ROUTE_STOPS[routeState.stopIdx];
    const ttEntry = this.timetable[routeState.stopIdx];
    if (ttEntry && nextStop) {
      const distToStop = Math.hypot(bus.x - nextStop.x, bus.z - nextStop.z);
      const expectedSpeedMs = Math.max(3.2, this.conditions.targetCommMph / 2.23694 * 1.35);
      const etaSec = distToStop / expectedSpeedMs;
      const projectedArrivalSec = this.tripElapsedSec + etaSec;
      this.currentStopDevSec = Math.round(projectedArrivalSec - ttEntry.schedSimSec);
    }

    // Headway & Bus Bunching Physics:
    // Leader bus cruises on schedule; if our bus runs late (dev > 0), gap to leader grows & gap to follower shrinks!
    const schedHw = this.conditions.headwayMin;
    const devMin = this.currentStopDevSec / 60;
    const targetLeader = clamp(schedHw + devMin * 0.85, 0.4, schedHw * 2.4);
    const targetFollower = clamp(schedHw - devMin * 0.85, 0.4, schedHw * 2.4);
    this.leaderGapMin += (targetLeader - this.leaderGapMin) * Math.min(1, dt * 0.45);
    this.followerGapMin += (targetFollower - this.followerGapMin) * Math.min(1, dt * 0.45);

    // Track headway regularity score
    if (Math.floor(this.shiftElapsedSec) % 5 === 0 && this.headwaySamples.length < Math.floor(this.shiftElapsedSec / 5) + 1) {
      const errRatio = Math.abs(this.leaderGapMin - schedHw) / Math.max(1, schedHw);
      this.headwaySamples.push(clamp((1 - errRatio) * 100, 20, 100));
    }

    // Bus Bunching Radio Advisory
    this.bunchingAlertCd = Math.max(0, this.bunchingAlertCd - dt);
    if (this.bunchingAlertCd <= 0 && this.shiftElapsedSec > 25) {
      if (this.leaderGapMin < schedHw * 0.45) {
        this.bunchingAlertCd = 55;
        this.logRadio('BUNCHING', `Catching leader M15 (${this.leaderGapMin.toFixed(1)}m ahead vs ${schedHw}m headway). Hold at next stop.`, 'warn');
      } else if (this.followerGapMin < schedHw * 0.45) {
        this.bunchingAlertCd = 55;
        this.logRadio('BUNCHING', `Follower M15 closing behind (${this.followerGapMin.toFixed(1)}m). Extra commuters accumulating ahead!`, 'warn');
      }
    }

    // Dynamic Bus-Bunching Passenger Accumulation at upcoming stops!
    // Bigger leader gap = more commuters pile up at stops waiting for your bus!
    const bunchingFactor = clamp(this.leaderGapMin / Math.max(2, schedHw), 0.55, 2.1);
    for (let i = 0; i < ROUTE_STOPS.length; i++) {
      if (i === routeState.stopIdx && routeState.boardingActive) continue;
      const meta = M15_STOP_META[i];
      const arrivalInterval = clamp(14 / (Math.max(0.12, this.conditions.ridership) * meta.demandW * bunchingFactor), 3.2, 48);
      this.paxAccumTimers[i] += dt;
      if (this.paxAccumTimers[i] >= arrivalInterval) {
        this.paxAccumTimers[i] = 0;
        const curWait = pedSys.countWaitingAt(i);
        const cap = Math.round(clamp(5 + this.conditions.ridership * 16 * meta.demandW * bunchingFactor, 3, 24));
        if (curWait < cap) pedSys.populateStop(i, 1);
      }
    }

    // Detect active NYC DOT Corridor Bottleneck Zone for live HUD & Radio!
    let foundHs = null;
    const is1st = bus.x > 125, is2nd = bus.x < 125 && bus.x > 35;
    for (const hs of CORRIDOR_HOTSPOTS) {
      if (hs.ave === '1st' && !is1st) continue;
      if (hs.ave === '2nd' && !is2nd) continue;
      const zMin = streetZ(hs.stMax) - 24, zMax = streetZ(hs.stMin) + 24;
      if (bus.z >= zMin && bus.z <= zMax && this.getLocalTrafficMult(bus.x, bus.z) < 0.95) {
        foundHs = hs;
        break;
      }
    }
    this.activeHotspot = foundHs;
    if (foundHs && foundHs.id !== this.lastHotspotId) {
      this.lastHotspotId = foundHs.id;
      this.logRadio('TRAFFIC', `${foundHs.name} — ${foundHs.note}`, 'warn');
    } else if (!foundHs) {
      this.lastHotspotId = '';
    }

    // ABLE (Automated Bus Lane Enforcement) Camera Detection when passing double-parked vans!
    if (this.conditions.busLanePeakEnforced || this.extraEvent === 'delivery_surge') {
      for (let hi = 0; hi < parkedHazards.length; hi++) {
        if (this.loggedHazards.has(hi) || !this.isHazardActive(hi)) continue;
        const h = parkedHazards[hi];
        if (Math.hypot(bus.x - h.x, bus.z - h.z) < 12.5 && bus.v > 1.0) {
          this.loggedHazards.add(hi);
          this.ableCitations++;
          const aveLabel = h.x > 125 ? '1st Ave' : (h.x < 100 ? '2nd Ave' : 'E 57th St');
          this.logRadio('ABLE CAM', `Bus-lane violator photographed on ${aveLabel} (Citation #${this.ableCitations}).`, 'good');
          showToast(`📷 ABLE Camera: Bus-lane violator logged on ${aveLabel}`, 'good');
        }
      }
    }
  }
}

export const simOps = new SimOperations();
export { formatVariance, formatClock12 };
