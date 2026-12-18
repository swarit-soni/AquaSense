# Product Requirements Document (PRD): AquaSense

**Project:** AquaSense — AI-Based Smart Water Quality Monitoring and Contamination Prediction System (PS11)  
**Document Version:** 1.0 (MVP)  
**Role:** Product Management  
**Status:** Ready for High-Level Design (HLD)

---

## 1. Product Objective & Problem Summary

### 1.1 The Problem Being Solved
Access to clean and safe drinking water remains a major challenge in many communities due to industrial pollution, agricultural runoff, improper waste disposal, and inadequate water quality monitoring. Because traditional testing is often manual, infrequent, or fragmented, contamination is identified too late—after people have already been exposed—creating serious public health risks and forcing costly, reactive crisis responses.

### 1.2 Product Objective
**AquaSense** is an intelligent water quality monitoring and contamination prediction platform designed to close the time gap between pollution entering a water source and decision-makers acting on it.

Its ultimate objectives are to:
1. **Improve drinking water safety** by catching contamination before unsafe water reaches households.
2. **Support early contamination detection** by identifying abnormal multi-parameter patterns and forecasting emerging risks before safety limits fail.
3. **Promote sustainable water resource management** through continuous visibility into source health, targeted treatment, and long-term trend tracking.

### 1.3 Alignment with the Problem Tree
- **Root Causes Addressed:** External pollution pressures (industrial, agricultural, waste), slow/fragmented monitoring of key parameters (`pH`, `turbidity`, `dissolved oxygen`, `temperature`), and the lack of predictive pattern analysis or clear response guidance.
- **Core Bottleneck Solved:** The absence of a single intelligent system that turns raw water measurements into early contamination warnings and actionable next steps.
- **Target Outcomes Enabled:** Reduced exposure to unsafe water, shift from reactive emergency response to proactive intervention, and data-backed watershed stewardship.

---

## 2. Target Users & Stakeholders

AquaSense serves distinct user groups with different workflows, alongside non-operator stakeholders whose constraints shape the product.

### 2.1 Direct Users (Responders, Station Admins & Public Viewers)

Because routine water monitoring is **completely automated through Water Quality Monitoring Stations (WQMS)**, there are no manual routine data-entry users. Direct users fall into two distinct access groups: **authenticated responders/admins** who act on alerts or manage stations, and **public viewers** who openly inspect water quality data and contamination predictions without logging in.

| User Role | Primary Responsibilities | Core Needs from AquaSense | What Breaks If Ignored |
| :--- | :--- | :--- | :--- |
| **Plant & Supply Operator**<br>*WTP Operator & PHED / ULB Engineer (JE/AE)* | Receives real-time anomaly and prediction alerts; operates treatment plants (dosing, filtration) and piped schemes (isolating lines, flushing, deploying tankers/CWPPs) | Immediate alert delivery, plain-language anomaly & prediction explanations, actionable treatment & containment steps | Alert fatigue, ignored warnings, delayed isolation of contaminated lines |
| **Lab Technician**<br>*Lab Technician / Chemist (District / Block / Sub-Divisional Water Testing Lab)* | Triggered only when an alert recommends confirmatory testing; verifies formal samples against **BIS IS 10500** chemical and bacteriological (*E. coli* / total coliform) standards | Confirmatory-test queue linked to active WQMS alerts, structured entry of lab verification results separate from treatment logs | Unverified alerts, prolonged precautionary shutdowns, stalled incident closure |
| **Water Manager**<br>*Local Water Manager & Escalation Authority (VWSC / Gram Panchayat, ULB Officer, District Collector / DWSM)* | Receives escalated critical alerts; oversees predicted contamination risks across multiple WQMS sites, issues public advisories, and authorizes shutdowns or alternative supply | Multi-station risk overview, recurring pattern visibility, escalation tracking, exportable compliance and incident logs | Blind spots across habitations, delayed emergency tankers/CWPPs, reactive budgeting |
| **System Admin**<br>*State / District Nodal Administrator (SWSM / PHED / ULB Admin)* | Onboards automated WQMS units, receives `Sensor Offline`/`Sensor Fault` alerts, maintains **BIS IS 10500** thresholds, and configures alert routing | WQMS health visibility (online vs. faulty/offline), calibration status tracking, escalation rules, role-based access control | Unnoticed dead probes, misrouted critical alerts, unauthorized threshold changes |
| **Public Viewer (Read-Only)**<br>*Citizens, Parents, Researchers, NGOs, & Journalists* | Checks live/recent water safety, abnormal risk predictions, and historical trends for any monitored location without needing an account | Simple station map/list, plain-language safety & prediction labels, clear *Predicted vs. Lab-Confirmed* badges, and open historical data export | Low public trust, reliance on rumors during incidents, inability for researchers/communities to inspect local water safety |

