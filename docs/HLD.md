# High-Level Design: AquaSense

**Document Version:** 1.0  
**Status:** Draft  
**Document Owner:** CTO, AquaSense  
**Requirements Reference:** [PRD.md](PRD.md)

> **Abstract:** This document presents the high-level design of AquaSense. It defines the system's non-functional qualities, constraints, and assumptions, decomposes the platform into eight responsibility-based modules, maps how those modules connect and exchange information, and documents the core architectural decisions behind the structure.

---

## 1. Introduction

**Purpose.** This document describes the high-level architecture of the AquaSense platform. It translates the product requirements in [PRD.md](PRD.md) into a set of major modules, defines a single clear responsibility for each module, and specifies the directed connections between them.

**Scope.** This document covers the structural decomposition of AquaSense: the system overview, non-functional requirements, constraints and assumptions, major modules and their responsibilities, module interactions, traced user flows, and key design decisions. It deliberately excludes database schemas, API endpoint specifications, class-level design, UI wireframes, and technology stack choices; those belong to subsequent Low-Level Design artifacts.

**Intended Audience.** Engineers, designers, product stakeholders, and reviewers who need a shared understanding of AquaSense's overall structure before designing or building any individual module.

---

## 2. System Overview

AquaSense is an intelligent water quality monitoring and contamination prediction platform that continuously analyzes readings from automated Water Quality Monitoring Stations (WQMS), spots abnormal parameter shifts early, forecasts contamination risks before BIS IS 10500 safe limits fail, and coordinates timely operator treatment, confirmatory lab testing, manager escalation, and public water safety transparency.

The system serves five distinct user groups—Plant & Supply Operators, Lab Technicians, Water Managers, System Admins, and Public Viewers—and is decomposed into **eight modules**. Module boundaries follow business responsibilities rather than technical layers so that parts of the system that change for different reasons remain isolated and easy to evolve.

### 2.1 User Types

| User Type | Primary Needs |
| :--- | :--- |
| **Plant & Supply Operator** | View live and recent station readings against baselines and BIS IS 10500 limits, receive early contamination warnings with recommended tests and treatment steps, acknowledge alerts, log containment actions, and request lab verification. |
| **Lab Technician** | View a prioritized queue of open alerts needing confirmatory sampling, record formal BIS IS 10500 lab outcomes, and classify warnings as confirmed contamination or false alarms. |
| **Water Manager** | Monitor a multi-station regional risk overview, receive escalations for unacknowledged critical or priority-site warnings, inspect historical timelines and recurring patterns, and export regulatory or community reports. |
| **System Admin** | Register and maintain WQMS profiles and BIS IS 10500 reference limits, assign user roles, configure station alert routing and escalation contacts, and receive hardware maintenance notices separately from contamination alerts. |
| **Public Viewer** | Search monitored stations without logging in, view validated readings, contamination risk predictions, and *AI-Predicted* versus *Lab-Confirmed* status, explore historical trends, and download validated datasets and resolved public advisories. |

### 2.2 Module Overview

| Module | One-Sentence Responsibility | PRD Coverage |
| :--- | :--- | :--- |
| **Identity & Access Control** | Manages user accounts, role assignments, and authentication for all internal AquaSense users. | FR 13 (and auth for FR 1–12) |
| **Station & Telemetry Registry** | Manages Water Quality Monitoring Station registrations, BIS IS 10500 reference limits, and validated sensor measurements while detecting station or probe faults. | FR 1, FR 11, FR 12 |
| **Contamination Risk Intelligence** | Analyzes validated station readings against historical baselines to detect abnormal patterns, predict contamination risk, and generate testing or treatment recommendations. | FR 1, FR 2, FR 3, FR 7, FR 9 |
| **Incident & Alert Management** | Tracks active contamination warnings through operator acknowledgement, treatment action logging, priority escalation, and final resolution. | FR 2, FR 3, FR 4, FR 7, FR 8, FR 9 |
| **Lab Verification** | Manages the prioritized confirmatory testing queue and records formal BIS IS 10500 lab outcomes to confirm contamination or close false alarms. | FR 5, FR 6 |
| **Notification & Escalation Service** | Stores station alert routing rules and delivers contamination alerts, manager escalations, and hardware maintenance notices when triggered by other modules. | FR 2, FR 8, FR 12, FR 13 |
| **Analytics & Reporting** | Provides water managers with multi-station risk overviews, historical trend inspection, recurring pattern views, and exportable measurement and incident reports. | FR 7, FR 9, FR 10 |
| **Public Water Safety Portal** | Provides login-free public access to search stations, view validated readings with *AI-Predicted* versus *Lab-Confirmed* status, explore trends, and download public datasets and resolved advisories. | FR 14, FR 15 |

