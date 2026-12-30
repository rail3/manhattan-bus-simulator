import { TWO_PI, rand } from "./math.js";
import { NYC_OPEN_DATA } from "./data/nyc-open-data.js";

export const TEX = {
  SOLID: 0,
  ASPHALT: 1,
  SIDEWALK: 2,
  BUSLANE: 3,
  GLASS_BLUE: 4,
  GLASS_BRONZE: 5,
  ART_DECO: 6,
  BRICK_BROWNSTONE: 7,
  PREWAR_TAN: 8,
  STOREFRONT: 9,
  BILLBOARD: 10,
  GRASS: 11,
  CROSSWALK: 12,
  BUS_SIDE: 13,
  BUS_FRONT: 14,
  TAXI_SIDE: 15,
  WATER: 16,
  STOREFRONT_1: 17,
  STOREFRONT_2: 18,
  STOREFRONT_3: 19,
  SIGN_ONEWAY_R: 20,
  SIGN_ONEWAY_L: 21,
  SIGN_BUSLANE: 22,
  SCAFFOLD_GREEN: 23,
  SIGN_SPEED25: 24,
  SIGN_DNE: 25,
  SIGN_BUSSTOP: 26,
  SIGN_ATLAS_BASE: 27,  // 13 layers (27..39) x 4 native 512x128 street blades = 52 slots (5 Avenues + 44 Streets)
  STORE_ATLAS_BASE: 40, // 32 layers (40..71) x 2 high-res 256x512 real Manhattan storefronts = 64 unique shops!
  COUNT: 72
};
export const signTexCode  = (slotIdx) => TEX.SIGN_ATLAS_BASE + Math.floor(slotIdx / 4) + (slotIdx % 4) * 0.25;
export const storeTexCode = (slotIdx) => {
  const idx = ((slotIdx % 64) + 64) % 64;
  return TEX.STORE_ATLAS_BASE + Math.floor(idx / 2) + (idx % 2) * 0.5;
};
export const aveSignTexCode = (ai) => signTexCode(ai);
export const stSignTexCode  = (si) => signTexCode(5 + si);

