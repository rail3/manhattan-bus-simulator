import { PI, TWO_PI, clamp, lerp, rand, randRange, randInt } from "../math.js";
import { routeState } from "../route.js";

// =========================================================================
// 11B. LIVE MTA INTERIOR DOOR-CAM CCTV VIDEO FEED (PEOPLE BOARDING & EXITING)
// =========================================================================
const dcCanvas = document.getElementById('doorcam-canvas');
const dcCtx = dcCanvas ? dcCanvas.getContext('2d') : null;
export const dcState = {
  actors: [],
  seenPeds: new WeakSet(),
  omnyFlash: 0,
  prevBoarded: 0,
  inStagger: 0,
  outStagger: 0,
};

function rgbCss(arr, mult = 1.0, alpha = 1.0) {
  const r = Math.round(clamp(arr[0] * 255 * mult, 0, 255));
  const g = Math.round(clamp(arr[1] * 255 * mult, 0, 255));
  const b = Math.round(clamp(arr[2] * 255 * mult, 0, 255));
  return alpha < 0.999 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
}

export function syncDoorCamActors(dt, bus, pedSys) {
  if (!bus.doorsOpen && bus.doorAnim <= 0.04) {
    dcState.actors.length = 0;
    dcState.omnyFlash = 0;
    dcState.inStagger = 0;
    dcState.outStagger = 0;
    return;
  }
  dcState.inStagger = Math.max(0, dcState.inStagger - dt);
  dcState.outStagger = Math.max(0, dcState.outStagger - dt);

  // Spawn live video actors 1:1 for every real 3D boarding & exiting passenger in pedSys,
  // cleanly staggered into a realistic single-file NYC bus doorway stream!
  let batchIn = 0, batchOut = 0;
  for (let i = 0; i < pedSys.peds.length; i++) {
    const p = pedSys.peds[i];
    if (!p.alive) continue;
    if ((p.role === 'boarding' || p.role === 'alighting') && !dcState.seenPeds.has(p)) {
      dcState.seenPeds.add(p);
      const isIn = (p.role === 'boarding');
      let delay = 0;
      if (isIn) {
        delay = dcState.inStagger + batchIn * 0.34;
        batchIn++;
      } else {
        delay = dcState.outStagger + batchOut * 0.30;
        batchOut++;
      }
      const spd = isIn ? (0.34 + rand() * 0.09) : (0.38 + rand() * 0.10);
      dcState.actors.push({
        dir: isIn ? 'in' : 'out',
        t: -delay * spd,
        speed: spd,
        lane: (rand() - 0.5) * 0.62,
        coat: p.coat, skin: p.skin, hair: p.hair, pants: p.pants,
        hasBag: p.hasBag, bagCol: p.bagCol, scale: clamp(p.height / 1.74, 0.86, 1.14),
        phase: randRange(0, TWO_PI), tapped: false,
        scarf: rand() < 0.42,
        scarfCol: [[0.82, 0.18, 0.22], [0.92, 0.70, 0.16], [0.16, 0.52, 0.78], [0.85, 0.86, 0.90]][randInt(0, 3)],
      });
    }
  }
  if (batchIn > 0) dcState.inStagger = Math.min(1.6, dcState.inStagger + batchIn * 0.26);
  if (batchOut > 0) dcState.outStagger = Math.min(1.4, dcState.outStagger + batchOut * 0.24);

  if (routeState.boardedThisStop > dcState.prevBoarded) {
    dcState.omnyFlash = 1.0;
  }
  dcState.prevBoarded = routeState.boardedThisStop;
  dcState.omnyFlash = Math.max(0, dcState.omnyFlash - dt * 1.7);

  for (let i = dcState.actors.length - 1; i >= 0; i--) {
    const a = dcState.actors[i];
    a.t += a.speed * dt;
    if (a.t >= 0) a.phase += dt * 9.2;
    if (a.dir === 'in' && !a.tapped && a.t > 0.52) {
      a.tapped = true;
      dcState.omnyFlash = 1.0;
    }
    if (a.t > 1.14) dcState.actors.splice(i, 1);
  }
}