---

## 3. Non-Functional Requirements, Constraints, and Assumptions

### 3.1 Non-Functional Requirements

| Quality Type | Measurable Standard for AquaSense |
| :--- | :--- |
| **Usability** | A first-time plant operator can inspect a station warning, read its plain-language recommended test or treatment step, and acknowledge the alert within two minutes without manual training; a public viewer can look up a local station's safety status in under 30 seconds without creating an account. |
| **Reliability** | Critical contamination alerts and priority-site escalations must never be silently dropped; station offline or probe fault events must be isolated so faulty sensor data does not trigger false contamination warnings or crash active dashboards. |
| **Performance** | Live station readings and multi-station overviews must load within two seconds; contamination warnings must be generated and dispatched within one minute of anomalous sensor telemetry arriving. |
| **Security** | Role-based access must restrict station configuration, alert acknowledgement, and lab result entry to authorized roles only; the Public Water Safety Portal must expose only validated readings, risk predictions, and resolved public advisories, never internal operational logs or unvalidated probe faults. |
| **Scalability** | The system must handle regional growth from tens to thousands of automated monitoring stations reporting continuous readings and simultaneous public traffic spikes during local water advisories without degrading alert delivery or search response times. |
| **Maintainability** | Adding new water quality parameters, updating contamination prediction logic, changing BIS IS 10500 reference thresholds, or adding a new notification delivery channel must be possible within a single module without rewriting unrelated workflows. |

### 3.2 Constraints

- **Regulatory alignment:** All water safety thresholds and formal lab verification records must conform to BIS IS 10500 drinking water standards.
- **Unauthenticated public access:** Public viewers must be able to search, view, and download validated water safety information without logging in.
- **Alert separation:** Hardware and probe maintenance notices must remain strictly separate from water contamination warnings so operators do not suffer alert fatigue or confuse sensor failures with public health threats.
- **Field-ready accessibility:** Operators, lab technicians, and public viewers often access the platform from mobile devices over variable or low-bandwidth regional networks.

### 3.3 Assumptions

- Automated Water Quality Monitoring Stations transmit time-stamped measurements for core parameters (`pH`, `turbidity`, `dissolved oxygen`, `temperature`) at regular intervals, though occasional network dropouts and probe drift will occur.
- Each station has at least one assigned operator and an escalation contact configured by a system admin before going live.
- Confirmatory laboratory testing against BIS IS 10500 standards happens offline in district or block labs and is entered manually by lab technicians after sample analysis.
- Historical data for a newly registered station may be sparse initially, so baseline anomaly detection starts conservatively and improves as station history accumulates.

---

## 4. Module Descriptions

### 4.1 Identity & Access Control
**Responsibility.** Manages user accounts, role assignments, and authentication for all internal AquaSense users.

- Handles login, session verification, and account management for operators, lab technicians, water managers, and system admins.
- Allows system admins to assign and update user roles and station-level permissions.
- Acts as the single source of verified user identity and role authorization for all authenticated modules.
- Does not gate the Public Water Safety Portal, which operates without user login.

### 4.2 Station & Telemetry Registry
**Responsibility.** Manages Water Quality Monitoring Station registrations, BIS IS 10500 reference limits, and validated sensor measurements while detecting station or probe faults.

- Allows system admins to register and edit stations with location details, source type, priority status (such as schools or anganwadis), monitored parameters, and BIS IS 10500 reference limits.
- Receives incoming sensor telemetry (`pH`, `turbidity`, `dissolved oxygen`, `temperature`, and other configured parameters) and validates each reading against probe health rules.
- Identifies offline stations and invalid or flatlined probe readings, flagging them as hardware faults and signaling the Notification & Escalation Service separately from contamination alerts.
- Stores validated live and historical measurements and supplies station metadata, limits, and validated readings to authorized consuming modules.