### 2.2 Stakeholders (Do Not Operate Daily UI, Shape Design Constraints)

| Stakeholder | Interest in Outcomes | Design Constraints Imposed |
| :--- | :--- | :--- |
| **Residents & Schools**<br>*Community Residents & Priority Institutions (Households, Schools, Anganwadis)* | Safe drinking water (rural piped supply & urban tap water) and timely warnings before exposure | Alerts must trigger fast protective action and plain-language (and regional-language-ready) safety advisories; schools and anganwadis flagged as priority WQMS sites |
| **Standards & Water Missions**<br>*Drinking Water Standards & Mission Oversight (BIS IS 10500, DDWS / JJM, MoHUA / AMRUT 2.0)* | Compliance with **BIS IS 10500** acceptable/permissible limits and transparent monitoring records | Default reference thresholds aligned with **BIS IS 10500**; immutable audit trails distinguishing confirmed contamination from sensor faults |
| **Health Surveillance**<br>*Public Health & Disease Surveillance Units (IDSP / District Health Officers)* | Early correlation of bacteriological/chemical failures with waterborne illness clusters (diarrhea, cholera, jaundice) to deploy medical camps, ORS, and chlorine tablets | Bacteriological and high-severity contamination incidents must support shareable health-alert summaries for district health units |
| **Pollution Regulators**<br>*Environmental & Source Pollution Regulators (CPCB / SPCBs)* | Protection of raw ambient water sources (rivers, lakes, groundwater) and industrial/STP effluent compliance | Clear separation between raw-source pollution events and distribution-line failures with verifiable historical evidence |
| **Industries & Farms**<br>*Local Industrial Clusters (CETPs) & Agriculture / Irrigation Bodies* | Fair attribution of industrial effluent or seasonal agricultural runoff patterns and sustainable watershed use | Long-term source-level trend evidence rather than unverified blame |

---

## 3. Scope Definition (Version 1)

Version 1 focuses strictly on monitoring, early pattern detection, contamination risk prediction, alerting, and recommended actions.

### 3.1 In Scope (Version 1)
1. **Automated WQMS Registry:** Registering automated Water Quality Monitoring Stations across water sources and priority delivery points (rivers, reservoirs, groundwater wells, treatment plants, distribution lines, **schools, and anganwadis**) and tracking their active probes.
2. **Automated Continuous Measurement Ingestion:** Receiving continuous automated telemetry streams from WQMS units for `pH`, `turbidity`, `dissolved oxygen`, `temperature`, and optional auxiliary probe measurements (such as residual chlorine, TDS, conductivity, or nitrates).
3. **Data Validation & Probe Health Checks:** Filtering impossible values, detecting flatlined or drifting probes, flagging offline WQMS units, and separating hardware faults from water quality events.
4. **Baseline Learning & Anomaly Detection:** Identifying abnormal single-parameter shifts and correlated multi-parameter patterns relative to each WQMS site's normal behavior.
5. **Contamination Risk Prediction:** Forecasting short-term contamination risk levels (`Low`, `Moderate`, `High`, `Critical`) and probable contamination categories before limits breach.
6. **Alerting & Incident Workflow:** Sending severity-tiered alerts to assigned responders and tracking acknowledgment, confirmatory lab outcomes, mitigation actions, and resolution.
7. **Testing & Treatment Recommendations:** Providing context-specific confirmatory lab tests and immediate treatment/mitigation measures matched to the detected pattern.
8. **Historical Trends & Audit Reports:** Viewing past WQMS readings, anomaly timelines, and incident outcomes for sustainable water management.
9. **Public Transparency Portal & Open Data Access:** Providing login-free, read-only public access to validated WQMS readings, **BIS IS 10500** status, contamination risk predictions, and historical data exports for anyone interested.

