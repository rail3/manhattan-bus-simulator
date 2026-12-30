import { AVENUES, STREETS } from "../city/corridor.js";

// =========================================================================
const toastFeed = document.getElementById('toast-feed');
export function showToast(msg, tone = 'good') {
  const el = document.createElement('div');
  el.className = `toast-item toast-${tone}`;
  el.textContent = msg;
  toastFeed.appendChild(el);
  while (toastFeed.children.length > 3) toastFeed.removeChild(toastFeed.firstChild);
  setTimeout(() => {
    el.style.opacity = '0'; el.style.transform = 'translateY(-6px)';
    setTimeout(() => el.remove(), 320);
  }, 3200);
}

export function formatDistUS(meters) {
  if (meters >= 160.934) return `${(meters / 1609.344).toFixed(2)} mi`;
  return `${Math.max(0, Math.round(meters * 3.28084))} ft`;
}

export function detectCurrentStreet(bus) {
  let bestAve = null, bestAveD = 14, onBusLane = false;
  for (const a of AVENUES) {
    const d = Math.abs(bus.x - a.x);
    if (d < a.halfW + 2.0 && d < bestAveD) {
      bestAveD = d; bestAve = a.name;
      if (Math.abs(bus.x - (a.x + a.busLaneOff)) < 2.2) onBusLane = true;
    }
  }
  let nearestSt = STREETS[STREETS.length - 1], bestStD = 1e9;
  for (const s of STREETS) {
    const d = Math.abs(bus.z - s.z);
    if (d < bestStD) {
      bestStD = d; nearestSt = s;
      if (s.twoWay && (Math.abs(bus.z - (s.z + s.busLanePos)) < 2.2 || Math.abs(bus.z - (s.z + s.busLaneNeg)) < 2.2)) onBusLane = true;
    }
  }
  if (bestAve) return { name: `${bestAve} & ${nearestSt.name}`, onBusLane };
  if (bestStD < nearestSt.halfW + 2.5) return { name: nearestSt.name, onBusLane };
  return { name: `NEAR ${nearestSt.name}`, onBusLane };
}