### 4.3 Contamination Risk Intelligence
**Responsibility.** Analyzes validated station readings against seasonal and diurnal baselines using a dual-process (System-1 fast decision + System-2 async deep analysis) ML and deterministic BIS IS 10500 safety-floor engine to forecast contamination risk, estimate time-to-breach, and generate testing or treatment recommendations.

- Maintains normal parameter baselines per station partitioned by seasonal and diurnal context buckets using validated historical telemetry.
- Executes a synchronous **System-1 fast decision path** (trained multivariate anomaly and calibrated risk models with a non-negotiable deterministic **BIS IS 10500 safety floor**) on every telemetry arrival to compute risk level, trend direction, prediction confidence, and projected time-to-breach without delaying urgent alerts.
- Triggers an asynchronous **System-2 deep analysis path** when anomalies are detected to perform multi-window root-cause attribution, cross-station regional correlation, and richer explanation enrichment without blocking alert dispatch.
- Consumes finalized *Lab-Confirmed* and *False Alarm* outcomes from **Lab Verification** in a closed-loop calibration and drift-monitoring workflow to improve model accuracy over time, with shadow deployment and rollback safeguards.
- Generates plain-language explanations of abnormal parameter shifts along with recommended confirmatory lab tests and immediate treatment or containment measures grounded in approved SOPs.
- Signals **Incident & Alert Management** whenever abnormal patterns or elevated contamination risk predictions cross warning criteria.

### 4.4 Incident & Alert Management
**Responsibility.** Tracks active contamination warnings through operator acknowledgement, treatment action logging, priority escalation, and final resolution.

- Creates and owns each contamination alert record, pairing the predicted risk level and plain-language recommendations with an initial *AI-Predicted* status.
- Allows plant and supply operators to view active warnings, acknowledge alerts, log treatment or containment actions taken, and request confirmatory lab testing.
- Monitors unacknowledged critical warnings and warnings affecting priority sites (such as schools or anganwadis), triggering escalation events to water managers.
- Receives formal verification outcomes from Lab Verification to update an alert's status to *Lab-Confirmed* or *False Alarm* and close resolved incidents.

### 4.5 Lab Verification
**Responsibility.** Manages the prioritized confirmatory testing queue and records formal BIS IS 10500 lab outcomes to confirm contamination or close false alarms.

- Presents lab technicians with a prioritized queue of open alerts requiring confirmatory water testing, including recommended confirmatory tests.
- Allows lab technicians to record formal BIS IS 10500 confirmatory test results against a queued alert.
- Records whether the formal test confirms contamination or marks the warning as a false alarm, and sends the verified outcome to Incident & Alert Management.

### 4.6 Notification & Escalation Service
**Responsibility.** Stores station alert routing rules and delivers contamination alerts, manager escalations, and hardware maintenance notices when triggered by other modules.

- Allows system admins to configure station-specific alert routing and escalation contacts.
- Receives trigger signals from Incident & Alert Management for operator contamination warnings and water manager escalations.
- Receives trigger signals from Station & Telemetry Registry for station offline and probe fault maintenance notices, routing them exclusively to system admins.
- Owns all message formatting and delivery logic so notification channels can change without modifying the modules that raise events.

### 4.7 Analytics & Reporting
**Responsibility.** Provides water managers with multi-station risk overviews, historical trend inspection, recurring pattern views, exportable measurement and incident reports, and grounded LLM narrative briefs and natural-language analytics Q&A.

- Aggregates station metadata, live safety status, predicted risk levels, confidence, time-to-breach, and trend directions into a multi-station overview highlighting priority sites.
- Enables water managers to inspect historical parameter timelines, recurring contamination patterns, and incident logs across selectable date ranges.
- Generates deterministic, exportable station measurement histories and incident resolution reports for regulatory, health, or community review.
- Provides an optional, RBAC-scoped **grounded LLM narrative and Q&A layer** that synthesizes executive briefs and answers manager questions strictly over retrieved structured projections, enforces deterministic numeric/citation verification, never computes risk scores or chemical dosages, and falls back cleanly to deterministic templates when unavailable or unverified.