### 3.2 Out of Scope (Version 1)
1. **Routine Manual Field Screening / FTK Workflows:** Routine monitoring is fully automated via WQMS; AquaSense does not include day-to-day manual field-kit data entry flows (only post-alert confirmatory lab results are attached to incidents).
2. **Autonomous Physical Hardware Control:** AquaSense will *recommend* closing intakes or adjusting dosing; it will not remotely actuate physical pumps, valves, or chemical injectors without human execution.
3. **WQMS Hardware Manufacturing or Custom Firmware:** The platform ingests measurements from automated stations rather than designing physical probes or station firmware.
4. **Utility Billing or Consumer Payments:** No invoicing, water metering billing, or payment processing.
5. **Public Consumer Social Feeds:** No citizen discussion boards or unmoderated crowdsourced alerts.
6. **Automated Government Portal Sync / Legal Filing:** The platform provides exportable audit and compliance reports rather than direct automated integration into external government portals (such as live WQMIS write-back or regulatory filing systems).

---

## 4. Problem Domain Context & Rules

Understanding the real-world water quality environment prevents brittle software behavior:

1. **Natural Fluctuation vs. Contamination:** Water temperature warms during the afternoon and cools at night; dissolved oxygen shifts inversely with temperature; seasonal rains raise baseline turbidity. **Domain rule:** An abnormal pattern must be judged against time-of-day and seasonal baselines for that specific source, not just rigid universal cutoffs.
2. **Multi-Parameter Signatures Matter:** Individual metrics can be ambiguous, whereas combinations tell a story:
   - *Sudden pH shift + temperature spike* → possible industrial/chemical discharge.
   - *Sharp turbidity rise + nutrient/conductivity shift after rainfall* → possible agricultural runoff.
   - *Dropping dissolved oxygen + rising turbidity* → possible organic pollution, sewage, or algal decay.
3. **Dirty Data & Sensor Drift Are Common:** Field sensors foul with algae, lose power, or send stuck values. **Domain rule:** A flatlined reading or impossible value (e.g., `pH 19`) must raise a *Maintenance / Sensor Check* notice, never a false *Contamination Emergency*.
4. **Automated WQMS Cadence & Connectivity Gaps:** Automated stations transmit continuously, yet remote sites still experience power cuts, network dropouts, or single-probe maintenance. **Domain rule:** When connectivity drops or one probe goes offline, the platform must continue evaluating healthy active probes, mark missing data clearly, and alert admins of the outage without triggering false contamination alarms.
5. **Trust Requires Explainability & Responsible Public Communication:** Operators will ignore an alert that only says *"Risk: 87%"*, and the general public can panic if a sensor glitch is mislabeled as toxic water. Every warning must show *which* parameters drifted and *why*, and public views must only show validated data while clearly distinguishing **AI-Predicted Risk (Under Check)** from **Lab-Confirmed Contamination**.

---

## 5. Functional Requirements

All requirements describe what the product does and how each workflow behaves in plain language, without implementation or technology choices.

### FR-1: Automated WQMS Registry & Configuration
- **FR-1.1 Create & Manage WQMS Units:** Authorized administrators and managers can register an automated WQMS with a station identifier, geographic hierarchy/location (e.g., district, block, gram panchayat/ward, habitation), source or delivery type (river intake, reservoir, groundwater well, WTP outlet, distribution node, **school**, **anganwadi**), priority flag, expected reporting interval, and assigned responders.
- **FR-1.2 Parameter Configuration & BIS IS 10500 Defaults:** Each WQMS specifies which core probes it tracks (`pH`, `turbidity`, `dissolved oxygen`, `temperature`) and any additional automated measurements (e.g., residual chlorine, TDS, conductivity, nitrates), pre-populated with **BIS IS 10500** acceptable/permissible reference limits where applicable.
- **Acceptance Criteria:** A newly registered WQMS immediately appears on the monitoring overview with an explicit status (`Waiting for Data`, `Healthy`, `Attention Needed`, `Warning`, `Critical`, or `Station Offline`).

