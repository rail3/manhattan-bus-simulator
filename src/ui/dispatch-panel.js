import {
  SIM_SCENARIOS, HOURLY_PROFILE, SERVICE_DAYS, WEATHER_MODES,
  formatClock12, formatVariance
} from "../data/m15-schedule.js";

// =========================================================================
// NYCT BUS COMMAND — DISPATCH, SCHEDULE & SCENARIO DASHBOARD
// =========================================================================

let drawerEl = null;
let btnDispatchEl = null;
let activeTab = 'timetable';
let isOpen = false;
let callbacks = {};
let chartCanvas = null;
let chartCtx = null;

export function isDispatchOpen() {
  return isOpen;
}

export function toggleDispatchPanel(forceState = null) {
  if (!drawerEl) return;
  isOpen = forceState === null ? !isOpen : !!forceState;
  drawerEl.classList.toggle('open', isOpen);
  if (btnDispatchEl) btnDispatchEl.classList.toggle('active', isOpen);
}

function setActiveTab(tabId) {
  activeTab = tabId;
  if (!drawerEl) return;
  drawerEl.querySelectorAll('.dp-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.dpTab === tabId);
  });
  drawerEl.querySelectorAll('.dp-pane').forEach(pane => {
    pane.classList.toggle('active', pane.dataset.dpPane === tabId);
  });
}

function renderScenarioGrid(containerEl, currentScenarioId, onPick, compact = false) {
  if (!containerEl) return;
  containerEl.innerHTML = '';
  for (const sc of SIM_SCENARIOS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = (compact ? 'welcome-sc-card' : 'dp-sc-card') + (sc.id === currentScenarioId ? ' active' : '');
    btn.dataset.scenarioId = sc.id;
    const wxIcon = WEATHER_MODES[sc.weather]?.icon || '☀️';
    const dayShort = SERVICE_DAYS[sc.dayType]?.short || 'WKDAY';
    btn.innerHTML = `
      <div class="sc-top">
        <span class="sc-name">${wxIcon} ${sc.name}</span>
        <span class="sc-badge">${sc.badge}</span>
      </div>
      <div class="sc-meta">${formatClock12(sc.hour)} &bull; ${dayShort} &bull; ${sc.runId}</div>
      ${compact ? '' : `<div class="sc-desc">${sc.desc}</div>`}
    `;
    btn.addEventListener('click', () => onPick(sc.id));
    containerEl.appendChild(btn);
  }
}

export function syncSelectedScenarioCards(scenarioId) {
  document.querySelectorAll('[data-scenario-id]').forEach(el => {
    el.classList.toggle('active', el.dataset.scenarioId === scenarioId);
  });
}

export function initDispatchPanel(cbs) {
  callbacks = cbs || {};
  drawerEl = document.getElementById('dispatch-drawer');
  btnDispatchEl = document.getElementById('btn-dispatch');
  chartCanvas = document.getElementById('dp-24h-chart');
  if (chartCanvas) chartCtx = chartCanvas.getContext('2d');

  if (btnDispatchEl) {
    btnDispatchEl.addEventListener('click', () => {
      toggleDispatchPanel();
      if (callbacks.onFocusGame && !isOpen) callbacks.onFocusGame();
    });
  }

  const closeBtn = document.getElementById('btn-dp-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      toggleDispatchPanel(false);
      if (callbacks.onFocusGame) callbacks.onFocusGame();
    });
  }

  if (drawerEl) {
    drawerEl.querySelectorAll('.dp-tab').forEach(btn => {
      btn.addEventListener('click', () => setActiveTab(btn.dataset.dpTab));
    });
    drawerEl.querySelectorAll('[data-dp-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (callbacks.onDayChange) callbacks.onDayChange(btn.dataset.dpDay);
      });
    });
    drawerEl.querySelectorAll('[data-dp-wx]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (callbacks.onWeatherChange) callbacks.onWeatherChange(btn.dataset.dpWx);
      });
    });
  }

  const dpScGrid = document.getElementById('dp-scenario-grid');
  renderScenarioGrid(dpScGrid, callbacks.initialScenarioId || 'pm_rush', (scId) => {
    if (callbacks.onScenarioChange) callbacks.onScenarioChange(scId, true);
  }, false);

  const welcomeScGrid = document.getElementById('welcome-scenario-grid');
  renderScenarioGrid(welcomeScGrid, callbacks.initialScenarioId || 'pm_rush', (scId) => {
    if (callbacks.onScenarioChange) callbacks.onScenarioChange(scId, false);
  }, true);
}