### 4.8 Public Water Safety Portal
**Responsibility.** Provides login-free public access to search stations, view validated readings with *AI-Predicted* versus *Lab-Confirmed* status, explore trends, and download public datasets and resolved advisories.

- Allows public viewers to search monitored stations and view validated water quality readings, contamination risk predictions, and clear *AI-Predicted* versus *Lab-Confirmed* verification status without logging in.
- Allows public viewers to explore historical water quality trends for any monitored station.
- Provides downloadable validated station measurement histories and resolved public advisory summaries while strictly hiding internal operator logs, escalation contacts, and raw hardware faults.

---

## 5. Module Interactions

### 5.1 Connection Table

Connections are intentional and sparse. Each row records the initiating module (**From**), the receiving module (**To**), and what information or signal flows across the boundary.

| From | To | What Flows and Why |
| :--- | :--- | :--- |
| All authenticated modules | **Identity & Access Control** | Verifies user identity and role permissions before permitting internal actions. |
| **Station & Telemetry Registry** | **Notification & Escalation Service** | Sends station offline and invalid/flatlined probe fault signals so system admins receive hardware maintenance notices separately from contamination alerts. |
| **Contamination Risk Intelligence** | **Station & Telemetry Registry** | Reads validated live and historical station readings, station profiles, and BIS IS 10500 limits to compute seasonal/diurnal baselines, detect anomalies, forecast time-to-breach, and correlate regional stations. |
| **Contamination Risk Intelligence** | **Lab Verification** | Reads finalized BIS IS 10500 lab outcomes (*Lab-Confirmed* or *False Alarm*) in an acyclic feedback loop to calibrate risk models, monitor performance drift, and gate shadow-to-active promotions. |
| **Contamination Risk Intelligence** | **Incident & Alert Management** | Sends detected abnormal patterns, risk predictions, and recommended test/treatment guidance to open or update contamination warnings. |
| **Incident & Alert Management** | **Station & Telemetry Registry** | Reads station metadata (location, source type, priority status) to evaluate priority-site escalation rules and contextualize warnings. |
| **Incident & Alert Management** | **Notification & Escalation Service** | Sends contamination alert and escalation signals so operators and water managers are notified according to station routing rules. |
| **Incident & Alert Management** | **Lab Verification** | Forwards alerts flagged for confirmatory testing into the prioritized lab queue. |
| **Lab Verification** | **Incident & Alert Management** | Sends formal BIS IS 10500 lab outcomes (*Lab-Confirmed* or *False Alarm*) so the incident record and public verification status are updated. |
| **Analytics & Reporting** | **Station & Telemetry Registry** | Reads station profiles, priority status, and historical validated measurements for multi-station overviews, timelines, and exports. |
| **Analytics & Reporting** | **Contamination Risk Intelligence** | Reads current predicted risk levels, trend directions, and recurring contamination pattern summaries for regional oversight. |
| **Analytics & Reporting** | **Incident & Alert Management** | Reads active and resolved incident logs to populate manager dashboards and regulatory incident resolution reports. |
| **Public Water Safety Portal** | **Station & Telemetry Registry** | Reads station directory details and validated live and historical measurements for login-free public search, trend views, and downloads. |
| **Public Water Safety Portal** | **Contamination Risk Intelligence** | Reads current contamination risk predictions and trend summaries for public display. |
| **Public Water Safety Portal** | **Incident & Alert Management** | Reads sanitized verification status (*AI-Predicted* vs. *Lab-Confirmed*) and resolved public advisory summaries without exposing internal operational logs. |

### 5.2 Traced User Flows

#### Flow A: Early Contamination Detection to Lab Confirmation