### FR-2: Automated WQMS Ingestion, Validation & Probe Health
- **FR-2.1 Continuous Automated Telemetry Ingestion:** The system continuously receives automated reading packets from registered WQMS units without requiring manual operator entry.
- **FR-2.2 Input Validation & Fault Tagging:** Every incoming packet is checked for completeness, timestamp validity, and physical plausibility (for example, `pH` within `0–14`, `turbidity ≥ 0`). Implausible, duplicate, or stuck/flatlined probe readings are quarantined as `Sensor Fault` rather than fed into contamination alerts.
- **FR-2.3 Stale / Offline Station Detection:** If an automated WQMS stops reporting beyond its configured heartbeat interval, its status changes to `Station Offline` and system administrators receive a maintenance alert (distinct from water-contamination alerts).
- **Acceptance Criteria:** Valid WQMS readings appear in the station timeline within seconds of arrival; faulty probe values never trigger false contamination alerts and are visibly logged as hardware/data-quality events.

### FR-3: Baseline Profiling & Abnormal Pattern Detection
- **FR-3.1 Source Baseline Establishment:** Using available historical readings for a station, the system establishes normal operating ranges that account for typical daily and seasonal variation. Where history is limited, it falls back to configured safe drinking water reference bands until enough local baseline data is collected.
- **FR-3.2 Anomaly Identification:** As new readings arrive, the system evaluates both single-parameter spikes (rapid rate of change) and multi-parameter correlations (e.g., simultaneous turbidity increase and dissolved oxygen drop) against the baseline.
- **FR-3.3 Explainable Deviation Summary:** Whenever an abnormal pattern is flagged, the system records which parameters deviated, their current values vs. expected baseline range, and the direction/speed of change.
- **Acceptance Criteria:** Sustained abnormal multi-parameter shifts are flagged even before individual parameters cross severe regulatory limits, and every flagged anomaly displays a plain-language summary of why it was marked abnormal.

### FR-4: Contamination Risk Prediction & Categorization
- **FR-4.1 Predictive Risk Scoring:** By analyzing recent parameter trajectories and anomaly intensity, the system predicts the likelihood of upcoming contamination across defined risk tiers:
  - `Low` (normal baseline behavior)
  - `Moderate` (early drift / watch closely)
  - `High` (strong abnormal trend; intervention likely needed)
  - `Critical` (imminent or active unsafe water condition)
- **FR-4.2 Probable Contamination Pattern Tagging:** When risk rises to `Moderate` or above, the system indicates the most likely pollution pattern based on parameter behavior (e.g., *Possible Chemical/Industrial Shift*, *Possible Runoff/Sediment Event*, *Possible Organic/Biological Load*, or *Unclassified Anomaly*).
- **Acceptance Criteria:** Each station displays its current risk tier, short-term trend direction (`Improving`, `Stable`, `Worsening`), and probable category whenever risk is elevated.

### FR-5: Early-Warning Alerts & Incident Management
- **FR-5.1 Automated Alert Generation & Escalation:** When an anomaly or predicted risk crosses a station's configured severity threshold (`Moderate` watch or `High`/`Critical` action alert), the system automatically creates an alert record and dispatches notifications to assigned operators/engineers. Unacknowledged `Critical` alerts or confirmed priority-site failures (e.g., schools/anganwadis) escalate to the **DWSM / District Collector** or ULB authority, and confirmed bacteriological failures generate a shareable alert summary for **IDSP / District Health** coordination.
- **FR-5.2 Deduplication & Cooldown:** Repeated readings from the same ongoing event update the active incident rather than flooding operators with dozens of identical alerts.
- **FR-5.3 Incident Lifecycle & Role-Separated Updates:** Operators/engineers transition an alert through `Open` → `Acknowledged` → `Mitigation In Progress` → `Resolved` and record containment/treatment actions, while lab technicians attach formal **BIS IS 10500** confirmatory test results (`Confirmed Issue` or `False Alarm`).
- **Acceptance Criteria:** Critical alerts reach designated responders promptly, unacknowledged critical alerts escalate automatically, and lab confirmations stay cleanly separated from field treatment logs.

