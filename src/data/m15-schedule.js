// =========================================================================
// REAL NYC MTA M15 SBS / LOCAL SCHEDULE & NYC DOT TRAFFIC DATA MODEL
// Sources:
// - MTA Manhattan Bus Service Guide (mta.info/document/8331): M15 SBS & M15 Local headways & spans
// - NYC DOT Second Avenue Bus & Bike Lane Enhancements (Mar 2024): INRIX speeds, ATR volumes (1,000-2,000 veh/hr),
//   MTA stop leave-loads (>5,000/day), ABLE bus-lane violation hotspots (2nd Ave E 18th/20th/32nd St)
// - MTA 2025 Ridership Report: M15-SBS #1 NYC bus route (7,004,769 SBS riders / 57,000 daily combined M15 corridor)
// =========================================================================

export const SERVICE_DAYS = {
  weekday: { id: 'weekday', label: 'Weekday', short: 'WKDAY', multTraffic: 1.00, multRidership: 1.00, multPed: 1.00 },
  saturday: { id: 'saturday', label: 'Saturday', short: 'SAT',   multTraffic: 0.78, multRidership: 0.76, multPed: 1.12 },
  sunday:   { id: 'sunday',   label: 'Sunday',   short: 'SUN',   multTraffic: 0.64, multRidership: 0.62, multPed: 0.94 },
};

export const WEATHER_MODES = {
  clear: {
    id: 'clear', label: 'Clear', icon: '☀️', gripMult: 1.00, trafficSpeedMult: 1.00,
    pedMult: 1.00, fogMult: 1.00, skyDarken: 1.00, rainIntensity: 0,
    advisory: 'Dry pavement • Normal braking distance'
  },
  rain: {
    id: 'rain', label: 'Rain', icon: '🌧️', gripMult: 0.70, trafficSpeedMult: 0.82,
    pedMult: 0.76, fogMult: 1.48, skyDarken: 0.62, rainIntensity: 1.0,
    advisory: 'Wet Manhattan asphalt • 30% longer stopping distance & slower traffic'
  },
  fog: {
    id: 'fog', label: 'East River Fog', icon: '🌫️', gripMult: 0.88, trafficSpeedMult: 0.88,
    pedMult: 0.85, fogMult: 2.35, skyDarken: 0.76, rainIntensity: 0,
    advisory: 'Marine fog off East River • Reduced visibility, headlights required'
  }
};

// Authentic MTA M15 SBS / Local stop metadata matching corridor.js ROUTE_STOPS (0..11)
// Includes real MTA Bus Time stop codes, major transfers, and weekday demand weight (derived from MTA leave-load data)
export const M15_STOP_META = [
  { code: '401686', short: '1 Av / E 14 St',  transfers: 'L • M14A/D-SBS', demandW: 1.35, adaProb: 0.22, distM: 120,  baseRunSec: 32 },
  { code: '401690', short: '1 Av / E 23 St',  transfers: 'M23-SBS • Bellevue', demandW: 1.20, adaProb: 0.34, distM: 702, baseRunSec: 84 },
  { code: '401694', short: '1 Av / E 34 St',  transfers: 'M34-SBS • NYU Langone', demandW: 1.30, adaProb: 0.32, distM: 858, baseRunSec: 98 },
  { code: '401698', short: '1 Av / E 42 St',  transfers: 'M42 • UN Plaza', demandW: 1.38, adaProb: 0.20, distM: 624, baseRunSec: 78 },
  { code: '401701', short: '1 Av / E 49 St',  transfers: 'M50 • Beekman Pl', demandW: 0.92, adaProb: 0.14, distM: 546, baseRunSec: 68 },
  { code: '401704', short: '1 Av / E 57 St',  transfers: 'M57 • M31 • Queensboro', demandW: 1.28, adaProb: 0.18, distM: 624, baseRunSec: 80 },
  { code: '401797', short: '2 Av / E 57 St',  transfers: 'M57 • Queensboro Br', demandW: 1.32, adaProb: 0.18, distM: 185, baseRunSec: 46 },
  { code: '401801', short: '2 Av / E 49 St',  transfers: 'M50 • Turtle Bay', demandW: 1.05, adaProb: 0.15, distM: 624, baseRunSec: 78 },
  { code: '401805', short: '2 Av / E 42 St',  transfers: 'M42 • Grand Central', demandW: 1.40, adaProb: 0.20, distM: 546, baseRunSec: 72 },
  { code: '401809', short: '2 Av / E 34 St',  transfers: 'M34-SBS • Midtown Tun', demandW: 1.26, adaProb: 0.26, distM: 624, baseRunSec: 82 },
  { code: '401813', short: '2 Av / E 23 St',  transfers: 'M23-SBS • Baruch', demandW: 1.22, adaProb: 0.24, distM: 858, baseRunSec: 96 },
  { code: '401818', short: '2 Av / E 14 St',  transfers: 'L • M14A/D-SBS', demandW: 1.34, adaProb: 0.22, distM: 702, baseRunSec: 82 },
];

