# Product Requirements Document: AquaSense

## 1. Problem Statement
Communities face serious public health risks when drinking water sources are contaminated by industrial pollution, agricultural runoff, or improper waste disposal. Because traditional water quality monitoring is slow and fragmented, water operators, local authorities, and residents discover contamination too late to prevent exposure or protect water resources.

## 2. Product Objective
Enable water operators, lab technicians, water managers, and the public to detect abnormal water quality patterns early, anticipate contamination risks before safe limits fail, and act on timely testing or treatment recommendations. Ultimately, AquaSense improves drinking water safety, supports early contamination detection, and promotes sustainable water resource management.

## 3. Target Users
- **Plant & Supply Operator** (*WTP Operator & PHED / ULB Engineer*) — someone responsible for water treatment and piped supply who needs timely contamination alerts, plain-language explanations of abnormal parameter shifts, and clear testing or treatment steps.
- **Lab Technician** (*District / Block / Sub-Divisional Water Testing Lab Chemist*) — someone who verifies flagged water samples and needs a clear queue of recommended confirmatory tests and a dedicated way to record formal BIS IS 10500 lab outcomes.
- **Water Manager** (*VWSC / Gram Panchayat, ULB Officer, District Collector / DWSM*) — someone overseeing multiple water sources who needs a regional risk overview, escalated critical alerts, recurring trend visibility, and exportable incident records.
- **System Admin** (*State / District Nodal Administrator*) — someone maintaining the automated monitoring network who needs to register Water Quality Monitoring Stations (WQMS), manage BIS IS 10500 reference thresholds, configure alert routing, and track probe or station faults.
- **Public Viewer** (*Citizens, Parents, Researchers, NGOs, & Journalists*) — anyone interested in local water safety who needs login-free access to validated water quality readings, contamination risk predictions, verification status, and historical data downloads.

## 4. Functional Requirements
1. The system must allow **plant and supply operators** to view live and recent `pH`, `turbidity`, `dissolved oxygen`, `temperature`, and other available readings from automated Water Quality Monitoring Stations alongside normal baselines and BIS IS 10500 limits.
2. The system must allow **plant and supply operators** to receive alerts when abnormal water quality patterns or elevated contamination risk predictions are detected.
3. The system must allow **plant and supply operators** to view recommended confirmatory tests and immediate treatment or containment measures for every active warning.
4. The system must allow **plant and supply operators** to acknowledge an active alert, log treatment or containment actions taken, and request confirmatory lab testing.
5. The system must allow **lab technicians** to view a prioritized queue of open alerts that require confirmatory water testing.
6. The system must allow **lab technicians** to record formal BIS IS 10500 confirmatory test results and mark an alert as confirmed contamination or a false alarm.
7. The system must allow **water managers** to view a multi-station overview showing the current safety status, predicted contamination risk level, and trend direction for every monitored source and priority site.
8. The system must allow **water managers** to receive escalated alerts when a critical warning remains unacknowledged or affects a priority site such as a school or anganwadi.
9. The system must allow **water managers** to inspect historical parameter timelines, recurring contamination patterns, and incident logs across selectable date ranges.
10. The system must allow **water managers** to export station measurement histories and incident resolution reports for regulatory, health, or community review.
11. The system must allow **system admins** to register and edit automated Water Quality Monitoring Stations with location details, source type, priority status, monitored parameters, and BIS IS 10500 reference limits.
12. The system must allow **system admins** to receive hardware maintenance notices when a station goes offline or a probe reports invalid or flatlined values, separate from contamination alerts.
13. The system must allow **system admins** to assign user roles and configure alert routing and escalation contacts for each station.
14. The system must allow **public viewers** to search and view validated water quality readings, contamination risk predictions, and clear *AI-Predicted* versus *Lab-Confirmed* status for any monitored station without logging in.
15. The system must allow **public viewers** to explore historical water quality trends and download validated station measurements and resolved public advisory summaries.
