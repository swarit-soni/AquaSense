/* AquaSense (PS11) Interactive Prototype
 * Demonstrates all 5 PRD user roles, BIS IS 10500 baselines,
 * QARTOD sensor-fault isolation, diurnal baseline comparison,
 * persistence-gated alerts, lab confirmation, and open CSV export.
 */

const BIS_LIMITS = {
  ph: { label: "pH", unit: "", min: 6.5, max: 8.5, limitText: "BIS IS 10500: 6.5–8.5" },
  turbidity: { label: "Turbidity", unit: "NTU", min: 0, max: 5, limitText: "BIS IS 10500: ≤1 (max 5 NTU)" },
  do: { label: "Dissolved O₂", unit: "mg/L", min: 5.0, max: 14.0, limitText: "Healthy Target: ≥5.0 mg/L" },
  temp: { label: "Temperature", unit: "°C", min: 10, max: 35, limitText: "Baseline: 22–30 °C" }
};

function createInitialState() {
  return {
    role: "public",
    selectedStationId: "wqms-01",
    searchQuery: "",
    riskFilter: "all",
    stations: [
      {
        id: "wqms-01",
        name: "North River WTP Intake",
        location: "Varanasi · Block A · River Intake",
        sourceType: "River Intake",
        priority: false,
        cadenceMin: 5,
        lastHeartbeatMinAgo: 2,
        status: "Online",
        risk: "High",
        trend: "Worsening",
        category: "Possible Organic / Runoff Load",
        verification: "AI-Predicted Watch — Being Checked",
        explanation: "Turbidity rose +3.8 NTU while Dissolved O₂ dropped -2.1 mg/L across 4 consecutive 5-min readings, diverging from the normal afternoon photosynthetic peak.",
        recommendedTests: [
          "Collect immediate grab sample for E. coli & total coliform (BIS IS 10500)",
          "Check free residual chlorine and BOD at WTP outlet"
        ],
        recommendedTreatments: [
          "Increase coagulation and pre-filtration dosing immediately",
          "Boost aeration at intake basin and monitor chlorine demand",
          "Prepare precautionary intake hold if turbidity exceeds 8 NTU"
        ],
        readings: { ph: 7.1, turbidity: 6.4, do: 4.3, temp: 27.8 },
        faultyProbes: [],
        // 12 points over 24h (every 2h) for Turbidity baseline vs live
        seriesLabel: "Turbidity (NTU) — 24h Baseline vs. Live",
        baselineSeries: [1.8, 1.7, 1.9, 2.0, 2.1, 2.2, 2.1, 2.0, 2.1, 2.3, 2.2, 2.0],
        liveSeries: [1.9, 1.8, 2.0, 2.1, 2.2, 2.4, 2.9, 3.8, 4.7, 5.5, 6.1, 6.4],
        recurringNote: "Elevated turbidity spikes observed after heavy upstream rainfall (3 events in 30 days)."
      },
      {
        id: "wqms-02",
        name: "Govt. Primary School Tap Node",
        location: "Lucknow · Sarojini Nagar · School",
        sourceType: "School",
        priority: true,
        cadenceMin: 5,
        lastHeartbeatMinAgo: 1,
        status: "Online",
        risk: "Low",
        trend: "Stable",
        category: "Normal Diurnal Cycle",
        verification: "Normal — Verified Safe",
        explanation: "All parameters follow expected daily temperature and dissolved oxygen baselines within BIS IS 10500 acceptable limits.",
        recommendedTests: ["No extra testing required; routine automated monitoring active."],
        recommendedTreatments: ["No intervention needed."],
        readings: { ph: 7.4, turbidity: 0.8, do: 7.2, temp: 25.4 },
        faultyProbes: [],
        seriesLabel: "Turbidity (NTU) — 24h Baseline vs. Live",
        baselineSeries: [0.8, 0.7, 0.8, 0.9, 0.9, 0.8, 0.8, 0.9, 0.8, 0.8, 0.7, 0.8],
        liveSeries: [0.8, 0.8, 0.7, 0.9, 0.8, 0.8, 0.9, 0.8, 0.8, 0.7, 0.8, 0.8],
        recurringNote: "Zero contamination incidents in the last 30 days."
      },
      {
        id: "wqms-03",
        name: "East Canal Industrial Belt",
        location: "Kanpur · Zone 3 · Canal Intake",
        sourceType: "Canal Intake",
        priority: false,
        cadenceMin: 15,
        lastHeartbeatMinAgo: 6,
        status: "Online",
        risk: "Moderate",
        trend: "Worsening",
        category: "Possible Chemical / Industrial Shift",
        verification: "AI-Predicted Watch — Being Checked",
        explanation: "pH drifted downward by 0.9 units alongside a +2.4 °C temperature rise during non-peak sunlight hours (3 consecutive intervals).",
        recommendedTests: [
          "Screen sample for heavy metals, conductivity, and chemical oxygen demand (COD)"
        ],
        recommendedTreatments: [
          "Inspect upstream intake for colored or warm discharge",
          "Prepare pH neutralization dosing at treatment headworks"
        ],
        readings: { ph: 6.2, turbidity: 3.1, do: 5.4, temp: 31.2 },
        faultyProbes: [],
        seriesLabel: "pH Level — 24h Baseline vs. Live",
        baselineSeries: [7.2, 7.2, 7.1, 7.1, 7.2, 7.3, 7.4, 7.4, 7.3, 7.2, 7.2, 7.1],
        liveSeries: [7.2, 7.2, 7.1, 7.1, 7.1, 7.0, 6.9, 6.8, 6.6, 6.4, 6.3, 6.2],
        recurringNote: "Recurring pH + temperature dips detected every Tuesday night (4 events in 30 days) — flagged for SPCB review."
      },
      {
        id: "wqms-04",
        name: "Ward 14 Anganwadi Tank",
        location: "Surat · Ward 14 · Anganwadi",
        sourceType: "Anganwadi",
        priority: true,
        cadenceMin: 5,
        lastHeartbeatMinAgo: 3,
        status: "Probe Maintenance",
        risk: "Low",
        trend: "Stable",
        category: "Sensor Fault Quarantined (pH Probe)",
        verification: "Probe Maintenance — Other Sensors Safe",
        explanation: "QARTOD Flat-Line & Gross-Range check quarantined invalid pH readings (0.00). Remaining probes (turbidity, DO, temperature) remain healthy; no public contamination alert fired.",
        recommendedTests: ["No water contamination test required unless backup probes drift."],
        recommendedTreatments: ["Dispatch technician to clean/recalibrate pH electrode."],
        readings: { ph: null, turbidity: 0.9, do: 6.9, temp: 26.1 },
        faultyProbes: [{ probe: "pH", reason: "Flatlined at 0.00 (QARTOD Gross-Range + Flat-Line Fail)", detectedAt: "18 mins ago" }],
        seriesLabel: "Turbidity (NTU) — 24h Baseline vs. Live",
        baselineSeries: [0.9, 0.9, 1.0, 0.9, 0.8, 0.9, 1.0, 0.9, 0.9, 0.8, 0.9, 0.9],
        liveSeries: [0.9, 1.0, 0.9, 0.9, 0.8, 0.9, 0.9, 1.0, 0.9, 0.9, 0.9, 0.9],
        recurringNote: "1 probe maintenance event this month; water quality stayed compliant."
      },
      {
        id: "wqms-05",
        name: "South Groundwater Borewell",
        location: "Jaipur · Sanganer · Groundwater",
        sourceType: "Groundwater Well",
        priority: false,
        cadenceMin: 15,
        lastHeartbeatMinAgo: 62,
        status: "Station Offline",
        risk: "Low",
        trend: "Stable",
        category: "Heartbeat Timeout (>45 min)",
        verification: "Station Offline — Maintenance Notified",
        explanation: "Station missed 4 consecutive 15-min heartbeats. Marked as Station Offline for System Admin follow-up; last validated readings were within safe limits.",
        recommendedTests: ["Verify station power/cellular uplink before resuming automated scoring."],
        recommendedTreatments: ["System Admin maintenance dispatch."],
        readings: { ph: 7.3, turbidity: 1.1, do: 6.2, temp: 24.5 },
        faultyProbes: [{ probe: "Telemetry Uplink", reason: "Missed 4 heartbeats (62 min > 45 min timeout)", detectedAt: "17 mins ago" }],
        seriesLabel: "Turbidity (NTU) — Last Validated 24h",
        baselineSeries: [1.1, 1.1, 1.2, 1.1, 1.1, 1.0, 1.1, 1.1, 1.2, 1.1, 1.1, 1.1],
        liveSeries: [1.1, 1.1, 1.1, 1.2, 1.1, 1.1, 1.1, 1.0, 1.1, 1.1, 1.1, 1.1],
        recurringNote: "Intermittent cellular signal drops during power outages."
      }
    ],
    alerts: [
      {
        id: "ALT-1042",
        stationId: "wqms-01",
        stationName: "North River WTP Intake",
        priority: false,
        severity: "High",
        category: "Possible Organic / Runoff Load",
        status: "Open",
        escalated: false,
        labRequested: true,
        labResult: "Pending",
        labNotes: "",
        treatmentLogs: [],
        createdAt: "14 mins ago",
        summary: "Turbidity 6.4 NTU (+3.8 vs baseline) & Dissolved O₂ 4.3 mg/L (-2.1 vs baseline) persisted over 4 consecutive readings."
      },
      {
        id: "ALT-1041",
        stationId: "wqms-03",
        stationName: "East Canal Industrial Belt",
        priority: false,
        severity: "Moderate",
        category: "Possible Chemical / Industrial Shift",
        status: "Acknowledged",
        escalated: false,
        labRequested: false,
        labResult: "Not Requested",
        labNotes: "",
        treatmentLogs: ["Operator JE Sharma: Watching intake pH trend; neutralizing stock checked."],
        createdAt: "42 mins ago",
        summary: "pH drifted to 6.2 with +2.4 °C temperature rise outside solar peak."
      }
    ]
  };
}