function drawDoorCamPerson(ctx, x, y, sc, a, facingIn, isWaiting = false) {
  const walk = isWaiting ? Math.sin(a.phase) * 0.12 : Math.sin(a.phase);
  const bob = isWaiting ? Math.sin(a.phase * 0.7) * 0.8 * sc : Math.abs(walk) * 3.8 * sc;
  const yy = y - bob;
  const dirSign = facingIn ? -1 : 1; // boarding walks right->left (-1), exiting walks left->right (+1)

  // Soft contact shadow on sidewalk / step / bus floor
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2 * sc, 17 * sc, 5.8 * sc, 0, 0, TWO_PI);
  ctx.fill();

  // Animated striding legs (back leg darker for depth)
  const legSpread = isWaiting ? 2.5 * sc : walk * 11.5 * sc;
  const backFootLift = isWaiting ? 0 : Math.max(0, -walk) * 4.5 * sc;
  const frontFootLift = isWaiting ? 0 : Math.max(0, walk) * 4.5 * sc;
  ctx.lineCap = 'round';
  ctx.lineWidth = 7.4 * sc;
  // Back leg
  ctx.strokeStyle = rgbCss(a.pants, 0.74);
  ctx.beginPath();
  ctx.moveTo(x - 4 * sc, yy - 35 * sc);
  ctx.lineTo(x - 4 * sc - legSpread, y - backFootLift);
  ctx.stroke();
  // Back shoe
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(x - 4 * sc - legSpread + dirSign * 2 * sc, y - backFootLift + 1 * sc, 6 * sc, 2.8 * sc, 0, 0, TWO_PI);
  ctx.fill();

  // Front leg
  ctx.strokeStyle = rgbCss(a.pants, 0.98);
  ctx.beginPath();
  ctx.moveTo(x + 4 * sc, yy - 35 * sc);
  ctx.lineTo(x + 4 * sc + legSpread, y - frontFootLift);
  ctx.stroke();
  // Front shoe
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(x + 4 * sc + legSpread + dirSign * 2 * sc, y - frontFootLift + 1 * sc, 6 * sc, 2.8 * sc, 0, 0, TWO_PI);
  ctx.fill();

  // Backpack / messenger tote behind shoulder
  if (a.hasBag) {
    const bx = facingIn ? x + 8 * sc : x - 18 * sc;
    ctx.fillStyle = rgbCss(a.bagCol, 0.92);
    ctx.beginPath();
    ctx.roundRect(bx, yy - 64 * sc, 12 * sc, 25 * sc, 4.5 * sc);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 1.2 * sc;
    ctx.stroke();
  }

  // Back arm swinging naturally
  ctx.lineWidth = 6.2 * sc;
  ctx.strokeStyle = rgbCss(a.coat, 0.72);
  const backHandX = x - dirSign * 9 * sc + walk * 9 * sc;
  const backHandY = yy - 38 * sc;
  ctx.beginPath();
  ctx.moveTo(x - dirSign * 8 * sc, yy - 63 * sc);
  ctx.lineTo(backHandX, backHandY);
  ctx.stroke();
  ctx.fillStyle = rgbCss(a.skin, 0.85);
  ctx.beginPath(); ctx.arc(backHandX, backHandY, 3 * sc, 0, TWO_PI); ctx.fill();

  // Layered torso / coat with crisp 2-tone 3/4 shading (zero per-person gradient allocation)
  ctx.fillStyle = rgbCss(a.coat, 0.96);
  ctx.beginPath();
  ctx.roundRect(x - 14 * sc, yy - 70 * sc, 28 * sc, 39 * sc, 9.5 * sc);
  ctx.fill();
  ctx.fillStyle = rgbCss(a.coat, 0.78);
  ctx.fillRect(facingIn ? x + 2 * sc : x - 13 * sc, yy - 67 * sc, 11 * sc, 33 * sc);

  // Coat placket / jacket zipper / lapel
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + dirSign * 2 * sc - 2 * sc, yy - 67 * sc, 4 * sc, 31 * sc);

  // Optional NYC commuter scarf
  if (a.scarf && a.scarfCol) {
    ctx.fillStyle = rgbCss(a.scarfCol, 0.96);
    ctx.beginPath();
    ctx.roundRect(x - 9 * sc, yy - 72 * sc, 18 * sc, 7 * sc, 3.5 * sc);
    ctx.fill();
  }

  // Neck + shaded head + hair cap
  ctx.fillStyle = rgbCss(a.skin, 0.88);
  ctx.fillRect(x - 3.5 * sc, yy - 75 * sc, 7 * sc, 6 * sc);
  ctx.fillStyle = rgbCss(a.skin, 1.0);
  ctx.beginPath();
  ctx.arc(x, yy - 83 * sc, 10.6 * sc, 0, TWO_PI);
  ctx.fill();
  // Subtle cheek/face shadow for 3D roundness
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.arc(x - dirSign * 3 * sc, yy - 82 * sc, 9.2 * sc, 0, TWO_PI);
  ctx.fill();
  // Hair cap
  ctx.fillStyle = rgbCss(a.hair, 1.0);
  ctx.beginPath();
  ctx.arc(x - dirSign * 1.2 * sc, yy - 86 * sc, 11.2 * sc, PI * 0.88, TWO_PI * 1.06);
  ctx.fill();

  // Front arm (reaches forward holding phone/card to tap OMNY when boarding!)
  const tapping = (facingIn && !isWaiting && a.t > 0.38 && a.t < 0.72);
  ctx.lineWidth = 6.4 * sc;
  ctx.strokeStyle = rgbCss(a.coat, 1.06);
  const fx0 = x + dirSign * 7 * sc, fy0 = yy - 62 * sc;
  const fx1 = tapping ? (x - 22 * sc) : (x + dirSign * 10 * sc - walk * 9.5 * sc);
  const fy1 = tapping ? (yy - 56 * sc) : (yy - 38 * sc);
  ctx.beginPath();
  ctx.moveTo(fx0, fy0);
  ctx.lineTo(fx1, fy1);
  ctx.stroke();
  ctx.fillStyle = rgbCss(a.skin, 1.0);
  ctx.beginPath(); ctx.arc(fx1, fy1, 3.2 * sc, 0, TWO_PI); ctx.fill();
  if (tapping) {
    // Contactless smartphone / OMNY card glowing softly
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(fx1 - 5 * sc, fy1 - 4 * sc, 6.5 * sc, 4 * sc);
  }
}

