import { PI, TWO_PI, clamp } from "../math.js";
import {
  AVENUES, BLOCK_STEP, Z_TOP, WORLD_Z_HALF, streetZ, STREETS,
  ROUTE_STOPS, ROUTE_POLY, buildingColliders, intersections, mapSheds, parkedHazards
} from "../city/corridor.js";
import { routeState } from "../route.js";
import { formatDistUS } from "./hud-utils.js";

export const mmCanvas = document.getElementById('minimap');
const mmCtx = mmCanvas.getContext('2d');
export const mmWrap = document.getElementById('minimap-wrap');
const mmNavText = document.getElementById('mm-nav-text');
export const mmState = {
  headingUp: true,
  zoomIdx: 0, // 0 = 1x, 1 = 1.6x, 2 = ALL
  zooms: [
    { label: '1×', scale: 1.25 },
    { label: '1.6×', scale: 1.95 },
    { label: 'ALL', scale: 0.122 },
  ],
  expanded: false,
};

export function drawMinimap(bus, traffic, time = 0) {
  const w = mmCanvas.width, h = mmCanvas.height, ctx = mmCtx;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#070d18';
  ctx.fillRect(0, 0, w, h);

  const isOverview = mmState.expanded || mmState.zoomIdx === 2;
  const scale = mmState.expanded ? 0.122 : mmState.zooms[mmState.zoomIdx].scale;
  const rot = (mmState.headingUp && !isOverview) ? bus.yaw : 0;
  const anchorX = w * 0.5;
  const anchorY = isOverview ? h * 0.50 : (mmState.headingUp ? h * 0.60 : h * 0.52);
  const focusX = isOverview ? 120 : bus.x;
  const focusZ = isOverview ? 0 : bus.z;
  const zSpan = WORLD_Z_HALF + 80;

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(rot);
  ctx.translate(-focusX * scale, -focusZ * scale);

  // 1. East River water body + shoreline glow
  const riverGrad = ctx.createLinearGradient(234 * scale, 0, 420 * scale, 0);
  riverGrad.addColorStop(0, '#0c3b68');
  riverGrad.addColorStop(1, '#072240');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(234 * scale, -zSpan * scale, 480 * scale, zSpan * 2 * scale);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(234 * scale, -zSpan * scale);
  ctx.lineTo(234 * scale, zSpan * scale);
  ctx.stroke();

  // 2. Real Manhattan Park & Campus Footprints (UN HQ E 42–48, StuyTown E 14–23, Queensboro)
  ctx.fillStyle = 'rgba(22, 101, 52, 0.45)';
  ctx.fillRect(178 * scale, streetZ(48) * scale, 52 * scale, (streetZ(42) - streetZ(48)) * scale);
  ctx.fillRect(178 * scale, streetZ(23) * scale, 52 * scale, (streetZ(14) - streetZ(23)) * scale);
  ctx.fillRect(178 * scale, (Z_TOP - 84) * scale, 52 * scale, 76 * scale);

  // 3. City block footprints (culled to visible Z window in street zoom for fast 60 FPS!)
  const visHalfZ = (h * 0.85) / scale;
  ctx.fillStyle = '#111c2e';
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
  ctx.lineWidth = isOverview ? 0.6 : 1.2;
  for (let i = 0; i < buildingColliders.length; i++) {
    const b = buildingColliders[i];
    if (!isOverview && (b.z1 < focusZ - visHalfZ || b.z0 > focusZ + visHalfZ)) continue;
    ctx.fillRect(b.x0 * scale, b.z0 * scale, (b.x1 - b.x0) * scale, (b.z1 - b.z0) * scale);
    if (!isOverview) ctx.strokeRect(b.x0 * scale, b.z0 * scale, (b.x1 - b.x0) * scale, (b.z1 - b.z0) * scale);
  }

  // 4. All 5 Avenues & ALL 44 Cross-Streets asphalt
  ctx.fillStyle = '#1e293b';
  for (const a of AVENUES) ctx.fillRect((a.x - a.halfW) * scale, -WORLD_Z_HALF * scale, a.halfW * 2 * scale, WORLD_Z_HALF * 2 * scale);
  for (const s of STREETS) {
    if (!isOverview && Math.abs(s.z - focusZ) > visHalfZ) continue;
    ctx.fillStyle = s.major ? '#263449' : '#1b2638';
    ctx.fillRect(-235 * scale, (s.z - s.halfW) * scale, 470 * scale, Math.max(1.2, s.halfW * 2 * scale));
  }

  // 5. Dedicated crimson BUS ONLY lanes
  ctx.fillStyle = 'rgba(220, 38, 38, 0.72)';
  for (const a of AVENUES) ctx.fillRect((a.x + a.busLaneOff - 2) * scale, -WORLD_Z_HALF * scale, Math.max(1.4, 4 * scale), WORLD_Z_HALF * 2 * scale);
  for (const s of STREETS) {
    if (!s.twoWay) continue;
    ctx.fillRect(-230 * scale, (s.z + s.busLanePos - 2) * scale, 460 * scale, Math.max(1.2, 4 * scale));
    ctx.fillRect(-230 * scale, (s.z + s.busLaneNeg - 2) * scale, 460 * scale, Math.max(1.2, 4 * scale));
  }

  // 6. Real NYC DOB Active Sidewalk Scaffolding Sheds (emerald strips)
  ctx.fillStyle = '#16a34a';
  for (let i = 0; i < mapSheds.length; i++) {
    const sh = mapSheds[i];
    if (!isOverview && Math.abs(sh.sz - focusZ) > visHalfZ) continue;
    ctx.fillRect((sh.sx - 1.9) * scale, (sh.sz - sh.lenZ * 0.5) * scale, Math.max(2.0, 3.8 * scale), Math.max(3.0, sh.lenZ * scale));
  }

  // 7. M15 SBS Route Polyline (outer glow + crisp sky-blue stroke + animated flow dashes)
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.lineWidth = isOverview ? 7 : 10;
  ctx.beginPath();
  ROUTE_POLY.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt[0] * scale, pt[1] * scale) : ctx.lineTo(pt[0] * scale, pt[1] * scale));
  ctx.closePath(); ctx.stroke();

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = isOverview ? 2.6 : 3.4;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([7, 13]);
  ctx.lineDashOffset = -(time * 28);
  ctx.stroke();
  ctx.restore();

  // 8. Double-parked bus-lane delivery truck hazards (amber diamonds)
  for (const hz of parkedHazards) {
    if (!isOverview && Math.abs(hz.z - focusZ) > visHalfZ) continue;
    ctx.save();
    ctx.translate(hz.x * scale, hz.z * scale);
    ctx.fillStyle = '#f59e0b'; ctx.strokeStyle = '#090f1a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -4.5); ctx.lineTo(4.5, 0); ctx.lineTo(0, 4.5); ctx.lineTo(-4.5, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 9. Live Intersection Traffic Signals (every intersection in zoom; major intersections in full overview)
  for (const inter of intersections) {
    if (isOverview && !STREETS[inter.stIdx].major) continue;
    if (!isOverview && Math.abs(inter.z - focusZ) > visHalfZ) continue;
    const col = inter.nsState === 'GREEN' ? '#34d399' : inter.nsState === 'YELLOW' ? '#fbbf24' : '#f87171';
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(inter.x * scale, inter.z * scale, isOverview ? 2.6 : 3.4, 0, TWO_PI); ctx.fill();
  }

  // 10. Live Oriented AI Traffic Vehicles
  for (let i = 0; i < traffic.length; i++) {
    const c = traffic[i];
    if (c.active === false) continue;
    if (!isOverview && Math.abs(c.z - focusZ) > visHalfZ) continue;
    ctx.save();
    ctx.translate(c.x * scale, c.z * scale);
    ctx.rotate(-c.yaw);
    const szM = isOverview ? 0.65 : 1.0;
    if (c.kind === 'fdny') {
      ctx.fillStyle = (Math.floor(time * 8) % 2 === 0) ? '#ef4444' : '#38bdf8';
      ctx.fillRect(-3.0 * szM, -5.2 * szM, 6.0 * szM, 10.4 * szM);
    } else if (c.kind === 'taxi') {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(-2.4 * szM, -4.0 * szM, 4.8 * szM, 8.0 * szM);
    } else if (c.kind === 'aibus') {
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(-2.8 * szM, -6.2 * szM, 5.6 * szM, 12.4 * szM);
    } else {
      ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
      ctx.fillRect(-2.1 * szM, -3.5 * szM, 4.2 * szM, 7.0 * szM);
    }
    ctx.restore();
  }

  // Helper to draw upright horizontal pill label in rotated map coordinates
  const drawMapLabel = (wx, wz, text, color = 'rgba(226, 232, 240, 0.85)', fontSize = 11, bg = 'rgba(7, 13, 24, 0.72)') => {
    ctx.save();
    ctx.translate(wx * scale, wz * scale);
    ctx.rotate(-rot);
    ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`;
    const tw = ctx.measureText(text).width;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(-tw * 0.5 - 4, -fontSize * 0.62, tw + 8, fontSize + 3);
    }
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  // 11. Upright Street, Avenue & Landmark Labels — EVERY street labeled in street zoom!
  const aveShort = ['PARK', 'LEX', '3RD AVE', '2ND AVE', '1ST AVE'];
  const aveTiny  = ['PK', 'LX', '3RD', '2ND', '1ST'];
  for (let i = 0; i < AVENUES.length; i++) {
    const a = AVENUES[i];
    const highlight = i >= 3 ? '#e2e8f0' : 'rgba(148, 163, 184, 0.78)';
    if (isOverview) {
      if (i >= 2) drawMapLabel(a.x, Z_TOP - 82, aveTiny[i], highlight, 9);
    } else {
      const nearestBlockZ = Math.round(focusZ / (BLOCK_STEP * 2)) * (BLOCK_STEP * 2);
      drawMapLabel(a.x, nearestBlockZ - 39, aveShort[i], highlight, 10.5);
      drawMapLabel(a.x, nearestBlockZ + 117, aveShort[i], highlight, 10.5);
    }
  }
  for (let i = 0; i < STREETS.length; i++) {
    const s = STREETS[i];
    if (isOverview) {
      if (s.major || s.num === 49) drawMapLabel(126, s.z, `E ${s.num}`, '#e2e8f0', 10);
    } else {
      if (Math.abs(s.z - focusZ) > visHalfZ) continue;
      drawMapLabel(126, s.z, `E ${s.num} ST`, s.major ? '#ffffff' : 'rgba(203, 213, 225, 0.84)', s.major ? 10.5 : 9.5);
    }
  }
  drawMapLabel(204, streetZ(45), 'UN HQ', '#86efac', 10, 'rgba(6, 78, 59, 0.75)');
  drawMapLabel(204, streetZ(18), 'STUYTOWN', '#86efac', 9.5, 'rgba(6, 78, 59, 0.75)');
  drawMapLabel(isOverview ? 390 : 268, isOverview ? 0 : focusZ, 'EAST RIVER', '#7dd3fc', 10.5, null);

  // 12. All 12 Numbered M15 SBS Stops + Animated Radar Pulse on Active Stop
  for (let i = 0; i < ROUTE_STOPS.length; i++) {
    const s = ROUTE_STOPS[i], active = i === routeState.stopIdx;
    const sx = s.x * scale, sz = s.z * scale;
    if (active) {
      const pulse = (time * (routeState.stopRequested ? 2.1 : 1.4)) % 1;
      ctx.strokeStyle = routeState.stopRequested ? `rgba(249, 115, 22, ${(1 - pulse) * 0.95})` : `rgba(56, 189, 248, ${(1 - pulse) * 0.85})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath(); ctx.arc(sx, sz, 9 + pulse * 18, 0, TWO_PI); ctx.stroke();
    }
    ctx.save();
    ctx.translate(sx, sz);
    ctx.rotate(-rot);
    ctx.fillStyle = active ? (routeState.stopRequested ? '#ea580c' : '#0284c7') : 'rgba(30, 41, 59, 0.92)';
    ctx.strokeStyle = active ? '#ffffff' : '#94a3b8';
    ctx.lineWidth = active ? 2.4 : 1.5;
    ctx.beginPath(); ctx.arc(0, 0, active ? 9.5 : 6.6, 0, TWO_PI); ctx.fill(); ctx.stroke();
    ctx.fillStyle = active ? '#ffffff' : '#cbd5e1';
    ctx.font = `800 ${active ? 10 : 8}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), 0, 0.5);
    ctx.restore();
  }

  // 13. Player Bus Marker
  ctx.save();
  ctx.translate(bus.x * scale, bus.z * scale);
  ctx.rotate(-bus.yaw);
  const coneGrad = ctx.createRadialGradient(0, -4, 2, 0, -4, 44);
  coneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
  coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath(); ctx.moveTo(0, -2); ctx.arc(0, -2, 44, -PI * 0.72, -PI * 0.28); ctx.closePath(); ctx.fill();

  ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9.5, 10); ctx.lineTo(0, 5.5); ctx.lineTo(-9.5, 10); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();

  ctx.restore();

  // 14. Off-screen Next Stop Edge Beacon
  const activeStop = ROUTE_STOPS[routeState.stopIdx];
  const dxS = (activeStop.x - focusX) * scale, dzS = (activeStop.z - focusZ) * scale;
  const cosR = Math.cos(rot), sinR = Math.sin(rot);
  const scrX = anchorX + dxS * cosR - dzS * sinR;
  const scrY = anchorY + dxS * sinR + dzS * cosR;
  if (scrX < 18 || scrX > w - 18 || scrY < 18 || scrY > h - 18) {
    const ang = Math.atan2(scrY - anchorY, scrX - anchorX);
    const ex = clamp(anchorX + Math.cos(ang) * (w * 0.45), 18, w - 18);
    const ey = clamp(anchorY + Math.sin(ang) * (h * 0.45), 18, h - 18);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang + PI * 0.5);
    ctx.fillStyle = '#38bdf8'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(-7, 7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 15. Subtle Inner Vignette
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.36, w * 0.5, h * 0.5, w * 0.56);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(3, 7, 16, 0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // 16. Live Rotating Compass Rose
  ctx.save();
  ctx.translate(w - 28, 28);
  ctx.fillStyle = 'rgba(8, 14, 24, 0.82)'; ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, TWO_PI); ctx.fill(); ctx.stroke();
  ctx.rotate(rot);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(4, -2); ctx.lineTo(-4, -2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(4, 2); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill();
  ctx.rotate(-rot);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 9.5px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, 0.5);
  ctx.restore();

  // 17. Dynamic Scale Bar (True US Imperial scale matching NYC MPH)
  const barCfg = scale > 1.7 ? { m: 30.48, lbl: '100 ft' } : scale > 1.0 ? { m: 60.96, lbl: '200 ft' } : { m: 804.67, lbl: '0.5 mi' };
  const barPx = barCfg.m * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 24, 0.72)';
  ctx.fillRect(10, h - 26, barPx + 14, 17);
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(17, h - 14); ctx.lineTo(17, h - 18);
  ctx.moveTo(17, h - 14); ctx.lineTo(17 + barPx, h - 14);
  ctx.moveTo(17 + barPx, h - 14); ctx.lineTo(17 + barPx, h - 18);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0'; ctx.font = '700 10px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(barCfg.lbl, 17 + barPx * 0.5, h - 18);
  ctx.restore();

  // 18. Turn-by-Turn Nav Footer Text
  if (mmNavText) {
    const distM = Math.max(0, Math.hypot(bus.x - activeStop.x, bus.z - activeStop.z));
    const distStr = formatDistUS(distM);
    if (routeState.stopIdx === 6 && bus.x > 110) {
      mmNavText.textContent = `← TURN LEFT E 57TH • ${distStr}`;
    } else if (routeState.stopIdx === 0 && bus.x < 130) {
      mmNavText.textContent = `← TURN LEFT E 14TH • ${distStr}`;
    } else {
      const dirArrow = activeStop.yaw === 0 ? '↑ 1ST AVE' : '↓ 2ND AVE';
      mmNavText.textContent = distM < 10 ? `● DOCK STOP ${routeState.stopIdx + 1}` : `${dirArrow} • STOP ${routeState.stopIdx + 1} (${distStr})`;
    }
  }
}