let state = createInitialState();

const workspace = document.getElementById("workspace");
const demoToast = document.getElementById("demo-toast");
const roleButtons = document.querySelectorAll(".role-btn");

function showToast(msg) {
  demoToast.textContent = msg;
}

function getRiskBadgeClass(risk, status) {
  if (status === "Station Offline" || status === "Probe Maintenance") return "badge-maint";
  if (risk === "Critical") return "badge-critical";
  if (risk === "High") return "badge-high";
  if (risk === "Moderate") return "badge-watch";
  return "badge-safe";
}

function getPublicStatusText(st) {
  if (st.status === "Station Offline") return "Data Temporarily Offline";
  if (st.status === "Probe Maintenance") return "Probe Maintenance (Healthy Backup)";
  if (st.risk === "Critical") return `Critical · ${st.verification}`;
  if (st.risk === "High") return `High Risk · ${st.verification}`;
  if (st.risk === "Moderate") return `Moderate Watch · ${st.verification}`;
  return "Safe · Normal Baseline";
}

function buildTrendSvg(station) {
  const w = 520;
  const h = 165;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const allVals = [...station.baselineSeries, ...station.liveSeries];
  const minV = Math.floor(Math.min(...allVals) * 0.85);
  const maxV = Math.ceil(Math.max(...allVals) * 1.15) || 10;
  const span = Math.max(maxV - minV, 1);

  const toX = (i, len) => padL + (i / (len - 1)) * (w - padL - padR);
  const toY = (v) => padT + (1 - (v - minV) / span) * (h - padT - padB);

  const basePts = station.baselineSeries.map((v, i) => `${toX(i, station.baselineSeries.length).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const livePts = station.liveSeries.map((v, i) => `${toX(i, station.liveSeries.length).toFixed(1)},${toY(v).toFixed(1)}`).join(" ");
  const liveColor =
    station.risk === "Critical" ? "var(--critical)" :
    station.risk === "High" ? "var(--high)" :
    station.risk === "Moderate" ? "var(--watch)" : "var(--safe)";

  return `
    <div class="chart-wrap">
      <div class="card-top" style="margin-bottom:6px;">
        <strong style="font-size:12px;">${station.seriesLabel}</strong>
        <span style="font-size:12px; color:var(--muted);">Dashed = Normal Diurnal Baseline · Solid = Live WQMS</span>
      </div>
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${station.seriesLabel}">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="var(--border)" stroke-width="1" />
        <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="var(--border)" stroke-width="1" />
        <text x="4" y="${padT + 6}" fill="var(--muted)" font-size="11">${maxV}</text>
        <text x="4" y="${h - padB}" fill="var(--muted)" font-size="11">${minV}</text>
        <text x="${padL}" y="${h - 6}" fill="var(--muted)" font-size="11">-24h</text>
        <text x="${(w / 2).toFixed(0)}" y="${h - 6}" fill="var(--muted)" font-size="11">-12h</text>
        <text x="${w - 34}" y="${h - 6}" fill="var(--muted)" font-size="11">Now</text>
        <polyline fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="5 4" points="${basePts}" />
        <polyline fill="none" stroke="${liveColor}" stroke-width="3" points="${livePts}" />
      </svg>
    </div>
  `;
}

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${filename}`);
}

