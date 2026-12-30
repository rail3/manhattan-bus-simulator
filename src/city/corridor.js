import { PI } from "../math.js";

// =========================================================================
// 5. AUTHENTIC MANHATTAN EAST SIDE (M15 SBS) + RICH ARCHITECTURE & SCENERY
// =========================================================================
export const AVENUES = [
  { name: 'Park Ave',      x: -168, dir: -1, halfW: 8, busLaneOff:  6 },
  { name: 'Lexington Ave', x:  -84, dir:  1, halfW: 8, busLaneOff: -6 },
  { name: '3rd Ave',       x:    0, dir: -1, halfW: 8, busLaneOff:  6 },
  { name: '2nd Ave',       x:   84, dir:  1, halfW: 8, busLaneOff: -6 }, // M15 SBS Downtown
  { name: '1st Ave',       x:  168, dir: -1, halfW: 8, busLaneOff:  6 }, // M15 SBS Uptown
];
// ALL 44 MANHATTAN EAST SIDE STREETS: E 57th St down to E 14th St (true 1:1 78m block pitch = 3,354m / 2.08-mile corridor!)
// Authentic NYC traffic rule: Major crosstowns (14, 23, 34, 42, 57) are TWO-WAY; EVEN streets = Eastbound (+1), ODD streets = Westbound (-1)!
export const BLOCK_STEP = 78;
export const Z_TOP = -1677; // E 57th St
export const Z_BOT =  1677; // E 14th St
export const WORLD_Z_HALF = 1756;
export const streetZ = (num) => Z_TOP + (57 - num) * BLOCK_STEP;
export const ordinalSt = (n) => {
  const s = n % 100;
  if (s >= 11 && s <= 13) return `E ${n}th St`;
  return `E ${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'} St`;
};
export const MAJOR_STREETS = new Set([14, 23, 34, 42, 57]);
export const STREETS = [];
for (let num = 57; num >= 14; num--) {
  const major = MAJOR_STREETS.has(num);
  STREETS.push({
    num,
    name: ordinalSt(num),
    shortName: `E ${num} ST`,
    z: streetZ(num),
    major,
    twoWay: major,
    dir: major ? 0 : (num % 2 === 0 ? 1 : -1),
    halfW: major ? 8 : 4.8,
    busLanePos: major ? 6 : 0,
    busLaneNeg: major ? -6 : 0,
  });
}

// 12 REAL MTA M15 SELECT BUS SERVICE STOPS (6 Uptown on 1st Ave, 6 Downtown on 2nd Ave)
export const ROUTE_STOPS = [
  { name: '1st Ave & E 14th St (StuyTown)',    x: 174, z: streetZ(14) - 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 28 },
  { name: '1st Ave & E 23rd St (Bellevue)',    x: 174, z: streetZ(23) - 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 76 },
  { name: '1st Ave & E 34th St (NYU Langone)', x: 174, z: streetZ(34) - 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 88 },
  { name: '1st Ave & E 42nd St (UN Plaza)',    x: 174, z: streetZ(42) - 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 70 },
  { name: '1st Ave & E 49th St (Beekman Pl)',  x: 174, z: streetZ(49) - 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 64 },
  { name: '1st Ave & E 57th St (Sutton Pl)',   x: 174, z: streetZ(57) + 32, yaw: 0,  dirLabel: 'UPTOWN • 1 AV / EAST HARLEM',   schedSec: 72 },
  { name: '2nd Ave & E 57th St (Queensboro)',  x:  78, z: streetZ(57) + 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 48 },
  { name: '2nd Ave & E 49th St (Turtle Bay)',  x:  78, z: streetZ(49) + 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 72 },
  { name: '2nd Ave & E 42nd St (Midtown E)',   x:  78, z: streetZ(42) + 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 64 },
  { name: '2nd Ave & E 34th St (Murray Hill)', x:  78, z: streetZ(34) + 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 70 },
  { name: '2nd Ave & E 23rd St (Gramercy)',    x:  78, z: streetZ(23) + 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 88 },
  { name: '2nd Ave & E 14th St (East Village)',x:  78, z: streetZ(14) - 32, yaw: PI, dirLabel: 'DOWNTOWN • 2 AV / SOUTH FERRY', schedSec: 76 },
];

export const ROUTE_POLY = [
  [174, Z_BOT + 6], [174, Z_TOP - 6], [78, Z_TOP - 6], [78, Z_BOT + 6], [174, Z_BOT + 6]
];

export const buildingColliders = [];
export const intersections = [];
export const streetLamps = [];
export const plutoLandmarks = []; // Real PLUTO buildings & DOB sheds for live passing telemetry!
export const mapSheds = [];       // Active NYC DOB scaffolding sheds shown on the GPS minimap
export const parkedHazards = [
  { x: 174, z: streetZ(19) - 34, yaw: 0,        w: 2.35, l: 6.2 },
  { x: 174, z: streetZ(38) - 34, yaw: 0,        w: 2.35, l: 6.2 },
  { x: 174, z: streetZ(53) - 34, yaw: 0,        w: 2.35, l: 6.2 },
  { x:  78, z: streetZ(52) + 34, yaw: PI,       w: 2.35, l: 6.2 },
  { x:  78, z: streetZ(29) + 34, yaw: PI,       w: 2.35, l: 6.2 },
  { x: 126, z: Z_TOP - 6,        yaw: PI * 0.5, w: 2.35, l: 6.2 },
];