### FR-6: Testing & Treatment Recommendation Engine
- **FR-6.1 Confirmatory Testing Guidance:** Every `Moderate` or higher alert includes specific follow-up tests aligned with **BIS IS 10500** protocols and tailored to the observed parameter signature (e.g., recommending `H₂S` / *E. coli* / total coliform testing and residual chlorine checks after turbidity rise + dissolved oxygen drop, or heavy-metal/chemical screening after sharp pH + conductivity shifts).
- **FR-6.2 Treatment & Containment Measures:** Every `High` or `Critical` alert recommends immediate operational actions (e.g., *increase coagulation/filtration*, *boost chlorination / aeration*, *flush and disinfect distribution pipeline*, *temporarily isolate compromised source*, or *deploy alternative safe water via tankers / CWPPs until lab-cleared*).
- **FR-6.3 Plain-Language Rationale:** Each recommendation states clearly *why* it is suggested based on the active readings, plus any safety caveats (e.g., *"Confirm with lab sample before resuming normal distribution"*).
- **Acceptance Criteria:** Zero alerts are shown as raw numbers alone; every active warning presents at least one recommended verification or treatment step.

### FR-7: Historical Analytics & Sustainable Water Management
- **FR-7.1 Time-Series Exploration:** Users can inspect historical charts and logs for any station across selectable time ranges (`24h`, `7d`, `30d`, custom range) with anomaly and incident markers overlaid.
- **FR-7.2 Recurring Pattern Summary:** Managers can view summaries showing which stations experienced the most frequent risk events, common time windows (e.g., post-rain or industrial shift hours), and average response times.
- **FR-7.3 Audit Export:** Managers can export station measurement histories and incident resolution logs for regulatory review or community reporting.
- **Acceptance Criteria:** All readings, alerts, acknowledgments, and resolution notes remain searchable and exportable with complete timestamps.

### FR-8: Public Water Quality & Prediction Portal (Read-Only)
- **FR-8.1 Login-Free Public Station Explorer:** Anyone interested can browse or search monitored WQMS locations without creating an account and view latest validated parameter readings (`pH`, `turbidity`, `dissolved oxygen`, `temperature`, etc.) alongside **BIS IS 10500** safe reference limits.
- **FR-8.2 Public Prediction & Verification Status:** Public station views display the current contamination risk tier (`Low`, `Moderate`, `High`, `Critical`), short-term trend (`Improving`, `Stable`, `Worsening`), probable anomaly pattern, and an explicit verification badge (*Normal*, *AI-Predicted Watch — Being Checked*, or *Lab-Confirmed Contamination*).
- **FR-8.3 Open Historical Data & Downloads:** Citizens, researchers, NGOs, and journalists can inspect public historical timelines and download validated station measurements and resolved public advisory summaries in standard open formats.
- **FR-8.4 Safety & Privacy Redaction:** Quarantined `Sensor Fault` readings are withheld from public contamination status (shown instead as *Station Maintenance / Probe Check*), and private responder contact details or internal operational notes are never exposed publicly.
- **Acceptance Criteria:** All validated WQMS data and predictions are publicly viewable with zero login wall, while no unvalidated sensor glitches or private responder details appear in public views or downloads.

---

## 6. Non-Functional & Quality Requirements

Derived directly from stakeholder needs (public safety, regulatory trust, and field usability):

1. **Timeliness:** Newly ingested readings must be evaluated for anomalies, risk prediction, and alert dispatch within near real time (target under 1 minute from data arrival for critical alerts).
2. **Reliability & Partial-Data Resilience:** If one sensor parameter is temporarily unavailable (for instance, dissolved oxygen is offline while pH and turbidity remain active), the system must continue evaluating available parameters and clearly note reduced confidence rather than failing silently.
3. **Explainability & Trust:** Every risk score and recommendation must trace back to observable parameter changes so operators and regulators can audit decisions.
4. **Usability in Field & Control-Room Contexts:** Interfaces must be readable on both desktop monitors and mobile screens, using clear status labels and icons rather than relying on color alone.
5. **Data Integrity & Access Control:** Validated station measurements, risk predictions, and historical trends are openly readable without login, while only authenticated authorized roles may alter station thresholds, acknowledge incidents, record containment actions, or enter lab results; all operational actions preserve an uneditable audit trail.

---

## 7. Key User Journeys