function renderPublicView() {
  const filtered = state.stations.filter((st) => {
    const q = state.searchQuery.trim().toLowerCase();
    const matchQ = !q || st.name.toLowerCase().includes(q) || st.location.toLowerCase().includes(q) || st.sourceType.toLowerCase().includes(q);
    const matchR = state.riskFilter === "all" || st.risk.toLowerCase() === state.riskFilter;
    return matchQ && matchR;
  });

  const selected = filtered.find((s) => s.id === state.selectedStationId) || filtered[0] || state.stations[0];
  if (selected) state.selectedStationId = selected.id;

  const safeCount = state.stations.filter((s) => s.risk === "Low" && s.status === "Online").length;
  const watchCount = state.stations.filter((s) => s.risk === "Moderate" || s.risk === "High" || s.risk === "Critical").length;

  workspace.innerHTML = `
    <section class="role-banner">
      <div>
        <h2>Public Water Quality &amp; Prediction Portal (No Login Required)</h2>
        <p>Open read-only view of validated WQMS readings, BIS IS 10500 compliance, and AI-predicted vs. lab-confirmed advisories. Quarantined probe glitches never trigger false public panic.</p>
      </div>
      <button type="button" id="public-export-btn" class="btn btn-primary">Download Open Data (CSV)</button>
    </section>

    <section class="kpi-grid" aria-label="Public water network summary">
      <div class="kpi-card">
        <div class="kpi-label">Monitored WQMS Stations</div>
        <div class="kpi-value">${state.stations.length}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Stations Verified Safe</div>
        <div class="kpi-value" style="color:var(--safe);">${safeCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active Advisories / Watch</div>
        <div class="kpi-value" style="color:var(--high);">${watchCount}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Priority Sites (Schools / Anganwadis)</div>
        <div class="kpi-value">${state.stations.filter((s) => s.priority).length}</div>
      </div>
    </section>

    <div class="split-grid">
      <section class="panel" aria-label="Station explorer">
        <div class="panel-header">
          <h3>Monitored Stations</h3>
          <span class="station-meta">${filtered.length} shown</span>
        </div>
        <div class="controls-row">
          <input id="pub-search" class="input-field" type="search" placeholder="Search city, school, river..." value="${state.searchQuery}" aria-label="Search stations" />
          <select id="pub-filter" class="select-field" aria-label="Filter by risk">
            <option value="all" ${state.riskFilter === "all" ? "selected" : ""}>All Risk Levels</option>
            <option value="low" ${state.riskFilter === "low" ? "selected" : ""}>Low / Safe</option>
            <option value="moderate" ${state.riskFilter === "moderate" ? "selected" : ""}>Moderate</option>
            <option value="high" ${state.riskFilter === "high" ? "selected" : ""}>High</option>
            <option value="critical" ${state.riskFilter === "critical" ? "selected" : ""}>Critical</option>
          </select>
        </div>
        <div class="station-list">
          ${filtered.map((st) => `
            <button type="button" class="station-card ${st.id === selected.id ? "selected" : ""}" data-select-station="${st.id}">
              <div class="card-top">
                <span class="station-title">${st.name}</span>
                <span class="badge ${getRiskBadgeClass(st.risk, st.status)}">${getPublicStatusText(st)}</span>
              </div>
              <div class="card-top">
                <span class="station-meta">${st.location}</span>
                ${st.priority ? '<span class="badge badge-priority">Priority Site</span>' : ""}
              </div>
            </button>
          `).join("")}
        </div>
      </section>

      <section class="panel" aria-label="Selected station public details">
        <div class="panel-header">
          <div>
            <h3>${selected.name}</h3>
            <div class="station-meta">${selected.location} · Updated ${selected.lastHeartbeatMinAgo} min ago</div>
          </div>
          <span class="badge ${getRiskBadgeClass(selected.risk, selected.status)}">${selected.verification}</span>
        </div>

        <div class="callout ${selected.status !== "Online" ? "callout-maint" : selected.risk === "Critical" ? "callout-critical" : selected.risk === "High" || selected.risk === "Moderate" ? "callout-warn" : "callout-safe"}">
          <strong>Status Summary (${selected.risk} Risk · Trend: ${selected.trend}):</strong>
          <div style="margin-top:4px;">${selected.explanation}</div>
        </div>

        <div class="metrics-grid">
          ${Object.entries(BIS_LIMITS).map(([key, meta]) => {
            const val = selected.readings[key];
            return `
              <div class="metric-box">
                <div class="metric-name">${meta.label}</div>
                <div class="metric-val">${val === null ? "Maintenance" : `${val} ${meta.unit}`}</div>
                <div class="metric-limit">${meta.limitText}</div>
              </div>
            `;
          }).join("")}
        </div>

        ${buildTrendSvg(selected)}

        <div class="callout">
          <strong>30-Day Source Context:</strong> ${selected.recurringNote}
        </div>
      </section>
    </div>
  `;

  document.getElementById("pub-search").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    render();
  });
  document.getElementById("pub-filter").addEventListener("change", (e) => {
    state.riskFilter = e.target.value;
    render();
  });
  document.getElementById("public-export-btn").addEventListener("click", () => {
    const rows = [
      ["Station ID", "Station Name", "Location", "Status", "Risk Tier", "Verification", "pH", "Turbidity (NTU)", "DO (mg/L)", "Temp (C)"],
      ...state.stations.map((s) => [
        s.id, s.name, s.location, s.status, s.risk, s.verification,
        s.readings.ph ?? "Maintenance", s.readings.turbidity, s.readings.do, s.readings.temp
      ])
    ];
    downloadCsv("aquasense-public-water-data.csv", rows);
  });
  workspace.querySelectorAll("[data-select-station]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedStationId = btn.dataset.selectStation;
      render();
    });
  });
}