// Hourly NYC DOT & MTA 24-Hour Operational Profiles (Index 0 = 12 AM .. Index 23 = 11 PM)
// Each hour entry: [trafficVol (0..1), speedFactor (0.55..1.20), ridership (0.08..1.0), pedVol (0.12..1.0), commDelivery (0..1), weekdayHeadwayMin, satHeadwayMin, sunHeadwayMin]
// Headways anchored to official MTA Manhattan Bus Service table:
//   Weekday SBS: AM 3m, Midday 8m, PM 6m, Eve 12m; Overnight Local Owl: 30m
//   Saturday SBS: AM 10m, Midday 8m, PM 6m, Eve 10m; Overnight Local Owl: 30m
//   Sunday SBS: AM 12m, Midday 8m, PM 9m, Eve 10m; Overnight Local Owl: 30m
export const HOURLY_PROFILE = [
  //  traf  spd   ride  ped   deliv wkH  satH sunH
  [0.24, 1.18, 0.12, 0.18, 0.10, 30,  30,  30], // 00:00 (12 AM Owl)
  [0.18, 1.22, 0.08, 0.12, 0.08, 30,  30,  30], // 01:00 (1 AM Owl)
  [0.15, 1.24, 0.06, 0.09, 0.08, 30,  30,  30], // 02:00 (2 AM Owl)
  [0.14, 1.24, 0.06, 0.08, 0.12, 30,  30,  30], // 03:00 (3 AM Owl)
  [0.20, 1.20, 0.10, 0.11, 0.25, 25,  30,  30], // 04:00 (4 AM Early Pullout)
  [0.36, 1.12, 0.26, 0.24, 0.40, 12,  20,  24], // 05:00 (5 AM SBS Start)
  [0.62, 0.96, 0.56, 0.48, 0.55,  6,  15,  18], // 06:00 (6 AM Pre-Peak)
  [0.88, 0.76, 0.90, 0.84, 0.62,  3,  12,  15], // 07:00 (7 AM Rush)
  [0.98, 0.66, 1.00, 0.96, 0.72,  3,  10,  12], // 08:00 (8 AM Peak!)
  [0.86, 0.74, 0.84, 0.86, 0.85,  4,  10,  12], // 09:00 (9 AM Late Rush)
  [0.74, 0.82, 0.62, 0.76, 0.96,  7,   9,  10], // 10:00 (10 AM Delivery Surge)
  [0.76, 0.80, 0.64, 0.82, 1.00,  8,   8,   8], // 11:00 (11 AM Commercial Peak)
  [0.80, 0.78, 0.70, 0.92, 1.00,  8,   8,   8], // 12:00 (12 PM Midday Crunch)
  [0.78, 0.79, 0.68, 0.88, 0.95,  8,   8,   8], // 13:00 (1 PM Midday)
  [0.82, 0.76, 0.74, 0.84, 0.88,  7,   8,   8], // 14:00 (2 PM Bus Lane Active)
  [0.90, 0.70, 0.86, 0.90, 0.76,  6,   7,   9], // 15:00 (3 PM School/Early PM)
  [0.96, 0.64, 0.94, 0.96, 0.62,  5,   6,   9], // 16:00 (4 PM PM Peak)
  [1.00, 0.58, 1.00, 1.00, 0.52,  5,   6,   9], // 17:00 (5 PM Max Queensboro Crunch!)
  [0.92, 0.66, 0.90, 0.94, 0.42,  6,   7,   9], // 18:00 (6 PM PM Rush)
  [0.74, 0.80, 0.68, 0.82, 0.30,  9,   9,  10], // 19:00 (7 PM Evening Dinner)
  [0.60, 0.92, 0.52, 0.68, 0.22, 11,  10,  10], // 20:00 (8 PM Evening)
  [0.50, 1.00, 0.40, 0.54, 0.18, 12,  10,  11], // 21:00 (9 PM Late Evening)
  [0.42, 1.06, 0.30, 0.42, 0.15, 14,  12,  12], // 22:00 (10 PM Late)
  [0.32, 1.12, 0.20, 0.28, 0.12, 22,  20,  22], // 23:00 (11 PM Owl Transition)
];

