# Tech Stack & Architecture Decisions — AquaSense

**Version:** 1.0  
**Status:** Approved for Hackathon Build  
**References:** [PRD.md](PRD.md) · [HLD.md](HLD.md) · [ARCHITECTURE_DIAGRAM.md](ARCHITECTURE_DIAGRAM.md) · [COMPONENT_DIAGRAM.md](COMPONENT_DIAGRAM.md) · [Component LLDs](components/)

---

## 1. Guiding Principles (Hackathon Speed + Production Clarity)

1. **Two-runtime split where each language shines:** **TypeScript** owns the web UI and the 7 operational/portal backend modules; **Python** owns the ML, time-series anomaly detection, and grounded LLM synthesis sidecar.
2. **Zero infrastructure yak-shaving:** Managed serverless primitives (**Vercel**, **Supabase**, **Upstash Redis**, **Railway/Render**) eliminate cluster ops so 100% of engineering time goes into product features and intelligence quality.
3. **Strict LLD boundary preservation:** Every one of the 8 components in [COMPONENT_DIAGRAM.md](COMPONENT_DIAGRAM.md) maps to a dedicated internal module with explicit typed interfaces—making it effortless to extract any module into a standalone service post-hackathon.
4. **Demo-ready resilience:** Every external dependency (SMS provider, LLM provider, System-2 worker) has a deterministic fallback so live demos never break.

---

## 2. Selected Tech Stack

### 2.1 Frontend & Application Layer (TypeScript)

| Concern | Technology | Rationale |
| :--- | :--- | :--- |
| **Web Framework** | **Next.js 15 (App Router) + React 19 + TypeScript 5** | Unified frontend + API route layer; SSR/ISR caching makes the login-free **Public Water Safety Portal** fast (`< 2s`) under traffic spikes while supporting interactive role dashboards. |
| **Styling & UI Kit** | **Tailwind CSS v4 + shadcn/ui + Lucide Icons** | Rapid, accessible, mobile-first UI for field operators, lab chemists, water managers, admins, and citizens. |
| **Charts & Maps** | **Apache ECharts** *(or Recharts)* + **Leaflet** | Multi-parameter time-series charts with BIS IS 10500 acceptable/permissible threshold bands, plus lightweight regional/priority-site maps that load cleanly on low-bandwidth mobile networks. |
| **Validation & Typing** | **Zod** | Enforces exact LLD operation contracts, enum values, and named error codes (`INVALID_INPUT`, `INVALID_TIME_RANGE`, etc.) at every controller boundary. |
| **Data Fetching & Realtime** | **TanStack Query + Server-Sent Events (SSE) / Supabase Realtime** | Instant operator alert updates, optimistic UI feedback, and clean cache invalidation. |

### 2.2 Operational Backend Modules (TypeScript inside Next.js)

Seven of the eight LLD components live as clean, isolated TypeScript modules under `src/modules/`:
- `src/modules/identity-access/` — **Identity & Access Control**
- `src/modules/notification-escalation/` — **Notification & Escalation Service**
- `src/modules/lab-verification/` — **Lab Verification**
- `src/modules/station-telemetry/` — **Station & Telemetry Registry**
- `src/modules/incident-alert/` — **Incident & Alert Management**
- `src/modules/analytics-reporting/` — **Analytics & Reporting** (deterministic aggregation, exports, RBAC, audit, and `GroundingVerificationEngine`)
- `src/modules/public-portal/` — **Public Water Safety Portal** (strictly zero-auth, zero-LLM)

| Concern | Technology | Rationale |
| :--- | :--- | :--- |
| **Database Access** | **Drizzle ORM** *(over PostgreSQL)* | Type-safe SQL queries, fast migrations, explicit optimistic concurrency (`version` column checks), and zero heavy runtime overhead on serverless functions. |
| **Authentication** | **Custom session tokens backed by PostgreSQL (`AuthSession`) + Argon2/bcrypt** *(or Supabase Auth bridged to `UserAccount`)* | Matches `identity-access-control.md` verbatim (`verifySession`, `authorizeAction`, `UserRole`, `StationAssignment`, `revokeSession`) with zero black-box role drift. |
| **Export Generation** | **json2csv / fast-csv** (CSV) + **PDFKit / Playwright-free React-PDF** (PDF) | Fast, deterministic regulatory and public downloads directly from verified structured projections. |