function renderOperatorView() {
  const activeAlerts = state.alerts.filter((a) => a.status !== "Resolved");
  workspace.innerHTML = `
    <section class="role-banner">
      <div>
        <h2>Plant &amp; Supply Operator Console</h2>
        <p>WTP Operator &amp; PHED / ULB Engineer (JE/AE) — Triage abnormal WQMS patterns, review recommended testing &amp; treatment actions, acknowledge alerts, and route confirmatory lab checks.</p>
      </div>
      <span class="badge ${activeAlerts.length ? "badge-high" : "badge-safe"}">${activeAlerts.length} Active Alert(s)</span>
    </section>

    <div class="station-list">
      ${state.alerts.map((al) => {
        const st = state.stations.find((s) => s.id === al.stationId);
        return `
          <article class="panel">
            <div class="panel-header">
              <div>
                <h3>${al.id} · ${al.stationName} ${al.priority ? '<span class="badge badge-priority">Priority Site</span>' : ""}</h3>
                <div class="station-meta">${al.createdAt} · Category: ${al.category} · Lab Confirmation: <strong>${al.labResult}</strong></div>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <span class="badge ${al.severity === "Critical" ? "badge-critical" : al.severity === "High" ? "badge-high" : "badge-watch"}">${al.severity} Risk</span>
                <span class="badge badge-maint">${al.status}</span>
              </div>
            </div>

            <div class="callout ${al.severity === "Critical" ? "callout-critical" : "callout-warn"}">
              <strong>Abnormal Pattern Detected:</strong> ${al.summary}
            </div>

            <div class="split-grid" style="margin-top:10px;">
              <div class="callout">
                <strong>Recommended Confirmatory Tests (BIS IS 10500)</strong>
                <ul class="list-tight">
                  ${st.recommendedTests.map((t) => `<li>${t}</li>`).join("")}
                </ul>
              </div>
              <div class="callout">
                <strong>Recommended Treatment &amp; Containment Actions</strong>
                <ul class="list-tight">
                  ${st.recommendedTreatments.map((t) => `<li>${t}</li>`).join("")}
                </ul>
              </div>
            </div>

            ${al.treatmentLogs.length ? `
              <div class="callout callout-safe">
                <strong>Logged Operator Actions:</strong>
                <ul class="list-tight">${al.treatmentLogs.map((l) => `<li>${l}</li>`).join("")}</ul>
              </div>
            ` : ""}

            ${al.labNotes ? `
              <div class="callout">
                <strong>Lab Technician Verification:</strong> ${al.labResult} — ${al.labNotes}
              </div>
            ` : ""}

            <div class="btn-row">
              ${al.status === "Open" ? `<button type="button" class="btn btn-primary" data-ack="${al.id}">Acknowledge Alert</button>` : ""}
              ${al.status !== "Resolved" ? `<button type="button" class="btn" data-log-treatment="${al.id}">Log Filtration / Chlorination Action</button>` : ""}
              ${!al.labRequested && al.status !== "Resolved" ? `<button type="button" class="btn" data-req-lab="${al.id}">Request Confirmatory Lab Test</button>` : ""}
              ${al.status !== "Resolved" ? `<button type="button" class="btn" data-resolve="${al.id}">Mark Resolved</button>` : ""}
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;

  workspace.querySelectorAll("[data-ack]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.ack);
      al.status = "Acknowledged";
      showToast(`${al.id} acknowledged by operator.`);
      render();
    });
  });

  workspace.querySelectorAll("[data-log-treatment]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.logTreatment);
      al.status = "Mitigation In Progress";
      al.treatmentLogs.push(`Action logged (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}): Increased pre-filtration & verified residual chlorine.`);
      showToast(`Treatment action logged on ${al.id}.`);
      render();
    });
  });

  workspace.querySelectorAll("[data-req-lab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.reqLab);
      al.labRequested = true;
      al.labResult = "Pending";
      showToast(`Confirmatory lab test queued for ${al.stationName}.`);
      render();
    });
  });

  workspace.querySelectorAll("[data-resolve]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.resolve);
      al.status = "Resolved";
      const st = state.stations.find((s) => s.id === al.stationId);
      if (st) {
        st.risk = "Low";
        st.trend = "Improving";
        st.verification = "Resolved — Returned to Safe Limits";
      }
      showToast(`${al.id} marked Resolved.`);
      render();
    });
  });
}