// Real NYC DOT Corridor Congestion Hotspots (1st & 2nd Ave E 14th-E 57th St)
export const CORRIDOR_HOTSPOTS = [
  {
    id: 'queensboro', name: 'Queensboro Bridge Approach (E 52–57 St)',
    stMin: 52, stMax: 57, ave: 'both',
    activeHours: [7, 10, 15, 19.5], severity: 0.72,
    note: 'NYC DOT ATR: >1,800 veh/hr bridge spillback slowing East Side avenues'
  },
  {
    id: 'un_plaza', name: 'United Nations Plaza (1st Ave E 42–48 St)',
    stMin: 42, stMax: 48, ave: '1st',
    activeHours: [8, 18], severity: 0.78,
    note: 'Diplomatic security & M42 crosstown transfer congestion'
  },
  {
    id: 'midtown_tunnel', name: 'Queens-Midtown Tunnel Portal (E 34–38 St)',
    stMin: 34, stMax: 38, ave: 'both',
    activeHours: [7, 10, 15.5, 19.5], severity: 0.74,
    note: 'Tunnel exit/entry queues across 1st & 2nd Avenues'
  },
  {
    id: 'able_2nd', name: '2nd Ave ABLE Enforcement Zone (E 14–32 St)',
    stMin: 14, stMax: 32, ave: '2nd',
    activeHours: [10, 16], severity: 0.84,
    note: 'NYC DOT #2/#5 bus-lane violation hotspots at 2nd Ave / E 18th & E 20th St'
  }
];