function draw24HourChart(simOps) {
  if (!chartCtx || !chartCanvas) return;
  const ctx = chartCtx;
  const W = chartCanvas.width, H = chartCanvas.height;
  ctx.clearRect(0, 0, W, H);

  const padL = 28, padR = 10, padT = 16, padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const day = SERVICE_DAYS[simOps.dayType] || SERVICE_DAYS.weekday;

  // Grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(W - padR, y);
    ctx.stroke();
  }

  // Highlight bus-lane peak enforcement windows on weekdays (7-10 AM, 2-7 PM)
  if (simOps.dayType === 'weekday') {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.10)';
    const x7 = padL + (7 / 24) * plotW, x10 = padL + (10 / 24) * plotW;
    const x14 = padL + (14 / 24) * plotW, x19 = padL + (19 / 24) * plotW;
    ctx.fillRect(x7, padT, x10 - x7, plotH);
    ctx.fillRect(x14, padT, x19 - x14, plotH);
  }

  const drawCurve = (valFn, stroke, fill) => {
    ctx.beginPath();
    for (let h = 0; h <= 24; h++) {
      const idx = h % 24;
      const v = Math.min(1, Math.max(0, valFn(HOURLY_PROFILE[idx])));
      const x = padL + (h / 24) * plotW;
      const y = padT + (1 - v) * plotH;
      if (h === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (fill) {
      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.lineTo(padL, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
  };

  // Traffic volume curve (amber) & MTA ridership curve (sky blue)
  drawCurve(p => p[0] * day.multTraffic, '#f59e0b', 'rgba(245, 158, 11, 0.14)');
  drawCurve(p => p[2] * day.multRidership, '#38bdf8', 'rgba(56, 189, 248, 0.14)');

  // Current hour vertical cursor
  const curH = simOps.conditions.hour;
  const cx = padL + (curH / 24) * plotW;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(cx, padT - 3);
  ctx.lineTo(cx, padT + plotH);
  ctx.stroke();
  ctx.setLineDash([]);

  // Current dot on traffic & ridership
  const cyT = padT + (1 - simOps.conditions.trafficVolume) * plotH;
  const cyR = padT + (1 - simOps.conditions.ridership) * plotH;
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath(); ctx.arc(cx, cyT, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath(); ctx.arc(cx, cyR, 3.6, 0, Math.PI * 2); ctx.fill();

  // X-axis labels
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9.5px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  const labels = [[0, '12A'], [6, '6A'], [12, '12P'], [18, '6P'], [24, '12A']];
  for (const [hr, txt] of labels) {
    ctx.fillText(txt, padL + (hr / 24) * plotW, H - 6);
  }

  // Y-axis labels
  ctx.textAlign = 'right';
  ctx.fillText('100%', padL - 4, padT + 4);
  ctx.fillText('50%', padL - 4, padT + plotH * 0.5 + 3);
  ctx.fillText('0%', padL - 4, padT + plotH + 3);
}

export function updateDispatchPanel(simOps, routeState, pedSys, bus) {
  if (!drawerEl || !isOpen) return;

  const cond = simOps.conditions;
  const setTxt = (id, v) => {
    const el = document.getElementById(id);
    if (el && el.textContent !== String(v)) el.textContent = String(v);
  };

  setTxt('dp-run-meta', `${cond.serviceCode} • ${simOps.runId} • Bus #${simOps.busNum} • ${simOps.depot}`);
  setTxt('dp-headway-meta', `${cond.dayLabel} ${cond.servicePeriod} • ${cond.headwayMin}m Headway • ${cond.estVehPerHr.toLocaleString()} veh/hr`);

  // Sync active day & weather chips
  drawerEl.querySelectorAll('[data-dp-day]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.dpDay === simOps.dayType);
  });
  drawerEl.querySelectorAll('[data-dp-wx]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.dpWx === simOps.weatherId);
  });
  syncSelectedScenarioCards(simOps.scenarioId);

  if (activeTab === 'timetable') {
    const tbody = document.getElementById('dp-tt-body');
    if (tbody) {
      let html = '';
      for (let i = 0; i < simOps.timetable.length; i++) {
        const row = simOps.timetable[i];
        const isCurrent = i === routeState.stopIdx;
        const waiting = pedSys.countWaitingAt(i);
        let varHtml = '<span class="dp-v-up">—</span>';
        if (row.actualClock) {
          const cls = row.status === 'ON_TIME' ? 'dp-v-ok' : (row.status === 'EARLY' ? 'dp-v-early' : 'dp-v-late');
          varHtml = `<span class="${cls}">${formatVariance(row.varSec)}</span>`;
        } else if (isCurrent) {
          const d = simOps.currentStopDevSec;
          const cls = Math.abs(d) <= 25 ? 'dp-v-ok' : (d < -25 ? 'dp-v-early' : 'dp-v-late');
          varHtml = `<span class="${cls}">${formatVariance(d)}</span>`;
        }
        html += `
          <tr class="${isCurrent ? 'dp-row-cur' : (row.actualClock ? 'dp-row-done' : '')}">
            <td class="dp-col-stop">
              <div class="dp-stop-title"><span class="dp-stop-idx">${i + 1}</span>${row.short}</div>
              <div class="dp-stop-sub">#${row.code} &bull; ${row.transfers}</div>
            </td>
            <td class="dp-col-num">${row.schedShort}</td>
            <td class="dp-col-num">${row.actualClock ? row.actualClock.replace(/:\d\d /, ' ') : (isCurrent ? 'ACTIVE' : '—')}</td>
            <td class="dp-col-num">${varHtml}</td>
            <td class="dp-col-num">${waiting}</td>
          </tr>`;
      }
      tbody.innerHTML = html;
    }
  } else if (activeTab === 'conditions') {
    draw24HourChart(simOps);
    setTxt('dp-cond-vol', `${cond.estVehPerHr.toLocaleString()} veh/hr (${Math.round(cond.trafficVolume * 100)}%)`);
    setTxt('dp-cond-spd', `${cond.targetCommMph.toFixed(1)} MPH benchmark`);
    setTxt('dp-cond-lane', cond.busLanePeakEnforced ? 'ACTIVE (ABLE Enforced)' : 'Off-Peak / Loading');
    setTxt('dp-cond-wx', `${cond.weather.icon} ${cond.weather.label} • Grip ${Math.round(cond.weather.gripMult * 100)}%`);

    // Headway / Bus Bunching bar positioning
    const sched = Math.max(2, cond.headwayMin);
    const totalSpan = Math.max(sched * 2, simOps.leaderGapMin + simOps.followerGapMin);
    const myPct = Math.min(86, Math.max(14, (simOps.followerGapMin / totalSpan) * 100));
    const myDot = document.getElementById('dp-hw-you');
    if (myDot) myDot.style.left = `${myPct.toFixed(1)}%`;
    setTxt('dp-hw-leader', `Leader +${simOps.leaderGapMin.toFixed(1)}m`);
    setTxt('dp-hw-follower', `Follower -${simOps.followerGapMin.toFixed(1)}m`);
    const bunchingState = (simOps.leaderGapMin < sched * 0.5 || simOps.followerGapMin < sched * 0.5)
      ? '⚠ BUNCHING RISK'
      : '✓ EVEN SPACING';
    setTxt('dp-hw-state', `${bunchingState} (Target ${sched}m)`);
  } else if (activeTab === 'radio') {
    setTxt('dp-kpi-otp', `${simOps.getOtpPct()}%`);
    setTxt('dp-kpi-hw', `${simOps.getHeadwayRegularityPct()}%`);
    const avgMph = simOps.getAvgCommMph();
    setTxt('dp-kpi-mph', `${avgMph.toFixed(1)} MPH`);
    setTxt('dp-kpi-able', simOps.ableCitations);
    setTxt('dp-kpi-ada', simOps.adaAssists);
    setTxt('dp-kpi-served', routeState.totalServed);

    const feed = document.getElementById('dp-radio-list');
    if (feed) {
      feed.innerHTML = simOps.radioLog.map(item => `
        <div class="dp-radio-item tone-${item.tone}">
          <div class="dp-radio-top">
            <span class="dp-radio-code">${item.code}</span>
            <span class="dp-radio-ts">${item.ts}</span>
          </div>
          <div class="dp-radio-msg">${item.msg}</div>
        </div>
      `).join('');
    }
  }
}