function renderLabView() {
  const queue = state.alerts
    .filter((a) => a.labRequested)
    .sort((a, b) => Number(b.priority) - Number(a.priority));

  workspace.innerHTML = `
    <section class="role-banner">
      <div>
        <h2>Water Testing Lab Verification Queue</h2>
        <p>District / Block / Sub-Divisional Lab Technician — Record formal BIS IS 10500 confirmatory results separately from field treatment logs to update operators, managers, and the public portal.</p>
      </div>
      <span class="badge badge-priority">${queue.filter((q) => q.labResult === "Pending").length} Pending Confirmation</span>
    </section>

    <div class="station-list">
      ${queue.length === 0 ? `<div class="panel">No confirmatory lab tests currently queued.</div>` : queue.map((al) => {
        const st = state.stations.find((s) => s.id === al.stationId);
        return `
          <article class="panel">
            <div class="panel-header">
              <div>
                <h3>${al.id} · ${al.stationName} ${al.priority ? '<span class="badge badge-priority">Priority Site</span>' : ""}</h3>
                <div class="station-meta">Triggered by: ${al.category} · Current Lab Status: <strong>${al.labResult}</strong></div>
              </div>
              <span class="badge ${al.labResult === "Confirmed Contamination" ? "badge-critical" : al.labResult === "False Alarm" ? "badge-safe" : "badge-watch"}">${al.labResult}</span>
            </div>

            <div class="callout">
              <strong>Recommended BIS IS 10500 Tests:</strong>
              <ul class="list-tight">${st.recommendedTests.map((t) => `<li>${t}</li>`).join("")}</ul>
            </div>

            <div class="field-group" style="margin-top:10px;">
              <label for="lab-note-${al.id}">BIS IS 10500 Lab Findings &amp; Sample Notes</label>
              <textarea id="lab-note-${al.id}" class="textarea-field" placeholder="e.g., Coliform positive (18 MPN/100mL), turbidity confirmed 6.2 NTU...">${al.labNotes}</textarea>
            </div>

            <div class="btn-row">
              <button type="button" class="btn btn-danger" data-lab-confirm="${al.id}">Mark Confirmed Contamination</button>
              <button type="button" class="btn btn-primary" data-lab-false="${al.id}">Mark False Alarm (Safe)</button>
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;

  workspace.querySelectorAll("[data-lab-confirm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.labConfirm);
      const note = document.getElementById(`lab-note-${al.id}`).value.trim() || "BIS IS 10500 exceedance confirmed by district laboratory.";
      al.labResult = "Confirmed Contamination";
      al.labNotes = note;
      al.escalated = true;
      const st = state.stations.find((s) => s.id === al.stationId);
      if (st) st.verification = "Lab-Confirmed Contamination";
      showToast(`${al.id} updated to Lab-Confirmed Contamination (Public portal & Manager updated).`);
      render();
    });
  });

  workspace.querySelectorAll("[data-lab-false]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const al = state.alerts.find((a) => a.id === btn.dataset.labFalse);
      const note = document.getElementById(`lab-note-${al.id}`).value.trim() || "Lab sample within BIS IS 10500 safe limits.";
      al.labResult = "False Alarm";
      al.labNotes = note;
      al.status = "Resolved";
      const st = state.stations.find((s) => s.id === al.stationId);
      if (st) {
        st.risk = "Low";
        st.trend = "Stable";
        st.verification = "Lab-Verified Safe (False Alarm Cleared)";
      }
      showToast(`${al.id} cleared as False Alarm.`);
      render();
    });
  });
}