// 7 Curated Real-World Manhattan M15 Shift Scenarios!
export const SIM_SCENARIOS = [
  {
    id: 'pm_rush',
    name: 'PM Rush & Queensboro Gridlock',
    badge: 'PEAK',
    hour: 17.35, // 5:21 PM
    dayType: 'weekday',
    weather: 'clear',
    runId: 'M15-214',
    busNum: '5942',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'queensboro_spillback',
    desc: '5:21 PM Weekday • 5–6 min headways, >1,800 veh/hr Midtown volume, Queensboro Bridge spillback at E 57th St & golden-hour commuter crush.'
  },
  {
    id: 'am_rush',
    name: 'AM Commuter Rush Hour',
    badge: '3 MIN HDWY',
    hour: 8.05, // 8:03 AM
    dayType: 'weekday',
    weather: 'clear',
    runId: 'M15-108',
    busNum: '5918',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'tight_headway',
    desc: '8:03 AM Weekday • Tight 3-min MTA peak headways, massive StuyTown/E 14th L-train boarding surges & high bus-bunching risk.'
  },
  {
    id: 'midday_delivery',
    name: 'Midday Delivery & ABLE Crunch',
    badge: 'BUS LANE',
    hour: 12.25, // 12:15 PM
    dayType: 'weekday',
    weather: 'clear',
    runId: 'M15-156',
    busNum: '5960',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'delivery_surge',
    desc: '12:15 PM Weekday • Peak commercial loading window along 1st & 2nd Aves with extra double-parked trucks & ABLE camera enforcement.'
  },
  {
    id: 'un_alert',
    name: 'UN General Assembly Alert',
    badge: 'SPECIAL EVENT',
    hour: 9.50, // 9:30 AM
    dayType: 'weekday',
    weather: 'clear',
    runId: 'M15-132',
    busNum: '5925',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'un_motorcade',
    desc: '9:30 AM Weekday • Heavy diplomatic traffic & NYPD security choke point along 1st Ave between E 42nd and E 48th St.'
  },
  {
    id: 'rain_commute',
    name: 'Rainy Evening Commute',
    badge: 'WET ROAD',
    hour: 18.45, // 6:27 PM
    dayType: 'weekday',
    weather: 'rain',
    runId: 'M15-248',
    busNum: '5977',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'wet_traction',
    desc: '6:27 PM Weekday • Heavy NYC rain, slick asphalt (30% longer stopping distance), glowing wet reflections & slower cautious traffic.'
  },
  {
    id: 'weekend_midday',
    name: 'Saturday East Side Stroll',
    badge: 'WEEKEND',
    hour: 11.50, // 11:30 AM
    dayType: 'saturday',
    weather: 'clear',
    runId: 'M15-612',
    busNum: '5904',
    depot: 'Mother Clara Hale Depot',
    extraEvent: 'weekend_peds',
    desc: '11:30 AM Saturday • 8-min weekend headways, lighter avenue traffic, bustling crosswalks & storefront brunch/shopping crowds.'
  },
  {
    id: 'night_owl',
    name: 'Late Night M15 Local Owl',
    badge: 'OWL 30M',
    hour: 1.25, // 1:15 AM
    dayType: 'weekday',
    weather: 'fog',
    runId: 'M15-904',
    busNum: '5418',
    depot: 'Tuskegee Airmen Depot',
    extraEvent: 'owl_service',
    desc: '1:15 AM Owl Service • 30-min overnight headways, East River marine mist, neon storefronts, fast green-wave runs & sparse night riders.'
  }
];

export function formatClock12(hours, withSeconds = false) {
  const totalSec = ((Math.round(hours * 3600) % 86400) + 86400) % 86400;
  const hh24 = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  const hh12 = (hh24 % 12) || 12;
  const ampm = hh24 < 12 ? 'AM' : 'PM';
  if (withSeconds) return `${hh12}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')} ${ampm}`;
  return `${hh12}:${String(mm).padStart(2, '0')} ${ampm}`;
}

export function formatVariance(sec) {
  const s = Math.round(sec);
  if (Math.abs(s) <= 10) return 'ON TIME';
  const sign = s > 0 ? '+' : '-'; // + = LATE (behind schedule), - = EARLY (ahead of schedule)
  const a = Math.abs(s);
  const m = Math.floor(a / 60), r = a % 60;
  return `${sign}${m}:${String(r).padStart(2, '0')} ${s > 0 ? 'LATE' : 'EARLY'}`;
}

