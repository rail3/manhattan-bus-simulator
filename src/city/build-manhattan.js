import { PI, clamp, lerp, rand, randRange, writeInstance } from "../math.js";
import { NYC_OPEN_DATA } from "../data/nyc-open-data.js";
import { TEX, storeTexCode, aveSignTexCode, stSignTexCode } from "../textures.js";
import {
  AVENUES, Z_TOP, Z_BOT, STREETS, ROUTE_STOPS,
  buildingColliders, intersections, streetLamps, plutoLandmarks, mapSheds, parkedHazards
} from "./corridor.js";

export function buildManhattan(renderer) {
  const MAX_GND = 30000, MAX_BOX = 70000, MAX_CYL = 36000;
  const MAX_SPH = 26000, MAX_CONE = 8000, MAX_RBOX = 42000;
  const gBox = new Float32Array(MAX_GND * 24);
  const sBox = new Float32Array(MAX_BOX * 24);
  const sCyl = new Float32Array(MAX_CYL * 24);
  const sSph = new Float32Array(MAX_SPH * 24);
  const sCone = new Float32Array(MAX_CONE * 24);
  const sRBox = new Float32Array(MAX_RBOX * 24);
  let ng = 0, nb = 0, nc = 0, ns = 0, nk = 0, nr = 0;

  const addG = (px, py, pz, yaw, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.65) => {
    if (ng >= MAX_GND) return;
    writeInstance(gBox, ng++, px, py, pz, yaw, 0, 0, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };
  const addB = (px, py, pz, yaw, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.6) => {
    if (nb >= MAX_BOX) return;
    writeInstance(sBox, nb++, px, py, pz, yaw, 0, 0, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };
  const addC = (px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.7) => {
    if (nc >= MAX_CYL) return;
    writeInstance(sCyl, nc++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };
  const addS = (px, py, pz, yaw, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.75) => {
    if (ns >= MAX_SPH) return;
    writeInstance(sSph, ns++, px, py, pz, yaw, 0, 0, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };
  const addK = (px, py, pz, yaw, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.65) => {
    if (nk >= MAX_CONE) return;
    writeInstance(sCone, nk++, px, py, pz, yaw, 0, 0, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };
  const addR = (px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.45) => {
    if (nr >= MAX_RBOX) return;
    writeInstance(sRBox, nr++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  };

  // NYC Street Tree Census (uvpi-gqnh) realistic species: lush organic multi-sphere crowns!
  function addTree(tx, tz, scale = 1.0, baseY = 0.16) {
    const h = (3.4 + rand() * 1.4) * scale;
    addG(tx, baseY + 0.05, tz, 0, 1.5 * scale, 0.10, 1.5 * scale, 0.22, 0.20, 0.18, 0, TEX.SOLID, 1, 1, 0.92);
    addC(tx, baseY + h * 0.42, tz, 0, 0, 0, 0.26 * scale, h * 0.85, 0.26 * scale, 0.30, 0.21, 0.14, 0, TEX.SOLID, 1, 1, 0.9);
    const spRoll = rand();
    // Weighted by real Manhattan Tree Census: 35% Honeylocust, 20% Callery Pear, 18% Golden Ginkgo, 27% Oak/Planetree
    const baseCol = spRoll < 0.18 ? [0.96, 0.78, 0.18]   // Vibrant Golden Ginkgo!
                  : spRoll < 0.53 ? [0.40, 0.72, 0.32]   // Honeylocust
                  : spRoll < 0.75 ? [0.30, 0.58, 0.26]   // London Planetree / Pin Oak
                  : [0.54, 0.74, 0.34];                  // Callery Pear
    const cr = (2.45 + rand() * 0.65) * scale;
    // 4 overlapping smooth ellipsoidal foliage spheres (lush rounded crowns catching golden sunlight!)
    addS(tx, baseY + h * 1.02, tz, 0, cr * 1.05, cr * 0.92, cr * 1.05, baseCol[0], baseCol[1], baseCol[2], 0, TEX.GRASS, 2, 2, 0.88);
    addS(tx + cr * 0.32, baseY + h * 0.88, tz + cr * 0.24, 0, cr * 0.76, cr * 0.70, cr * 0.76, baseCol[0] * 0.88, baseCol[1] * 0.92, baseCol[2] * 0.86, 0, TEX.GRASS, 2, 2, 0.88);
    addS(tx - cr * 0.30, baseY + h * 0.94, tz - cr * 0.22, 0, cr * 0.74, cr * 0.68, cr * 0.74, baseCol[0] * 1.06, baseCol[1] * 1.05, baseCol[2] * 0.94, 0, TEX.GRASS, 2, 2, 0.88);
    addS(tx - cr * 0.10, baseY + h * 1.24, tz + cr * 0.14, 0, cr * 0.68, cr * 0.58, cr * 0.68, baseCol[0] * 1.12, baseCol[1] * 1.10, baseCol[2] * 0.96, 0, TEX.GRASS, 2, 2, 0.86);
  }

  // Authentic NYC DOB Sidewalk Scaffolding Shed (Steel Columns + Hunter-Green Parapet + Under-Shed Work Lights!)
  function addSidewalkShed(x, z, lenZ, label) {
    const shedW = 3.8, deckY = 3.55, parapetH = 1.25;
    // Overhead steel/timber protective roof deck (corrugated dark steel top — no posters on roof!)
    addB(x, deckY, z, 0, shedW, 0.24, lenZ, 0.34, 0.37, 0.40, 0, TEX.CONCRETE, 1, 3, 0.72);
    // Iconic NYC Hunter-Green Plywood Parapet Walls (4 thin sides with DOB Permit & POST NO BILLS)
    const py = deckY + 0.12 + parapetH * 0.5, repZ = Math.max(1, Math.round(lenZ / 9));
    addB(x - shedW * 0.5, py, z, 0, 0.12, parapetH, lenZ + 0.12, 1, 1, 1, 0, TEX.SCAFFOLD_GREEN, repZ, 1, 0.65);
    addB(x + shedW * 0.5, py, z, 0, 0.12, parapetH, lenZ + 0.12, 1, 1, 1, 0, TEX.SCAFFOLD_GREEN, repZ, 1, 0.65);
    addB(x, py, z - lenZ * 0.5, 0, shedW + 0.12, parapetH, 0.12, 1, 1, 1, 0, TEX.SCAFFOLD_GREEN, 1, 1, 0.65);
    addB(x, py, z + lenZ * 0.5, 0, shedW + 0.12, parapetH, 0.12, 1, 1, 1, 0, TEX.SCAFFOLD_GREEN, 1, 1, 0.65);
    // Steel vertical pipe columns along both sidewalk edges (pedestrians walk cleanly underneath!)
    const bays = Math.max(2, Math.round(lenZ / 4.8));
    const step = lenZ / bays;
    for (let i = 0; i <= bays; i++) {
      const pz = z - lenZ * 0.5 + i * step;
      for (const ox of [-shedW * 0.45, shedW * 0.45]) {
        addC(x + ox, 0.16 + (deckY - 0.16) * 0.5, pz, 0, 0, 0, 0.14, deckY - 0.16, 0.14, 0.54, 0.58, 0.62, 0, TEX.SOLID, 1, 1, 0.35);
        // Yellow/black safety wrap at bottom of curb-side scaffolding posts!
        addC(x + ox, 0.85, pz, 0, 0, 0, 0.17, 1.1, 0.17, 0.96, 0.78, 0.08, 0.06, TEX.SOLID, 1, 1, 0.45);
      }
      // Horizontal steel cross-beam under roof deck
      addB(x, deckY - 0.22, pz, 0, shedW, 0.12, 0.12, 0.46, 0.50, 0.54, 0, TEX.SOLID, 1, 1, 0.4);
    }
    // Warm glowing fluorescent work lights mounted under the sidewalk shed!
    for (let lz = z - lenZ * 0.36; lz <= z + lenZ * 0.36; lz += 5.8) {
      addB(x, deckY - 0.16, lz, 0, 0.28, 0.08, 1.35, 1.0, 0.94, 0.78, 1.85, TEX.SOLID, 1, 1, 0.15);
    }
    streetLamps.push({ x, y: deckY - 0.3, z });
    if (label) plutoLandmarks.push({ x, z, text: `NYC DOB Shed • ${label} (Active Scaffolding)` });
  }

  // Real NYC LinkNYC Wi-Fi Kiosk (Sleek Beveled Brushed-Aluminum Monolith + Dual Glowing Cyan Displays!)
  function addLinkNYCKiosk(x, z, yaw) {
    addR(x, 1.55, z, yaw, 0, 0, 0.36, 2.85, 0.92, 0.74, 0.78, 0.84, 0, TEX.SOLID, 1, 1, 0.20);
    addR(x, 1.65, z, yaw, 0, 0, 0.39, 1.65, 0.72, 0.12, 0.76, 0.98, 1.25, TEX.SOLID, 1, 1, 0.10);
    addR(x, 0.22, z, yaw, 0, 0, 0.48, 0.16, 1.04, 0.16, 0.18, 0.22, 0, TEX.SOLID, 1, 1, 0.45);
  }

  function addSubwayEntrance(x, z, yaw) {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    addB(x, 0.24, z, yaw, 2.2, 0.16, 4.4, 0.12, 0.14, 0.16, 0, TEX.SOLID, 1, 1, 0.7);
    addR(x - rx * 1.05, 0.75, z - rz * 1.05, yaw, 0, 0, 0.12, 1.05, 4.4, 0.08, 0.34, 0.22, 0, TEX.SOLID, 1, 1, 0.38);
    addR(x + rx * 1.05, 0.75, z + rz * 1.05, yaw, 0, 0, 0.12, 1.05, 4.4, 0.08, 0.34, 0.22, 0, TEX.SOLID, 1, 1, 0.38);
    addR(x - fx * 2.15, 0.75, z - fz * 2.15, yaw, 0, 0, 2.2, 1.05, 0.12, 0.08, 0.34, 0.22, 0, TEX.SOLID, 1, 1, 0.38);
    for (const s of [-1, 1]) {
      const lx = x + rx * s * 1.05 + fx * 2.15, lz = z + rz * s * 1.05 + fz * 2.15;
      addC(lx, 1.55, lz, 0, 0, 0, 0.12, 2.8, 0.12, 0.08, 0.32, 0.20, 0, TEX.SOLID, 1, 1, 0.35);
      // Iconic Spherical Glowing Green NYC Subway Entrance Globes!
      addS(lx, 3.08, lz, 0, 0.42, 0.42, 0.42, 0.20, 0.96, 0.48, 1.75, TEX.SOLID, 1, 1, 0.12);
    }
    addR(x + fx * 2.15, 2.65, z + fz * 2.15, yaw, 0, 0, 2.25, 0.34, 0.16, 0.06, 0.26, 0.18, 0, TEX.SOLID, 1, 1, 0.35);
  }

  // 4 Authentic NYC Street Carts (0=Halal/Gyro, 1=Sabrett Hot Dog, 2=Coffee/Donut, 3=Flower & Fruit Stand!)
  function addStreetCart(x, z, yaw, variant) {
    if (variant === 3) {
      // Vibrant NYC Corner Flower & Fruit Stand with organic colorful mounds under sloped green canopy!
      addR(x, 0.65, z, yaw, 0, 0, 1.4, 0.85, 3.2, 0.36, 0.26, 0.18, 0, TEX.SOLID, 1, 1, 0.72);
      const crateCols = [[0.92,0.22,0.26],[0.98,0.76,0.12],[0.88,0.34,0.68],[0.96,0.52,0.12],[0.24,0.68,0.26]];
      for (let k = 0; k < 5; k++) {
        const cc = crateCols[k];
        addS(x, 1.24, z - 1.2 + k * 0.6, yaw, 0.95, 0.54, 0.58, cc[0], cc[1], cc[2], 0.08, TEX.SOLID, 1, 1, 0.65);
      }
      addR(x, 2.52, z, yaw, 0, 0.24, 1.95, 0.18, 3.5, 0.06, 0.42, 0.24, 0, TEX.SOLID, 1, 1, 0.55);
      for (const oz of [-1.5, 1.5]) addC(x, 1.4, z + oz, 0, 0, 0, 0.08, 2.3, 0.08, 0.55, 0.58, 0.62, 0, TEX.SOLID, 1, 1, 0.4);
      return;
    }
    // Beveled stainless steel NYC food cart body + glowing counter window + peaked conical market umbrella!
    addR(x, 0.96, z, yaw, 0, 0, 1.28, 1.38, 2.25, 0.80, 0.84, 0.88, 0, TEX.SOLID, 1, 1, 0.18);
    addR(x, 1.32, z, yaw, 0, 0, 1.32, 0.46, 1.65, 1.0, 0.88, 0.64, 0.85, TEX.SOLID, 1, 1, 0.14); // Warm glowing display
    const bandCol = variant === 0 ? [0.88, 0.16, 0.12] : variant === 1 ? [0.08, 0.36, 0.82] : [0.22, 0.16, 0.12];
    const umbCol  = variant === 0 ? [0.96, 0.74, 0.08] : variant === 1 ? [0.12, 0.46, 0.92] : [0.92, 0.94, 0.96];
    addR(x, 1.72, z, yaw, 0, 0, 1.34, 0.24, 2.30, bandCol[0], bandCol[1], bandCol[2], 0.22, TEX.SOLID, 1, 1, 0.30);
    addC(x, 2.18, z, 0, 0, 0, 0.08, 1.85, 0.08, 0.74, 0.76, 0.80, 0, TEX.SOLID, 1, 1, 0.28);
    // Peaked conical NYC Sabrett/Halal market umbrella + spherical finial!
    addK(x, 3.16, z, 0, 2.72, 0.72, 2.72, umbCol[0], umbCol[1], umbCol[2], 0.10, TEX.SOLID, 1, 1, 0.48);
    addS(x, 3.55, z, 0, 0.16, 0.16, 0.16, 0.86, 0.88, 0.92, 0, TEX.SOLID, 1, 1, 0.25);
  }

  function addCitiBikeDock(x, z, yaw) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    addR(x, 0.22, z, yaw, 0, 0, 1.1, 0.12, 6.2, 0.18, 0.20, 0.24, 0, TEX.SOLID, 1, 1, 0.58);
    addR(x + fx * 2.8, 1.15, z + fz * 2.8, yaw, 0, 0, 0.45, 1.8, 0.55, 0.04, 0.34, 0.76, 0.22, TEX.SOLID, 1, 1, 0.28);
    for (let b = -2.0; b <= 1.8; b += 0.95) {
      addR(x + fx * b, 0.78, z + fz * b, yaw, 0, 0, 1.1, 0.55, 0.16, 0.06, 0.48, 0.88, 0, TEX.SOLID, 1, 1, 0.30);
    }
  }

  // 1. Base Manhattan Asphalt + Shimmering East River + Distant Queens/Brooklyn Skyline (full 3.4km corridor!)
  addG(0, -0.25, 0, 0, 700, 0.5, 3820, 1.0, 1.0, 1.0, 0, TEX.ASPHALT, 155, 860, 0.46);
  addG(345, -0.06, 0, 0, 210, 0.2, 3820, 0.85, 0.95, 1.0, 0, TEX.WATER, 22, 320, 0.08);
  addB(241, 0.55, 0, 0, 2.4, 1.2, 3740, 0.54, 0.55, 0.58, 0, TEX.SIDEWALK, 1, 280, 0.78);
  for (let qz = -1760; qz <= 1760; qz += 64) {
    const qh = randRange(24, 76), qx = randRange(415, 455);
    addB(qx, qh * 0.5, qz, 0, randRange(18, 28), qh, randRange(18, 28), 0.75, 0.82, 0.92, 0, rand() > 0.5 ? TEX.GLASS_BLUE : TEX.ART_DECO, 2, 4, 0.35);
  }

  // Helper: Physically Accurate Double-Sided ONE WAY Sign (BOTH faces point in exact compass direction (dirX, dirZ)!)
  function addOneWaySign(x, y, z, dirX, dirZ) {
    const w = 1.24, h = 0.44, t = 0.03;
    if (Math.abs(dirZ) > 0.5) {
      const north = dirZ < 0;
      addB(x + 0.022, y, z,  PI * 0.5, w, h, t, 1, 1, 1, 0, north ? TEX.SIGN_ONEWAY_R : TEX.SIGN_ONEWAY_L, 1, 1, 0.25);
      addB(x - 0.022, y, z, -PI * 0.5, w, h, t, 1, 1, 1, 0, north ? TEX.SIGN_ONEWAY_L : TEX.SIGN_ONEWAY_R, 1, 1, 0.25);
    } else {
      const east = dirX > 0;
      addB(x, y, z + 0.022, 0,  w, h, t, 1, 1, 1, 0, east ? TEX.SIGN_ONEWAY_R : TEX.SIGN_ONEWAY_L, 1, 1, 0.25);
      addB(x, y, z - 0.022, PI, w, h, t, 1, 1, 1, 0, east ? TEX.SIGN_ONEWAY_L : TEX.SIGN_ONEWAY_R, 1, 1, 0.25);
    }
  }

  // Helper: Single-Faced NYC DOT Metal Sign (front face shows texture at yaw; back face is brushed galvanized aluminum)
  function addSingleFaceSign(x, y, z, yaw, w, h, tex) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    addB(x + nx * 0.018, y, z + nz * 0.018, yaw, w, h, 0.024, 1, 1, 1, 0, tex, 1, 1, 0.28);
    addB(x - nx * 0.014, y, z - nz * 0.014, yaw, w, h, 0.024, 0.54, 0.58, 0.62, 0, TEX.SOLID, 1, 1, 0.42);
  }

  // 2. Crimson Red NYC BUS ONLY Lanes + Crisp Urban White Dashed Lane Dividers + Curbside Signs & Mid-Block Streetlamps!
  for (const ave of AVENUES) {
    const bx = ave.x + ave.busLaneOff;
    const zBreaks = [Z_TOP - 78, ...STREETS.map(s => s.z), Z_BOT + 78];
    for (let i = 0; i < zBreaks.length - 1; i++) {
      const z0 = zBreaks[i] + (i === 0 ? 0 : STREETS[i - 1].halfW + 3.0);
      const z1 = zBreaks[i + 1] - (i === zBreaks.length - 2 ? 0 : STREETS[i].halfW + 3.0);
      const segL = z1 - z0;
      if (segL < 8) continue;
      const midZ = (z0 + z1) * 0.5;
      const yaw = ave.dir === -1 ? 0 : PI;
      addG(bx, 0.012, midZ, yaw, 3.85, 0.02, segL, 1, 1, 1, 0, TEX.BUSLANE, 1, Math.max(1, Math.round(segL / 11)), 0.52);

      // Red-and-white NYC DOT "BUSES ONLY / M15 SBS LANE" pole sign every 2nd block along 1st & 2nd Ave!
      if (ave.x >= 84 && segL > 20 && i % 2 === 0) {
        const sx = ave.x + (ave.dir === -1 ? (ave.halfW + 0.85) : -(ave.halfW + 0.85));
        addC(sx, 1.65, midZ, 0, 0, 0, 0.09, 3.1, 0.09, 0.62, 0.66, 0.70, 0, TEX.SOLID, 1, 1, 0.35);
        addSingleFaceSign(sx, 2.85, midZ, yaw, 0.72, 0.94, TEX.SIGN_BUSLANE);
      }
      // NYC Vision Zero "SPEED LIMIT 25" sign every 3rd block on opposite curb along 1st, 2nd & 3rd Ave!
      if (ave.x >= 0 && segL > 20 && i % 3 === 1) {
        const spx = ave.x + (ave.dir === -1 ? -(ave.halfW + 0.85) : (ave.halfW + 0.85));
        addC(spx, 1.60, midZ, 0, 0, 0, 0.09, 3.0, 0.09, 0.62, 0.66, 0.70, 0, TEX.SOLID, 1, 1, 0.35);
        addSingleFaceSign(spx, 2.76, midZ, yaw, 0.68, 0.86, TEX.SIGN_SPEED25);
      }
      // Authentic mid-block NYC cobra-head streetlamps on 1st & 2nd Ave (~39m spacing for true urban speed rhythm!)
      if (ave.x >= 84 && segL > 40) {
        for (const side of [-1, 1]) {
          const lx = ave.x + side * (ave.halfW + 1.05);
          const lz = midZ + side * 6.5;
          addC(lx, 3.75, lz, 0, 0, 0, 0.20, 7.5, 0.20, 0.18, 0.21, 0.25, 0, TEX.SOLID, 1, 1, 0.35);
          addR(lx - side * 1.15, 7.42, lz, 0, 0, 0, 2.35, 0.14, 0.14, 0.20, 0.23, 0.27, 0, TEX.SOLID, 1, 1, 0.35);
          addS(lx - side * 2.15, 7.36, lz, 0, 0.80, 0.20, 0.40, 1.0, 0.92, 0.74, 0.65, TEX.SOLID, 1, 1, 0.22);
        }
      }

      // True NYC urban lane dashes (2.6m dash every 6.8m = ~22ft MUTCD urban pitch!)
      for (const lo of [-4, 0, 4]) {
        if (Math.abs(lo - (ave.busLaneOff - (ave.dir === -1 ? 2 : -2))) < 0.5) continue;
        for (let zd = z0 + 3; zd < z1 - 2; zd += 6.8) {
          addG(ave.x + lo, 0.016, zd, 0, 0.15, 0.01, 2.6, 0.92, 0.94, 0.96, 0, TEX.SOLID, 1, 1, 0.55);
        }
      }
    }
  }

  for (const st of STREETS) {
    const xBreaks = [-205, ...AVENUES.map(a => a.x), 205];
    for (let i = 0; i < xBreaks.length - 1; i++) {
      const x0 = xBreaks[i] + (i === 0 ? 0 : AVENUES[i - 1].halfW + 3.2);
      const x1 = xBreaks[i + 1] - (i === xBreaks.length - 2 ? 0 : AVENUES[i].halfW + 3.2);
      const segW = x1 - x0;
      if (segW < 8) continue;
      const midX = (x0 + x1) * 0.5;
      if (st.twoWay) {
        addG(midX, 0.018, st.z - 0.16, 0, segW, 0.01, 0.14, 0.98, 0.72, 0.08, 0, TEX.SOLID, 1, 1, 0.55);
        addG(midX, 0.018, st.z + 0.16, 0, segW, 0.01, 0.14, 0.98, 0.72, 0.08, 0, TEX.SOLID, 1, 1, 0.55);
        addG(midX, 0.012, st.z + st.busLanePos, -PI * 0.5, 3.85, 0.02, segW, 1, 1, 1, 0, TEX.BUSLANE, 1, Math.max(1, Math.round(segW / 11)), 0.52);
        addG(midX, 0.012, st.z + st.busLaneNeg, PI * 0.5, 3.85, 0.02, segW, 1, 1, 1, 0, TEX.BUSLANE, 1, Math.max(1, Math.round(segW / 11)), 0.52);
      } else {
        // Single dashed center lane line on authentic 2-lane one-way Manhattan side streets!
        for (let xd = x0 + 4; xd < x1 - 3; xd += 7.5) {
          addG(xd, 0.016, st.z, 0, 2.6, 0.01, 0.15, 0.9, 0.92, 0.95, 0, TEX.SOLID, 1, 1, 0.55);
        }
      }
    }
  }

  // 3. ALL 220 Intersections (5 Avenues x ALL 44 Streets E 14th..E 57th!): Crosswalks, ADA Pads, Authentic NYC DOT Traffic Signals, Street Signs & ONE WAY Signs!
  // Helper: Authentic NYC DOT Vertical 3-Lens Traffic Signal Head (Federal Yellow back housing + Matte-Black high-vis backplate + 3 sun visors!)
  function addTrafficSignalHead(inter, x, y, z, nx, nz, axis) {
    const alongZ = Math.abs(nz) > 0.5;
    if (alongZ) {
      // Solid Federal Yellow rear housing + sleek beveled Matte-Black front backplate
      addR(x, y, z - nz * 0.09, 0, 0, 0, 0.46, 1.32, 0.34, 0.94, 0.70, 0.04, 0, TEX.SOLID, 1, 1, 0.32);
      addR(x, y, z + nz * 0.07, 0, 0, 0, 0.64, 1.48, 0.07, 0.04, 0.045, 0.055, 0, TEX.SOLID, 1, 1, 0.85);
      // 3 dark sun-visor hoods shading each 12-inch circular LED lens
      for (const dy of [0.39, 0.0, -0.39]) {
        addR(x, y + dy + 0.165, z + nz * 0.18, 0, 0, 0, 0.34, 0.055, 0.22, 0.05, 0.055, 0.065, 0, TEX.SOLID, 1, 1, 0.75);
      }
    } else {
      addR(x - nx * 0.09, y, z, 0, 0, 0, 0.34, 1.32, 0.46, 0.94, 0.70, 0.04, 0, TEX.SOLID, 1, 1, 0.32);
      addR(x + nx * 0.07, y, z, 0, 0, 0, 0.07, 1.48, 0.64, 0.04, 0.045, 0.055, 0, TEX.SOLID, 1, 1, 0.85);
      for (const dy of [0.39, 0.0, -0.39]) {
        addR(x + nx * 0.18, y + dy + 0.165, z, 0, 0, 0, 0.22, 0.055, 0.34, 0.05, 0.055, 0.065, 0, TEX.SOLID, 1, 1, 0.75);
      }
    }
    inter.heads.push({ x, y, z, nx, nz, axis });
  }

  for (let ai = 0; ai < AVENUES.length; ai++) {
    const ave = AVENUES[ai];
    const aveSignTex = aveSignTexCode(ai);
    const isCorridorAve = (ai >= 2);
    const farSz = ave.dir;         // -1 (North far-side) for Northbound; +1 (South far-side) for Southbound
    const nsFaceZ = -ave.dir;      // Faces oncoming avenue traffic!
    const rightSx = ave.dir === -1 ? 1 : -1; // Right-hand curb (Bus Only lane side!)

    for (let si = 0; si < STREETS.length; si++) {
      const st = STREETS[si];
      const stSignTex = stSignTexCode(si);
      // Authentic Manhattan directional progressive green wave (~6.5s per 78m block = ~26 MPH in each avenue's travel direction!)
      const progressIdx = ave.dir === -1 ? (STREETS.length - 1 - si) : si;
      const aveBias = ai === 4 ? 2.0 : (ai === 3 ? 4.5 : (ai * 7.5));
      const phaseOffset = (((aveBias - progressIdx * 6.5) % 34.0) + 34.0) % 34.0;
      const inter = {
        x: ave.x, z: st.z, aveIdx: ai, stIdx: si,
        aveHalfW: ave.halfW, stHalfW: st.halfW, phaseOffset,
        nsState: 'GREEN', ewState: 'RED',
        walkNS: true, walkNSFlash: false,
        walkEW: false, walkEWFlash: false,
        heads: [], pedSignals: []
      };
      intersections.push(inter);

      // Zebra crosswalks + crisp stop bars at EVERY street!
      addG(ave.x, 0.02, st.z - st.halfW - 1.65, 0, ave.halfW * 1.92, 0.012, 2.7, 1, 1, 1, 0, TEX.CROSSWALK, 2, 1, 0.55);
      addG(ave.x, 0.02, st.z + st.halfW + 1.65, 0, ave.halfW * 1.92, 0.012, 2.7, 1, 1, 1, 0, TEX.CROSSWALK, 2, 1, 0.55);
      addG(ave.x - ave.halfW - 1.65, 0.02, st.z, PI * 0.5, st.halfW * 1.92, 0.012, 2.7, 1, 1, 1, 0, TEX.CROSSWALK, 2, 1, 0.55);
      addG(ave.x + ave.halfW + 1.65, 0.02, st.z, PI * 0.5, st.halfW * 1.92, 0.012, 2.7, 1, 1, 1, 0, TEX.CROSSWALK, 2, 1, 0.55);

      addG(ave.x, 0.022, st.z - st.halfW - 3.3, 0, ave.halfW * 1.85, 0.01, 0.44, 0.96, 0.97, 0.99, 0, TEX.SOLID, 1, 1, 0.55);
      addG(ave.x, 0.022, st.z + st.halfW + 3.3, 0, ave.halfW * 1.85, 0.01, 0.44, 0.96, 0.97, 0.99, 0, TEX.SOLID, 1, 1, 0.55);

      const farZ = st.z + farSz * (st.halfW + 1.15);
      const nearZ = st.z - farSz * (st.halfW + 1.15);
      const rightX = ave.x + rightSx * (ave.halfW + 1.15);
      const leftX = ave.x - rightSx * (ave.halfW + 1.15);

      // 1) FAR-RIGHT CORNER MAST ARM: Full overhead span across the AVENUE with TWO NYC 3-lens signal heads + Cross-Street Sign!
      addB(ave.x + rightSx * 2.45, 6.42, farZ, 0, 13.4, 0.18, 0.18, 0.18, 0.21, 0.24, 0, TEX.SOLID, 1, 1, 0.35);
      addTrafficSignalHead(inter, ave.x + rightSx * 5.6, 5.55, farZ, 0, nsFaceZ, 'NS'); // Over Bus Only / Right lane!
      addTrafficSignalHead(inter, ave.x - rightSx * 2.6, 5.55, farZ, 0, nsFaceZ, 'NS'); // Over Center-Left lanes!
      addB(ave.x + rightSx * 1.5, 6.02, farZ, 0, 2.85, 0.62, 0.09, 1, 1, 1, 0, stSignTex, 1, 1, 0.24);

      // 2) FAR-LEFT CORNER EYE-LEVEL POST SIGNAL: Classic NYC secondary corner light right at windshield sightline!
      addR(leftX + rightSx * 0.25, 3.62, farZ, 0, 0, 0, 0.55, 0.10, 0.10, 0.18, 0.21, 0.24, 0, TEX.SOLID, 1, 1, 0.38);
      addTrafficSignalHead(inter, leftX + rightSx * 0.55, 3.62, farZ, 0, nsFaceZ, 'NS');

      // 3) CROSS-STREET OVERHEAD MAST ARM(S): Facing strictly East/West traffic (zero bleed into Avenue sightline!)
      const ewArms = st.twoWay
        ? [{ sx: 1, sz: -farSz, faceX: -1 }, { sx: -1, sz: farSz, faceX: 1 }]
        : [{ sx: st.dir, sz: -farSz, faceX: -st.dir }];
      for (const ea of ewArms) {
        const ex = ave.x + ea.sx * (ave.halfW + 1.15);
        const ez = st.z + ea.sz * (st.halfW + 1.15);
        const armLen = st.halfW + 3.2;
        addB(ex, 6.42, ez - ea.sz * (armLen * 0.5), 0, 0.18, 0.18, armLen, 0.18, 0.21, 0.24, 0, TEX.SOLID, 1, 1, 0.35);
        addTrafficSignalHead(inter, ex, 5.55, st.z, ea.faceX, 0, 'EW');
        addB(ex, 6.02, ez - ea.sz * 2.1, PI * 0.5, 2.55, 0.56, 0.09, 1, 1, 1, 0, aveSignTex, 1, 1, 0.24);
      }

      // 4) ALL 4 CORNERS: Cast-iron fluted poles, ADA tactile pads, pedestrian WALK/DON'T WALK signals, street blades, ONE WAY & fixtures!
      const corners = [{ sx: rightSx, sz: farSz }, { sx: -rightSx, sz: farSz }, { sx: rightSx, sz: -farSz }, { sx: -rightSx, sz: -farSz }];
      corners.forEach((cn, ci) => {
        const px = ave.x + cn.sx * (ave.halfW + 1.15);
        const pz = st.z + cn.sz * (st.halfW + 1.15);
        if (isCorridorAve) {
          addG(ave.x + cn.sx * (ave.halfW + 0.55), 0.165, st.z + cn.sz * (st.halfW + 1.65), 0, 0.80, 0.015, 2.0, 0.96, 0.78, 0.08, 0, TEX.SOLID, 1, 1, 0.6);
          addG(ave.x + cn.sx * (ave.halfW + 1.65), 0.165, st.z + cn.sz * (st.halfW + 0.55), 0, 2.0, 0.015, 0.80, 0.96, 0.78, 0.08, 0, TEX.SOLID, 1, 1, 0.6);
        }

        // Cast-iron NYC dark fluted traffic pole
        addC(px, 3.65, pz, 0, 0, 0, 0.25, 7.3, 0.25, 0.16, 0.19, 0.22, 0, TEX.SOLID, 1, 1, 0.35);

        // Pedestrian WALK / DON'T WALK box facing across the avenue crosswalk (on corridor intersections)
        if (isCorridorAve && (ci === 0 || ci === 1)) {
          addR(px, 2.75, pz, 0, 0, 0, 0.34, 0.44, 0.26, 0.08, 0.09, 0.11, 0, TEX.SOLID, 1, 1, 0.55);
          inter.pedSignals.push({ x: px, y: 2.75, z: pz + nsFaceZ * 0.145, nx: 0, nz: nsFaceZ, axis: 'NS' });
        }

        // Warm LED Rounded Cobra-head Streetlamp on diagonal corners
        if (ci === 0 || ci === 3) {
          addS(px - cn.sx * 1.4, 7.3, pz - cn.sz * 1.4, 0, 1.0, 0.22, 0.48, 1.0, 0.92, 0.74, 0.65, TEX.SOLID, 1, 1, 0.22);
          if (isCorridorAve) streetLamps.push({ x: px - cn.sx * 1.5, y: 6.9, z: pz - cn.sz * 1.5 });
        }

        // Accurate ONE WAY signs & DO NOT ENTER signs + Classic Crossed Corner Street-Name Blades
        if (ci === 0 || ci === 3) {
          if (!st.twoWay && isCorridorAve) {
            addOneWaySign(px, 3.48, pz, st.dir, 0);
          }
          if (!st.twoWay && isCorridorAve && cn.sx === st.dir) {
            addSingleFaceSign(px + cn.sx * 0.26, 2.82, pz, st.dir > 0 ? PI * 0.5 : -PI * 0.5, 0.70, 0.70, TEX.SIGN_DNE);
          }
        } else if (isCorridorAve) {
          addB(px, 4.68, pz, 0,        1.78, 0.38, 0.06, 1, 1, 1, 0, stSignTex, 1, 1, 0.24);
          addB(px, 5.08, pz, PI * 0.5, 1.78, 0.38, 0.06, 1, 1, 1, 0, aveSignTex, 1, 1, 0.24);
          addOneWaySign(px, 3.48, pz, 0, ave.dir);
          if (st.major && cn.sz === ave.dir) {
            addSingleFaceSign(px, 2.95, pz + cn.sz * 0.26, ave.dir === -1 ? PI : 0, 0.70, 0.70, TEX.SIGN_DNE);
          }
        }

        if (isCorridorAve && ci === 0 && si % 2 === 0) {
          const hx = ave.x + cn.sx * (ave.halfW + 0.9), hz = st.z + cn.sz * (st.halfW + 3.6);
          addC(hx, 0.52, hz, 0, 0, 0, 0.30, 0.72, 0.30, 0.78, 0.14, 0.12, 0, TEX.SOLID, 1, 1, 0.35);
          addS(hx, 0.90, hz, 0, 0.32, 0.22, 0.32, 0.84, 0.86, 0.90, 0, TEX.SOLID, 1, 1, 0.25);
        } else if (isCorridorAve && ci === 2 && si % 2 === 1) {
          const bx = ave.x + cn.sx * (ave.halfW + 1.4), bz = st.z + cn.sz * (st.halfW + 2.6);
          addC(bx, 0.58, bz, 0, 0, 0, 0.55, 0.86, 0.55, 0.12, 0.34, 0.20, 0, TEX.SOLID, 1, 1, 0.55);
        } else if (isCorridorAve && ci === 3 && si % 4 === 0) {
          const mx = ave.x + cn.sx * (ave.halfW + 1.4), mz = st.z + cn.sz * (st.halfW + 3.0);
          addR(mx, 0.64, mz, 0, 0, 0, 0.52, 0.96, 0.52, 0.08, 0.24, 0.62, 0, TEX.SOLID, 1, 1, 0.32);
          addS(mx, 1.14, mz, 0, 0.52, 0.34, 0.52, 0.08, 0.24, 0.62, 0, TEX.SOLID, 1, 1, 0.30);
        }
      });

      // Subway entrances on major crosstown corridors
      if (ai >= 1 && ai <= 3 && st.major) addSubwayEntrance(ave.x - ave.halfW - 3.0, st.z - st.halfW - 6.0, 0);
      // 4 Diverse NYC Street Carts (Halal, Sabrett Hot Dog, Coffee/Donut, Flower & Fruit Stand) along bustling corners!
      if (ai >= 3 && (st.major || si % 3 === 1)) {
        const cartVariant = (ai + si) % 4;
        const cx = ave.x - ave.halfW - 2.35, cz = st.z + st.halfW + 4.8;
        let clash = false;
        for (const stp of ROUTE_STOPS) if (Math.hypot(cx - stp.x, cz - stp.z) < 12) { clash = true; break; }
        if (!clash) addStreetCart(cx, cz, 0, cartVariant);
        if (ai === 4 && st.major) {
          const cx2 = ave.x + ave.halfW + 2.4, cz2 = st.z - st.halfW - 4.8;
          let clash2 = false;
          for (const stp of ROUTE_STOPS) if (Math.hypot(cx2 - stp.x, cz2 - stp.z) < 12) { clash2 = true; break; }
          if (!clash2) addStreetCart(cx2, cz2, PI, (cartVariant + 2) % 4);
        }
      }
    }
  }

  // 4. Manhattan City Blocks Driven by Full Real NYC PLUTO Open Data (64uk-42ks) + Iconic East Side Landmarks Across ALL 43 Blocks!
  const xCols = [-252, ...AVENUES.map(a => a.x), 240];
  const zRows = [Z_TOP - 84, ...STREETS.map(s => s.z), Z_BOT + 84];
  const storeSheets = [TEX.STOREFRONT, TEX.STOREFRONT_1, TEX.STOREFRONT_2, TEX.STOREFRONT_3];
  const activeSheds = [];
  for (const sh of NYC_OPEN_DATA.sheds) {
    const [aveIdx, zi, side, tPos, addr] = sh;
    const ave = AVENUES[aveIdx];
    if (!ave || zi < 1 || zi >= zRows.length - 1) continue;
    const bz0s = zRows[zi] + STREETS[zi - 1].halfW + 3;
    const bz1s = zRows[zi + 1] - STREETS[zi].halfW - 3;
    const sz = lerp(bz0s + 10, bz1s - 10, clamp(tPos, 0.2, 0.8));
    const sx = ave.x + side * (ave.halfW + 2.45);
    let clash = false;
    for (const stp of ROUTE_STOPS) if (Math.hypot(sx - stp.x, sz - stp.z) < 16) { clash = true; break; }
    if (!clash) { const rec = { sx, sz, lenZ: 20.0, addr }; activeSheds.push(rec); mapSheds.push(rec); }
  }

  // Storefront 3D palette & street-level variety helpers (varied awnings, perpendicular blade signs, sidewalk props)
  const SF_LIST = NYC_OPEN_DATA.storefronts;
  const SF_CAT_3D = {
    pizza:    { aw: [0.68,0.10,0.10], blade: [0.85,0.14,0.12], glow: [1.0,0.75,0.22], hasBlade: true,  prop: 'aframe' },
    deli:     { aw: [0.07,0.44,0.22], blade: [0.10,0.62,0.30], glow: [0.98,0.84,0.14], hasBlade: true,  prop: 'produce' },
    pub:      { aw: [0.10,0.26,0.18], blade: [0.14,0.34,0.22], glow: [0.96,0.76,0.20], hasBlade: true,  prop: 'aframe' },
    cafe:     { aw: [0.24,0.18,0.14], blade: [0.20,0.16,0.14], glow: [0.94,0.74,0.42], hasBlade: true,  prop: 'cafe' },
    bistro:   { aw: [0.48,0.12,0.18], blade: [0.54,0.14,0.22], glow: [0.98,0.86,0.58], hasBlade: true,  prop: 'cafe' },
    bakery:   { aw: [0.76,0.32,0.50], blade: [0.86,0.42,0.60], glow: [1.0,0.90,0.65],  hasBlade: true,  prop: 'cafe' },
    bagel:    { aw: [0.12,0.32,0.74], blade: [0.16,0.38,0.82], glow: [0.98,0.84,0.18], hasBlade: true,  prop: 'aframe' },
    sushi:    { aw: [0.14,0.18,0.28], blade: [0.82,0.22,0.14], glow: [1.0,0.62,0.28],  hasBlade: true,  prop: 'none' },
    asian:    { aw: [0.64,0.08,0.22], blade: [0.78,0.12,0.22], glow: [0.98,0.86,0.24], hasBlade: true,  prop: 'none' },
    diner:    { aw: [0.14,0.26,0.58], blade: [0.16,0.34,0.76], glow: [0.28,0.82,1.0],  hasBlade: true,  prop: 'aframe' },
    pharmacy: { aw: [0.78,0.14,0.16], blade: [0.92,0.94,0.98], glow: [0.96,0.18,0.18], hasBlade: true,  prop: 'none' },
    wine:     { aw: [0.30,0.08,0.44], blade: [0.36,0.10,0.52], glow: [0.92,0.78,0.48], hasBlade: true,  prop: 'none' },
    hardware: { aw: [0.78,0.56,0.06], blade: [0.86,0.62,0.08], glow: [0.98,0.82,0.18], hasBlade: true,  prop: 'none' },
    barber:   { aw: [0.12,0.14,0.20], blade: [0.14,0.18,0.26], glow: [0.96,0.24,0.24], hasBlade: true,  prop: 'barber' },
    cleaners: { aw: [0.06,0.42,0.66], blade: [0.08,0.48,0.76], glow: [0.54,0.86,1.0],  hasBlade: false, prop: 'none' },
    market:   { aw: [0.10,0.50,0.24], blade: [0.12,0.58,0.28], glow: [0.98,0.88,0.24], hasBlade: true,  prop: 'produce' },
    florist:  { aw: [0.20,0.40,0.30], blade: [0.24,0.48,0.36], glow: [0.98,0.66,0.80], hasBlade: false, prop: 'florist' },
    fitness:  { aw: [0.08,0.10,0.16], blade: [0.08,0.12,0.22], glow: [0.24,0.78,1.0],  hasBlade: true,  prop: 'none' },
  };

  // Index single pinned storefronts by `${aveIdx}_${blockSt}_${side}` for exact geographic placement
  const pinnedByBlock = Object.create(null);
  for (let i = 0; i < SF_LIST.length; i++) {
    const sf = SF_LIST[i];
    if (sf[5] > 0) {
      const key = `${sf[5]}_${sf[6]}_${sf[7]}`;
      if (!pinnedByBlock[key]) pinnedByBlock[key] = [];
      pinnedByBlock[key].push(i);
    }
  }
  const usedBlockClusters = new Set();

  function pickBuildingStorefronts(aveIdx, blockStNum, side, numBays, seedVal) {
    const key = `${aveIdx}_${blockStNum}_${side}`;
    const slots = [];
    let clusterRange = null;
    const cl = NYC_OPEN_DATA.multiAddrClusters[key];
    if (cl && !usedBlockClusters.has(key)) {
      usedBlockClusters.add(key);
      clusterRange = cl.range;
      for (let i = 0; i < numBays; i++) {
        if (i < cl.slots.length) slots.push(cl.slots[i]);
        else {
          let idx = (Math.abs(seedVal + i * 17) % SF_LIST.length);
          while (slots.includes(idx)) idx = (idx + 7) % SF_LIST.length;
          slots.push(idx);
        }
      }
      return { slots, clusterRange };
    }
    const pinned = pinnedByBlock[key];
    if (pinned && !usedBlockClusters.has(key + '_pin')) {
      usedBlockClusters.add(key + '_pin');
      for (let i = 0; i < Math.min(numBays, pinned.length); i++) slots.push(pinned[i]);
    }
    // Fill remaining bays with diverse, non-repeating real corridor storefronts matching this avenue where possible
    const aveStart = aveIdx === 4 ? 0 : 40;
    const aveLen = aveIdx === 4 ? 40 : 24;
    let cursor = Math.abs(seedVal * 13 + blockStNum * 5 + (side > 0 ? 11 : 3));
    let guard = 0;
    while (slots.length < numBays && guard < 120) {
      guard++;
      const cand = (guard < 48)
        ? (aveStart + (cursor % aveLen))
        : (cursor % SF_LIST.length);
      cursor += 7;
      if (slots.includes(cand)) continue;
      // Avoid identical category back-to-back inside the same building
      if (slots.length > 0 && SF_LIST[slots[slots.length - 1]][3] === SF_LIST[cand][3] && guard < 60) continue;
      slots.push(cand);
    }
    while (slots.length < numBays) slots.push((slots.length * 11) % SF_LIST.length);
    return { slots, clusterRange };
  }

  const titleCaseShop = (raw) => {
    if (raw === '[SOLIDCORE]') return '[solidcore]';
    return raw.split(' ').map((w, i) => {
      if (/^(NYC|CVS|NY|U\.N\.|H|&|W)$/.test(w)) return w;
      if (i > 0 && /^(ON|OF|&)$/.test(w)) return w.toLowerCase();
      if (/^1ST|2ND|52$/.test(w)) return w.toLowerCase();
      return w.replace(/^([A-Z']?)([A-Z]*)(.*)$/i, (_, a, b, c) => a.toUpperCase() + b.toLowerCase() + c.toLowerCase())
              .replace(/([a-z])'([A-Z])/g, (_, p, q) => p + "'" + q.toLowerCase())
              .replace(/^(O'|D')([a-z])/i, (_, p, q) => p.toUpperCase() + q.toUpperCase());
    }).join(' ');
  };

  function formatMultiAddrLandmark(pRec, aveIdx, side, slots, clusterRange) {
    const aveName = aveIdx === 4 ? '1st Ave' : '2nd Ave';
    const bizNames = slots.slice(0, 3).map(idx => titleCaseShop(SF_LIST[idx][0]));
    const shopStr = bizNames.join(', ');
    const floors = pRec ? pRec[0] : 0;
    const year = pRec ? pRec[1] : 0;
    const meta = floors ? ` • ${floors} FL (${year})` : '';
    if (clusterRange) {
      return `${clusterRange} (${slots.length} Addrs) • ${shopStr}${meta}`;
    }
    const rawAddr = pRec && pRec[3] ? pRec[3] : '';
    if (slots.length >= 2) {
      const m = rawAddr.match(/^(\d+)\s+(.*)$/);
      if (m) {
        const baseNum = parseInt(m[1], 10);
        const stPart = m[2].replace(/1 Avenue|First Avenue/i, '1st Ave').replace(/2 Avenue|2Nd Avenue|Second Avenue/i, '2nd Ave');
        if (floors >= 18) {
          // Modern high-rise tower with multiple ground-floor commercial units (A–C / A–D)
          const lastChar = String.fromCharCode(64 + slots.length);
          return `${baseNum}A–${baseNum}${lastChar} ${stPart} (${slots.length} Units) • ${shopStr}${meta}`;
        }
        // Classic multi-address NYC tenement / commercial row stepping by 2 on same parity side!
        const endNum = baseNum + (slots.length - 1) * 2;
        return `${baseNum}–${endNum} ${stPart} (${slots.length} Addrs) • ${shopStr}${meta}`;
      }
      const n0 = SF_LIST[slots[0]][1], nLast = SF_LIST[slots[slots.length - 1]][1];
      return `${n0}–${nLast} ${aveName} (${slots.length} Addrs) • ${shopStr}${meta}`;
    }
    const sf0 = SF_LIST[slots[0]];
    const addrLabel = rawAddr ? rawAddr.replace(/1 Avenue|First Avenue/i, '1st Ave').replace(/2 Avenue|2Nd Avenue|Second Avenue/i, '2nd Ave') : `${sf0[1]} ${sf0[2]}`;
    return `${addrLabel} • ${bizNames[0]}${meta}`;
  }

  function addStorefrontBay(wallX, zCenter, bayLen, podiumH, faceDir, sfIdx, allowProps, seed) {
    const sf = SF_LIST[sfIdx % SF_LIST.length];
    const cat = sf[3], awningStyle = sf[8];
    const c3d = SF_CAT_3D[cat] || SF_CAT_3D.cafe;
    const panelLen = Math.max(2.6, bayLen - 0.34);

    // Individual bay storefront facade (crisp 256x512 bespoke sign + street number + window interior!)
    addB(wallX + faceDir * 0.14, 0.16 + podiumH * 0.5, zCenter, 0, 0.34, podiumH, panelLen, 0.98, 0.98, 1.0, 0, storeTexCode(sfIdx), 1, 1, 0.34);
    // Flanking cast-iron / masonry pier separating adjacent addresses in the same building
    addR(wallX + faceDir * 0.18, 0.16 + podiumH * 0.5, zCenter - bayLen * 0.5, 0, 0, 0, 0.44, podiumH + 0.08, 0.34, 0.24, 0.25, 0.28, 0, TEX.SOLID, 1, 1, 0.62);

    // Check clearance from DOB sidewalk sheds & bus stops before placing awnings/blade signs/props
    let underShed = false;
    for (let i = 0; i < activeSheds.length; i++) {
      const sh = activeSheds[i];
      if (Math.abs(wallX - sh.sx) < 4.4 && Math.abs(zCenter - sh.sz) < sh.lenZ * 0.5 + 1.5) { underShed = true; break; }
    }
    if (underShed) return;

    // 4 Varied 3D Architectural Awning / Canopy Styles!
    if (awningStyle === 'sloped') {
      addR(wallX + faceDir * 0.72, 3.52, zCenter, 0, 0, -faceDir * 0.40, 1.28, 0.13, panelLen * 0.86, c3d.aw[0], c3d.aw[1], c3d.aw[2], 0, TEX.SOLID, 1, 1, 0.56);
      // Front valance lip
      addB(wallX + faceDir * 1.28, 3.24, zCenter, 0, 0.06, 0.22, panelLen * 0.86, c3d.aw[0] * 0.86, c3d.aw[1] * 0.86, c3d.aw[2] * 0.86, 0, TEX.SOLID, 1, 1, 0.60);
    } else if (awningStyle === 'barrel') {
      // Curved cylindrical Manhattan bistro / bakery barrel canopy
      addC(wallX + faceDir * 0.54, 3.46, zCenter, 0, PI * 0.5, 0, 1.15, panelLen * 0.76, 0.78, c3d.aw[0], c3d.aw[1], c3d.aw[2], 0, TEX.SOLID, 1, 1, 0.52);
    } else if (awningStyle === 'marquee') {
      // Sleek flat steel/brass architectural marquee with illuminated trim
      addR(wallX + faceDir * 0.70, 3.68, zCenter, 0, 0, 0, 1.22, 0.20, panelLen * 0.88, 0.18, 0.20, 0.25, 0, TEX.SOLID, 1, 1, 0.28);
      addB(wallX + faceDir * 1.30, 3.68, zCenter, 0, 0.06, 0.09, panelLen * 0.86, c3d.glow[0], c3d.glow[1], c3d.glow[2], 0.85, TEX.SOLID, 1, 1, 0.20);
    } else {
      // Historic bare stone/brownstone lintel cornice above transom
      addR(wallX + faceDir * 0.28, 3.74, zCenter, 0, 0, 0, 0.44, 0.24, panelLen * 0.94, 0.34, 0.32, 0.30, 0, TEX.SOLID, 1, 1, 0.64);
    }

    // Projecting Perpendicular 3D Blade / Neon Sign (readable approaching down 1st & 2nd Ave!)
    if (c3d.hasBlade && ((seed + sfIdx) % 3 !== 0)) {
      const bz = zCenter + ((seed % 2 === 0) ? panelLen * 0.34 : -panelLen * 0.34);
      const by = 4.18;
      // Wrought-iron mounting brackets
      addC(wallX + faceDir * 0.52, by + 0.30, bz, 0, 0, PI * 0.5, 0.05, 0.92, 0.05, 0.14, 0.15, 0.18, 0, TEX.SOLID, 1, 1, 0.40);
      addC(wallX + faceDir * 0.52, by - 0.30, bz, 0, 0, PI * 0.5, 0.05, 0.92, 0.05, 0.14, 0.15, 0.18, 0, TEX.SOLID, 1, 1, 0.40);
      // Illuminated double-sided projecting sign blade
      addR(wallX + faceDir * 0.78, by, bz, 0, 0, 0, 0.86, 0.88, 0.14, c3d.blade[0], c3d.blade[1], c3d.blade[2], 0.35, TEX.SOLID, 1, 1, 0.24);
      // Glowing neon accent bar along outer edge of blade sign
      addB(wallX + faceDir * 1.22, by, bz, 0, 0.07, 0.72, 0.16, c3d.glow[0], c3d.glow[1], c3d.glow[2], 1.15, TEX.SOLID, 1, 1, 0.18);
    }

    // Category-Specific Sidewalk Props (strictly tucked within 1.1m of wall — >3.2m from curb & bus lane!)
    if (!allowProps) return;
    let nearStop = false;
    for (let i = 0; i < ROUTE_STOPS.length; i++) {
      if (Math.hypot(wallX - ROUTE_STOPS[i].x, zCenter - ROUTE_STOPS[i].z) < 13) { nearStop = true; break; }
    }
    if (nearStop) return;

    const px = wallX + faceDir * 0.92;
    if (c3d.prop === 'cafe' && (seed % 2 === 0)) {
      // Sidewalk cafe bistro table + 2 chairs
      const tz = zCenter - panelLen * 0.18;
      addC(px, 0.52, tz, 0, 0, 0, 0.08, 0.72, 0.08, 0.18, 0.20, 0.24, 0, TEX.SOLID, 1, 1, 0.35);
      addC(px, 0.90, tz, 0, 0, 0, 0.78, 0.06, 0.78, 0.88, 0.84, 0.76, 0, TEX.SOLID, 1, 1, 0.38);
      addC(px, 0.44, tz - 0.56, 0, 0, 0, 0.36, 0.46, 0.36, 0.30, 0.22, 0.16, 0, TEX.SOLID, 1, 1, 0.55);
      addC(px, 0.44, tz + 0.56, 0, 0, 0, 0.36, 0.46, 0.36, 0.30, 0.22, 0.16, 0, TEX.SOLID, 1, 1, 0.55);
    } else if (c3d.prop === 'produce' || c3d.prop === 'florist') {
      // Classic NYC Bodega fruit/flower tiered sidewalk crate stand
      const standLen = Math.min(2.6, panelLen * 0.46);
      const sz0 = zCenter - panelLen * 0.16;
      addR(px - faceDir * 0.16, 0.56, sz0, 0, 0, -faceDir * 0.24, 0.68, 0.72, standLen, 0.38, 0.26, 0.16, 0, TEX.SOLID, 1, 1, 0.80);
      const itemCols = c3d.prop === 'florist'
        ? [[0.94,0.28,0.48],[0.98,0.82,0.18],[0.74,0.42,0.92],[0.98,0.52,0.68]]
        : [[0.88,0.18,0.14],[0.96,0.78,0.10],[0.24,0.70,0.22],[0.96,0.48,0.10]];
      for (let k = 0; k < 4; k++) {
        const ic = itemCols[k];
        const oz = sz0 - standLen * 0.36 + k * (standLen * 0.24);
        addS(px - faceDir * 0.06, 0.98, oz, 0, 0.44, 0.34, 0.44, ic[0], ic[1], ic[2], 0, TEX.SOLID, 1, 1, 0.65);
      }
    } else if (c3d.prop === 'barber') {
      // Iconic 3D NYC Barber Pole mounted on storefront pier!
      const bpX = wallX + faceDir * 0.46, bpZ = zCenter + panelLen * 0.36;
      addC(bpX, 1.85, bpZ, 0, 0, 0, 0.20, 0.28, 0.20, 0.92, 0.14, 0.14, 0.25, TEX.SOLID, 1, 1, 0.22);
      addC(bpX, 2.13, bpZ, 0, 0, 0, 0.20, 0.28, 0.20, 0.96, 0.96, 0.98, 0.25, TEX.SOLID, 1, 1, 0.22);
      addC(bpX, 2.41, bpZ, 0, 0, 0, 0.20, 0.28, 0.20, 0.14, 0.36, 0.88, 0.25, TEX.SOLID, 1, 1, 0.22);
      addS(bpX, 2.66, bpZ, 0, 0.24, 0.24, 0.24, 1.0, 0.96, 0.84, 0.90, TEX.SOLID, 1, 1, 0.15);
    } else if (c3d.prop === 'aframe' && (seed % 3 === 0)) {
      // Sidewalk wooden A-frame chalkboard menu sign
      const az = zCenter + panelLen * 0.24;
      addR(px, 0.58, az, 0, 0, 0.14, 0.08, 0.88, 0.56, 0.14, 0.16, 0.19, 0, TEX.SOLID, 1, 1, 0.72);
      addR(px + faceDir * 0.22, 0.58, az, 0, 0, -0.14, 0.08, 0.88, 0.56, 0.14, 0.16, 0.19, 0, TEX.SOLID, 1, 1, 0.72);
    }
  }

  for (let xi = 0; xi < xCols.length - 1; xi++) {
    const leftRoadHalf = xi === 0 ? 8 : AVENUES[xi - 1].halfW;
    const rightRoadHalf = xi === xCols.length - 2 ? 4 : AVENUES[xi].halfW;
    const bx0 = xCols[xi] + leftRoadHalf, bx1 = xCols[xi + 1] - rightRoadHalf;
    const bw = bx1 - bx0, bCx = (bx0 + bx1) * 0.5;

    for (let zi = 0; zi < zRows.length - 1; zi++) {
      const topRoadHalf = zi === 0 ? 8 : STREETS[zi - 1].halfW;
      const botRoadHalf = zi === zRows.length - 2 ? 8 : STREETS[zi].halfW;
      const bz0 = zRows[zi] + topRoadHalf, bz1 = zRows[zi + 1] - botRoadHalf;
      const bl = bz1 - bz0, bCz = (bz0 + bz1) * 0.5;
      if (bw < 14 || bl < 14) continue;

      addG(bCx, 0.08, bCz, 0, bw, 0.16, bl, 0.96, 0.96, 0.98, 0, TEX.SIDEWALK, Math.round(bw / 6), Math.round(bl / 6), 0.78);
      const pad = 4.4, lotW = bw - pad * 2, lotL = bl - pad * 2;
      const isPerimeter = (xi === 0 || xi === xCols.length - 2 || zi === 0 || zi === zRows.length - 2);
      const blockStNum = 57 - zi;

      // LANDMARK 1: UNITED NATIONS HEADQUARTERS CAMPUS (1st Ave, E 42nd–E 48th St)
      if (xi === 5 && blockStNum >= 42 && blockStNum <= 47) {
        addG(bCx, 0.22, bCz, 0, lotW, 0.14, lotL, 0.95, 1.0, 0.94, 0, TEX.GRASS, 3, 3, 0.88);
        if (blockStNum === 43) {
          addR(bCx + 7, 56, bCz, 0, 0, 0, 14.5, 112, 44, 0.72, 0.98, 0.96, 0, TEX.GLASS_BLUE, 6, 16, 0.10);
          addR(bCx + 7, 56, bCz - 22.2, 0, 0, 0, 14.7, 112.4, 1.2, 0.88, 0.87, 0.84, 0, TEX.SOLID, 1, 1, 0.42);
          addR(bCx + 7, 56, bCz + 22.2, 0, 0, 0, 14.7, 112.4, 1.2, 0.88, 0.87, 0.84, 0, TEX.SOLID, 1, 1, 0.42);
          plutoLandmarks.push({ x: bx0, z: bCz, text: 'NYC PLUTO • 405 E 42nd St • UN Secretariat (39 FL, 1952)' });
        } else if (blockStNum === 45) {
          addR(bCx - 4, 9.2, bCz, 0, 0, 0, 26, 18, 42, 0.86, 0.84, 0.80, 0, TEX.ART_DECO, 3, 2, 0.46);
          // Iconic Curved White Spherical UN General Assembly Dome!
          addC(bCx - 4, 18.6, bCz, 0, 0, 0, 16.4, 1.8, 16.4, 0.84, 0.85, 0.88, 0.08, TEX.SOLID, 1, 1, 0.28);
          addS(bCx - 4, 19.2, bCz, 0, 16.2, 9.6, 16.2, 0.88, 0.90, 0.94, 0.12, TEX.SOLID, 1, 1, 0.20);
          plutoLandmarks.push({ x: bx0, z: bCz, text: 'NYC PLUTO • United Nations General Assembly (1952)' });
        }
        const flagCols = [[0.15,0.45,0.88],[0.86,0.18,0.18],[0.14,0.65,0.34],[0.94,0.74,0.12],[0.18,0.58,0.82]];
        for (let f = 0; f < 6; f++) {
          const fz = bz0 + 8 + f * 10.0, fc = flagCols[(blockStNum + f) % flagCols.length];
          addC(bx0 + 3.0, 4.6, fz, 0, 0, 0, 0.12, 9.2, 0.12, 0.82, 0.85, 0.88, 0, TEX.SOLID, 1, 1, 0.25);
          addS(bx0 + 3.0, 9.3, fz, 0, 0.22, 0.22, 0.22, 0.92, 0.82, 0.40, 0.08, TEX.SOLID, 1, 1, 0.20);
          addR(bx0 + 3.9, 8.4, fz, 0, 0, 0, 1.6, 0.95, 0.08, fc[0], fc[1], fc[2], 0.12, TEX.SOLID, 1, 1, 0.55);
        }
        addTree(bx0 + 8.5, bCz - 16, 1.25);
        addTree(bx0 + 8.5, bCz + 16, 1.25);
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // LANDMARK 2: STUYVESANT TOWN & PETER COOPER VILLAGE (1st Ave, E 14th–E 23rd St — brick towers + real 1st Ave retail strips!)
      if (xi === 5 && blockStNum >= 14 && blockStNum <= 22) {
        addG(bCx, 0.22, bCz, 0, lotW, 0.14, lotL, 0.95, 1.0, 0.95, 0, TEX.GRASS, 4, 4, 0.9);
        // Authentic 1-story StuyTown / PCV red-brick 1st Ave ground-floor retail pavilion (200–350 1st Ave!)
        const stripW = 7.4, stripH = 5.1, stripX = (bCx - lotW * 0.5) + stripW * 0.5;
        const stripLen = lotL * 0.88;
        addB(stripX, 0.16 + stripH * 0.5, bCz, 0, stripW, stripH, stripLen, 0.62, 0.34, 0.28, 0, TEX.BRICK_BROWNSTONE, 2, 1, 0.72);
        addR(stripX, 0.16 + stripH + 0.24, bCz, 0, 0, 0, stripW + 0.48, 0.48, stripLen + 0.48, 0.72, 0.68, 0.62, 0, TEX.SOLID, 1, 1, 0.58);
        const stuyBays = clamp(Math.round(stripLen / 10.5), 3, 5);
        const stuyBayLen = stripLen / stuyBays;
        const stuyPick = pickBuildingStorefronts(4, blockStNum, 1, stuyBays, blockStNum * 19 + 7);
        const stuyWallX = stripX - stripW * 0.5;
        for (let bi = 0; bi < stuyBays; bi++) {
          const bzBay = (bCz - stripLen * 0.5) + (bi + 0.5) * stuyBayLen;
          addStorefrontBay(stuyWallX, bzBay, stuyBayLen, stripH, -1, stuyPick.slots[bi], true, blockStNum * 7 + bi);
        }
        // Brick residential towers set back behind the 1st Ave retail pavilion on lush lawns
        for (const ox of [-5.5, 16.5]) {
          for (const oz of [-15.5, 15.5]) {
            addB(bCx + ox, 18, bCz + oz, 0, 15.2, 36, 20.5, 0.96, 0.90, 0.86, 0, TEX.BRICK_BROWNSTONE, 3, 5, 0.72);
            addR(bCx + ox, 36.3, bCz + oz, 0, 0, 0, 15.9, 0.9, 21.2, 0.72, 0.68, 0.62, 0, TEX.SOLID, 1, 1, 0.62);
          }
        }
        addTree(bCx + 5.5, bCz - 14, 1.2);
        addTree(bCx + 5.5, bCz + 14, 1.2);
        const stuyTitle = blockStNum >= 20 ? 'Peter Cooper Village (15 FL, 1947)' : 'Stuyvesant Town (13 FL, 1947)';
        const stuyShops = stuyPick.slots.slice(0, 3).map(idx => titleCaseShop(SF_LIST[idx][0])).join(', ');
        const stuyRange = stuyPick.clusterRange ? `${stuyPick.clusterRange} (${stuyBays} Addrs)` : `${200 + (blockStNum - 14) * 20}–${200 + (blockStNum - 14) * 20 + (stuyBays - 1) * 2} 1st Ave (${stuyBays} Addrs)`;
        plutoLandmarks.push({ x: bx0, z: bCz, text: `${stuyRange} • ${stuyShops} • ${stuyTitle}` });
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // LANDMARK 3: QUEENSBORO (59TH ST) BRIDGE STEEL CANTILEVER (xi === 5, zi === 0, North of E 57th St)
      if (xi === 5 && zi === 0) {
        addG(bCx, 0.22, bCz, 0, lotW, 0.14, lotL, 0.94, 0.98, 0.92, 0, TEX.GRASS, 4, 4, 0.88);
        addR(bCx + 36, 15.5, bCz + 10, 0, 0, 0, 118, 3.4, 16, 0.30, 0.33, 0.38, 0, TEX.SOLID, 1, 1, 0.45);
        addR(bCx + 36, 23.0, bCz + 10, 0, 0, 0, 118, 1.6, 15, 0.26, 0.29, 0.34, 0, TEX.SOLID, 1, 1, 0.45);
        for (const bxTower of [bCx - 4, bCx + 44, bCx + 92]) {
          for (const tzOff of [-7.6, 7.6]) {
            addR(bxTower, 28, bCz + 10 + tzOff, 0, 0, 0, 4.4, 56, 4.4, 0.36, 0.40, 0.45, 0.05, TEX.SOLID, 1, 1, 0.36);
            addK(bxTower, 59.5, bCz + 10 + tzOff, 0, 3.4, 8.5, 3.4, 0.88, 0.90, 0.94, 0.65, TEX.SOLID, 1, 1, 0.22);
          }
          addR(bxTower, 40, bCz + 10, 0, 0, 0, 3.8, 3.4, 18.5, 0.36, 0.40, 0.45, 0, TEX.SOLID, 1, 1, 0.38);
        }
        addTree(bCx - 10, bCz - 16, 1.2); addTree(bCx + 6, bCz - 18, 1.3);
        plutoLandmarks.push({ x: bx0, z: bz1, text: 'NYC DOT • Queensboro (59th St) Bridge (1909)' });
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // LANDMARK 4: CHRYSLER BUILDING (Lexington Ave & E 42nd–43rd St — sculpted terraced Art Deco dome & tapered spire!)
      if (xi === 2 && blockStNum === 42) {
        addR(bCx, 3.0, bCz, 0, 0, 0, lotW, 5.8, lotL, 0.96, 0.95, 0.92, 0, TEX.STOREFRONT_2, 4, 1, 0.42);
        addR(bCx, 27, bCz, 0, 0, 0, lotW * 0.86, 46, lotL * 0.86, 0.94, 0.92, 0.88, 0, TEX.ART_DECO, 4, 6, 0.50);
        addR(bCx, 68, bCz, 0, 0, 0, lotW * 0.54, 46, lotL * 0.54, 0.98, 0.96, 0.93, 0, TEX.ART_DECO, 3, 6, 0.44);
        // Iconic curved terraced stainless-steel Art Deco sunburst dome + tapered needle spire!
        for (let tier = 0; tier < 5; tier++) {
          const s = (lotW * 0.46) * (1 - tier * 0.17);
          addS(bCx, 91 + tier * 5.2, bCz, 0, s, 9.2 - tier * 0.7, s, 0.93, 0.96, 0.99, 0.46, TEX.SOLID, 1, 1, 0.10);
        }
        addK(bCx, 127, bCz, 0, 2.4, 30, 2.4, 0.98, 0.99, 1.0, 0.95, TEX.SOLID, 1, 1, 0.10);
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // LANDMARK 5: EMPIRE STATE BUILDING (West Midtown Skyline at E 34th St)
      if (xi === 0 && blockStNum === 34) {
        addR(bCx, 3.0, bCz, 0, 0, 0, lotW, 5.8, lotL, 0.95, 0.92, 0.88, 0, TEX.STOREFRONT_1, 4, 1, 0.45);
        addR(bCx, 22, bCz, 0, 0, 0, lotW * 0.88, 36, lotL * 0.84, 0.94, 0.90, 0.84, 0, TEX.ART_DECO, 5, 6, 0.56);
        addR(bCx, 54, bCz, 0, 0, 0, lotW * 0.56, 36, lotL * 0.56, 0.96, 0.92, 0.86, 0, TEX.ART_DECO, 3, 6, 0.50);
        addR(bCx, 84, bCz, 0, 0, 0, lotW * 0.36, 28, lotL * 0.36, 0.98, 0.94, 0.88, 0, TEX.ART_DECO, 2, 4, 0.46);
        addC(bCx, 106, bCz, 0, 0, 0, 9.5, 16, 9.5, 0.95, 0.92, 0.86, 0.55, TEX.SOLID, 1, 1, 0.22);
        addK(bCx, 128, bCz, 0, 2.8, 32, 2.8, 0.96, 0.98, 1.0, 0.95, TEX.SOLID, 1, 1, 0.16);
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // LANDMARK 6: THE LIPSTICK BUILDING (885 3rd Ave at E 53rd–54th St — iconic elliptical telescoping tiers!)
      if (xi === 3 && blockStNum === 53) {
        addC(bCx - 10, 3.0, bCz, 0, 0, 0, 28, 5.8, 40, 0.84, 0.42, 0.36, 0, TEX.STOREFRONT_1, 6, 1, 0.24);
        addC(bCx - 10, 22, bCz, 0, 0, 0, 26, 36, 38, 0.86, 0.44, 0.38, 0, TEX.GLASS_BRONZE, 6, 6, 0.12);
        addC(bCx - 10, 52, bCz, 0, 0, 0, 21, 28, 31, 0.88, 0.46, 0.40, 0, TEX.GLASS_BRONZE, 5, 5, 0.12);
        addC(bCx - 10, 76, bCz, 0, 0, 0, 16, 22, 23, 0.90, 0.50, 0.44, 0.08, TEX.GLASS_BRONZE, 4, 4, 0.12);
        addS(bCx - 10, 87.5, bCz, 0, 15.5, 4.2, 22.5, 0.92, 0.84, 0.80, 0.18, TEX.SOLID, 1, 1, 0.18);
        // East side of block facing 2nd Ave (sculpted glass residential tower)
        addR(bCx + 17, 26, bCz, 0, 0, 0, 18, 52, 46, 0.86, 0.95, 1.0, 0, TEX.GLASS_BLUE, 4, 8, 0.11);
        plutoLandmarks.push({ x: bx1, z: bCz, text: 'NYC PLUTO • 885 3rd Ave • The Lipstick Building (34 FL, 1986)' });
        buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
        continue;
      }

      // REAL NYC PLUTO MULTI-BUILDING BLOCKS (64uk-42ks): Up to 9 distinct real tax-lot buildings per 78m block!
      // Consecutive identical-address slots along a frontage merge cleanly into cohesive full-block Midtown towers.
      const plutoList = NYC_OPEN_DATA.blocks[`${xi},${zi}`] || null;
      const isLowerEast = blockStNum <= 24;
      const isNearCorridor = (xi >= 3);
      const isMedicalCampus = (xi === 5 && blockStNum >= 25 && blockStNum <= 33);
      const cols = (xi >= 3 && xi <= 4 && !isPerimeter) ? 3 : 2;
      const rows = (xi >= 2 && zi > 0 && zi < zRows.length - 2) ? 3 : 2;
      const subW = lotW / cols, subL = lotL / rows;

      for (let c = 0; c < cols; c++) {
        let r = 0;
        while (r < rows) {
          const pRec = plutoList ? plutoList[(r * cols + c) % plutoList.length] : null;
          let spanR = 1;
          if (pRec && plutoList.length === cols * rows) {
            while (r + spanR < rows) {
              const nxt = plutoList[(r + spanR) * cols + c];
              if (nxt && nxt[0] === pRec[0] && nxt[1] === pRec[1] && nxt[2] === pRec[2] && (nxt[3] || '') === (pRec[3] || '')) {
                spanR++;
              } else break;
            }
          }

          const gx = (bCx - lotW * 0.5) + (c + 0.5) * subW;
          const gz = (bCz - lotL * 0.5) + (r + spanR * 0.5) * subL;
          const bwSub = subW - 0.65, blSub = subL * spanR - 0.65;

          let tex = TEX.GLASS_BLUE, rough = 0.14, tint = [0.90, 0.96, 1.0], h = 34;
          if (pRec) {
            const [floors, year, stCode] = pRec;
            h = clamp(5.2 + floors * 2.35, 10.5, 136);
            if (stCode === 'gb') { tex = TEX.GLASS_BLUE; rough = 0.11; tint = [0.84, 0.95, 1.0]; }
            else if (stCode === 'gz') { tex = TEX.GLASS_BRONZE; rough = 0.14; tint = [1.0, 0.94, 0.86]; }
            else if (stCode === 'ad') { tex = TEX.ART_DECO; rough = 0.54; tint = [0.95, 0.91, 0.84]; }
            else if (stCode === 'br') { tex = TEX.BRICK_BROWNSTONE; rough = 0.74; tint = [0.94, 0.88, 0.85]; }
            else { tex = TEX.PREWAR_TAN; rough = 0.60; tint = [0.94, 0.90, 0.84]; }
          } else if (isMedicalCampus) {
            tex = TEX.GLASS_BLUE; rough = 0.13; tint = [0.88, 0.96, 1.0];
            h = randRange(34, 58);
            if (c === 0 && r === 1) {
              plutoLandmarks.push({ x: gx, z: gz, text: blockStNum >= 30 ? 'NYC PLUTO • NYU Langone Health Campus (1st Ave)' : 'NYC PLUTO • NYC Health + Hospitals / Bellevue (1st Ave)' });
            }
          } else {
            const sr = rand();
            h = isLowerEast ? randRange(14, 34) : randRange(26, 68);
            if (sr < 0.34) { tex = TEX.GLASS_BLUE; rough = 0.12; }
            else if (sr < 0.60) { tex = TEX.ART_DECO; rough = 0.56; }
            else if (sr < 0.84) { tex = TEX.BRICK_BROWNSTONE; rough = 0.74; h = randRange(13, 24); }
            else { tex = TEX.PREWAR_TAN; rough = 0.62; }
          }

          // Ground-floor REAL MANHATTAN MULTI-ADDRESS STOREFRONT PODIUM!
          // Single buildings along 1st Ave & 2nd Ave split cleanly into 1–5 distinct real storefront bays & consecutive addresses!
          const podiumH = h < 13 ? 4.5 : 5.4;
          const sfTex = storeSheets[(xi * 3 + zi * 5 + r * 2 + c) % storeSheets.length];
          const faceSpan = Math.max(bwSub, blSub);
          const faces1stWest = (xi === 4 && c === cols - 1);
          const faces1stEast = (xi === 5 && c === 0 && !isMedicalCampus);
          const faces2ndWest = (xi === 3 && c === cols - 1);
          const faces2ndEast = (xi === 4 && c === 0);
          const isM15AveFront = (faces1stWest || faces1stEast || faces2ndWest || faces2ndEast) && zi >= 1 && zi <= 43;

          if (isM15AveFront) {
            // Dark architectural stone/granite podium core (side walls still show recessed storefronts)
            addB(gx, 0.16 + podiumH * 0.5, gz, 0, bwSub - 0.12, podiumH, blSub, 0.32, 0.33, 0.36, 0, sfTex, Math.max(1, Math.round(faceSpan / 10)), 1, 0.44);
            addR(gx, 0.16 + podiumH + 0.25, gz, 0, 0, 0, bwSub + 0.55, 0.52, blSub + 0.55, 0.44, 0.44, 0.46, 0, TEX.SOLID, 1, 1, 0.58);

            const aveIdx = (faces1stWest || faces1stEast) ? 4 : 3;
            const side = (faces1stWest || faces2ndWest) ? -1 : 1; // -1 = West/odd, +1 = East/even
            const faceDir = -side; // West side of avenue faces East (+1); East side faces West (-1)
            const wallX = gx + faceDir * (bwSub * 0.5);
            // Single buildings frequently hold 2–5 distinct street addresses across their ground floor!
            const baseBays = clamp(Math.round(blSub / 8.8), 1, 5);
            const cl = NYC_OPEN_DATA.multiAddrClusters[`${aveIdx}_${blockStNum}_${side}`];
            const numBays = (cl && !usedBlockClusters.has(`${aveIdx}_${blockStNum}_${side}`))
              ? clamp(Math.max(baseBays, cl.slots.length), 2, 5)
              : baseBays;
            const bayLen = blSub / numBays;
            const picked = pickBuildingStorefronts(aveIdx, blockStNum, side, numBays, xi * 97 + zi * 31 + r * 11 + c * 5);

            for (let bi = 0; bi < numBays; bi++) {
              const bzBay = (gz - blSub * 0.5) + (bi + 0.5) * bayLen;
              addStorefrontBay(wallX, bzBay, bayLen, podiumH, faceDir, picked.slots[bi], true, zi * 13 + r * 7 + bi * 3);
            }
            // Live HUD Passing Ticker: shows real multi-address building range + individual storefronts + PLUTO floors/year!
            plutoLandmarks.push({ x: wallX, z: gz, text: formatMultiAddrLandmark(pRec, aveIdx, side, picked.slots, picked.clusterRange) });
          } else {
            addB(gx, 0.16 + podiumH * 0.5, gz, 0, bwSub, podiumH, blSub, 0.96, 0.96, 0.98, 0, sfTex, Math.max(1, Math.round(faceSpan / 8.5)), 1, 0.36);
            if (isNearCorridor) {
              addR(gx, 0.16 + podiumH + 0.25, gz, 0, 0, 0, bwSub + 0.55, 0.52, blSub + 0.55, 0.44, 0.44, 0.46, 0, TEX.SOLID, 1, 1, 0.58);
              const awCol = [[0.68,0.14,0.14],[0.06,0.42,0.30],[0.10,0.25,0.58],[0.58,0.32,0.10]][(xi + zi + c + r) % 4];
              if (c === 0) addR(gx - bwSub * 0.5 - 0.56, 3.62, gz, 0, 0, 0.42, 1.38, 0.16, blSub * 0.82, awCol[0], awCol[1], awCol[2], 0, TEX.SOLID, 1, 1, 0.58);
              if (c === cols - 1) addR(gx + bwSub * 0.5 + 0.56, 3.62, gz, 0, 0, -0.42, 1.38, 0.16, blSub * 0.82, awCol[0], awCol[1], awCol[2], 0, TEX.SOLID, 1, 1, 0.58);
              if (pRec && pRec[3] && (c === 0 || c === cols - 1)) {
                plutoLandmarks.push({ x: gx, z: gz, text: `NYC PLUTO • ${pRec[3]} • ${pRec[0]} FL (${pRec[1]})` });
              }
            }
          }

          // Crosstown E 14th St & E 57th St high-res storefront bays (facing the M15 SBS turnaround legs!)
          if (xi === 4 && ((zi === 43 && r + spanR === rows) || (zi === 1 && r === 0))) {
            const isE14 = (zi === 43);
            const faceZ = isE14 ? (gz + blSub * 0.5) : (gz - blSub * 0.5);
            const dirZ = isE14 ? 1 : -1;
            const ctBays = Math.max(1, Math.round(bwSub / 9.5));
            const ctLen = bwSub / ctBays;
            for (let bi = 0; bi < ctBays; bi++) {
              const bxBay = (gx - bwSub * 0.5) + (bi + 0.5) * ctLen;
              const ctSf = isE14 ? (c === 2 ? 3 : (c === 1 ? 4 : (bi % 2 ? 0 : 1))) : (c === 2 ? 37 : (c === 1 ? 38 : 40));
              addB(bxBay, 0.16 + podiumH * 0.5, faceZ + dirZ * 0.14, 0, ctLen - 0.32, podiumH, 0.34, 0.98, 0.98, 1.0, 0, storeTexCode(ctSf), 1, 1, 0.34);
            }
          }

          // Main Tower Shaft: Mix of Smooth Elliptical Glass Towers, Beveled Modern Skyscrapers, and Classic Masonry!
          const shaftH = Math.max(3.8, h - podiumH);
          const uRep = Math.max(1, Math.round(faceSpan / 8.5)), vRep = Math.max(1, Math.round(shaftH / 10.5));
          const isGlassTower = (tex === TEX.GLASS_BLUE || tex === TEX.GLASS_BRONZE);
          const isCurvedCylTower = isNearCorridor && isGlassTower && h > 42 && (Math.max(bwSub, blSub) / Math.min(bwSub, blSub) < 1.55) && ((xi * 7 + zi * 3 + c + r) % 5 === 0);
          const isBeveledTower = !isCurvedCylTower && (isGlassTower || (isNearCorridor && tex === TEX.ART_DECO));

          if (isCurvedCylTower) {
            // Sleek Curved Elliptical / Cylindrical Glass High-Rise (20 smooth facets + glowing curved crown!)
            addC(gx, 0.16 + podiumH + shaftH * 0.5, gz, 0, 0, 0, bwSub * 0.96, shaftH, blSub * 0.96, tint[0], tint[1], tint[2], 0, tex, Math.max(4, uRep * 2), vRep, rough);
            addC(gx, 0.16 + h + 0.36, gz, 0, 0, 0, bwSub * 0.98, 0.72, blSub * 0.98, tint[0] * 0.78, tint[1] * 0.82, tint[2] * 0.88, 0.10, TEX.SOLID, 1, 1, 0.25);
          } else if (isBeveledTower) {
            // Sculpted Beveled Modern Skyscraper catching warm curved edge rim light!
            addR(gx, 0.16 + podiumH + shaftH * 0.5, gz, 0, 0, 0, bwSub * 0.96, shaftH, blSub * 0.96, tint[0], tint[1], tint[2], 0, tex, uRep, vRep, rough);
            addR(gx, 0.16 + h + 0.30, gz, 0, 0, 0, bwSub + 0.44, 0.66, blSub + 0.44, tint[0] * 0.66, tint[1] * 0.66, tint[2] * 0.68, 0, TEX.SOLID, 1, 1, 0.48);
          } else {
            addB(gx, 0.16 + podiumH + shaftH * 0.5, gz, 0, bwSub * 0.96, shaftH, blSub * 0.96, tint[0], tint[1], tint[2], 0, tex, uRep, vRep, rough);
            addR(gx, 0.16 + h + 0.30, gz, 0, 0, 0, bwSub + 0.48, 0.66, blSub + 0.48, tint[0] * 0.62, tint[1] * 0.62, tint[2] * 0.62, 0, TEX.SOLID, 1, 1, 0.55);
          }

          // Penthouse Setback / Curved Crown / Spire / Rooftop Cedar Water Tower with Conical Roof!
          if (h > 40 && rand() > 0.38) {
            const setH = randRange(10, 22);
            if (isCurvedCylTower) {
              addC(gx, 0.16 + h + setH * 0.5, gz, 0, 0, 0, bwSub * 0.68, setH, blSub * 0.68, tint[0], tint[1], tint[2], 0, tex, Math.max(3, uRep), Math.max(1, Math.round(setH / 10.5)), rough);
              addS(gx, 0.16 + h + setH + 0.4, gz, 0, bwSub * 0.64, 5.2, blSub * 0.64, tint[0] * 0.92, tint[1] * 0.95, tint[2], 0.18, TEX.SOLID, 1, 1, 0.16);
            } else {
              addR(gx, 0.16 + h + setH * 0.5, gz, 0, 0, 0, bwSub * 0.66, setH, blSub * 0.66, tint[0], tint[1], tint[2], 0, tex, Math.max(1, uRep - 1), Math.max(1, Math.round(setH / 10.5)), rough);
              if (tex === TEX.ART_DECO && isNearCorridor && h > 56) {
                // Sculpted stepped Art Deco pyramidal crown!
                addK(gx, 0.16 + h + setH + 4.5, gz, 0, bwSub * 0.58, 9.0, blSub * 0.58, 0.88, 0.90, 0.94, 0.24, TEX.SOLID, 1, 1, 0.20);
              }
            }
            if (h > 72 && isNearCorridor) {
              addK(gx, 0.16 + h + setH + 9, gz, 0, 0.95, 18, 0.95, 0.85, 0.88, 0.92, 0.35, TEX.SOLID, 1, 1, 0.22);
              addS(gx, 0.16 + h + setH + 18.2, gz, 0, 0.78, 0.78, 0.78, 1.0, 0.16, 0.12, 2.4, TEX.SOLID, 1, 1, 0.15);
            }
          } else if (isNearCorridor && (tex === TEX.BRICK_BROWNSTONE || tex === TEX.PREWAR_TAN) && (zi + c + r) % 3 === 0) {
            // Authentic Iconic Manhattan Rooftop Cedar Water Tower with Peaked Conical Roof!
            const wx = gx - bwSub * 0.22, wz = gz + blSub * 0.18;
            addC(wx, 0.16 + h + 1.2, wz, 0, 0, 0, 0.35, 2.4, 0.35, 0.22, 0.23, 0.25, 0, TEX.SOLID, 1, 1, 0.7);
            addC(wx, 0.16 + h + 3.4, wz, 0, 0, 0, 2.5, 2.9, 2.5, 0.48, 0.34, 0.22, 0, TEX.SOLID, 1, 1, 0.82);
            addK(wx, 0.16 + h + 5.55, wz, 0, 2.85, 1.55, 2.85, 0.36, 0.26, 0.18, 0, TEX.SOLID, 1, 1, 0.82);
          }
          r += spanR;
        }
      }

      // NYC Street Tree Census Trees & Citi Bike Docks along corridor sidewalks (4 evenly spaced trees per 78m block!)
      if (!isPerimeter && xi >= 2) {
        for (const side of [-1, 1]) {
          const tx = side < 0 ? (bx0 + 1.65) : (bx1 - 1.65);
          for (const f of [-0.36, -0.12, 0.12, 0.36]) {
            const tz = bCz + f * bl;
            let nearStop = false;
            for (const stp of ROUTE_STOPS) if (Math.hypot(tx - stp.x, tz - stp.z) < 14) { nearStop = true; break; }
            if (nearStop) continue;
            let nearShed = false;
            for (const sh of activeSheds) if (Math.abs(tx - sh.sx) < 4.5 && Math.abs(tz - sh.sz) < sh.lenZ * 0.5 + 3.0) { nearShed = true; break; }
            if (nearShed) continue;
            if (f < -0.3 && (xi + zi) % 5 === 0 && side === -1 && xi >= 3) addCitiBikeDock(tx, tz, 0);
            else addTree(tx, tz, randRange(0.88, 1.16));
          }
        }
      }

      buildingColliders.push({ x0: bCx - lotW * 0.5, x1: bCx + lotW * 0.5, z0: bCz - lotL * 0.5, z1: bCz + lotL * 0.5 });
    }
  }

  // 4B. REAL NYC DOB ACTIVE SIDEWALK SHEDS / SCAFFOLDING (ipu4-2q9a) along 1st & 2nd Ave!
  for (const sh of activeSheds) {
    addSidewalkShed(sh.sx, sh.sz, sh.lenZ, sh.addr);
  }

  // 4C. REAL NYC LinkNYC WI-FI KIOSKS (s4kf-3yrf) along 1st & 2nd Ave!
  for (const lk of NYC_OPEN_DATA.linknyc) {
    const [aveIdx, zi, side, tPos] = lk;
    const ave = AVENUES[aveIdx];
    if (!ave || zi < 1 || zi >= zRows.length - 1) continue;
    const bz0 = zRows[zi] + STREETS[zi - 1].halfW + 5;
    const bz1 = zRows[zi + 1] - STREETS[zi].halfW - 5;
    const kz = lerp(bz0, bz1, clamp(tPos, 0.15, 0.85));
    const kx = ave.x + side * (ave.halfW + 1.55);
    let clash = false;
    for (const stp of ROUTE_STOPS) if (Math.hypot(kx - stp.x, kz - stp.z) < 11) { clash = true; break; }
    if (clash) continue;
    addLinkNYCKiosk(kx, kz, 0);
  }

  // 5. Sleek Sculpted MTA M15 SBS Shelters, Rounded Blue Off-Board SBS Fare Kiosks, Benches & Curb Paint
  for (let i = 0; i < ROUTE_STOPS.length; i++) {
    const s = ROUTE_STOPS[i];
    const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    const sx = s.x + rx * 3.85, sz = s.z + rz * 3.85;

    addG(s.x + rx * 1.92, 0.14, s.z + rz * 1.92, s.yaw, 0.28, 0.18, 16.5, 0.96, 0.72, 0.06, 0, TEX.SOLID, 1, 1, 0.55);
    // Curved cantilevered NYC JCDecaux glass-and-steel bus shelter roof & posts
    addR(sx, 2.88, sz, s.yaw, 0, 0.08, 2.25, 0.16, 5.7, 0.14, 0.17, 0.22, 0, TEX.SOLID, 1, 1, 0.24);
    addC(sx + rx * 0.82 + fx * 2.5, 1.50, sz + rz * 0.82 + fz * 2.5, 0, 0, 0, 0.12, 2.7, 0.12, 0.30, 0.34, 0.40, 0, TEX.SOLID, 1, 1, 0.28);
    addC(sx + rx * 0.82 - fx * 2.5, 1.50, sz + rz * 0.82 - fz * 2.5, 0, 0, 0, 0.12, 2.7, 0.12, 0.30, 0.34, 0.40, 0, TEX.SOLID, 1, 1, 0.28);
    addR(sx + rx * 0.88, 1.52, sz + rz * 0.88, s.yaw, 0, 0, 0.10, 2.65, 5.2, 0.24, 0.36, 0.48, 0.10, TEX.SOLID, 1, 1, 0.08);
    addR(sx, 1.52, sz - fz * 2.6, s.yaw, 0, 0, 1.80, 2.45, 0.26, 0.96, 0.98, 1.0, 0.65, TEX.BILLBOARD, 1, 1, 0.20);
    addR(sx + rx * 0.35, 0.62, sz + rz * 0.35, s.yaw, 0, 0, 0.55, 0.12, 3.2, 0.58, 0.62, 0.68, 0, TEX.SOLID, 1, 1, 0.30);

    for (const kOff of [-4.4, 4.4]) {
      const kx = s.x + rx * 3.45 + fx * kOff, kz = s.z + rz * 3.45 + fz * kOff;
      addR(kx, 1.05, kz, s.yaw, 0, 0, 0.74, 1.85, 0.64, 0.02, 0.26, 0.74, 0.10, TEX.SOLID, 1, 1, 0.24);
      addR(kx - rx * 0.38, 1.28, kz - rz * 0.38, s.yaw, 0, 0, 0.07, 0.56, 0.44, 0.38, 0.88, 1.0, 1.1, TEX.SOLID, 1, 1, 0.12);
    }

    const px = s.x + rx * 2.55 + fx * 6.6, pz = s.z + rz * 2.55 + fz * 6.6;
    addC(px, 1.88, pz, 0, 0, 0, 0.12, 3.5, 0.12, 0.65, 0.68, 0.72, 0, TEX.SOLID, 1, 1, 0.35);
    addB(px, 3.12, pz, s.yaw, 0.64, 1.04, 0.07, 1, 1, 1, 0, TEX.SIGN_BUSSTOP, 1, 1, 0.25);
  }

  // 6. Double-parked NYC Sculpted Delivery Vans
  for (const h of parkedHazards) {
    const fx = -Math.sin(h.yaw), fz = -Math.cos(h.yaw), rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw);
    addR(h.x - fx * 0.65, 1.78, h.z - fz * 0.65, h.yaw, 0, 0, 2.26, 2.38, 4.45, 0.90, 0.92, 0.95, 0, TEX.SOLID, 1, 1, 0.38);
    addR(h.x - fx * 0.65, 1.78, h.z - fz * 0.65, h.yaw, 0, 0, 2.30, 0.32, 4.35, 0.16, 0.34, 0.68, 0, TEX.SOLID, 1, 1, 0.30);
    addR(h.x + fx * 2.1, 1.16, h.z + fz * 2.1, h.yaw, 0, 0, 2.14, 1.32, 1.82, 0.86, 0.88, 0.92, 0, TEX.SOLID, 1, 1, 0.28);
    addR(h.x + fx * 2.12, 1.72, h.z + fz * 2.12, h.yaw, -0.28, 0, 2.02, 0.72, 1.48, 0.07, 0.13, 0.21, 0, TEX.SOLID, 1, 1, 0.06);
    for (const sx of [-1.05, 1.05]) for (const sz of [-1.85, 1.85]) {
      addC(h.x + rx * sx + fx * sz, 0.44, h.z + rz * sx + fz * sz, h.yaw, 0, PI * 0.5, 0.86, 0.34, 0.86, 0.10, 0.11, 0.13, 0, TEX.SOLID, 1, 1, 0.88);
    }
  }

  renderer.uploadStaticGeometry(gBox, ng, sBox, nb, sCyl, nc, sSph, ns, sCone, nk, sRBox, nr);
}