function renderManagerView() {
  const escalated = state.alerts.filter((a) => a.escalated || a.severity === "Critical" || a.priority);
  workspace.innerHTML = `
    <section class="role-banner">
      <div>
        <h2>Water Manager &amp; Escalation Dashboard</h2>
        <p>VWSC / Gram Panchayat, ULB Officer, &amp; District Collector (DWSM) — Multi-station risk visibility, escalated critical incidents, recurring pollution trends, and IDSP/SPCB audit export.</p>
      </div>
      <button type="button" id="mgr-export-btn" class="btn btn-primary">Export Compliance &amp; Audit Report (CSV)</button>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h3>Regional WQMS Overview</h3>
        <span class="station-meta">Sorted by Risk &amp; Priority</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Station</th>
              <th>Type</th>
              <th>Status</th>
              <th>Predicted Risk</th>
              <th>Trend</th>
              <th>30-Day Pattern Summary</th>
            </tr>
          </thead>
          <tbody>
            ${state.stations.map((st) => `
              <tr>
                <td><strong>${st.name}</strong> ${st.priority ? '<span class="badge badge-priority">Priority</span>' : ""}<br><span class="station-meta">${st.location}</span></td>
                <td>${st.sourceType}</td>
                <td>${st.status}</td>
                <td><span class="badge ${getRiskBadgeClass(st.risk, st.status)}">${st.risk}</span></td>
                <td>${st.trend}</td>
                <td>${st.recurringNote}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h3>Escalated &amp; High-Priority Incidents (DWSM / IDSP Coordination)</h3>
        <span class="badge ${escalated.length ? "badge-critical" : "badge-safe"}">${escalated.length} Flagged</span>
      </div>
      ${escalated.length === 0 ? `<p class="station-meta">No escalated critical incidents right now.</p>` : escalated.map((al) => `
        <div class="callout ${al.severity === "Critical" || al.labResult === "Confirmed Contamination" ? "callout-critical" : "callout-warn"}">
          <strong>${al.id} · ${al.stationName}</strong> — ${al.severity} Risk · Lab: <strong>${al.labResult}</strong> · Status: ${al.status}
          <div style="margin-top:4px;">${al.summary}</div>
        </div>
      `).join("")}
    </section>
  `;

  document.getElementById("mgr-export-btn").addEventListener("click", () => {
    const rows = [
      ["Alert ID", "Station", "Severity", "Category", "Status", "Lab Result", "Escalated", "Summary"],
      ...state.alerts.map((a) => [a.id, a.stationName, a.severity, a.category, a.status, a.labResult, a.escalated ? "Yes" : "No", a.summary])
    ];
    downloadCsv("aquasense-manager-audit-report.csv", rows);
  });
}

function renderAdminView() {
  const faultStations = state.stations.filter((s) => s.status !== "Online" || s.faultyProbes.length > 0);

  workspace.innerHTML = `
    <section class="role-banner">
      <div>
        <h2>System Admin — Automated WQMS Fleet &amp; QA/QC Health</h2>
        <p>State / District Nodal Administrator — Onboard automated WQMS units with BIS IS 10500 defaults and resolve hardware faults (<code>Sensor Fault</code> / <code>Station Offline</code>) separately from contamination alerts.</p>
      </div>
      <span class="badge ${faultStations.length ? "badge-maint" : "badge-safe"}">${faultStations.length} Maintenance Notice(s)</span>
    </section>

    <div class="split-grid">
      <section class="panel">
        <div class="panel-header">
          <h3>Hardware &amp; QARTOD Maintenance Queue</h3>
          <span class="station-meta">Isolated from Public Contamination Alerts</span>
        </div>
        ${faultStations.length === 0 ? `<div class="callout callout-safe">All automated WQMS units and probes are healthy.</div>` : faultStations.map((st) => `
          <div class="callout callout-maint">
            <div class="card-top">
              <strong>${st.name} (${st.status})</strong>
              <button type="button" class="btn btn-primary" data-recalibrate="${st.id}">Mark Recalibrated / Online</button>
            </div>
            <ul class="list-tight">
              ${st.faultyProbes.map((f) => `<li><strong>${f.probe}:</strong> ${f.reason} (${f.detectedAt})</li>`).join("")}
            </ul>
          </div>
        `).join("")}
      </section>

      <section class="panel">
        <div class="panel-header">
          <h3>Register New Automated WQMS</h3>
          <span class="station-meta">Auto-applies BIS IS 10500 defaults</span>
        </div>
        <form id="add-station-form">
          <div class="form-grid">
            <div class="field-group">
              <label for="st-name">Station Name</label>
              <input id="st-name" class="input-field" required placeholder="e.g., Block B Anganwadi Intake" />
            </div>
            <div class="field-group">
              <label for="st-loc">Location (District · Block)</label>
              <input id="st-loc" class="input-field" required placeholder="e.g., Pune · Haveli" />
            </div>
            <div class="field-group">
              <label for="st-type">Source / Delivery Type</label>
              <select id="st-type" class="select-field">
                <option value="River Intake">River Intake</option>
                <option value="WTP Outlet">WTP Outlet</option>
                <option value="School">School (Priority)</option>
                <option value="Anganwadi">Anganwadi (Priority)</option>
                <option value="Groundwater Well">Groundwater Well</option>
              </select>
            </div>
            <div class="field-group">
              <label for="st-cadence">Reporting Interval</label>
              <select id="st-cadence" class="select-field">
                <option value="5">5 min (Offline timeout: 15 min)</option>
                <option value="15">15 min (Offline timeout: 45 min)</option>
              </select>
            </div>
          </div>
          <button type="submit" class="btn btn-primary">Register WQMS Station</button>
        </form>
      </section>
    </div>
  `;

  workspace.querySelectorAll("[data-recalibrate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const st = state.stations.find((s) => s.id === btn.dataset.recalibrate);
      st.status = "Online";
      st.lastHeartbeatMinAgo = 1;
      st.faultyProbes = [];
      if (st.readings.ph === null) st.readings.ph = 7.3;
      st.verification = "Normal — Verified Safe";
      st.category = "Normal Diurnal Cycle";
      st.explanation = "Probe recalibrated and station heartbeat restored; readings within BIS IS 10500 safe limits.";
      showToast(`${st.name} marked Online & recalibrated.`);
      render();
    });
  });

  document.getElementById("add-station-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("st-name").value.trim();
    const loc = document.getElementById("st-loc").value.trim();
    const type = document.getElementById("st-type").value;
    const cadence = Number(document.getElementById("st-cadence").value);
    const isPriority = type === "School" || type === "Anganwadi";
    const id = `wqms-0${state.stations.length + 1}`;

    state.stations.unshift({
      id,
      name,
      location: `${loc} · ${type}`,
      sourceType: type,
      priority: isPriority,
      cadenceMin: cadence,
      lastHeartbeatMinAgo: 0,
      status: "Online",
      risk: "Low",
      trend: "Stable",
      category: "Normal Diurnal Cycle",
      verification: "Normal — Verified Safe",
      explanation: "Newly registered WQMS operating within default BIS IS 10500 reference bands while building local diurnal baseline.",
      recommendedTests: ["No extra testing required."],
      recommendedTreatments: ["No intervention needed."],
      readings: { ph: 7.2, turbidity: 0.9, do: 7.0, temp: 25.0 },
      faultyProbes: [],
      seriesLabel: "Turbidity (NTU) — 24h Baseline vs. Live",
      baselineSeries: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
      liveSeries: [0.9, 0.9, 0.8, 0.9, 1.0, 0.9, 0.9, 0.9, 0.8, 0.9, 0.9, 0.9],
      recurringNote: "Newly onboarded station — baseline warm-up active."
    });

    state.selectedStationId = id;
    showToast(`Registered ${name} (${id}) with BIS IS 10500 defaults.`);
    render();
  });
}

function render() {
  roleButtons.forEach((b) => {
    const active = b.dataset.role === state.role;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });

  if (state.role === "public") renderPublicView();
  else if (state.role === "operator") renderOperatorView();
  else if (state.role === "lab") renderLabView();
  else if (state.role === "manager") renderManagerView();
  else if (state.role === "admin") renderAdminView();
}

/* Role Switching */
roleButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    state.role = btn.dataset.role;
    render();
  });
});

/* Demo Simulator Controls */
document.getElementById("sim-runoff").addEventListener("click", () => {
  const st = state.stations.find((s) => s.id === "wqms-02");
  st.risk = "High";
  st.trend = "Worsening";
  st.category = "Possible Organic / Runoff Load";
  st.verification = "AI-Predicted Watch — Being Checked";
  st.readings = { ph: 6.8, turbidity: 7.2, do: 3.9, temp: 28.4 };
  st.liveSeries = [0.8, 0.9, 1.0, 1.4, 2.2, 3.1, 4.2, 5.1, 5.9, 6.4, 6.9, 7.2];
  st.explanation = "Simulated runoff event at priority school tap: Turbidity climbed to 7.2 NTU and DO fell to 3.9 mg/L across 4 consecutive readings.";
  st.recommendedTests = ["Urgent E. coli & total coliform test (Priority School Site)", "Verify free residual chlorine immediately"];
  st.recommendedTreatments = ["Pause school tap distribution and switch to backup safe water", "Flush overhead storage tank and re-chlorinate"];

  state.alerts.unshift({
    id: `ALT-${1043 + state.alerts.length}`,
    stationId: st.id,
    stationName: st.name,
    priority: true,
    severity: "High",
    category: st.category,
    status: "Open",
    escalated: true,
    labRequested: true,
    labResult: "Pending",
    labNotes: "",
    treatmentLogs: [],
    createdAt: "Just now",
    summary: "Priority School Tap: Turbidity 7.2 NTU & DO 3.9 mg/L persisted across 4 intervals — escalated to Operator, Lab & DWSM."
  });

  state.selectedStationId = st.id;
  showToast("Simulated Organic Runoff at Govt. Primary School Tap — check Operator, Lab & Public views!");
  render();
});

document.getElementById("sim-industrial").addEventListener("click", () => {
  const st = state.stations.find((s) => s.id === "wqms-03");
  st.risk = "Critical";
  st.trend = "Worsening";
  st.category = "Industrial Acidic / Thermal Discharge";
  st.verification = "AI-Predicted Critical — Immediate Check";
  st.readings = { ph: 4.6, turbidity: 5.8, do: 4.1, temp: 34.8 };
  st.liveSeries = [7.2, 7.1, 7.1, 7.0, 6.8, 6.5, 6.0, 5.5, 5.1, 4.9, 4.7, 4.6];
  st.explanation = "Abrupt pH plunge to 4.6 alongside +6.0 °C thermal jump uncorrelated with sunlight — strong industrial chemical discharge signature.";
  st.recommendedTests = ["Immediate heavy-metal, chemical, and COD panel (BIS IS 10500)", "Document sample for SPCB upstream inspection"];
  st.recommendedTreatments = ["Isolate East Canal intake immediately", "Switch supply to alternate reservoir and notify DWSM / ULB"];

  state.alerts.unshift({
    id: `ALT-${1043 + state.alerts.length}`,
    stationId: st.id,
    stationName: st.name,
    priority: false,
    severity: "Critical",
    category: st.category,
    status: "Open",
    escalated: true,
    labRequested: true,
    labResult: "Pending",
    labNotes: "",
    treatmentLogs: [],
    createdAt: "Just now",
    summary: "CRITICAL: pH plunged to 4.6 and Temp spiked to 34.8 °C at East Canal Industrial Belt."
  });

  state.selectedStationId = st.id;
  showToast("Simulated Critical Industrial Acid Spill at East Canal!");
  render();
});

document.getElementById("sim-fault").addEventListener("click", () => {
  const st = state.stations.find((s) => s.id === "wqms-02");
  st.status = "Probe Maintenance";
  st.risk = "Low";
  st.trend = "Stable";
  st.readings.ph = null;
  st.category = "Sensor Fault Quarantined (pH Probe)";
  st.verification = "Probe Maintenance — Other Sensors Safe";
  st.explanation = "QARTOD Gross-Range check blocked an impossible pH reading (19.4) and quarantined the pH probe. Remaining probes stay healthy — zero false contamination alert sent.";
  st.faultyProbes = [{ probe: "pH", reason: "Gross-Range violation (19.4 outside 0–14)", detectedAt: "Just now" }];
  state.selectedStationId = st.id;
  showToast("QARTOD quarantined pH=19.4 as Sensor Fault — System Admin notified, Public Portal kept calm!");
  render();
});

document.getElementById("sim-reset").addEventListener("click", () => {
  const prevRole = state.role;
  state = createInitialState();
  state.role = prevRole;
  showToast("Demo data reset.");
  render();
});

render();