### Journey 1: Early Contamination Warning (WTP Operator / PHED or ULB Engineer & Lab Technician)
1. Continuous readings at *North River Intake* show turbidity climbing steadily alongside a drop in dissolved oxygen over 90 minutes, even though neither has crossed severe limits yet.
2. AquaSense flags a **High Risk — Possible Organic/Runoff Load** anomaly and alerts the assigned WTP operator and PHED/ULB engineer.
3. The operator opens the alert, sees the side-by-side comparison against the station's normal baseline and **BIS IS 10500** limits, and reads the recommendations: *"1. Collect sample for coliform/E. coli & BOD check. 2. Increase pre-filtration and verify residual chlorine."*
4. The operator marks the alert `Acknowledged`, logs the filtration adjustment, and routes a sample request to the District Lab Technician, who attaches the formal **BIS IS 10500** confirmation before closing the incident.

### Journey 2: WQMS Probe Fault vs. Real Contamination Triage (System Admin & Operator)
1. A remote WQMS at a village **school** supply node begins sending a flatlined `pH` reading (`0.00`) after a power surge while `turbidity`, `dissolved oxygen`, and `temperature` remain normal.
2. AquaSense quarantines the invalid `pH` values as `Sensor Fault`, evaluates the remaining healthy probes, and sends a maintenance notice to the **System Admin** instead of triggering a false contamination panic.
3. Normal water delivery continues uninterrupted while the probe is inspected and recalibrated.

### Journey 3: District & Municipal Sustainability Review (ULB Manager / DWSM & IDSP Coordination)
1. At month-end, the municipal manager / **DWSM** officer opens the historical analytics view across community water sources.
2. They notice recurring `Moderate`–`High` pH and temperature anomalies every Tuesday night at *East Canal Station*, plus two bacteriological incidents flagged for **IDSP / District Health** monitoring.
3. They export the timestamped incident report to coordinate an upstream **SPCB** industrial inspection and adjust preventive monitoring schedules.

### Journey 4: Public Transparency & Open Data Access (Public Viewer / Citizen / Researcher)
1. A parent or local researcher opens AquaSense's public portal without logging in and searches for their neighborhood or school's WQMS station.
2. They immediately see the latest validated `pH`, `turbidity`, `dissolved oxygen`, and `temperature` values compared against **BIS IS 10500** limits, along with the current prediction status (*Low Risk — Normal* or *Moderate Watch — Under Verification*).
3. The researcher downloads the last 30 days of validated station readings and resolved incident summaries to study seasonal runoff patterns in the area.

---

## 8. Success Metrics

| Metric | What It Measures | Target Direction |
| :--- | :--- | :--- |
| **Early Detection Lead Time** | Time gained between AquaSense's initial warning and when water would have breached unsafe limits | Maximize (hours of advance warning) |
| **Alert Precision (Confirmed vs. False Alarm)** | Share of triggered `High`/`Critical` alerts confirmed by follow-up checks vs. marked false alarm | ≥ 80% useful/confirmed alerts after baseline calibration |
| **Mean Time to Acknowledge (MTTA)** | How quickly operators acknowledge critical alerts after dispatch | Minimize (e.g., < 15 minutes during active hours) |
| **Data Completeness / Fault Isolation** | Percentage of faulty or missing readings caught cleanly without causing false contamination alerts | 100% of out-of-range sensor glitches isolated as `Sensor Fault` |

---

## 9. Open Questions to Resolve Before High-Level Design

1. **Minimum Baseline Period:** How many days of historical data are needed per water source before site-specific anomaly baselines replace default **BIS IS 10500** reference thresholds?
2. **Escalation SLA to DWSM / ULB Authority:** After how many minutes should an unacknowledged `Critical` alert escalate to the **District Collector / DWSM** or senior municipal officer (and should priority sites like schools/anganwadis use a shorter SLA)?
3. **WQMS Heartbeat & Post-Calibration Warm-Up:** What offline timeout defines `Station Offline`, and how should baselines adjust right after a WQMS probe is cleaned or recalibrated so calibration shifts aren't flagged as contamination?
4. **Export Format Compatibility & Regional Languages:** Should v1 audit exports match **WQMIS / Pey Jal Survekshan** reporting columns, and which regional languages are prioritized first for operator alerts and community advisories?
5. **Public Prediction Confirmation Policy:** Should `High`/`Critical` AI predictions appear on the public portal immediately (labeled *AI-Predicted — Under Verification*), or only after persisting across a brief confirmation window (e.g., 2–3 consecutive readings) to prevent false public panic?