// Smoothly interpolate real 24-hour operational metrics for any fractional hour + dayType + weather
export function sampleCorridorConditions(hours, dayType = 'weekday', weatherId = 'clear', extraEvent = null) {
  const h = ((hours % 24) + 24) % 24;
  const h0 = Math.floor(h) % 24;
  const h1 = (h0 + 1) % 24;
  const frac = h - Math.floor(h);
  const p0 = HOURLY_PROFILE[h0], p1 = HOURLY_PROFILE[h1];
  const mix = (i) => p0[i] + (p1[i] - p0[i]) * frac;

  const day = SERVICE_DAYS[dayType] || SERVICE_DAYS.weekday;
  const wx = WEATHER_MODES[weatherId] || WEATHER_MODES.clear;

  const isSBS = (dayType === 'weekday') ? (h >= 5.25 && h < 23.25) : (h >= 7.0 && h < 23.15);
  const hwIdx = dayType === 'saturday' ? 6 : (dayType === 'sunday' ? 7 : 5);
  const headwayMin = Math.round((p0[hwIdx] + (p1[hwIdx] - p0[hwIdx]) * frac) * 2) / 2;

  let trafficVolume = Math.min(1.0, Math.max(0.14, mix(0) * day.multTraffic));
  let speedFactor = Math.min(1.24, Math.max(0.48, mix(1) * (2 - day.multTraffic * 0.2 - 0.8) * wx.trafficSpeedMult));
  // Keep weekend speeds naturally slightly freer than weekday peak
  if (dayType !== 'weekday') speedFactor = Math.min(1.22, mix(1) * 1.10 * wx.trafficSpeedMult);
  let ridership = Math.min(1.0, Math.max(0.08, mix(2) * day.multRidership));
  let pedDensity = Math.min(1.0, Math.max(0.12, mix(3) * day.multPed * wx.pedMult));
  let commercialLoad = Math.min(1.0, Math.max(0.08, mix(4) * (dayType === 'weekday' ? 1.0 : 0.48)));

  if (extraEvent === 'queensboro_spillback') { trafficVolume = Math.min(1, trafficVolume + 0.08); speedFactor *= 0.90; }
  if (extraEvent === 'delivery_surge') { commercialLoad = 1.0; }
  if (extraEvent === 'un_motorcade') { trafficVolume = Math.min(1, trafficVolume + 0.10); }
  if (extraEvent === 'weekend_peds') { pedDensity = Math.min(1, pedDensity + 0.14); }

  // Authentic NYC DOT Bus Lane Hours: Curbside active Weekdays 7-10 AM & 2-7 PM (24/7 offset on select segments)
  const busLanePeakEnforced = (dayType === 'weekday') && ((h >= 7.0 && h < 10.0) || (h >= 14.0 && h < 19.0));

  // Real-world MTA benchmark commercial speed for current hour (mph)
  const targetCommMph = Math.round((isSBS ? 9.6 : 7.4) * speedFactor * 10) / 10;
  // Real-world ATR vehicle/hr estimate for 1st/2nd Ave (200 overnight .. 1,950 PM peak)
  const estVehPerHr = Math.round(180 + trafficVolume * 1770);

  let servicePeriod = 'LATE NIGHT OWL';
  if (dayType !== 'weekday' && h >= 7 && h < 22) servicePeriod = `${day.short} SERVICE`;
  else if (h >= 7.0 && h < 9.75) servicePeriod = 'AM PEAK';
  else if (h >= 9.75 && h < 15.5) servicePeriod = 'MIDDAY';
  else if (h >= 15.5 && h < 19.25) servicePeriod = 'PM PEAK';
  else if (h >= 19.25 && h < 23.25) servicePeriod = 'EVENING';

  return {
    hour: h,
    dayType,
    dayLabel: day.label,
    weatherId: wx.id,
    weather: wx,
    isSBS,
    serviceCode: isSBS ? 'M15-SBS' : 'M15 OWL',
    servicePeriod,
    headwayMin,
    trafficVolume,
    speedFactor,
    ridership,
    pedDensity,
    commercialLoad,
    busLanePeakEnforced,
    targetCommMph,
    estVehPerHr,
    isRush: (dayType === 'weekday') && ((h >= 7.0 && h < 9.75) || (h >= 16.0 && h < 19.25)),
    rushFactor: ridership,
  };
}