export function createTextureArray(gl) {
  const SIZE = 512;
  const c = document.createElement('canvas');
  c.width = SIZE; c.height = SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 8, gl.RGBA8, SIZE, SIZE, TEX.COUNT);

  function uploadLayer(layer, drawFn, emissiveMaskFn) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    drawFn(ctx, SIZE);
    const img = ctx.getImageData(0, 0, SIZE, SIZE);
    const d = img.data;
    if (emissiveMaskFn) {
      ctx.clearRect(0, 0, SIZE, SIZE);
      emissiveMaskFn(ctx, SIZE);
      const em = ctx.getImageData(0, 0, SIZE, SIZE).data;
      for (let i = 0; i < d.length; i += 4) d[i + 3] = em[i];
    } else {
      for (let i = 0; i < d.length; i += 4) d[i + 3] = 0;
    }
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }

  // 0: SOLID subtle satin automotive / architectural finish
  uploadLayer(TEX.SOLID, (g, s) => {
    g.fillStyle = '#e8ecf2'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 360; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
      g.fillRect(0, Math.random() * s, s, 2);
    }
  });

  // 1: DEEP CHARCOAL MANHATTAN ASPHALT (rich dark contrast, tire tracks, aggregate, manhole!)
  uploadLayer(TEX.ASPHALT, (g, s) => {
    g.fillStyle = '#181c22'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9500; i++) {
      const v = 16 + Math.floor(Math.random() * 24);
      g.fillStyle = `rgb(${v},${v+2},${v+5})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 2.5, 2 + Math.random() * 2.5);
    }
    // Subtle glossy tire tracks
    g.fillStyle = 'rgba(8,10,14,0.34)';
    g.fillRect(s * 0.14, 0, s * 0.18, s);
    g.fillRect(s * 0.68, 0, s * 0.18, s);
    // Tar repair seams
    g.strokeStyle = 'rgba(5,7,10,0.75)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(s * 0.42, 0); g.bezierCurveTo(s * 0.48, s * 0.34, s * 0.35, s * 0.68, s * 0.44, s); g.stroke();
    // Cast-iron ConEd manhole cover detail
    g.fillStyle = '#252930';
    g.beginPath(); g.arc(s * 0.5, s * 0.5, 18, 0, TWO_PI); g.fill();
    g.strokeStyle = '#111419'; g.lineWidth = 2.5; g.stroke();
  });

  // 2: DEEP URBAN CONCRETE SIDEWALK (flagstone slabs, subtle grit, dark expansion joints)
  uploadLayer(TEX.SIDEWALK, (g, s) => {
    g.fillStyle = '#6f747d'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5200; i++) {
      const v = 92 + Math.floor(Math.random() * 34);
      g.fillStyle = `rgb(${v},${v},${v-2})`;
      g.fillRect(Math.random() * s, Math.random() * s, 2.5, 2.5);
    }
    const step = s / 4;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const shade = (r + c) % 2 ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.04)';
      g.fillStyle = shade; g.fillRect(c * step, r * step, step, step);
    }
    g.strokeStyle = 'rgba(30,34,42,0.72)'; g.lineWidth = 3.5;
    for (let k = 0; k <= 4; k++) {
      g.beginPath(); g.moveTo(k * step, 0); g.lineTo(k * step, s); g.stroke();
      g.beginPath(); g.moveTo(0, k * step); g.lineTo(s, k * step); g.stroke();
    }
  });

  // 3: DEEP CRIMSON NYC DOT BUS ONLY LANE (rich burgundy-red, crisp white stencil, realistic wear)
  uploadLayer(TEX.BUSLANE, (g, s) => {
    g.fillStyle = '#6c161b'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(148,38,44,0.22)' : 'rgba(38,8,12,0.28)';
      g.fillRect(Math.random() * s, Math.random() * s, 3, 3);
    }
    // Subtle dark rubber tire wear tracks
    g.fillStyle = 'rgba(18,8,10,0.24)';
    g.fillRect(s * 0.22, 0, s * 0.14, s);
    g.fillRect(s * 0.66, 0, s * 0.14, s);
    // Crisp bright-white solid lane boundary
    g.fillStyle = 'rgba(248,250,252,0.95)';
    g.fillRect(8, 0, 15, s);
    // Stenciled transit diamond + BUS ONLY
    g.strokeStyle = 'rgba(248,250,252,0.92)'; g.lineWidth = 15;
    g.beginPath();
    g.moveTo(s * 0.52, s * 0.08); g.lineTo(s * 0.72, s * 0.24);
    g.lineTo(s * 0.52, s * 0.40); g.lineTo(s * 0.32, s * 0.24);
    g.closePath(); g.stroke();

    g.fillStyle = 'rgba(248,250,252,0.93)';
    g.font = '900 84px sans-serif'; g.textAlign = 'center';
    g.fillText('BUS', s * 0.52, s * 0.68);
    g.font = '900 72px sans-serif';
    g.fillText('ONLY', s * 0.52, s * 0.88);
  });

  // Rich Architectural Facade Generator (curtain wall glass, stone, brownstone with fire escapes!)
  function makeFacade(layer, opts) {
    const { base, spandrel, cols, rows, winW, winH, glassCols, litProb, fireEscape, stoneSills, mechBand } = opts;
    const litGrid = [];
    for (let r = 0; r < rows; r++) {
      litGrid[r] = [];
      const isMech = mechBand && (r === Math.floor(rows / 2));
      const floorLit = !isMech && rand() < 0.78;
      for (let c = 0; c < cols; c++) {
        litGrid[r][c] = floorLit && rand() < litProb ? (0.45 + rand() * 0.55) : 0;
      }
    }
    uploadLayer(layer, (g, s) => {
      g.fillStyle = base; g.fillRect(0, 0, s, s);
      // Subtle masonry / panel grain
      for (let i = 0; i < 2400; i++) {
        g.fillStyle = i % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
        g.fillRect(Math.random() * s, Math.random() * s, 8, 2);
      }
      const cw = s / cols, rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const isMech = mechBand && (r === Math.floor(rows / 2));
        g.fillStyle = spandrel;
        g.fillRect(0, r * rh, s, rh * 0.20);
        // Deep shadow right beneath floor cornice
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.fillRect(0, r * rh + rh * 0.20, s, 4);

        for (let c = 0; c < cols; c++) {
          const wx = c * cw + (cw - cw * winW) * 0.5;
          const wy = r * rh + rh * 0.24;
          const ww = cw * winW, wh = rh * winH;

          if (isMech) {
            // Dark architectural HVAC louver band
            g.fillStyle = '#141922'; g.fillRect(wx, wy, ww, wh);
            g.fillStyle = '#252e3d';
            for (let lv = 0; lv < wh; lv += 5) g.fillRect(wx, wy + lv, ww, 2);
            continue;
          }

          // Deep recessed window surround
          g.fillStyle = 'rgba(0,0,0,0.45)';
          g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

          const lit = litGrid[r][c];
          if (lit > 0) {
            const grad = g.createLinearGradient(wx, wy, wx, wy + wh);
            const warm = rand() > 0.32;
            grad.addColorStop(0, warm ? '#fff0c8' : '#e0f4ff');
            grad.addColorStop(1, warm ? '#d89b48' : '#85b8e0');
            g.fillStyle = grad;
          } else {
            const gcol = glassCols[Math.floor(rand() * glassCols.length)];
            const grad = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
            grad.addColorStop(0, gcol[0]); grad.addColorStop(1, gcol[1]);
            g.fillStyle = grad;
          }
          g.fillRect(wx, wy, ww, wh);

          // Interior horizontal venetian blinds on some windows
          if (rand() < 0.45) {
            g.fillStyle = 'rgba(12,16,24,0.34)';
            g.fillRect(wx, wy, ww, wh * (0.25 + rand() * 0.35));
          }
          // Crisp diagonal sky glint
          g.fillStyle = 'rgba(255,255,255,0.14)';
          g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww * 0.7, wy); g.lineTo(wx, wy + wh * 0.55); g.closePath(); g.fill();

          // Window sash divider
          g.fillStyle = spandrel;
          g.fillRect(wx, wy + wh * 0.48, ww, 2.5);
          if (stoneSills) {
            g.fillStyle = '#c8b89f';
            g.fillRect(wx - 3, wy + wh, ww + 6, 4.5);
            g.fillRect(wx - 3, wy - 4, ww + 6, 4);
          }
        }
      }
      // Iconic NYC Wrought-Iron Fire Escapes on Brick/Brownstone facades!
      if (fireEscape) {
        g.strokeStyle = '#12151a'; g.fillStyle = '#12151a'; g.lineWidth = 3;
        const fx = cw * 1.4, fw = cw * 2.2;
        for (let r = 1; r < rows; r++) {
          const fy = r * rh + rh * 0.85;
          g.fillRect(fx, fy, fw, 5); // Balcony platform
          g.strokeRect(fx, fy - 14, fw, 14); // Railing
          for (let b = fx + 8; b < fx + fw; b += 10) {
            g.beginPath(); g.moveTo(b, fy - 14); g.lineTo(b, fy); g.stroke();
          }
          // Diagonal iron stair ladder connecting floors
          if (r < rows - 1) {
            g.lineWidth = 3.5;
            g.beginPath(); g.moveTo(fx + 10, fy); g.lineTo(fx + fw - 12, fy + rh); g.stroke();
            g.lineWidth = 2;
          }
        }
      }
    }, (g, s) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
      const cw = s / cols, rh = s / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = litGrid[r][c];
          if (lit > 0) {
            const v = Math.floor(lit * 255);
            g.fillStyle = `rgb(${v},${v},${v})`;
            const wx = c * cw + (cw - cw * winW) * 0.5;
            const wy = r * rh + rh * 0.24;
            g.fillRect(wx + 2, wy + 2, cw * winW - 4, rh * winH - 4);
          }
        }
      }
    });
  }

  // 4: SLEEK MIDTOWN SAPPHIRE GLASS CURTAIN WALL
  makeFacade(TEX.GLASS_BLUE, {
    base: '#111d2b', spandrel: '#0b1420', cols: 8, rows: 10, winW: 0.88, winH: 0.74,
    glassCols: [['#1e3f5c', '#102438'], ['#285275', '#15314a'], ['#18344c', '#0d1e2e']],
    litProb: 0.55, mechBand: true
  });
  // 5: SMOKED BRONZE / GOLD MODERN TOWER (Seagram / Midtown East style!)
  makeFacade(TEX.GLASS_BRONZE, {
    base: '#1d1916', spandrel: '#120f0d', cols: 8, rows: 10, winW: 0.84, winH: 0.74,
    glassCols: [['#3a3026', '#1e1812'], ['#4d3f31', '#261e17'], ['#2f261f', '#17120e']],
    litProb: 0.52, mechBand: true
  });
  // 6: ART DECO LIMESTONE SKYSCRAPER (deep carved reliefs & warm stone)
  makeFacade(TEX.ART_DECO, {
    base: '#9f9482', spandrel: '#756b5b', cols: 6, rows: 10, winW: 0.56, winH: 0.62,
    glassCols: [['#26323e', '#141c24'], ['#32404e', '#19222b']],
    litProb: 0.50, stoneSills: true
  });
  // 7: DEEP NYC RED-CLINKER BRICK & BROWNSTONE WITH FIRE ESCAPES!
  makeFacade(TEX.BRICK_BROWNSTONE, {
    base: '#5e271c', spandrel: '#3f1811', cols: 5, rows: 8, winW: 0.50, winH: 0.58,
    glassCols: [['#1a2430', '#0e141c'], ['#243140', '#121a24']],
    litProb: 0.62, fireEscape: true, stoneSills: true
  });
  // 8: PRE-WAR MANHATTAN WARM SANDSTONE / BEAUX-ARTS APARTMENT
  makeFacade(TEX.PREWAR_TAN, {
    base: '#7a634c', spandrel: '#574433', cols: 6, rows: 8, winW: 0.54, winH: 0.60,
    glassCols: [['#202b38', '#111820'], ['#2c3947', '#161e28']],
    litProb: 0.56, stoneSills: true
  });

  // 9 & 17-19: 4 DISTINCT NYC DOHMH REAL-BUSINESS STOREFRONT SHEETS (16 Real East Side Manhattan Businesses + Grade A/B Cards!)
  const shopThemes = [
    { col: '#8f1d1d', acc: '#facc15', win: '#fde68a' },
    { col: '#065f46', acc: '#a7f3d0', win: '#ffedd5' },
    { col: '#1e3a8a', acc: '#93c5fd', win: '#e0f2fe' },
    { col: '#78350f', acc: '#fde68a', win: '#fef3c7' },
    { col: '#111827', acc: '#38bdf8', win: '#e2e8f0' },
    { col: '#7c2d12', acc: '#fdba74', win: '#ffedd5' },
    { col: '#14532d', acc: '#86efac', win: '#fef9c3' },
    { col: '#4c1d95', acc: '#e9d5ff', win: '#fef3c7' },
  ];
  function makeStorefrontSheet(layer, bizSlice, themeOffset) {
    uploadLayer(layer, (g, s) => {
      g.fillStyle = '#1b1f26'; g.fillRect(0, 0, s, s);
      const sw = s / 4;
      bizSlice.forEach((biz, i) => {
        const [name, grade] = biz;
        const sh = shopThemes[(i + themeOffset) % shopThemes.length];
        const x = i * sw;
        g.fillStyle = '#2d333d'; g.fillRect(x, 0, 10, s);
        // Illuminated Business Fascia Sign
        g.fillStyle = sh.col; g.fillRect(x + 10, 20, sw - 14, 94);
        g.strokeStyle = sh.acc; g.lineWidth = 2.5; g.strokeRect(x + 13, 23, sw - 20, 88);
        g.fillStyle = '#ffffff';
        g.font = name.length > 13 ? '900 13px sans-serif' : '900 15.5px sans-serif';
        g.textAlign = 'center';
        g.fillText(name, x + sw * 0.51, 74);
        // Striped Fabric Awning
        for (let k = 0; k < 6; k++) {
          g.fillStyle = k % 2 ? sh.col : '#e2e8f0';
          g.fillRect(x + 10 + k * ((sw - 14) / 6), 118, (sw - 14) / 6, 48);
        }
        g.fillStyle = 'rgba(0,0,0,0.48)'; g.fillRect(x + 10, 166, sw - 14, 16);
        // Warm glowing shop display window
        const wg = g.createLinearGradient(x, 182, x, 420);
        wg.addColorStop(0, sh.win); wg.addColorStop(1, '#c49052');
        g.fillStyle = wg; g.fillRect(x + 14, 182, sw - 22, 238);
        g.fillStyle = 'rgba(18,22,30,0.28)';
        g.fillRect(x + 14, 322, sw - 22, 13);
        g.fillRect(x + sw * 0.52, 182, 4, 238);
        // Iconic NYC DOHMH Letter Grade Card (Blue 'A' / Green 'B') in the front window!
        const gx = x + 22, gy = 202;
        g.fillStyle = '#ffffff'; g.fillRect(gx, gy, 24, 30);
        g.fillStyle = grade === 'A' ? '#0047ab' : '#15803d';
        g.fillRect(gx + 2, gy + 2, 20, 26);
        g.fillStyle = '#ffffff'; g.font = '900 18px sans-serif';
        g.fillText(grade, gx + 12, gy + 22);
        // Granite kickplate
        g.fillStyle = '#14181f'; g.fillRect(x + 10, 420, sw - 14, 92);
      });
    }, (g, s) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
      const sw = s / 4;
      for (let i = 0; i < 4; i++) {
        const x = i * sw;
        g.fillStyle = '#c8c8c8'; g.fillRect(x + 12, 22, sw - 18, 90);
        g.fillStyle = '#ffffff'; g.fillRect(x + 15, 184, sw - 24, 234);
      }
    });
  }
  makeStorefrontSheet(TEX.STOREFRONT,   NYC_OPEN_DATA.businesses.slice(0, 4), 0);
  makeStorefrontSheet(TEX.STOREFRONT_1, NYC_OPEN_DATA.businesses.slice(4, 8), 2);
  makeStorefrontSheet(TEX.STOREFRONT_2, NYC_OPEN_DATA.businesses.slice(8, 12), 4);
  makeStorefrontSheet(TEX.STOREFRONT_3, NYC_OPEN_DATA.businesses.slice(12, 16), 6);

  // 10: NYC SHELTER / MIDTOWN LIGHTBOX AD
  uploadLayer(TEX.BILLBOARD, (g, s) => {
    const grad = g.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#0369a1'); grad.addColorStop(0.5, '#0f172a'); grad.addColorStop(1, '#b45309');
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#38bdf8'; g.lineWidth = 10; g.strokeRect(20, 20, s - 40, s - 40);
    g.fillStyle = '#38bdf8'; g.font = '900 44px sans-serif'; g.textAlign = 'center';
    g.fillText('MTA SELECT BUS', s / 2, 130);
    g.fillStyle = '#ffffff'; g.font = '900 92px sans-serif';
    g.fillText('M15 SBS', s / 2, 250);
    g.fillStyle = '#fbbf24'; g.font = '800 38px sans-serif';
    g.fillText('1ST & 2ND AVENUES', s / 2, 335);
    g.fillStyle = '#cbd5e1'; g.font = '700 30px sans-serif';
    g.fillText('PAY BEFORE BOARDING', s / 2, 415);
  }, (g, s) => {
    g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, s, s);
  });

  // 11: LUSH DEEP EMERALD PARK GRASS / FOLIAGE
  uploadLayer(TEX.GRASS, (g, s) => {
    g.fillStyle = '#204523'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 8000; i++) {
      const pick = Math.random();
      g.fillStyle = pick < 0.35 ? '#2c5c2e' : pick < 0.7 ? '#18361b' : '#3a6e34';
      g.fillRect(Math.random() * s, Math.random() * s, 3, 6);
    }
  });

  // 12: CRISP ZEBRA CROSSWALK ON DARK ASPHALT
  uploadLayer(TEX.CROSSWALK, (g, s) => {
    g.fillStyle = '#181c22'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#e8edf2';
    const stripes = 6, bw = s / (stripes * 2);
    for (let i = 0; i < stripes; i++) {
      g.fillRect(i * bw * 2 + bw * 0.22, 18, bw * 1.18, s - 36);
    }
  });

  // 13: MTA M15 SBS NEW FLYER XCELSIOR SIDE LIVERY (Crisp metallic white, deep MTA blue + cyan wave!)
  uploadLayer(TEX.BUS_SIDE, (g, s) => {
    g.fillStyle = '#e8eef5'; g.fillRect(0, 0, s, s);
    // Deep MTA Select Bus blue belt + light-blue dynamic accent stripe
    g.fillStyle = '#003594'; g.fillRect(0, s * 0.56, s, s * 0.17);
    g.fillStyle = '#0ea5e9'; g.fillRect(0, s * 0.52, s, s * 0.045);
    // Glossy dark panoramic window fascia
    g.fillStyle = '#0b131e'; g.fillRect(0, s * 0.08, s, s * 0.44);
    for (let i = 0; i < 6; i++) {
      const wx = 16 + i * 82;
      const wg = g.createLinearGradient(wx, s * 0.12, wx, s * 0.48);
      wg.addColorStop(0, '#1e354d'); wg.addColorStop(0.45, '#102030'); wg.addColorStop(1, '#263a4c');
      g.fillStyle = wg; g.fillRect(wx, s * 0.12, 70, s * 0.36);
      // Subtle warm interior light band
      g.fillStyle = 'rgba(255,232,185,0.22)'; g.fillRect(wx + 4, s * 0.15, 62, s * 0.16);
    }
    // Side amber LED route box
    g.fillStyle = '#070b12'; g.fillRect(s * 0.72, s * 0.15, 96, 36);
    g.fillStyle = '#fbbf24'; g.font = '900 22px monospace'; g.textAlign = 'center';
    g.fillText('M15 SBS', s * 0.72 + 48, s * 0.15 + 26);
    // Crisp lower skirt & rub rail
    g.fillStyle = '#94a3b8'; g.fillRect(0, s * 0.85, s, s * 0.15);
    g.fillStyle = '#1e293b'; g.fillRect(0, s * 0.74, s, 8);
    // White MTA + Select Bus Service text on blue stripe
    g.fillStyle = '#ffffff'; g.font = '900 24px sans-serif'; g.textAlign = 'left';
    g.fillText('MTA SELECT BUS SERVICE', 28, s * 0.67);
  }, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#606060';
    for (let i = 0; i < 6; i++) g.fillRect(20 + i * 82, s * 0.14, 62, s * 0.30);
    g.fillStyle = '#ffffff'; g.fillRect(s * 0.72, s * 0.15, 96, 36);
  });

  // 14: MTA BUS FRONT (Panoramic Windshield + Glowing M15 SBS Amber Matrix + Blue Nose!)
  uploadLayer(TEX.BUS_FRONT, (g, s) => {
    g.fillStyle = '#e8eef5'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#070b12'; g.fillRect(18, 16, s - 36, 86);
    g.fillStyle = '#fbbf24'; g.font = '900 44px monospace'; g.textAlign = 'center';
    g.fillText('M15 SBS 1AV/2AV', s / 2, 74);
    const wg = g.createLinearGradient(0, 110, 0, 330);
    wg.addColorStop(0, '#1e354d'); wg.addColorStop(0.5, '#0b1522'); wg.addColorStop(1, '#1a2b3d');
    g.fillStyle = wg; g.fillRect(20, 110, s - 40, 222);
    g.fillStyle = 'rgba(186,230,253,0.16)'; g.fillRect(28, 118, s - 56, 62);
    g.fillStyle = '#05080f'; g.fillRect(s / 2 - 5, 110, 10, 222);
    // Wipers
    g.strokeStyle = '#0f172a'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(s * 0.3, 326); g.lineTo(s * 0.12, 245); g.stroke();
    g.beginPath(); g.moveTo(s * 0.7, 326); g.lineTo(s * 0.88, 245); g.stroke();
    // MTA Blue front apron
    g.fillStyle = '#003594'; g.fillRect(0, 338, s, 76);
    g.fillStyle = '#0ea5e9'; g.fillRect(0, 338, s, 10);
    g.fillStyle = '#ffffff'; g.font = '900 26px sans-serif';
    g.fillText('MTA SELECT BUS', s / 2, 386);
    // Dark composite bumper
    g.fillStyle = '#111827'; g.fillRect(0, 418, s, 94);
  }, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffffff'; g.fillRect(24, 24, s - 48, 70);
    g.fillStyle = '#303030'; g.fillRect(26, 120, s - 52, 200);
  });

  // 15: RICH NYC YELLOW CAB DOOR LIVERY
  uploadLayer(TEX.TAXI_SIDE, (g, s) => {
    g.fillStyle = '#e59f00'; g.fillRect(0, 0, s, s);
    // Subtle body contour shadow
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, s * 0.72, s, s * 0.28);
    // Door seam lines & handles
    g.strokeStyle = 'rgba(40,24,0,0.45)'; g.lineWidth = 4;
    g.strokeRect(s * 0.22, s * 0.08, s * 0.28, s * 0.72);
    g.strokeRect(s * 0.50, s * 0.08, s * 0.28, s * 0.72);
    // Authentic NYC T&LC black/white checker & bold NYC TAXI badge
    const sq = 18;
    for (let i = 0; i < Math.ceil(s / sq); i++) {
      g.fillStyle = i % 2 ? '#111827' : '#ffffff';
      g.fillRect(i * sq, s * 0.34, sq, sq);
      g.fillStyle = i % 2 ? '#ffffff' : '#111827';
      g.fillRect(i * sq, s * 0.34 + sq, sq, sq);
    }
    g.fillStyle = '#111827'; g.font = '900 54px sans-serif'; g.textAlign = 'center';
    g.fillText('NYC TAXI', s * 0.5, s * 0.68);
  });

  // 16: DEEP EAST RIVER RIPPLED WATER
  uploadLayer(TEX.WATER, (g, s) => {
    g.fillStyle = '#091f33'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2400; i++) {
      g.fillStyle = Math.random() > 0.45 ? 'rgba(56,142,196,0.14)' : 'rgba(4,12,24,0.22)';
      g.fillRect(Math.random() * s, Math.random() * s, 18 + Math.random() * 26, 2.5);
    }
  });

  // 20 & 21: BLACK & WHITE NYC ONE WAY ARROW SIGNS (Right & Left plates for true double-sided directionality!)
  const drawOneWay = (g, s, pointRight) => {
    g.fillStyle = '#0c1017'; g.fillRect(0, 0, s, s);
    // Aspect-compensated white border for 2.8:1 sign ratio
    g.strokeStyle = '#f8fafc'; g.lineWidth = 14; g.strokeRect(10, 22, s - 20, s - 44);
    g.fillStyle = '#f8fafc';
    g.beginPath();
    if (pointRight) {
      g.moveTo(36, 178); g.lineTo(352, 178); g.lineTo(352, 92); g.lineTo(476, 256);
      g.lineTo(352, 420); g.lineTo(352, 334); g.lineTo(36, 334);
    } else {
      g.moveTo(476, 178); g.lineTo(160, 178); g.lineTo(160, 92); g.lineTo(36, 256);
      g.lineTo(160, 420); g.lineTo(160, 334); g.lineTo(476, 334);
    }
    g.closePath(); g.fill();
    g.save();
    g.translate(pointRight ? 228 : 284, 258);
    g.scale(0.46, 1.0);
    g.fillStyle = '#0c1017'; g.font = '900 124px -apple-system, BlinkMacSystemFont, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ONE WAY', 0, 2);
    g.restore();
  };
  uploadLayer(TEX.SIGN_ONEWAY_R, (g, s) => drawOneWay(g, s, true),  (g, s) => { g.fillStyle = '#262626'; g.fillRect(0, 0, s, s); });
  uploadLayer(TEX.SIGN_ONEWAY_L, (g, s) => drawOneWay(g, s, false), (g, s) => { g.fillStyle = '#262626'; g.fillRect(0, 0, s, s); });

  // 22: NYC DOT RED & WHITE BUSES ONLY / M15 SBS / CAMERA ENFORCED SIGN
  uploadLayer(TEX.SIGN_BUSLANE, (g, s) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#b91c1c'; g.fillRect(18, 18, s - 36, 152);
    g.strokeStyle = '#b91c1c'; g.lineWidth = 14; g.strokeRect(18, 18, s - 36, s - 36);
    g.fillStyle = '#ffffff'; g.font = '900 66px sans-serif'; g.textAlign = 'center';
    g.fillText('BUSES ONLY', s / 2, 118);
    g.fillStyle = '#0284c7'; g.fillRect(42, 192, s - 84, 72);
    g.fillStyle = '#ffffff'; g.font = '900 50px sans-serif';
    g.fillText('M15 SBS LANE', s / 2, 245);
    g.fillStyle = '#b91c1c'; g.font = '900 52px sans-serif';
    g.fillText('NO STANDING', s / 2, 344);
    g.fillStyle = '#0f172a'; g.font = '800 36px sans-serif';
    g.fillText('CAMERA ENFORCED', s / 2, 422);
    g.font = '700 30px sans-serif';
    g.fillText('24 HOURS / 7 DAYS', s / 2, 466);
  }, (g, s) => { g.fillStyle = '#242424'; g.fillRect(0, 0, s, s); });

  // 23: ICONIC NYC DOB HUNTER-GREEN PLYWOOD SIDEWALK SCAFFOLDING SHED
  uploadLayer(TEX.SCAFFOLD_GREEN, (g, s) => {
    g.fillStyle = '#163f2a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.07)';
      g.fillRect(Math.random() * s, Math.random() * s, 18, 2);
    }
    g.fillStyle = '#0d2619';
    for (let x = 0; x < s; x += 128) g.fillRect(x, 0, 5, s);
    g.fillStyle = '#0f2c1d'; g.fillRect(0, 0, s, 26); g.fillRect(0, s - 34, s, 34);
    g.fillStyle = '#e8edf2'; g.fillRect(32, 92, 170, 290);
    g.fillStyle = '#0039a6'; g.fillRect(32, 92, 170, 62);
    g.fillStyle = '#ffffff'; g.font = '900 28px sans-serif'; g.textAlign = 'center';
    g.fillText('NYC DOB', 117, 134);
    g.fillStyle = '#111827'; g.font = '800 22px sans-serif';
    g.fillText('SIDEWALK SHED', 117, 200);
    g.fillText('PERMIT ACTIVE', 117, 240);
    g.fillStyle = '#b91c1c'; g.font = '900 24px sans-serif';
    g.fillText('SAFETY FIRST', 117, 330);
    g.fillStyle = 'rgba(241,245,249,0.75)'; g.font = '900 38px sans-serif';
    g.fillText('POST NO BILLS', 368, 255);
  });

  // 24: AUTHENTIC NYC VISION ZERO "SPEED LIMIT 25" SIGN
  uploadLayer(TEX.SIGN_SPEED25, (g, s) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#0f172a'; g.lineWidth = 22; g.strokeRect(22, 22, s - 44, s - 44);
    g.fillStyle = '#0f172a'; g.textAlign = 'center';
    g.font = '900 76px sans-serif'; g.fillText('SPEED', s / 2, 128);
    g.fillText('LIMIT', s / 2, 212);
    g.font = '900 205px sans-serif'; g.fillText('25', s / 2, 412);
    g.font = '800 34px sans-serif'; g.fillStyle = '#334155';
    g.fillText('CITYWIDE NYC', s / 2, 466);
  }, (g, s) => { g.fillStyle = '#242424'; g.fillRect(0, 0, s, s); });

  // 25: AUTHENTIC NYC DOT "DO NOT ENTER" SIGN
  uploadLayer(TEX.SIGN_DNE, (g, s) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#dc2626'; g.lineWidth = 14; g.strokeRect(14, 14, s - 28, s - 28);
    g.fillStyle = '#dc2626';
    g.beginPath(); g.arc(s / 2, s / 2, 212, 0, TWO_PI); g.fill();
    g.fillStyle = '#ffffff'; g.fillRect(80, s / 2 - 36, s - 160, 72);
    g.font = '900 72px sans-serif'; g.textAlign = 'center';
    g.fillText('DO NOT', s / 2, 184);
    g.fillText('ENTER', s / 2, 378);
  }, (g, s) => { g.fillStyle = '#282828'; g.fillRect(0, 0, s, s); });

  // 26: OFFICIAL MTA M15 SBS BUS STOP LOLLIPOP POLE SIGN
  uploadLayer(TEX.SIGN_BUSSTOP, (g, s) => {
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#0039a6'; g.lineWidth = 16; g.strokeRect(16, 16, s - 32, s - 32);
    g.fillStyle = '#0039a6'; g.fillRect(16, 16, s - 32, 215);
    g.fillStyle = '#00a1de'; g.fillRect(16, 231, s - 32, 56);
    g.fillStyle = '#ffffff'; g.textAlign = 'center';
    g.font = '900 116px sans-serif'; g.fillText('M15', s / 2, 132);
    g.font = '800 54px sans-serif'; g.fillText('+SBS', s / 2, 202);
    g.font = '900 34px sans-serif'; g.fillText('SELECT BUS SERVICE', s / 2, 271);
    g.fillStyle = '#0f172a'; g.font = '900 44px sans-serif';
    g.fillText('BUS STOP', s / 2, 354);
    g.fillStyle = '#0369a1'; g.font = '800 32px sans-serif';
    g.fillText('PAY BEFORE BOARDING', s / 2, 412);
    g.fillStyle = '#475569'; g.font = '800 30px sans-serif';
    g.fillText('ALL-DOOR BOARDING', s / 2, 458);
  }, (g, s) => { g.fillStyle = '#2e2e2e'; g.fillRect(0, 0, s, s); });

  // 27..39: ALL 49 INDIVIDUAL NYC DOT GREEN STREET & AVENUE BLADES (5 Avenues + ALL 44 Streets E 57 ST..E 14 ST!)
  // Packed 4 per 512x512 layer -> each blade is a native 512x128 (4:1) razor-sharp NYC DOT sign with zero distortion!
  const allSignLabels = ['PARK AVE', 'LEXINGTON AVE', '3RD AVE', '2ND AVE', '1ST AVE'];
  for (let num = 57; num >= 14; num--) allSignLabels.push(`E ${num} ST`);

  const drawBladeBand = (g, s, bandIdx, label) => {
    const y0 = bandIdx * 128, bh = 128;
    // Official FHWA / NYCDOT Highway Green (#006847)
    g.fillStyle = '#006847'; g.fillRect(0, y0, s, bh);
    const gr = g.createLinearGradient(0, y0, 0, y0 + bh);
    gr.addColorStop(0, 'rgba(255,255,255,0.09)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.14)');
    g.fillStyle = gr; g.fillRect(0, y0, s, bh);
    // Clean mipmap-safe inner green margin + uniform white NYC DOT border
    g.strokeStyle = '#ffffff'; g.lineWidth = 7;
    g.strokeRect(12, y0 + 12, s - 24, bh - 24);
    // Crisp white Clearview / Highway Gothic lettering at native 4:1 aspect!
    g.save();
    g.font = '900 72px -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
    const rawW = g.measureText(label).width;
    const sx = Math.min(0.95, (s - 54) / Math.max(rawW, 1));
    g.translate(s * 0.5, y0 + bh * 0.53);
    g.scale(sx, 1.0);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 0, 0);
    g.restore();
  };
  const numSignLayers = Math.ceil(allSignLabels.length / 4);
  for (let li = 0; li < numSignLayers; li++) {
    uploadLayer(TEX.SIGN_ATLAS_BASE + li, (g, s) => {
      for (let b = 0; b < 4; b++) {
        const lbl = allSignLabels[li * 4 + b] || 'MANHATTAN';
        drawBladeBand(g, s, b, lbl);
      }
    }, (g, s) => { g.fillStyle = '#282828'; g.fillRect(0, 0, s, s); });
  }

  // 40..71: 32 HIGH-RES REAL MANHATTAN STOREFRONT LAYERS (64 unique 256x512 bespoke storefronts with exact addresses!)
  const CAT_STYLE = {
    pizza:    { fascia: '#8c1414', fascia2: '#640d0d', acc: '#fbbf24', text: '#fff8eb', frame: '#2a1b18', winTop: '#fde68a', winBot: '#c26d27', kick: '#361f1a', neon: '#ff3b30', neonTxt: 'PIZZA',    stripe: ['#991b1b','#f8fafc'] },
    deli:     { fascia: '#0f6a3b', fascia2: '#064e2b', acc: '#facc15', text: '#ffffff', frame: '#1d242c', winTop: '#ecfccb', winBot: '#84cc16', kick: '#1e293b', neon: '#22c55e', neonTxt: '24 HRS',   stripe: ['#15803d','#facc15'] },
    pub:      { fascia: '#162d22', fascia2: '#0d1e16', acc: '#eab308', text: '#fef3c7', frame: '#2f1a10', winTop: '#fcd34d', winBot: '#92400e', kick: '#27140c', neon: '#f59e0b', neonTxt: 'DRAFTS',   stripe: ['#14532d','#1e293b'] },
    cafe:     { fascia: '#231f20', fascia2: '#141213', acc: '#d6a46c', text: '#faf6f0', frame: '#2e2621', winTop: '#ffedd5', winBot: '#b47b48', kick: '#211c19', neon: '#fbbf24', neonTxt: 'COFFEE',   stripe: ['#451a03','#f5f5f4'] },
    bistro:   { fascia: '#5c1927', fascia2: '#3f101a', acc: '#e2c48c', text: '#fffbeb', frame: '#241c1d', winTop: '#fef3c7', winBot: '#b45309', kick: '#1f181a', neon: '#fde68a', neonTxt: 'BISTRO',   stripe: ['#7f1d1d','#fef3c7'] },
    bakery:   { fascia: '#be4b78', fascia2: '#943058', acc: '#fde68a', text: '#ffffff', frame: '#f1e7dc', winTop: '#fff1f2', winBot: '#f9a8d4', kick: '#4a2e39', neon: '#f472b6', neonTxt: 'BAKERY',   stripe: ['#f472b6','#fff7ed'] },
    bagel:    { fascia: '#1d4ed8', fascia2: '#1e3a8a', acc: '#facc15', text: '#ffffff', frame: '#222b38', winTop: '#fef9c3', winBot: '#d97706', kick: '#1e293b', neon: '#facc15', neonTxt: 'BAGELS',   stripe: ['#1d4ed8','#f8fafc'] },
    sushi:    { fascia: '#1b263b', fascia2: '#0f172a', acc: '#f97316', text: '#f8fafc', frame: '#5c3c24', winTop: '#fed7aa', winBot: '#9a3412', kick: '#2b1d14', neon: '#fb923c', neonTxt: 'SUSHI',    stripe: ['#1e293b','#c2410c'] },
    asian:    { fascia: '#9f1239', fascia2: '#700a26', acc: '#fde047', text: '#fffbeb', frame: '#26171a', winTop: '#fde68a', winBot: '#b91c1c', kick: '#241418', neon: '#ef4444', neonTxt: 'NOODLES',  stripe: ['#9f1239','#facc15'] },
    diner:    { fascia: '#1e3a8a', fascia2: '#172554', acc: '#38bdf8', text: '#f8fafc', frame: '#94a3b8', winTop: '#e0f2fe', winBot: '#f59e0b', kick: '#475569', neon: '#38bdf8', neonTxt: 'OPEN 24H', stripe: ['#dc2626','#f8fafc'] },
    pharmacy: { fascia: '#ffffff', fascia2: '#e2e8f0', acc: '#dc2626', text: '#0f2d6e', frame: '#cbd5e1', winTop: '#f0f9ff', winBot: '#bae6fd', kick: '#1e3a8a', neon: '#ef4444', neonTxt: 'Rx',       stripe: ['#dc2626','#ffffff'] },
    wine:     { fascia: '#3b0764', fascia2: '#240442', acc: '#e2c48c', text: '#faf5ff', frame: '#271e2e', winTop: '#fef3c7', winBot: '#7c2d12', kick: '#1c1624', neon: '#e879f9', neonTxt: 'WINES',    stripe: ['#4c1d95','#f8fafc'] },
    hardware: { fascia: '#ca8a04', fascia2: '#a16207', acc: '#111827', text: '#111827', frame: '#374151', winTop: '#fef08a', winBot: '#a16207', kick: '#1f2937', neon: '#facc15', neonTxt: 'KEYS',     stripe: ['#eab308','#111827'] },
    barber:   { fascia: '#111827', fascia2: '#030712', acc: '#ef4444', text: '#f8fafc', frame: '#334155', winTop: '#e0f2fe', winBot: '#94a3b8', kick: '#0f172a', neon: '#38bdf8', neonTxt: 'BARBER',   stripe: ['#dc2626','#f8fafc'] },
    cleaners: { fascia: '#0369a1', fascia2: '#075985', acc: '#7dd3fc', text: '#ffffff', frame: '#334155', winTop: '#e0f2fe', winBot: '#7dd3fc', kick: '#1e293b', neon: '#38bdf8', neonTxt: 'CLEANERS', stripe: ['#0284c7','#ffffff'] },
    market:   { fascia: '#15803d', fascia2: '#14532d', acc: '#fde047', text: '#ffffff', frame: '#1e293b', winTop: '#fef9c3', winBot: '#65a30d', kick: '#166534', neon: '#4ade80', neonTxt: 'FRESH',    stripe: ['#15803d','#f8fafc'] },
    florist:  { fascia: '#2d5a43', fascia2: '#1b3d2c', acc: '#f9a8d4', text: '#fdf2f8', frame: '#3a4a40', winTop: '#dcfce7', winBot: '#86efac', kick: '#1f3629', neon: '#f472b6', neonTxt: 'FLOWERS',  stripe: ['#2d5a43','#fdf2f8'] },
    fitness:  { fascia: '#090d16', fascia2: '#020617', acc: '#38bdf8', text: '#38bdf8', frame: '#1e293b', winTop: '#1e3a8a', winBot: '#0ea5e9', kick: '#020617', neon: '#38bdf8', neonTxt: 'STUDIO',   stripe: ['#0f172a','#38bdf8'] },
  };

  function drawHiResStorefront(g, x, w, s, sf, idx, emissive) {
    const [name, addrNum, street, cat, grade, , , , awningStyle, subtitle] = sf;
    const st = CAT_STYLE[cat] || CAT_STYLE.cafe;
    const padX = 10;
    const innerX = x + padX, innerW = w - padX * 2;

    if (emissive) {
      // Dedicated emissive mask: illuminated fascia, address transom, bright shop window & neon sign
      g.fillStyle = '#000000';
      g.fillRect(x, 0, w, s);
      // Backlit fascia sign glow (brighter for pharmacy/diner/deli/fitness, subtler for brick/pub/wine)
      g.fillStyle = (cat === 'pharmacy' || cat === 'diner' || cat === 'deli' || cat === 'fitness') ? '#d8d8d8' : '#a8a8a8';
      g.fillRect(innerX + 4, 24, innerW - 8, 92);
      // Glowing transom address plaque
      g.fillStyle = '#e0e0e0';
      g.fillRect(innerX + 12, 132, 74, 30);
      // Bright inviting shop display window & entrance door glass
      g.fillStyle = cat === 'fitness' ? '#b0b0b0' : '#ffffff';
      g.fillRect(innerX + 8, 178, innerW * 0.62, 224);
      g.fillStyle = '#c8c8c8';
      g.fillRect(innerX + innerW * 0.68, 194, innerW * 0.28, 226);
      return;
    }

    // 1. Stone / cast-iron architectural piers flanking this individual storefront bay
    const pierCols = ['#2a2f38', '#38302b', '#2b3136', '#403832', '#262b33'];
    g.fillStyle = pierCols[idx % pierCols.length];
    g.fillRect(x, 0, w, s);
    // Highlight bevel on vertical piers so adjacent shops inside a multi-address building read cleanly!
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(x + 2, 0, 3, s);
    g.fillStyle = 'rgba(0,0,0,0.38)';
    g.fillRect(x + w - 4, 0, 4, s);
    // Upper cornice trim band
    g.fillStyle = '#14171d';
    g.fillRect(x, 0, w, 16);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(x, 14, w, 2);

    // 2. Main Illuminated Business Fascia Sign (y = 22..118)
    const fGrad = g.createLinearGradient(innerX, 22, innerX, 118);
    fGrad.addColorStop(0, st.fascia);
    fGrad.addColorStop(1, st.fascia2);
    g.fillStyle = fGrad;
    g.fillRect(innerX, 22, innerW, 96);
    g.strokeStyle = st.acc;
    g.lineWidth = cat === 'diner' || cat === 'fitness' ? 4 : 2.5;
    g.strokeRect(innerX + 3, 25, innerW - 6, 90);

    // Category-specific fascia badge (Red Cross for Pharmacy, Diner chrome bars, etc.)
    if (cat === 'pharmacy') {
      g.fillStyle = '#dc2626';
      g.fillRect(innerX + 12, 46, 22, 8);
      g.fillRect(innerX + 19, 39, 8, 22);
    } else if (cat === 'diner') {
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillRect(innerX + 6, 29, innerW - 12, 5);
      g.fillRect(innerX + 6, 106, innerW - 12, 5);
    } else if (cat === 'sushi') {
      g.fillStyle = '#dc2626';
      g.beginPath(); g.arc(innerX + 22, 58, 11, 0, TWO_PI); g.fill();
    } else if (cat === 'barber') {
      for (let k = 0; k < 5; k++) {
        g.fillStyle = k % 3 === 0 ? '#ef4444' : (k % 3 === 1 ? '#ffffff' : '#2563eb');
        g.fillRect(innerX + 10 + k * 4, 34, 4, 72);
      }
    }

    // Auto-scaled crisp Business Name + Subtitle typography
    g.save();
    const serifCat = (cat === 'pub' || cat === 'bistro' || cat === 'wine' || cat === 'bakery');
    const fontFam = serifCat ? 'Georgia, "Times New Roman", serif' : '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
    g.font = `900 28px ${fontFam}`;
    const textStartX = (cat === 'pharmacy' || cat === 'sushi' || cat === 'barber') ? innerX + 36 : innerX + 14;
    const availW = (innerX + innerW - 14) - textStartX;
    const meas = g.measureText(name).width;
    const sx = Math.min(1.0, (availW - 4) / Math.max(meas, 1));
    g.translate(textStartX + availW * 0.5, 64);
    g.scale(sx, 1.0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillText(name, 1.5, 2);
    g.fillStyle = st.text;
    g.fillText(name, 0, 0);
    g.restore();

    // Subtitle bar
    g.save();
    g.font = '800 11.5px -apple-system, BlinkMacSystemFont, Arial, sans-serif';
    const subW = g.measureText(subtitle).width;
    const subSx = Math.min(1.0, (innerW - 20) / Math.max(subW, 1));
    g.translate(innerX + innerW * 0.5, 97);
    g.scale(subSx, 1.0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = st.acc;
    g.fillText(subtitle, 0, 0);
    g.restore();

    // 3. Transom Band & Crisp Street Address Number Plaque (y = 122..172)
    // Directly highlights individual addresses even on multi-address buildings!
    g.fillStyle = st.frame;
    g.fillRect(innerX, 122, innerW, 50);
    if (awningStyle !== 'bare') {
      // Subtle painted awning valance shadow stripe across transom
      const stripes = 8, sw2 = innerW / stripes;
      for (let k = 0; k < stripes; k++) {
        g.fillStyle = st.stripe[k % 2];
        g.fillRect(innerX + k * sw2, 122, sw2, 18);
      }
      g.fillStyle = 'rgba(0,0,0,0.42)';
      g.fillRect(innerX, 140, innerW, 6);
    }
    // Architectural Brass/Black/White Street Number Plaque (clearly readable at street level!)
    g.fillStyle = (cat === 'pub' || cat === 'bistro' || cat === 'wine') ? '#1c1917' : '#f8fafc';
    g.fillRect(innerX + 8, 134, 82, 32);
    g.strokeStyle = (cat === 'pub' || cat === 'bistro' || cat === 'wine') ? '#eab308' : '#0f172a';
    g.lineWidth = 2.5;
    g.strokeRect(innerX + 9, 135, 80, 30);
    g.fillStyle = (cat === 'pub' || cat === 'bistro' || cat === 'wine') ? '#fde68a' : '#0f172a';
    g.font = addrNum.length > 4 ? '900 18px Arial, sans-serif' : '900 22px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(addrNum, innerX + 49, 151);

    // Street name mini-plaque on the right side of transom
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.font = '700 12px Arial, sans-serif';
    g.textAlign = 'right';
    g.fillText(street.toUpperCase(), innerX + innerW - 10, 152);

    // 4. Ground-Floor Display Window (left 64%) + Recessed Entrance Door (right 32%)
    const winX = innerX + 6, winY = 176, winW = Math.round(innerW * 0.62), winH = 228;
    const wg = g.createLinearGradient(winX, winY, winX, winY + winH);
    wg.addColorStop(0, st.winTop);
    wg.addColorStop(1, st.winBot);
    g.fillStyle = wg;
    g.fillRect(winX, winY, winW, winH);

    // Category-authentic Window Interior Artwork!
    if (cat === 'pizza' || cat === 'bagel') {
      // Warm display counter + trays + glowing neon sign
      g.fillStyle = 'rgba(70,25,10,0.45)';
      g.fillRect(winX, winY + 148, winW, 80);
      for (let t = 0; t < 4; t++) {
        g.fillStyle = cat === 'pizza' ? '#f59e0b' : '#d97706';
        g.beginPath(); g.ellipse(winX + 20 + t * 34, winY + 146, 13, 7, 0, 0, TWO_PI); g.fill();
      }
    } else if (cat === 'deli' || cat === 'market') {
      // Colorful backlit beverage coolers + produce tiers
      const drinkCols = ['#ef4444','#22c55e','#3b82f6','#facc15','#f97316','#a855f7'];
      for (let row = 0; row < 3; row++) {
        g.fillStyle = 'rgba(15,23,42,0.35)';
        g.fillRect(winX + 6, winY + 92 + row * 40, winW - 12, 6);
        for (let col = 0; col < 7; col++) {
          g.fillStyle = drinkCols[(row * 3 + col) % drinkCols.length];
          g.fillRect(winX + 10 + col * 18, winY + 72 + row * 40, 12, 20);
        }
      }
    } else if (cat === 'pub' || cat === 'bistro') {
      // Warm wood mullions, glowing pendant lamps & candlelit tables
      g.fillStyle = 'rgba(30,15,8,0.55)';
      for (let m = 1; m <= 2; m++) g.fillRect(winX + (winW / 3) * m, winY, 4, winH);
      g.fillRect(winX, winY + 80, winW, 4);
      for (let l = 0; l < 3; l++) {
        const lx = winX + 24 + l * 46;
        g.fillStyle = '#451a03'; g.fillRect(lx - 1, winY, 2, 40);
        g.fillStyle = '#fef08a'; g.beginPath(); g.arc(lx, winY + 46, 9, 0, TWO_PI); g.fill();
      }
    } else if (cat === 'cafe' || cat === 'bakery') {
      // Edison pendants + pastry / cake tier shelves
      for (let l = 0; l < 3; l++) {
        const lx = winX + 26 + l * 44;
        g.fillStyle = '#292524'; g.fillRect(lx - 1, winY, 2, 48);
        g.fillStyle = '#fde68a'; g.beginPath(); g.arc(lx, winY + 52, 7, 0, TWO_PI); g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.fillRect(winX + 8, winY + 128, winW - 16, 8);
      g.fillRect(winX + 8, winY + 172, winW - 16, 8);
      for (let p = 0; p < 5; p++) {
        g.fillStyle = cat === 'bakery' ? ['#f472b6','#fbbf24','#a78bfa','#fb7185','#fde68a'][p] : '#b45309';
        g.beginPath(); g.arc(winX + 22 + p * 26, winY + 122, 8, 0, TWO_PI); g.fill();
      }
    } else if (cat === 'sushi' || cat === 'asian') {
      // Horizontal warm wood slats + hanging glowing paper lanterns!
      g.fillStyle = 'rgba(65,30,12,0.34)';
      for (let y2 = winY + 12; y2 < winY + winH; y2 += 28) g.fillRect(winX, y2, winW, 4);
      for (let l = 0; l < 2; l++) {
        const lx = winX + 42 + l * 64;
        g.fillStyle = '#ef4444'; g.beginPath(); g.ellipse(lx, winY + 62, 16, 22, 0, 0, TWO_PI); g.fill();
        g.fillStyle = '#fef08a'; g.beginPath(); g.ellipse(lx, winY + 62, 9, 14, 0, 0, TWO_PI); g.fill();
      }
    } else if (cat === 'wine') {
      // Backlit dark wood wine bottle racks
      g.fillStyle = 'rgba(35,12,18,0.52)';
      for (let row = 0; row < 4; row++) {
        g.fillRect(winX + 6, winY + 54 + row * 42, winW - 12, 5);
        for (let b = 0; b < 8; b++) {
          g.fillStyle = b % 2 ? '#14532d' : '#7f1d1d';
          g.fillRect(winX + 12 + b * 15, winY + 30 + row * 42, 8, 24);
        }
        g.fillStyle = 'rgba(35,12,18,0.52)';
      }
    } else if (cat === 'diner') {
      // Retro red diner booths + chrome trim
      g.fillStyle = '#dc2626';
      g.fillRect(winX + 8, winY + 150, 42, 68);
      g.fillRect(winX + winW - 50, winY + 150, 42, 68);
      g.fillStyle = '#e2e8f0';
      g.fillRect(winX + 54, winY + 178, winW - 108, 10);
    } else if (cat === 'pharmacy' || cat === 'cleaners') {
      // Clean retail shelves / hanging garment silhouettes
      g.fillStyle = 'rgba(255,255,255,0.65)';
      for (let row = 0; row < 4; row++) g.fillRect(winX + 10, winY + 56 + row * 42, winW - 20, 6);
      if (cat === 'cleaners') {
        for (let c = 0; c < 6; c++) {
          g.fillStyle = ['#f8fafc','#bfdbfe','#fbcfe8','#fef08a','#e2e8f0','#bae6fd'][c];
          g.fillRect(winX + 14 + c * 20, winY + 66, 15, 72);
        }
      }
    } else if (cat === 'hardware') {
      // Stacked paint cans + pegboard display
      for (let c = 0; c < 5; c++) {
        g.fillStyle = ['#ef4444','#2563eb','#eab308','#16a34a','#f8fafc'][c];
        g.fillRect(winX + 12 + c * 25, winY + 156, 20, 26);
        g.fillRect(winX + 12 + c * 25, winY + 186, 20, 26);
      }
    } else if (cat === 'florist') {
      // Vibrant greenery & floral buckets
      for (let f = 0; f < 5; f++) {
        g.fillStyle = '#15803d'; g.fillRect(winX + 12 + f * 26, winY + 162, 18, 44);
        g.fillStyle = ['#f43f5e','#facc15','#c084fc','#fb923c','#f472b6'][f];
        g.beginPath(); g.arc(winX + 21 + f * 26, winY + 152, 13, 0, TWO_PI); g.fill();
      }
    } else if (cat === 'fitness') {
      // Glowing blue LED vertical light bars in dark studio glass
      for (let b = 0; b < 4; b++) {
        g.fillStyle = 'rgba(56,189,248,0.72)';
        g.fillRect(winX + 22 + b * 34, winY + 24, 6, winH - 48);
      }
    }

    // Window Neon Sign Badge (upper right of display window)
    g.fillStyle = 'rgba(10,14,22,0.78)';
    g.fillRect(winX + winW - 76, winY + 16, 68, 28);
    g.strokeStyle = st.neon;
    g.lineWidth = 2.5;
    g.strokeRect(winX + winW - 75, winY + 17, 66, 26);
    g.fillStyle = st.neon;
    g.font = '900 12px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(st.neonTxt, winX + winW - 42, winY + 31);

    // Diagonal glass reflection sheen
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.moveTo(winX, winY + 40); g.lineTo(winX + 42, winY); g.lineTo(winX + 70, winY); g.lineTo(winX, winY + 68);
    g.closePath(); g.fill();

    // Authentic NYC DOHMH Letter Grade Card (Blue 'A' / Green 'B') on Food & Beverage spots!
    if (grade) {
      const gx = winX + 10, gy = winY + 16;
      g.fillStyle = '#ffffff'; g.fillRect(gx, gy, 30, 38);
      g.fillStyle = grade === 'A' ? '#0047ab' : '#15803d';
      g.fillRect(gx + 3, gy + 3, 24, 32);
      g.fillStyle = '#ffffff'; g.font = '900 22px Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(grade, gx + 15, gy + 20);
    }

    // Window frame outline + granite bulkhead kickplate below display window
    g.strokeStyle = st.frame; g.lineWidth = 5;
    g.strokeRect(winX, winY, winW, winH);
    g.fillStyle = st.kick;
    g.fillRect(winX - 2, winY + winH, winW + 4, s - (winY + winH));
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(winX - 2, winY + winH, winW + 4, 4);

    // 5. Recessed Glass Entrance Door (right 32% of storefront bay)
    const doorX = winX + winW + 8, doorW = Math.max(44, (innerX + innerW - 6) - doorX);
    const doorY = 186, doorH = s - doorY - 4;
    g.fillStyle = '#11151c';
    g.fillRect(doorX - 3, doorY - 4, doorW + 6, doorH + 8);
    g.fillStyle = st.frame;
    g.fillRect(doorX, doorY, doorW, doorH);
    // Door glass pane
    const dg = g.createLinearGradient(doorX, doorY, doorX, doorY + doorH * 0.72);
    dg.addColorStop(0, st.winTop); dg.addColorStop(1, '#475569');
    g.fillStyle = dg;
    g.fillRect(doorX + 7, doorY + 12, doorW - 14, doorH * 0.64);
    // Brass/steel push bar handle
    g.fillStyle = '#e2c48c';
    g.fillRect(doorX + 10, doorY + doorH * 0.50, doorW - 20, 6);
    // Door kickplate
    g.fillStyle = '#1e242d';
    g.fillRect(doorX + 5, doorY + doorH * 0.78, doorW - 10, doorH * 0.20);
  }

  const sfList = NYC_OPEN_DATA.storefronts;
  for (let li = 0; li < 32; li++) {
    const sf0 = sfList[(li * 2) % sfList.length];
    const sf1 = sfList[(li * 2 + 1) % sfList.length];
    uploadLayer(TEX.STORE_ATLAS_BASE + li, (g, s) => {
      drawHiResStorefront(g, 0, s * 0.5, s, sf0, li * 2, false);
      drawHiResStorefront(g, s * 0.5, s * 0.5, s, sf1, li * 2 + 1, false);
    }, (g, s) => {
      drawHiResStorefront(g, 0, s * 0.5, s, sf0, li * 2, true);
      drawHiResStorefront(g, s * 0.5, s * 0.5, s, sf1, li * 2 + 1, true);
    });
  }

  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) {
    const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
  }
  return tex;
}