### 2.3 Intelligence & AI Sidecar (Python)

A dedicated **Python 3.12 + FastAPI + Pydantic v2** service (`services/intelligence/`) hosts **Contamination Risk Intelligence** and the **LLM Synthesis Engine** called by `Analytics & Reporting`:

| Concern | Technology | Rationale |
| :--- | :--- | :--- |
| **API Runtime** | **FastAPI + Uvicorn + Pydantic v2** | Sub-millisecond request validation, auto-generated OpenAPI schema shared with the TypeScript client, and native async task support. |
| **System-1 Fast ML (`< 250 ms`)** | **NumPy + scikit-learn (`IsolationForest`) + LightGBM** | Stage-1 unsupervised anomaly scoring on cold-start stations graduating to Stage-2 lab-calibrated **LightGBM** (`< 10 ms` CPU inference, zero GPU required). |
| **BIS IS 10500 Safety Floor** | **Pure Python (`DeterministicSafetyFloor`)** | Unbypassable statutory post-check (`PH`, `TURBIDITY`, `TDS`, `RESIDUAL_CHLORINE`) + EPA CANARY BED-style persistence filter. Never suppressed by ML output. |
| **System-2 Async Deep Analysis** | **FastAPI BackgroundTasks / ARQ Worker** | Non-blocking multi-window root-cause attribution and cross-station regional correlation writing additive `DeepAnalysisEnrichment` records. |
| **System-2 / Grounded LLM** | **Google GenAI SDK (`gemini-2.5-flash` / structured JSON output)** *(provider-agnostic adapter)* | Powers (1) **System-2 Deep Analysis** (`System2DeepAnalyzer` in `Contamination Risk Intelligence`) for grounded root-cause synthesis & non-dosage SOP refinement with deterministic attribution fallback, and (2) **Analytics & Reporting** (`StructuredQueryPlanner` + `NarrativeSynthesisService`) behind `GroundingVerificationEngine` and template fallback. Never overrides System-1 risk scores or BIS IS 10500 safety floors. |

### 2.4 Data, Caching, Messaging & Deployment

| Concern | Technology | Rationale |
| :--- | :--- | :--- |
| **Primary Database** | **Supabase (Managed PostgreSQL 15+)** | Single ACID database for all relational entities + time-indexed/partitioned `telemetry_readings`. Manageable directly via **Supabase MCP**. |
| **Cache & Rate Limiting** | **Upstash Redis (Serverless HTTP Redis)** | Powers `PublicReadCacheRepository` (`(stationId, summaryLanguage)` snapshots) and public API rate limiting during advisory traffic spikes. |
| **Object Storage** | **Supabase Storage** *(S3-compatible)* | Stores `ReportExportArtifact` and `PublicDownloadRecord` (`CSV`, `PDF`, `JSON`) files with time-limited signed URLs. |
| **Scheduled Sweeps** | **Vercel Cron** *(or Supabase `pg_cron`)* | Drives `checkOfflineStations`, `checkAndTriggerEscalations`, `syncLabOutcomes`, and `syncCalibrationFeedback` on 1–5 minute cadences. |
| **Notifications** | **In-App (Supabase Realtime/SSE)** + **Resend** *(Email)* + **MSG91 / Twilio** *(SMS with demo sandbox mode)* | Satisfies multi-channel delivery (`SMS`, `EMAIL`, `IN_APP`) with strict hardware-vs-contamination routing separation. |
| **Hosting** | **Vercel** (Next.js + TS modules) + **Railway / Render** (Dockerized Python FastAPI sidecar) | One-click CI/CD; deployable via **Vercel MCP**. |
| **Observability** | **Structured JSON Logs + Sentry** | Tracks System-1 p95 latency (`< 250 ms`), end-to-end telemetry-to-alert time (`< 60 s`), and LLM fallback rates. |

---

## 3. Component-to-Stack Mapping

