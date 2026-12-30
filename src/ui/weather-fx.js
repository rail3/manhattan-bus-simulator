// =========================================================================
// WEATHER VISUAL OVERLAY (NYC RAIN STREAKS + EAST RIVER MARINE FOG)
// Pointer-events-none fullscreen Canvas2D layer, zero GPU overhead when clear
// =========================================================================

let wxCanvas = null;
let wxCtx = null;
let drops = [];
let mistPuffs = [];
let lastWeather = 'clear';
let w = 0, h = 0;

function resizeWeatherCanvas() {
  if (!wxCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  w = Math.max(1, Math.floor(window.innerWidth));
  h = Math.max(1, Math.floor(window.innerHeight));
  wxCanvas.width = Math.floor(w * dpr);
  wxCanvas.height = Math.floor(h * dpr);
  if (wxCtx) wxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function initWeatherFX() {
  wxCanvas = document.getElementById('weather-canvas');
  if (!wxCanvas) return;
  wxCtx = wxCanvas.getContext('2d');
  resizeWeatherCanvas();
  window.addEventListener('resize', resizeWeatherCanvas);

  drops = [];
  for (let i = 0; i < 210; i++) {
    drops.push({
      x: Math.random() * (w || 1280),
      y: Math.random() * (h || 720),
      len: 12 + Math.random() * 20,
      spd: 580 + Math.random() * 440,
      alpha: 0.16 + Math.random() * 0.28,
      width: 0.8 + Math.random() * 0.8
    });
  }

  mistPuffs = [];
  for (let i = 0; i < 10; i++) {
    mistPuffs.push({
      x: Math.random() * (w || 1280),
      y: (0.12 + Math.random() * 0.65) * (h || 720),
      r: 220 + Math.random() * 240,
      spd: 14 + Math.random() * 20,
      alpha: 0.045 + Math.random() * 0.045
    });
  }
}

export function renderWeatherFX(dt, weatherId, busSpeedMs = 0) {
  if (!wxCtx || !wxCanvas) return;
  if (weatherId === 'clear') {
    if (lastWeather !== 'clear') {
      wxCtx.clearRect(0, 0, w, h);
      wxCanvas.style.opacity = '0';
      lastWeather = 'clear';
    }
    return;
  }

  if (lastWeather !== weatherId) {
    wxCanvas.style.opacity = '1';
    lastWeather = weatherId;
  }

  const safeDt = Math.min(dt, 0.08);
  wxCtx.clearRect(0, 0, w, h);

  if (weatherId === 'rain') {
    // Subtle storm vignette & wet-glass sheen at edges
    const grad = wxCtx.createRadialGradient(w * 0.5, h * 0.45, h * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(15, 28, 48, 0.0)');
    grad.addColorStop(1, 'rgba(10, 20, 38, 0.26)');
    wxCtx.fillStyle = grad;
    wxCtx.fillRect(0, 0, w, h);

    const speedBoost = 1 + Math.min(Math.abs(busSpeedMs), 18) * 0.045;
    const windDx = -0.18 - Math.min(Math.abs(busSpeedMs), 16) * 0.008;

    wxCtx.lineCap = 'round';
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const vy = d.spd * speedBoost;
      const vx = vy * windDx;
      d.x += vx * safeDt;
      d.y += vy * safeDt;
      if (d.y > h + 30) {
        d.y = -20 - Math.random() * 60;
        d.x = Math.random() * (w + 180);
      } else if (d.x < -40) {
        d.x = w + 30;
      }

      wxCtx.strokeStyle = `rgba(186, 224, 255, ${d.alpha.toFixed(2)})`;
      wxCtx.lineWidth = d.width;
      wxCtx.beginPath();
      wxCtx.moveTo(d.x, d.y);
      wxCtx.lineTo(d.x + windDx * d.len, d.y + d.len);
      wxCtx.stroke();
    }
  } else if (weatherId === 'fog') {
    // Drifting East River marine mist layers
    for (let i = 0; i < mistPuffs.length; i++) {
      const p = mistPuffs[i];
      p.x += p.spd * safeDt;
      if (p.x - p.r > w) {
        p.x = -p.r;
        p.y = (0.1 + Math.random() * 0.7) * h;
      }
      const g = wxCtx.createRadialGradient(p.x, p.y, p.r * 0.1, p.x, p.y, p.r);
      g.addColorStop(0, `rgba(198, 214, 232, ${p.alpha.toFixed(3)})`);
      g.addColorStop(1, 'rgba(198, 214, 232, 0)');
      wxCtx.fillStyle = g;
      wxCtx.beginPath();
      wxCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      wxCtx.fill();
    }
  }
}
