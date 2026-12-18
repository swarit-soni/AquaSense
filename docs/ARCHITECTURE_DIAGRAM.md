# Architecture Diagram — AquaSense

**Requirements Reference:** [PRD.md](PRD.md)  
**High-Level Design Reference:** [HLD.md](HLD.md)  
**Static Image:** [architecture-diagram.png](architecture-diagram.png)

---

## System Architecture

```mermaid
%%{init: {'flowchart': {'wrappingWidth': 900, 'nodeSpacing': 24, 'rankSpacing': 50}}}%%
flowchart TB
    subgraph Users["User Devices (Browser / Mobile)"]
        U1["<b>Plant & Supply Operator</b><br/>Browser / Mobile"]
        U2["<b>Lab Technician</b><br/>Browser"]
        U3["<b>Water Manager</b><br/>Browser / Mobile"]
        U4["<b>System Admin</b><br/>Browser"]
        U5["<b>Public Viewer</b><br/>Browser / Mobile"]
    end

    FE["<b>Browser Frontend</b><br/><br/>Renders role dashboards & login-free public portal · Collects operator, lab & admin input<br/>Sends HTTP requests · Displays live readings, alerts, risk predictions & historical trends"]

    BE["<b>Backend Server</b><br/><br/>Validates requests & WQMS telemetry · Enforces role permissions · Applies contamination rules & escalations<br/>Coordinates HLD modules · Reads and writes data via Persistent Storage<br/>────────────────────────────────────────────────────────────────────────<br/><i>Modules from HLD</i><br/>Identity & Access Control · Station & Telemetry Registry · Contamination Risk Intelligence · Incident & Alert Management<br/>Lab Verification · Notification & Escalation Service · Analytics & Reporting · Public Water Safety Portal"]

    DB["<b>Persistent Storage</b><br/><br/>Users & Roles · WQMS Stations & BIS IS 10500 Limits · Sensor Readings · Baselines & Risk Predictions<br/>Contamination Alerts & Actions · Lab Outcomes · Routing Rules · Public Advisories<br/><i>Data survives logout, refreshes, and station outages</i>"]

    Users <-->|"HTTP Request / Response"| FE
    FE <-->|"HTTP Request / Response"| BE
    BE <-->|"Read / Write"| DB

    style Users fill:#ffffff,stroke:#666666,stroke-width:1.5px,stroke-dasharray:6 4,color:#555555
    classDef roleBox fill:#ffffff,stroke:#2c2c2c,stroke-width:1.4px,color:#1a1a1a
    classDef tierBox fill:#ffffff,stroke:#2c2c2c,stroke-width:1.6px,color:#1a1a1a
    class U1,U2,U3,U4,U5 roleBox
    class FE,BE,DB tierBox
```

*Figure: AquaSense architecture diagram. Five user roles at the top; three stacked tiers below (Browser Frontend, Backend Server with all eight HLD modules inside, and Persistent Storage); connected by labelled bidirectional arrows.*

---

## Tier Mapping to HLD

| Tier | Role in Running System | Bridge to [HLD.md](HLD.md) |
| :--- | :--- | :--- |
| **User Devices** | The five user roles interacting with AquaSense via desktop or mobile browsers. | All five target user roles defined in the PRD and HLD Section 2.1. |
| **Browser Frontend** | Renders role-specific views and the login-free public portal, captures input, sends HTTP requests, and displays responses. | Presentation layer for both authenticated workflows and the Public Water Safety Portal. |
| **Backend Server** | Validates requests and automated WQMS telemetry, enforces role access, runs contamination prediction and escalation rules, and coordinates all modules. | Houses all eight HLD modules: *Identity & Access Control*, *Station & Telemetry Registry*, *Contamination Risk Intelligence*, *Incident & Alert Management*, *Lab Verification*, *Notification & Escalation Service*, *Analytics & Reporting*, and *Public Water Safety Portal*. |
| **Persistent Storage** | Stores all durable system state across sessions, refreshes, and station outages. | Persists the data owned by the HLD modules: users and roles, stations and BIS IS 10500 limits, sensor readings, baselines and risk predictions, contamination alerts and actions, lab outcomes, routing rules, and public advisories. |