| Step | Module Activated | What Happens |
| :--- | :--- | :--- |
| 1 | **Station & Telemetry Registry** | Receives incoming `pH`, `turbidity`, `dissolved oxygen`, and `temperature` readings from a WQMS, validates probe health, and stores the readings. |
| 2 | **Contamination Risk Intelligence** | Compares the validated readings against the station's historical baseline, detects an abnormal multi-parameter shift, predicts elevated contamination risk, and prepares recommended test and treatment steps. |
| 3 | **Incident & Alert Management** | Opens an active contamination warning marked *AI-Predicted* and checks whether the station is a priority site. |
| 4 | **Notification & Escalation Service** | Receives the alert trigger, looks up station routing rules, and notifies the assigned plant operator (and escalates to the water manager if critical and unacknowledged or at a priority site). |
| 5 | **Incident & Alert Management** | Authenticated via **Identity & Access Control**, the operator acknowledges the warning, logs containment actions taken, and requests confirmatory lab testing. |
| 6 | **Lab Verification** | Places the alert in the prioritized lab queue; an authenticated lab technician records formal BIS IS 10500 test results and marks the alert as *Lab-Confirmed* (or *False Alarm*). |
| 7 | **Incident & Alert Management** | Updates the incident status with the lab outcome, which is subsequently reflected in **Analytics & Reporting** and the **Public Water Safety Portal**. |

#### Flow B: Hardware Fault Isolation

| Step | Module Activated | What Happens |
| :--- | :--- | :--- |
| 1 | **Station & Telemetry Registry** | Detects that a station stopped reporting or a probe is emitting flatlined/invalid values, marks the readings as invalid so they are excluded from contamination analysis, and raises a hardware fault signal. |
| 2 | **Notification & Escalation Service** | Receives the hardware fault trigger and delivers a maintenance notice directly to the assigned system admin, without creating a contamination alert or notifying operators/public viewers of a false contamination event. |

---

## 6. Key Design Decisions

### Contamination Risk Intelligence is separated from Incident & Alert Management
**Principles applied:** *Separation of Concerns, Low Coupling, Maintainability.*  
Detecting abnormal water quality patterns and forecasting risk is an analytical concern that evolves as prediction models and baselines improve. Managing alert acknowledgement, operator actions, and escalation timers is an operational workflow concern. Keeping them in separate modules allows prediction logic to be refined without risking alert tracking or escalation reliability.

### Probe Fault Detection stops bad telemetry before Contamination Risk Intelligence
**Principles applied:** *Reliability, Separation of Concerns.*  
Invalid or flatlined sensor readings are caught inside **Station & Telemetry Registry** and routed directly to **Notification & Escalation Service** as hardware maintenance notices for system admins. They never enter **Contamination Risk Intelligence** or **Incident & Alert Management**, preventing broken probes from triggering false contamination alarms or undermining operator and public trust.

### Notification & Escalation Service is a dedicated delivery module
**Principles applied:** *Modularity, Abstraction, Low Coupling.*  
Neither **Incident & Alert Management** nor **Station & Telemetry Registry** handles message formatting, contact routing, or delivery channels. Both simply emit trigger signals. Centralizing routing and delivery ensures that adding new channels or changing escalation contact rules requires changes in only one module.

### Public Water Safety Portal is separated from Analytics & Reporting
**Principles applied:** *Security, Separation of Concerns, High Cohesion.*  
Although both modules present read-only views and downloads of water quality data, they serve fundamentally different trust boundaries and audiences. **Analytics & Reporting** serves authenticated water managers who need internal incident logs and regulatory exports. **Public Water Safety Portal** serves unauthenticated citizens and researchers and enforces a strict public boundary—exposing only validated readings, risk predictions, *AI-Predicted* versus *Lab-Confirmed* status, and resolved public advisories.

### Identity & Access Control is the single source of internal identity
**Principles applied:** *Abstraction, Low Coupling, Security.*  
User accounts and role assignments live in one module rather than being duplicated across operator, lab, manager, and admin workflows. Every authenticated module relies on the same verified identity interface, ensuring consistent role enforcement while leaving the **Public Water Safety Portal** cleanly login-free.

### Lab Verification is distinct from Incident & Alert Management
**Principles applied:** *High Cohesion, Separation of Concerns.*  
Formal BIS IS 10500 laboratory testing follows a dedicated chemist workflow—prioritized sampling queues, standardized test outcomes, and formal confirmation—that is distinct from plant-side containment and escalation tracking. Separating **Lab Verification** keeps each module focused on one job while preserving a clear handoff from *AI-Predicted* warnings to *Lab-Confirmed* outcomes.