| LLD Component | Runtime & Location | Primary Storage | External / Cross-Service Calls |
| :--- | :--- | :--- | :--- |
| **Identity & Access Control** | TS · `src/modules/identity-access/` | Postgres (`user_accounts`, `station_assignments`, `auth_sessions`) | None |
| **Notification & Escalation Service** | TS · `src/modules/notification-escalation/` | Postgres (`station_routing_rules`, `routing_contacts`, `notification_records`, `delivery_attempts`) | Resend, MSG91/Twilio, Supabase Realtime |
| **Lab Verification** | TS · `src/modules/lab-verification/` | Postgres (`verification_requests`, `lab_outcomes`, `bis_parameter_results`) | None |
| **Station & Telemetry Registry** | TS · `src/modules/station-telemetry/` | Postgres (`monitoring_stations`, `parameter_limits`, `telemetry_readings`, `hardware_faults`) | Notification & Escalation (`sendHardwareNotice`) |
| **Contamination Risk Intelligence** | Python · `services/intelligence/cri/` | Postgres (`station_baselines`, `seasonal_baseline_buckets`, `risk_assessments`, `deep_analysis_enrichments`, `model_versions`, `calibration_feedback_records`, `recurring_patterns`) | TS Internal API (`Validated Telemetry`, `Station Metadata`, `Lab Verification.listCompletedOutcomes`) |
| **Incident & Alert Management** | TS · `src/modules/incident-alert/` | Postgres (`contamination_incidents`, `incident_deep_enrichments`, `treatment_action_logs`, `escalation_records`) | Python Sidecar (`Risk Predictions`), Notification, Lab Verification, Station Registry |
| **Analytics & Reporting** | TS · `src/modules/analytics-reporting/` + Python LLM adapter | Postgres (`report_export_jobs`, `narrative_audit_records`) + Supabase Storage | Python Sidecar (grounded narrative synthesis + query planning), internal TS modules |
| **Public Water Safety Portal** | TS · `src/modules/public-portal/` | Upstash Redis (`CachedStationSnapshot`) + Postgres (`public_download_records`) + Supabase Storage | Station Registry, Python Sidecar (`Risk Predictions`), Incident (`Public Status`) — **Zero Auth, Zero LLM** |

---

## 4. Repository Layout

```text
AquaSense/
├── docs/                          # PRD, HLD, Diagrams, Tech Stack, Implementation Plan, 8 Component LLDs
├── apps/
│   └── web/                       # Next.js 15 (App Router, TypeScript)
│       ├── src/
│       │   ├── app/               # Role dashboards, Public Portal (/public), API routes (/api/v1/*)
│       │   ├── modules/           # 7 TS LLD components (controller / service / repository per module)
│       │   ├── db/                # Drizzle schema, migrations, seed scripts
│       │   └── lib/               # Intelligence HTTP client, Upstash Redis, Supabase Storage, shared enums
│       └── package.json
├── services/
│   └── intelligence/              # Python 3.12 FastAPI Sidecar
│       ├── app/
│       │   ├── cri/               # System1FastEvaluator, DeterministicSafetyFloor, System2DeepAnalyzer, CalibrationService, ModelRegistryStore
│       │   ├── llm/               # StructuredQueryPlanner & Grounded Narrative Synthesizer (called only by Analytics & Reporting)
│       │   └── main.py            # FastAPI app + OpenAPI contract
│       ├── Dockerfile
│       └── pyproject.toml
├── scripts/
│   └── wqms-simulator.ts          # Realistic WQMS telemetry generator (normal, monsoon runoff, chemical spike, flatlined probe)
└── docker-compose.yml             # Local dev: Next.js + FastAPI + Postgres + Redis
```

---

## 5. Hackathon Trade-Offs vs. Post-Hackathon Upgrade Path

| Area | Hackathon Choice (Fastest Ship) | Post-Hackathon Production Upgrade |
| :--- | :--- | :--- |
| **Time-Series Storage** | Standard PostgreSQL with composite `(station_id, parameter_code, recorded_at)` indexes | Enable **TimescaleDB** hypertables + continuous aggregates for >1,000 stations |
| **Async Workers** | FastAPI `BackgroundTasks` + Vercel Cron | Dedicated **ARQ / Celery** worker pool + dead-letter queue on Redis/SQS |
| **SMS Delivery** | Configurable `DEMO_SANDBOX` mode (logs + in-app preview) + optional MSG91 live key | Production DLT-registered **MSG91** templates + WhatsApp Business API |
| **ML Training** | Seeded historical dataset + live on-demand/scheduled LightGBM retraining inside sidecar | Scheduled ML pipeline (Prefect/Dagster) + artifact registry in S3/MLflow |
| **Multi-Region Public Cache** | Upstash Redis + Next.js ISR | Cloudflare CDN edge caching in front of Public Water Safety Portal |