export function drawDoorCamVideo(time, { bus, pedSys, renderer, dom, doorCamAngle }) {
  if (!dcCtx || !dom.doorcamMonitor || !dom.doorcamMonitor.classList.contains('active')) return;
  const W = 640, H = 344;
  const ctx = dcCtx;
  ctx.save();
  ctx.scale(dcCanvas.width / W, dcCanvas.height / H);
  const tod = renderer.currentTod;
  const isRear = (doorCamAngle === 1);
  const openAmt = clamp(bus.doorAnim, 0, 1);
  const nf = tod.nightFactor;

  // Doorway perspective rectangle (angled wide-angle overhead CCTV framing)
  const doorL = isRear ? 218 : 272;
  const doorR = isRear ? 548 : 596;
  const doorT = 56, doorB = 266;

  // 1. EXTERIOR MANHATTAN STREETSCAPE SEEN THROUGH THE OPEN DOORWAY
  const skyG = ctx.createLinearGradient(0, doorT, 0, doorT + 140);
  skyG.addColorStop(0, rgbCss(tod.skyTop, 1.04));
  skyG.addColorStop(1, rgbCss(tod.skyHor, 1.04));
  ctx.fillStyle = skyG;
  ctx.fillRect(doorL - 6, doorT, (doorR - doorL) + 12, doorB - doorT);

  // Distant Manhattan sunlit/twilight brick & limestone buildings across the sidewalk
  const bldCol1 = nf > 0.5 ? '#1e293b' : '#7c3f2c';
  const bldCol2 = nf > 0.5 ? '#263248' : '#8d6e58';
  ctx.fillStyle = bldCol1;
  ctx.fillRect(doorL - 2, doorT + 8, (doorR - doorL) * 0.56, 134);
  ctx.fillStyle = bldCol2;
  ctx.fillRect(doorL + (doorR - doorL) * 0.54, doorT + 16, (doorR - doorL) * 0.48, 126);
  // Stone cornice band
  ctx.fillStyle = nf > 0.5 ? '#334155' : '#b8a99a';
  ctx.fillRect(doorL - 2, doorT + 8, (doorR - doorL) + 4, 5);
  ctx.fillRect(doorL - 2, doorT + 102, (doorR - doorL) + 4, 4);

  // Detailed mullioned Manhattan apartment windows
  for (let wx = doorL + 12; wx < doorR - 18; wx += 30) {
    for (let row = 0; row < 2; row++) {
      const wy = doorT + 22 + row * 38;
      const lit = ((wx + row * 17) % 3 !== 0) && nf > 0.32;
      ctx.fillStyle = lit ? 'rgba(253, 224, 130, 0.84)' : (nf > 0.45 ? 'rgba(30, 41, 59, 0.88)' : 'rgba(186, 230, 253, 0.58)');
      ctx.fillRect(wx, wy, 17, 26);
      ctx.strokeStyle = 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx, wy, 17, 26);
    }
  }

  // Sloped striped NYC deli/coffee awning & illuminated storefront window
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(doorL, doorT + 106, (doorR - doorL) * 0.58, 22);
  ctx.fillStyle = '#115e59';
  for (let ax = doorL + 10; ax < doorL + (doorR - doorL) * 0.58; ax += 22) {
    ctx.fillRect(ax, doorT + 106, 9, 22);
  }
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(doorL + (doorR - doorL) * 0.58, doorT + 106, (doorR - doorL) * 0.42, 22);
  // Warm shop glass & sidewalk shadow under awning
  ctx.fillStyle = nf > 0.35 ? 'rgba(254, 240, 170, 0.78)' : 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(doorL + 6, doorT + 130, (doorR - doorL) - 12, 46);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fillRect(doorL, doorT + 128, doorR - doorL, 7);

  // M15 SBS Blue Off-Board Fare Kiosk & Bus Stop Sign Pole on Curb
  const kx = doorR - 64, ky = doorT + 96;
  ctx.fillStyle = '#0369a1';
  ctx.beginPath(); ctx.roundRect(kx, ky, 34, 86, 5); ctx.fill();
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(kx + 4, ky + 6, 26, 12);
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(kx + 6, ky + 23, 22, 24);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(kx + 8, ky + 54, 18, 8);
  // Silver sign pole + M15 SBS blue disk
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(doorL + 16, doorT + 72, 4, 114);
  ctx.fillStyle = '#0284c7';
  ctx.beginPath(); ctx.roundRect(doorL + 8, doorT + 74, 22, 26, 4); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '800 7px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('M15', doorL + 19, doorT + 88);

  // Concrete Manhattan Sidewalk + Expansion Seams + Yellow Bus-Stop Curb
  const swGrad = ctx.createLinearGradient(0, doorT + 174, 0, doorB);
  swGrad.addColorStop(0, nf > 0.5 ? '#334155' : '#8592a3');
  swGrad.addColorStop(1, nf > 0.5 ? '#1e293b' : '#64748b');
  ctx.fillStyle = swGrad;
  ctx.fillRect(doorL - 6, doorT + 174, (doorR - doorL) + 12, doorB - (doorT + 174));
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)'; ctx.lineWidth = 1.2;
  for (let sx = doorL + 42; sx < doorR; sx += 58) {
    ctx.beginPath(); ctx.moveTo(sx, doorT + 174); ctx.lineTo(sx - 18, doorB); ctx.stroke();
  }
  ctx.fillStyle = '#eab308';
  ctx.fillRect(doorL - 6, doorB - 14, (doorR - doorL) + 12, 8);

  // Queued commuters visibly waiting outside on the sidewalk (synced with actual stop queue!)
  const waitingNow = routeState.inStopZone ? Math.min(6, pedSys.countWaitingAt(routeState.stopIdx)) : 0;
  for (let w = 0; w < waitingNow; w++) {
    const wx = doorL + 44 + w * 44;
    const wy = doorB - 15 + (w % 2) * 5;
    const col = pedSys.coatColors[(routeState.stopIdx * 3 + w) % pedSys.coatColors.length];
    const sk = pedSys.skinColors[(routeState.stopIdx + w) % pedSys.skinColors.length];
    const hr = pedSys.hairColors[(routeState.stopIdx + w) % pedSys.hairColors.length];
    drawDoorCamPerson(ctx, wx, wy, 0.64, {
      coat: col, skin: sk, hair: hr, pants: [0.14, 0.17, 0.24],
      hasBag: w % 2 === 0, bagCol: [0.22, 0.16, 0.12],
      phase: time * 2.1 + w * 1.3, t: 0, dir: 'in', scarf: w % 3 === 0, scarfCol: [0.85, 0.22, 0.26]
    }, true, true);
  }

  // 2. MTA NEW FLYER XCELSIOR INTERIOR CABIN (WIDE-ANGLE OVERHEAD CCTV PERSPECTIVE)
  // Left dark cabin wall with perspective side window + MTA route header panel
  const wallGrad = ctx.createLinearGradient(0, 0, doorL, 0);
  wallGrad.addColorStop(0, '#0f172a');
  wallGrad.addColorStop(0.65, '#1e293b');
  wallGrad.addColorStop(1, '#293548');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, doorL, H);
  // Perspective tinted left cabin window showing soft exterior sky/city tint
  ctx.fillStyle = nf > 0.45 ? 'rgba(30, 41, 59, 0.85)' : 'rgba(148, 163, 184, 0.34)';
  ctx.beginPath();
  ctx.moveTo(0, 74); ctx.lineTo(doorL - 28, 92);
  ctx.lineTo(doorL - 28, 168); ctx.lineTo(0, 178);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3; ctx.stroke();
  // MTA interior ad / route strip above window ("M15 SBS")
  ctx.fillStyle = '#0369a1';
  ctx.beginPath();
  ctx.moveTo(0, 56); ctx.lineTo(doorL - 24, 72);
  ctx.lineTo(doorL - 24, 88); ctx.lineTo(0, 72);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '800 9px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('M15 SBS • SELECT BUS', 14, 70);

  // Right interior bulkhead / farebox edge
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(doorR, 0, W - doorR, H);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(doorR + 4, 56, W - doorR - 4, doorB - 56);

  // Dark Slate Overhead Bus Ceiling Arch + Recessed LED Cove Strips (high contrast for CCTV HUD text!)
  const ceilGrad = ctx.createLinearGradient(0, 0, 0, 58);
  ceilGrad.addColorStop(0, '#090e1a');
  ceilGrad.addColorStop(0.7, '#1e293b');
  ceilGrad.addColorStop(1, '#334155');
  ctx.fillStyle = ceilGrad;
  ctx.fillRect(0, 0, W, 56);
  // Perspective ceiling ribs
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'; ctx.lineWidth = 1.5;
  for (let rx = 70; rx < W; rx += 95) {
    ctx.beginPath(); ctx.moveTo(rx, 0); ctx.lineTo(rx - 18, 56); ctx.stroke();
  }
  // Recessed warm LED ceiling light bars (no slow shadowBlur!)
  ctx.fillStyle = 'rgba(253, 230, 138, 0.16)';
  ctx.fillRect(24, 34, 178, 14);
  ctx.fillRect(doorL + 28, 34, (doorR - doorL) - 56, 14);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(32, 38, 162, 6);
  ctx.fillRect(doorL + 36, 38, (doorR - doorL) - 72, 6);

  // Overhead stainless grab rail + swaying yellow MTA hand straps!
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(18, 58, doorL - 32, 4);
  for (let st = 0; st < 3; st++) {
    const sx = 54 + st * 62;
    const sway = Math.sin(time * 2.2 + st * 1.4) * 3.5;
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, 62); ctx.lineTo(sx + sway, 84); ctx.stroke();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sx + sway, 90, 6.5, 0, TWO_PI); ctx.stroke();
  }

  // Perspective Dark Ribbed Transit Floor + Illuminated Multi-Step Entry Stepwell
  const flGrad = ctx.createLinearGradient(0, 236, 0, H);
  flGrad.addColorStop(0, '#1e293b');
  flGrad.addColorStop(0.55, '#131c2e');
  flGrad.addColorStop(1, '#090f1d');
  ctx.fillStyle = flGrad;
  ctx.beginPath();
  ctx.moveTo(0, 234); ctx.lineTo(doorL, 250); ctx.lineTo(doorL, doorB);
  ctx.lineTo(doorR, doorB); ctx.lineTo(W, 256); ctx.lineTo(W, H); ctx.lineTo(0, H);
  ctx.closePath(); ctx.fill();

  // Subtle ribbed transit rubber floor lines & warm doorway light spill on floor
  ctx.fillStyle = 'rgba(254, 243, 199, 0.08)';
  ctx.beginPath();
  ctx.moveTo(doorL, doorB); ctx.lineTo(doorR, doorB);
  ctx.lineTo(doorR + 30, H); ctx.lineTo(doorL - 85, H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)'; ctx.lineWidth = 1;
  for (let fy = 266; fy < H; fy += 10) {
    ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();
  }

  // Yellow "STAND BEHIND LINE" aisle stripe & ribbed yellow tactile stepwell strips!
  ctx.fillStyle = '#facc15';
  ctx.fillRect(doorL + 2, doorB - 3, doorR - doorL - 4, 8);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(doorL + 8, doorB + 14, doorR - doorL - 16, 6);
  // Diagonal "STAND BEHIND YELLOW LINE" stripe into cabin
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(doorL - 6, doorB + 6); ctx.lineTo(doorL - 56, H); ctx.stroke();

  // Molded 3D-shaded Royal-Blue MTA Seats & Seated Onboard Riders along the left cabin!
  const seatedVis = Math.min(4, Math.ceil(bus.passengers / 10));
  for (let s = 0; s < 4; s++) {
    const sy = 166 + s * 28;
    const sx = 14 + s * 34;
    const sw = 54, sh = 38;
    // Dark steel seat pedestal
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(sx + 6, sy + sh - 4, 8, 18);
    ctx.fillRect(sx + sw - 14, sy + sh - 4, 8, 18);
    // Molded royal-blue seatback + cushion gradient
    const sGrad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    sGrad.addColorStop(0, '#2563eb');
    sGrad.addColorStop(0.55, '#1d4ed8');
    sGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = sGrad;
    ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, 7); ctx.fill();
    // Stainless steel top grab bar on seatback
    ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(sx + 7, sy + 2); ctx.lineTo(sx + sw - 7, sy + 2); ctx.stroke();

    if (s < seatedVis) {
      const scCol = pedSys.coatColors[(s * 2 + 1) % pedSys.coatColors.length];
      const skCol = pedSys.skinColors[s % pedSys.skinColors.length];
      const hrCol = pedSys.hairColors[(s * 3 + 1) % pedSys.hairColors.length];
      const swayY = Math.sin(time * 1.5 + s * 1.7) * 1.2;
      // Seated rider shoulders/coat
      ctx.fillStyle = rgbCss(scCol, 0.94);
      ctx.beginPath(); ctx.roundRect(sx + 10, sy - 16 + swayY, 34, 30, 9); ctx.fill();
      // Collar detail
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(sx + 23, sy - 14 + swayY, 8, 12);
      // Head + hair cap
      ctx.fillStyle = rgbCss(skCol, 0.98);
      ctx.beginPath(); ctx.arc(sx + 27, sy - 25 + swayY, 9.2, 0, TWO_PI); ctx.fill();
      ctx.fillStyle = rgbCss(hrCol, 1.0);
      ctx.beginPath(); ctx.arc(sx + 27, sy - 28 + swayY, 9.5, PI * 0.92, TWO_PI * 1.08); ctx.fill();
    }
  }

  // 3. LIVE ANIMATED BOARDING & EXITING PASSENGERS (DEPTH-SORTED & STEPPING UP/DOWN!)
  const drawList = [];
  for (const a of dcState.actors) {
    if (a.t < 0 || a.t > 1.1) continue;
    let px, py, sc, facingIn;
    const midDoorX = (doorL + doorR) * 0.5;
    if (a.dir === 'in') {
      // Boarding: steps from Manhattan sidewalk UP onto the yellow stepwell, taps OMNY, walks into the cabin!
      const u = clamp(a.t, 0, 1);
      const startX = midDoorX + 52 + a.lane * 64;
      const endX = 92 + a.lane * 42;
      px = lerp(startX, endX, u);
      // Realistic two-step climb up into the bus floor!
      let stepY;
      if (u < 0.28) stepY = lerp(doorB - 14, doorB + 4, u / 0.28);
      else if (u < 0.52) stepY = lerp(doorB + 4, doorB + 22, (u - 0.28) / 0.24) - Math.sin(((u - 0.28) / 0.24) * PI) * 8;
      else stepY = lerp(doorB + 22, 338, (u - 0.52) / 0.48);
      py = stepY;
      sc = lerp(0.70, 1.32, u) * a.scale;
      facingIn = true;
    } else {
      // Exiting: walks from bus aisle DOWN the yellow stepwell and out onto the Manhattan sidewalk!
      const u = clamp(a.t, 0, 1);
      const startX = 112 + a.lane * 40;
      const endX = midDoorX + 78 + a.lane * 60;
      px = lerp(startX, endX, u);
      let stepY;
      if (u < 0.48) stepY = lerp(334, doorB + 20, u / 0.48);
      else if (u < 0.72) stepY = lerp(doorB + 20, doorB - 4, (u - 0.48) / 0.24) - Math.sin(((u - 0.48) / 0.24) * PI) * 6;
      else stepY = lerp(doorB - 4, doorB - 18, (u - 0.72) / 0.28);
      py = stepY;
      sc = lerp(1.28, 0.68, u) * a.scale;
      facingIn = false;
    }
    drawList.push({ a, px, py, sc, facingIn });
  }
  drawList.sort((u, v) => u.py - v.py);
  for (const it of drawList) drawDoorCamPerson(ctx, it.px, it.py, it.sc, it.a, it.facingIn, false);

  // 4. ANIMATED BI-FOLD GLASS BUS DOORS (SYNCED 1:1 TO bus.doorAnim!)
  const halfW = (doorR - doorL) * 0.5;
  const leafW = halfW * (1.0 - openAmt * 0.78);
  const drawLeaf = (lx, w) => {
    if (w < 5) return;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(lx, doorT, w, doorB - doorT);
    // Tinted transit door glass + diagonal reflection sheen
    const gx = lx + 6, gw = Math.max(0, w - 12), gh = doorB - doorT - 48;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.20)';
    ctx.fillRect(gx, doorT + 10, gw, gh);
    if (gw > 14) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.moveTo(gx + 3, doorT + 22); ctx.lineTo(gx + Math.min(gw - 4, 20), doorT + 10);
      ctx.lineTo(gx + Math.min(gw - 4, 34), doorT + 10); ctx.lineTo(gx + 3, doorT + 44);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
    ctx.strokeRect(lx + 1, doorT + 1, w - 2, doorB - doorT - 2);
    // Yellow NYC door safety decal stripe
    ctx.fillStyle = '#eab308';
    ctx.fillRect(lx + 4, doorB - 50, Math.max(0, w - 8), 7);
  };
  drawLeaf(doorL, leafW);
  drawLeaf(doorR - leafW, leafW);

  // 5. FOREGROUND MTA YELLOW GRAB POLES & GLOWING OMNY CONTACTLESS READER!
  const drawPole = (px, py0, pw, ph) => {
    const pg = ctx.createLinearGradient(px, 0, px + pw, 0);
    pg.addColorStop(0, '#a16207'); pg.addColorStop(0.45, '#fef08a'); pg.addColorStop(1, '#854d0e');
    ctx.fillStyle = pg;
    ctx.fillRect(px, py0, pw, ph);
  };
  drawPole(doorL - 10, 48, 11, H - 48);
  drawPole(doorR - 1, 48, 11, H - 48);
  if (isRear) {
    // Rear-door center grab stanchion + green touch-bar decal
    drawPole((doorL + doorR) * 0.5 - 5, 52, 9, 178);
    ctx.fillStyle = '#10b981';
    ctx.fillRect((doorL + doorR) * 0.5 - 4, 150, 7, 36);
  }

  // Glowing OMNY Contactless Fare Reader mounted on front doorway stanchion!
  if (!isRear) {
    const ox = doorL - 48, oy = 158;
    const go = dcState.omnyFlash > 0.08;
    // Soft ambient LED glow around reader when passenger taps!
    if (go) {
      const halo = ctx.createRadialGradient(ox + 21, oy + 22, 4, ox + 21, oy + 22, 46);
      halo.addColorStop(0, `rgba(16, 185, 129, ${0.42 * dcState.omnyFlash})`);
      halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(ox + 21, oy + 22, 46, 0, TWO_PI); ctx.fill();
    }
    // Reader bracket to yellow pole
    ctx.fillStyle = '#334155';
    ctx.fillRect(ox + 38, oy + 22, 12, 10);
    // OMNY housing
    ctx.fillStyle = '#090e1a';
    ctx.strokeStyle = go ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(ox, oy, 42, 58, 7); ctx.fill(); ctx.stroke();
    // Illuminated screen
    ctx.fillStyle = go ? '#10b981' : '#0284c7';
    ctx.beginPath(); ctx.roundRect(ox + 5, oy + 6, 32, 30, 4); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(go ? '✓ GO' : 'OMNY', ox + 21, oy + 25);
    ctx.fillStyle = go ? '#6ee7b7' : '#94a3b8';
    ctx.font = '700 7.5px system-ui, sans-serif';
    ctx.fillText(go ? 'PAID $2.90' : 'TAP HERE', ox + 21, oy + 49);
  }

  // 6. SUBTLE CCTV DOME-LENS VIGNETTE & TOP/BOTTOM CONTRAST SCRIM
  const topScrim = ctx.createLinearGradient(0, 0, 0, 42);
  topScrim.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  topScrim.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 42);

  const botScrim = ctx.createLinearGradient(0, H - 36, 0, H);
  botScrim.addColorStop(0, 'rgba(2, 6, 23, 0)');
  botScrim.addColorStop(1, 'rgba(2, 6, 23, 0.78)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, H - 36, W, 36);

  // Subtle rolling CCTV scan shimmer line
  const scanY = ((time * 58) % (H + 24)) - 12;
  ctx.fillStyle = 'rgba(186, 230, 253, 0.045)';
  ctx.fillRect(0, scanY, W, 6);

  // Subtle bus ID OSD tag
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MTA BUS #5412 • M15-SBS', W * 0.5, 22);
  ctx.restore();
}
