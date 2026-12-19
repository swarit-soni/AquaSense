# Low-Level Design: Analytics & Reporting

**System:** AquaSense  
**Component:** Analytics & Reporting  
**Version:** 2.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [identity-access-control.md](identity-access-control.md) | [station-telemetry-registry.md](station-telemetry-registry.md) | [contamination-risk-intelligence.md](contamination-risk-intelligence.md) | [incident-alert-management.md](incident-alert-management.md)

---

## 1. Overview and Scope

**Responsibility.** Analytics & Reporting provides authenticated Water Managers (and authorized System Admins) with multi-station regional risk overviews highlighting priority sites and System-1/System-2 contamination forecast metrics, historical parameter and contamination risk timelines across selectable date ranges, recurring contamination pattern views, incident log inspection, deterministic exportable station measurement histories and incident resolution reports for regulatory, health, or community review, and an isolated, RBAC-scoped **Grounded LLM Narrative & Natural-Language Analytics Q&A Layer** backed by deterministic verification and template-based fallback.

**In scope.**
- Composing a multi-station regional risk overview showing current safety status, predicted contamination risk level, risk score, trend direction, prediction confidence (`confidenceScore`), projected time-to-breach (`predictedTimeToBreachMinutes`, `projectedBreachParameter`), active analysis tier and deep-analysis lifecycle (`analysisTier`, `deepAnalysisStatus`), active incident verification status, and priority-site indicators (such as schools and anganwadis) across monitored water sources (PRD FR 7).
- Presenting historical station timelines combining validated water quality readings, BIS IS 10500 reference limits, station-wide and seasonal/diurnal parameter baselines, contamination risk histories (including confidence, time-to-breach, and System-2 deep analysis enrichments), and incident milestones across selectable date ranges (PRD FR 9).
- Surfacing recurring contamination pattern summaries enriched with station location and priority-site context across selectable date ranges (PRD FR 9).
- Providing regional incident log browsing and full incident inspection views (including operator acknowledgements, treatment action logs, escalation records, BIS IS 10500 lab confirmation details, linked System-1/System-2 risk assessments, and resolution summaries) (PRD FR 9).
- Generating, auditing, and serving 100% deterministic, exportable station measurement histories (`STATION_MEASUREMENT_HISTORY`) and incident resolution reports (`INCIDENT_RESOLUTION_REPORT`) in structured regulatory formats (`CSV`, `PDF`, `JSON`) (PRD FR 10).
- Generating grounded, citation-backed executive narrative briefs (`REGIONAL_EXECUTIVE_BRIEF`, `RECURRING_PATTERNS_BRIEF`, `INCIDENT_REGULATORY_BRIEF`) strictly from retrieved structured evidence bundles, with deterministic post-generation numeric/citation verification and automatic deterministic template fallback.
- Answering Water Manager natural-language analytics questions (`askAnalyticsQuestion`) by translating sanitized questions into allowlisted, read-only `AnalyticsQueryPlan` specifications executed strictly against `RegionalAnalyticsService`, enforcing RBAC before planning, neutralizing direct and indirect prompt injection, verifying every numeric claim and identifier against retrieved evidence, and recording immutable `NarrativeAuditRecord` entries.
- Enforcing role-based access control on every operation via **Identity & Access Control** (`ActionType.VIEW_ANALYTICS_AND_EXPORT`).

**Out of scope.**
- Login-free public station search, citizen safety views, or public dataset and resolved advisory downloads (owned by **Public Water Safety Portal**).
- Station registration, BIS IS 10500 limit configuration, raw sensor telemetry ingestion, probe health validation, or hardware maintenance fault tracking (owned by **Station & Telemetry Registry**).
- Computing station baselines, running live anomaly detection, forecasting contamination risk, or generating recommended tests and treatment steps (owned by **Contamination Risk Intelligence**).
- Opening, acknowledging, logging treatment actions on, escalating, or resolving contamination incidents (owned by **Incident & Alert Management**).
- Managing confirmatory laboratory testing queues or recording formal BIS IS 10500 lab outcomes (owned by **Lab Verification**).
- Storing station alert routing rules or delivering operator alerts, manager escalations, or hardware notices (owned by **Notification & Escalation Service**).
- Managing user accounts, credentials, sessions, or role assignments (owned by **Identity & Access Control**).
- Computing contamination risk scores, evaluating BIS IS 10500 statutory compliance, mutating operational alerts or incidents, or prescribing unattributed chemical dosages via any language model (strictly prohibited by AquaSense safety guardrails).
- Choice of language-model provider, inference runtime, prompt-orchestration framework, charting library, PDF/CSV serialization library, object storage engine, or database technology.

**Depends on.** Strictly four components, matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md):
- **Identity & Access Control** via `Auth & Roles` (`authorizeAction` with `ActionType.VIEW_ANALYTICS_AND_EXPORT`).
- **Station & Telemetry Registry** via `Validated Telemetry` (`listStations`, `getStationMetadata`, `getLatestValidatedReadings`, `getValidatedTelemetryHistory`).
- **Contamination Risk Intelligence** via `Risk Predictions` (`getMultiStationRiskSummary`, `getStationRiskHistory`, `getStationBaselines`, `getRiskAssessmentById`, `getDeepAnalysisResult`, `getRecurringPatterns`, `getModelRegistryStatus`).
- **Incident & Alert Management** via `Incident Records` (`listIncidents`, `getIncidentDetail`).

Analytics & Reporting remains a **leaf consumer** with no downstream backend dependents and **no dependency** on **Lab Verification** or **Notification & Escalation Service**. Language-model text synthesis is treated strictly as an internal, replaceable, non-authoritative rendering capability inside Analytics & Reporting rather than an external domain component dependency.

---

## 2. Internal Structure

Inside Analytics & Reporting, work is divided into twelve focused parts: six core deterministic analytics and export parts preserved from v1.0, plus six isolated parts forming the **Grounded LLM Narrative & Natural-Language Analytics Q&A Layer** so safety validation, allowlisted query planning, post-generation fact verification, deterministic fallback formatting, and narrative auditing remain cleanly separated from authoritative metrics and regulatory exports.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **AnalyticsReportingController** | Front desk for all Water Manager analytics, inspection, deterministic report export, grounded executive brief, natural-language Q&A, and narrative audit operations. Validates input presence, UUIDs, enum values, date ranges, and export/narrative options; delegates to `RegionalAnalyticsService`, `ReportExportService`, or `NarrativeSynthesisService`; and returns structured views, export artifacts, grounded narratives, or named error codes. | `getRegionalRiskOverview`, `getStationHistoricalTimeline`, `getRecurringContaminationPatterns`, `getIncidentLogView`, `getIncidentInspectionDetail`, `exportStationMeasurementHistory`, `exportIncidentResolutionReport`, `listReportExports`, `downloadReportExport`, `generateExecutiveBrief`, `askAnalyticsQuestion`, `listNarrativeAuditLogs` |
| **RegionalAnalyticsService** | Core read-composition orchestrator. Authorizes callers via `Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`, coordinates cross-component reads across **Station & Telemetry Registry**, **Contamination Risk Intelligence**, and **Incident & Alert Management**, delegates joining, ranking, and summary rollups to `OverviewAggregator`, and serves as the sole read-only data retrieval layer for `NarrativeSynthesisService`. | `buildRegionalOverview`, `buildStationTimeline`, `buildRecurringPatternsView`, `buildIncidentLogView`, `buildIncidentInspectionDetail` |
| **OverviewAggregator** | Focused domain aggregation engine. Joins station profiles, multi-station risk summaries (including System-1/System-2 forecast metrics), and active incident views by `stationId`, derives standardized `StationSafetyStatus` (`SAFE`, `WATCH`, `WARNING`, `CRITICAL`, `NO_DATA`), computes regional summary counts, and orders stations so priority sites and highest-risk sources appear first. | `composeStationOverviewRows`, `deriveStationSafetyStatus`, `computeRegionalCounts`, `enrichRecurringPatterns`, `enrichIncidentRows` |
| **ReportExportService** | Orchestrates 100% deterministic regulatory export generation, audit logging, and artifact retrieval. Enforces `VIEW_ANALYTICS_AND_EXPORT`, checks scope and record-volume guardrails, creates and transitions `ReportExportJob` records, fetches authoritative telemetry or incident datasets from upstream components, invokes `ReportFormatter`, and persists `ReportExportArtifact` metadata. Never invokes language-model synthesis. | `generateMeasurementHistoryExport`, `generateIncidentResolutionExport`, `fetchExportHistory`, `fetchExportArtifact` |
| **ReportFormatter** | Focused domain serialization engine. Converts validated station telemetry (with BIS IS 10500 limits) or incident resolution records (with treatment action logs, escalation records, and BIS IS 10500 lab confirmation summaries) into structured `CSV`, `PDF`, or `JSON` payloads with regulatory metadata headers and integrity checksums. | `formatMeasurementHistory`, `formatIncidentResolutionReport`, `computeContentChecksum` |
| **ReportExportRepository** | Filing clerk for `ReportExportJob` and `ReportExportArtifact` records. Persists export audit trails, transitions job lifecycle states (`PENDING`, `COMPLETED`, `FAILED`, `EXPIRED`), stores/retrieves artifact references, and serves filtered export history queries. | `saveExportJob`, `updateExportJob`, `findExportJobById`, `findExportJobs`, `saveArtifact`, `findArtifactByExportJobId` |
| **NarrativeSynthesisService** | Orchestrates grounded executive briefs (`generateExecutiveBrief`), natural-language analytics Q&A (`askAnalyticsQuestion`), and narrative audit history queries (`listNarrativeAuditLogs`). Enforces `Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)` **before** any query planning, data retrieval, or synthesis; coordinates `NarrativeGuardrailValidator`, `StructuredQueryPlanner`, `RegionalAnalyticsService`, `GroundingVerificationEngine`, `DeterministicNarrativeFormatter`, and `NarrativeAuditRepository`. | `synthesizeExecutiveBrief`, `answerAnalyticsQuestion`, `fetchNarrativeAuditLogs`, `assembleEvidenceBundle` |
| **NarrativeGuardrailValidator** | Dedicated input, query-plan, and retrieved-data safety gate. Screens user questions for direct prompt injection (`PROMPT_INJECTION_DETECTED`), blocks forbidden operational, mutation, or chemical-dosage requests (`QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`), validates that any `AnalyticsQueryPlan` targets only allowlisted read operations within bounded scope, and sanitizes/delimits retrieved free-text operator and laboratory notes as untrusted data to neutralize indirect prompt injection (`SAFETY_POLICY_BLOCKED`). | `screenUserQuestion`, `validateQueryPlanScope`, `sanitizeUntrustedEvidenceText` |
| **StructuredQueryPlanner** | Translates sanitized natural-language questions into a typed, allowlisted `AnalyticsQueryPlan` executed strictly against `RegionalAnalyticsService` read operations. Prohibits free-form SQL, arbitrary query generation, and write tools. Returns `QUERY_AMBIGUOUS` with structured `disambiguationOptions` when a question cannot be uniquely mapped to a single allowlisted query plan. | `planAnalyticsQuery`, `resolveDisambiguationOptions` |
| **GroundingVerificationEngine** | Deterministic post-generation fact-checker. Inspects candidate synthesized narrative text and `GroundedClaim` items, verifies every numeric value, measurement unit, `stationId`/`stationCode`, `incidentId`, `RiskLevel`, `IncidentVerificationStatus`, and date window strictly against the retrieved `GroundedEvidenceBundle`, and blocks unattributed chemical dosages, fabricated BIS IS 10500 limits, or unsupported claims (`GROUNDING_VERIFICATION_FAILED`). | `verifyNarrativeGrounding`, `verifyNumericAndEntityClaims`, `detectForbiddenDosageOrLimitClaims` |
| **DeterministicNarrativeFormatter** | Template-based deterministic fallback renderer. Renders clear, regulator-safe executive briefs and Q&A answers with exact `EvidenceCitation` links directly from the `GroundedEvidenceBundle` whenever language-model synthesis is unavailable (`LLM_UNAVAILABLE`), times out (`LLM_TIMEOUT`), triggers a safety policy block (`SAFETY_POLICY_BLOCKED`), fails grounding verification (`GROUNDING_VERIFICATION_FAILED`), or when the caller explicitly requests deterministic rendering. | `formatExecutiveBriefDeterministically`, `formatQaAnswerDeterministically` |
| **NarrativeAuditRepository** | Immutable filing clerk for `NarrativeAuditRecord` entries. Persists every brief generation, Q&A response, deterministic fallback event, and blocked guardrail attempt non-destructively, and serves filtered audit log queries for regulatory and governance oversight. | `saveNarrativeAudit`, `findNarrativeAudits` |

**Request flow.** Every request enters through `AnalyticsReportingController`, which validates required inputs, enum values, and date ranges before routing along one of three clean lanes: (1) interactive dashboards, timelines, recurring patterns, and incident inspection via `RegionalAnalyticsService`; (2) 100% deterministic regulatory exports via `ReportExportService` and `ReportFormatter`; or (3) grounded executive briefs, natural-language Q&A, and narrative audit queries via `NarrativeSynthesisService`. All three services immediately verify caller permissions via **Identity & Access Control** (`authorizeAction` with `VIEW_ANALYTICS_AND_EXPORT`) before touching any upstream component or planner. `NarrativeSynthesisService` never accesses databases directly and never issues writes to upstream components; it retrieves structured evidence exclusively through `RegionalAnalyticsService`, verifies synthesized outputs deterministically via `GroundingVerificationEngine`, falls back cleanly to `DeterministicNarrativeFormatter` on any synthesis or verification failure, and records an immutable audit entry in `NarrativeAuditRepository`. Only `ReportExportService` (via `ReportExportRepository`) and `NarrativeSynthesisService` (via `NarrativeAuditRepository`) write persistent state.

---

## 3. Operation Contracts

All operations below are exposed to authenticated Water Managers (and authorized System Admins) as the leaf consumer interface of Analytics & Reporting. Every error is a named, expected outcome.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **getRegionalRiskOverview** | `actorSessionToken` (String), `district` (String, optional), `blockOrUlb` (String, optional), `sourceType` (Enum: `WaterSourceType`, optional), `isPrioritySite` (Boolean, optional), `minRiskLevel` (Enum: `RiskLevel`, optional), `operationalStatus` (Enum: `StationOperationalStatus`, optional) | `RegionalRiskOverview` (`generatedAt`, `totals`: `RegionalSummaryCounts`, `stations`: List\<`StationOverviewRow`\> including optional `confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `analysisTier`, and `deepAnalysisStatus`, ranked with priority sites and highest severity first, `dataCompleteness`: Enum `DataCompletenessStatus`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE` |
| **getStationHistoricalTimeline** | `actorSessionToken` (String), `stationId` (UUID), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional) | `StationHistoricalTimeline` (`stationProfile`: `StationProfile`, `fromTimestamp`, `toTimestamp`, `baselines`: optional `StationBaselineProfile` with station-wide and seasonal/diurnal buckets, `parameterLimits`: List\<`ParameterLimit`\>, `telemetryReadings`: List\<`ValidatedReadingItem`\>, `riskHistory`: List\<`RiskAssessmentSummary`\> including `confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, and `deepAnalysisStatus`, `incidents`: List\<`IncidentRecordView`\>, `dataCompleteness`: Enum `DataCompletenessStatus`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `STATION_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE` |
| **getRecurringContaminationPatterns** | `actorSessionToken` (String), `district` (String, optional), `blockOrUlb` (String, optional), `stationId` (UUID, optional), `isPrioritySite` (Boolean, optional), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `patternType` (Enum: `ContaminationPatternType`, optional) | `RecurringPatternsReport` (`fromTimestamp`, `toTimestamp`, `totalPatterns`, `patterns`: List\<`EnrichedRecurringPattern`\> combining `RecurringPatternSummary` fields with `stationCode`, `stationName`, `district`, `blockOrUlb`, `isPrioritySite`, `prioritySiteType`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `STATION_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE` |
| **getIncidentLogView** | `actorSessionToken` (String), `district` (String, optional), `blockOrUlb` (String, optional), `stationId` (UUID, optional), `statusFilter` (List\<Enum: `IncidentStatus`\>, optional), `verificationStatusFilter` (Enum: `IncidentVerificationStatus`, optional), `riskLevelFilter` (Enum: `RiskLevel`, optional), `isPrioritySite` (Boolean, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional) | `IncidentLogView` (`totalCount`, `incidents`: List\<`EnrichedIncidentLogRow`\> combining `IncidentRecordView` fields with `district`, `blockOrUlb`, `villageOrWard`, `sourceType`, ordered by `openedAt` descending) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `TELEMETRY_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE` |
| **getIncidentInspectionDetail** | `actorSessionToken` (String), `incidentId` (UUID) | `IncidentInspectionDetail` (`incidentDetail`: `IncidentDetail` including `treatmentActions` and `escalations`, `stationProfile`: `StationProfile`, `triggerRiskAssessment`: optional `RiskAssessmentDetail` with optional `deepAnalysisEnrichment`, `latestRiskAssessment`: optional `RiskAssessmentDetail` with optional `deepAnalysisEnrichment`, `dataCompleteness`: Enum `DataCompletenessStatus`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND`, `INCIDENT_SERVICE_UNAVAILABLE`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE` |
| **exportStationMeasurementHistory** | `actorSessionToken` (String), `stationIds` (List\<UUID\>), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional), `format` (Enum: `ExportFormat`), `includeBisLimits` (Boolean, optional; defaults to `true`) | `ReportExportResult` (`exportId`, `reportType = STATION_MEASUREMENT_HISTORY`, `format`, `status`, `recordCount`, `fileName`, `contentChecksum`, `generatedAt`, `expiresAt`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `EXPORT_SCOPE_TOO_LARGE`, `NO_DATA_TO_EXPORT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `STATION_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE`, `EXPORT_GENERATION_FAILED` |
| **exportIncidentResolutionReport** | `actorSessionToken` (String), `district` (String, optional), `blockOrUlb` (String, optional), `stationIds` (List\<UUID\>, optional), `statusFilter` (List\<Enum: `IncidentStatus`\>, optional), `verificationStatusFilter` (Enum: `IncidentVerificationStatus`, optional), `isPrioritySite` (Boolean, optional), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `format` (Enum: `ExportFormat`), `includeTreatmentActions` (Boolean, optional; defaults to `true`), `includeEscalations` (Boolean, optional; defaults to `true`) | `ReportExportResult` (`exportId`, `reportType = INCIDENT_RESOLUTION_REPORT`, `format`, `status`, `recordCount`, `fileName`, `contentChecksum`, `generatedAt`, `expiresAt`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `EXPORT_SCOPE_TOO_LARGE`, `NO_DATA_TO_EXPORT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `TELEMETRY_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE`, `EXPORT_GENERATION_FAILED` |
| **listReportExports** | `actorSessionToken` (String), `reportType` (Enum: `ReportType`, optional), `status` (Enum: `ExportStatus`, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional) | `List<ReportExportSummary>` (`exportId`, `reportType`, `format`, `status`, `requestedByUserId`, `districtFilter`, `blockOrUlbFilter`, `stationIds`, `fromTimestamp`, `toTimestamp`, `recordCount`, `fileName`, `requestedAt`, `completedAt`, `expiresAt`) ordered by `requestedAt` descending | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **downloadReportExport** | `actorSessionToken` (String), `exportId` (UUID) | `ReportExportDownload` (`exportId`, `reportType`, `format`, `fileName`, `contentChecksum`, `recordCount`, `generatedAt`, `payloadContent`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `EXPORT_NOT_FOUND`, `EXPORT_NOT_READY`, `EXPORT_EXPIRED` |
| **generateExecutiveBrief** | `actorSessionToken` (String), `briefType` (Enum: `NarrativeBriefType`: `REGIONAL_EXECUTIVE_BRIEF`, `RECURRING_PATTERNS_BRIEF`, `INCIDENT_REGULATORY_BRIEF`), `district` (String, optional), `blockOrUlb` (String, optional), `stationIds` (List\<UUID\>, optional), `incidentId` (UUID, optional — required when `briefType = INCIDENT_REGULATORY_BRIEF`), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional), `isPrioritySite` (Boolean, optional), `preferDeterministic` (Boolean, optional; defaults to `false`) | `GroundedNarrativeBrief` (`auditId`, `briefType`, `title`, `executiveSummary`, `claims`: List\<`GroundedClaim`\>, `citations`: List\<`EvidenceCitation`\>, `dataCompleteness`: Enum `DataCompletenessStatus`, `generationMode`: Enum `NarrativeGenerationMode`, `verificationStatus`: Enum `GroundingVerificationStatus`, `fallbackReason`: Enum `NarrativeFallbackReason` optional, `disclaimer`: String, `generatedAt`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `NO_DATA_AVAILABLE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `STATION_NOT_FOUND`, `INCIDENT_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE` |
| **askAnalyticsQuestion** | `actorSessionToken` (String), `questionText` (String), `district` (String, optional), `blockOrUlb` (String, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional), `preferDeterministic` (Boolean, optional; defaults to `false`) | `AnalyticsQaResponse` (`auditId`, `questionText` sanitized, `executedQueryPlan`: `AnalyticsQueryPlan`, `answerSummary`, `claims`: List\<`GroundedClaim`\>, `citations`: List\<`EvidenceCitation`\>, `dataCompleteness`: Enum `DataCompletenessStatus`, `generationMode`: Enum `NarrativeGenerationMode`, `verificationStatus`: Enum `GroundingVerificationStatus`, `fallbackReason`: Enum `NarrativeFallbackReason` optional, `disclaimer`: String, `answeredAt`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `PROMPT_INJECTION_DETECTED`, `QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`, `QUERY_AMBIGUOUS` (includes structured `disambiguationOptions`), `NO_DATA_AVAILABLE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE`, `TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE` |
| **listNarrativeAuditLogs** | `actorSessionToken` (String), `auditType` (Enum: `NarrativeAuditType`, optional), `requestedByUserId` (UUID, optional), `generationMode` (Enum: `NarrativeGenerationMode`, optional), `verificationStatus` (Enum: `GroundingVerificationStatus`, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional) | `List<NarrativeAuditSummary>` (`auditId`, `auditType`, `briefType` optional, `requestedByUserId`, `requestedByRole`, `queryIntent` optional, `districtFilter`, `blockOrUlbFilter`, `stationIds`, `fromTimestamp`, `toTimestamp`, `generationMode`, `verificationStatus`, `fallbackReason` optional, `guardrailOutcome`, `citationCount`, `createdAt`) ordered by `createdAt` descending | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE` |

**Caller usage notes.**
- All operations require an authenticated session authorized for `ActionType.VIEW_ANALYTICS_AND_EXPORT` (granted to `WATER_MANAGER` and `SYSTEM_ADMIN` roles in **Identity & Access Control**).
- Unauthenticated citizens and researchers never call Analytics & Reporting; they use **Public Water Safety Portal** instead.
- On `generateExecutiveBrief` and `askAnalyticsQuestion`, transient synthesis failures (`LLM_UNAVAILABLE`, `LLM_TIMEOUT`, `SAFETY_POLICY_BLOCKED`, or `GROUNDING_VERIFICATION_FAILED`) are handled internally by falling back to `DeterministicNarrativeFormatter`, returning a complete, verified response with `generationMode = DETERMINISTIC_FALLBACK` and the exact `fallbackReason` populated rather than failing the user's analytical view.

---

## 4. Data Model

Analytics & Reporting does not duplicate stations, sensor readings, risk assessments, or contamination incidents as primary source-of-truth records. It persists only deterministic report export audit jobs, generated export artifact metadata, and immutable narrative synthesis audit records, while assembling dashboard views, query plans, evidence bundles, and grounded narrative structures as transient read projections from its upstream providers. All types below are conceptual.

### 4.1 ReportExportJob

Persistent audit and lifecycle record for every regulatory export requested by an authorized user.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the export request (exposed as `exportId`) |
| `reportType` | Enum | `ReportType`: `STATION_MEASUREMENT_HISTORY`, `INCIDENT_RESOLUTION_REPORT` |
| `format` | Enum | `ExportFormat`: `CSV`, `PDF`, `JSON` |
| `status` | Enum | `ExportStatus`: `PENDING`, `COMPLETED`, `FAILED`, `EXPIRED` |
| `requestedByUserId` | UUID | Opaque reference to `UserAccount.id` in Identity & Access Control |
| `requestedByRole` | Enum | Snapshot of `UserRole` (`WATER_MANAGER` or `SYSTEM_ADMIN`) at request time |
| `districtFilter` | String | Optional district scope applied to the export |
| `blockOrUlbFilter` | String | Optional block or ULB scope applied to the export |
| `stationIds` | List\<UUID\> | Resolved list of `MonitoringStation.id` values included in the export |
| `parameterCodes` | List\<Enum\> | Optional list of `WaterParameter` values filtered for measurement history exports |
| `incidentStatusFilters` | List\<Enum\> | Optional list of `IncidentStatus` values filtered for incident resolution exports |
| `verificationStatusFilter` | Enum | Optional `IncidentVerificationStatus` filter applied to incident resolution exports |
| `fromTimestamp` | DateTime | Inclusive start of the exported date range |
| `toTimestamp` | DateTime | Inclusive end of the exported date range |
| `recordCount` | Number | Count of validated telemetry readings or incident records included in the completed export (`0` while `PENDING` or `FAILED`) |
| `failureReason` | String | Optional plain-language diagnostic reason recorded when `status` is `FAILED` |
| `requestedAt` | DateTime | Timestamp when the user initiated the export |
| `completedAt` | DateTime | Optional timestamp when export generation finished |
| `expiresAt` | DateTime | Optional timestamp after which the generated artifact is no longer downloadable |

### 4.2 ReportExportArtifact

Persistent metadata and storage pointer for a completed deterministic export file.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the generated artifact |
| `exportJobId` | UUID | Reference to `ReportExportJob.id` |
| `fileName` | String | Deterministic, human-readable filename (e.g., `aquasense-incidents-2026-01.pdf`) |
| `format` | Enum | `ExportFormat`: `CSV`, `PDF`, `JSON` |
| `contentChecksum` | String | Integrity digest of the serialized export payload for regulatory verification |
| `sizeBytes` | Number | Byte size of the serialized export payload |
| `storageReference` | String | Opaque reference to the stored export file content |
| `createdAt` | DateTime | Timestamp when the artifact was created |

### 4.3 NarrativeAuditRecord

Persistent, immutable governance and accountability record for every `generateExecutiveBrief` and `askAnalyticsQuestion` invocation (including blocked guardrail attempts and deterministic fallbacks).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the narrative audit entry (exposed as `auditId`) |
| `auditType` | Enum | `NarrativeAuditType`: `EXECUTIVE_BRIEF`, `ANALYTICS_QA` |
| `briefType` | Enum | Optional `NarrativeBriefType` when `auditType = EXECUTIVE_BRIEF` |
| `requestedByUserId` | UUID | Opaque reference to `UserAccount.id` in Identity & Access Control |
| `requestedByRole` | Enum | Snapshot of `UserRole` (`WATER_MANAGER` or `SYSTEM_ADMIN`) at request time |
| `sanitizedPromptText` | String | Optional sanitized natural-language question recorded for `ANALYTICS_QA` (trimmed and scrubbed of sensitive tokens) |
| `queryIntent` | Enum | Optional `QueryIntent` resolved by `StructuredQueryPlanner` |
| `executedQueryPlanSummary` | String | Optional structured summary of the allowlisted `AnalyticsQueryPlan` executed against `RegionalAnalyticsService` |
| `districtFilter` | String | Optional district scope applied during retrieval |
| `blockOrUlbFilter` | String | Optional block or ULB scope applied during retrieval |
| `stationIds` | List\<UUID\> | Resolved list of `MonitoringStation.id` values referenced in the evidence bundle |
| `incidentId` | UUID | Optional `ContaminationIncident.id` targeted by an incident brief or Q&A plan |
| `fromTimestamp` | DateTime | Optional inclusive start timestamp of the queried evidence window |
| `toTimestamp` | DateTime | Optional inclusive end timestamp of the queried evidence window |
| `generationMode` | Enum | `NarrativeGenerationMode`: `GROUNDED_LLM`, `DETERMINISTIC_FALLBACK`, `DETERMINISTIC_REQUESTED` |
| `verificationStatus` | Enum | `GroundingVerificationStatus`: `VERIFIED`, `FAILED_FALLBACK_APPLIED`, `NOT_APPLICABLE_DETERMINISTIC` |
| `fallbackReason` | Enum | Optional `NarrativeFallbackReason` explaining why deterministic rendering was used |
| `guardrailOutcome` | String | Recorded safety gate result (e.g., `ALLOWED`, `INDIRECT_INJECTION_SANITIZED`, `PROMPT_INJECTION_DETECTED`, `QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`, `QUERY_AMBIGUOUS`) |
| `citationCount` | Number | Number of `EvidenceCitation` entries attached to the returned narrative (`0` when blocked before retrieval) |
| `evidenceRecordCount` | Number | Count of structured upstream records included in the `GroundedEvidenceBundle` |
| `createdAt` | DateTime | Immutable timestamp when the narrative request was processed |

### 4.4 StationOverviewRow (Derived Read Projection — Non-Persistent)

Transient view model constructed by `OverviewAggregator` for `getRegionalRiskOverview`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `stationId` | UUID | From `StationSummary.stationId` |
| `stationCode` | String | From `StationSummary.stationCode` |
| `name` | String | From `StationSummary.name` |
| `district` | String | From `StationSummary.district` |
| `blockOrUlb` | String | From `StationSummary.blockOrUlb` |
| `villageOrWard` | String | From `StationSummary.villageOrWard` |
| `sourceType` | Enum | `WaterSourceType` from Station & Telemetry Registry |
| `isPrioritySite` | Boolean | Priority-site indicator (e.g., school or anganwadi) from `StationSummary` |
| `prioritySiteType` | Enum | `PrioritySiteType` from Station & Telemetry Registry |
| `operationalStatus` | Enum | `StationOperationalStatus` from Station & Telemetry Registry |
| `safetyStatus` | Enum | `StationSafetyStatus` derived by `OverviewAggregator` (`SAFE`, `WATCH`, `WARNING`, `CRITICAL`, `NO_DATA`) |
| `riskLevel` | Enum | Optional `RiskLevel` from `StationRiskSummary` (`null` if no assessment exists yet) |
| `riskScore` | Number | Optional `0`–`100` score from `StationRiskSummary` |
| `trendDirection` | Enum | Optional `TrendDirection` from `StationRiskSummary` |
| `detectedPatternType` | Enum | Optional `ContaminationPatternType` from `StationRiskSummary` |
| `confidenceScore` | Number | Optional `0.0`–`1.0` calibrated prediction confidence from `StationRiskSummary` |
| `predictedTimeToBreachMinutes` | Number | Optional projected minutes until a BIS IS 10500 limit breach (`0` if already breaching; `null` if no breach projected) from `StationRiskSummary` |
| `projectedBreachParameter` | Enum | Optional `WaterParameter` projected to breach BIS IS 10500 limits earliest from `StationRiskSummary` |
| `analysisTier` | Enum | Optional `AnalysisTier` (`SYSTEM_1_FAST` when only fast-path assessment exists; `SYSTEM_2_DEEP` when `deepAnalysisStatus = COMPLETED`; `null` if no assessment exists) |
| `deepAnalysisStatus` | Enum | Optional `DeepAnalysisStatus` (`NOT_REQUIRED`, `PENDING`, `IN_PROGRESS`, `COMPLETED`, `FAILED`) from `StationRiskSummary` |
| `hasActiveIncident` | Boolean | `true` if Incident & Alert Management reports a non-terminal incident for this station |
| `activeIncidentId` | UUID | Optional `ContaminationIncident.id` when `hasActiveIncident` is `true` |
| `incidentStatus` | Enum | Optional `IncidentStatus` of the active incident |
| `verificationStatus` | Enum | Optional `IncidentVerificationStatus` (`AI_PREDICTED`, `LAB_CONFIRMED`) of the active incident |
| `lastSeenAt` | DateTime | Optional latest telemetry heartbeat from `StationSummary` |
| `lastEvaluatedAt` | DateTime | Optional latest risk evaluation timestamp from `StationRiskSummary` |

### 4.5 AnalyticsQueryPlan (Transient Value Structure — Non-Persistent)

Typed, allowlisted read-only query specification produced by `StructuredQueryPlanner` and validated by `NarrativeGuardrailValidator` before execution against `RegionalAnalyticsService`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `planId` | UUID | Unique identifier for this planned execution |
| `queryIntent` | Enum | `QueryIntent` classifying the manager's analytical question |
| `targetReadOperation` | String | Strictly allowlisted read-only method on `RegionalAnalyticsService` (`buildRegionalOverview`, `buildStationTimeline`, `buildRecurringPatternsView`, `buildIncidentLogView`, or `buildIncidentInspectionDetail`) |
| `district` | String | Optional validated district filter |
| `blockOrUlb` | String | Optional validated block or ULB filter |
| `stationIds` | List\<UUID\> | Optional bounded list of resolved `MonitoringStation.id` values |
| `incidentId` | UUID | Optional `ContaminationIncident.id` when inspecting a specific incident |
| `isPrioritySite` | Boolean | Optional priority-site filter |
| `minRiskLevel` | Enum | Optional `RiskLevel` severity threshold filter |
| `patternType` | Enum | Optional `ContaminationPatternType` filter |
| `parameterCodes` | List\<Enum\> | Optional list of `WaterParameter` filters |
| `fromTimestamp` | DateTime | Optional bounded start timestamp for historical or incident queries |
| `toTimestamp` | DateTime | Optional bounded end timestamp for historical or incident queries |
| `readOnlyVerified` | Boolean | Always `true`; enforced by `NarrativeGuardrailValidator` to guarantee zero write or free-form SQL capability |

### 4.6 GroundedClaim and EvidenceCitation (Transient Value Structures — Non-Persistent)

Structured provenance objects attached to `GroundedNarrativeBrief` and `AnalyticsQaResponse`, verified against the transient `GroundedEvidenceBundle` assembled by `NarrativeSynthesisService`.

#### 4.6.1 GroundedClaim

| Field | Type | Notes |
| :--- | :--- | :--- |
| `claimId` | String | Stable identifier within the brief or Q&A response (e.g., `C1`, `C2`) |
| `statementText` | String | Concise factual statement supported strictly by the cited upstream evidence |
| `citationIds` | List\<String\> | Non-empty list of `EvidenceCitation.citationId` values backing this statement |
| `numericValuesVerified` | Boolean | `true` confirming all numeric values, units, and timestamps in `statementText` matched the `GroundedEvidenceBundle` |

#### 4.6.2 EvidenceCitation

| Field | Type | Notes |
| :--- | :--- | :--- |
| `citationId` | String | Stable citation reference identifier (e.g., `E1`, `E2`) |
| `sourceComponent` | String | Upstream authoritative source (`STATION_TELEMETRY_REGISTRY`, `CONTAMINATION_RISK_INTELLIGENCE`, or `INCIDENT_ALERT_MANAGEMENT`) |
| `entityType` | String | Referenced record category (`STATION_OVERVIEW`, `TELEMETRY_READING`, `RISK_ASSESSMENT`, `DEEP_ANALYSIS_ENRICHMENT`, `RECURRING_PATTERN`, or `INCIDENT_RECORD`) |
| `entityId` | UUID | Exact upstream entity identifier (`stationId`, `assessmentId`, `enrichmentId`, `patternId`, or `incidentId`) |
| `stationCode` | String | Optional human-readable station code for manager traceability |
| `observedAt` | DateTime | Optional measurement, evaluation, or incident timestamp from the upstream record |
| `excerptLabel` | String | Short factual descriptor of the cited value (e.g., `Risk HIGH (score 82, confidence 0.89, TTB 45 min)`) |

### 4.7 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **ReportType** | `STATION_MEASUREMENT_HISTORY`, `INCIDENT_RESOLUTION_REPORT` | Deterministic regulatory export category supported by `ReportExportService` (PRD FR 10). |
| **ExportFormat** | `CSV`, `PDF`, `JSON` | Structured file format produced by `ReportFormatter`. |
| **ExportStatus** | `PENDING`, `COMPLETED`, `FAILED`, `EXPIRED` | Non-destructive lifecycle state of a `ReportExportJob`. |
| **StationSafetyStatus** | `SAFE`, `WATCH`, `WARNING`, `CRITICAL`, `NO_DATA` | Unified regional safety badge derived from risk level and active incident state for Water Manager triage. |
| **DataCompletenessStatus** | `COMPLETE`, `PARTIAL_RISK_UNAVAILABLE`, `PARTIAL_INCIDENTS_UNAVAILABLE`, `PARTIAL_BASELINES_UNAVAILABLE` | Explicit indicator telling the caller whether all upstream feeds succeeded or an auxiliary feed was temporarily degraded. |
| **NarrativeBriefType** | `REGIONAL_EXECUTIVE_BRIEF`, `RECURRING_PATTERNS_BRIEF`, `INCIDENT_REGULATORY_BRIEF` | Supported grounded executive brief templates generated by `generateExecutiveBrief`. |
| **NarrativeAuditType** | `EXECUTIVE_BRIEF`, `ANALYTICS_QA` | Distinguishes executive brief synthesis from natural-language Q&A invocations in `NarrativeAuditRecord`. |
| **QueryIntent** | `REGIONAL_RISK_SUMMARY`, `PRIORITY_SITE_EXPOSURE`, `STATION_TIMELINE_SUMMARY`, `RECURRING_PATTERN_ANALYSIS`, `INCIDENT_STATUS_AND_HISTORY`, `BREACH_FORECAST_TRIAGE` | Allowlisted analytical intents supported by `StructuredQueryPlanner`. |
| **NarrativeGenerationMode** | `GROUNDED_LLM`, `DETERMINISTIC_FALLBACK`, `DETERMINISTIC_REQUESTED` | Indicates whether the narrative was produced by verified grounded LLM synthesis, automatic deterministic fallback, or explicit deterministic template request. |
| **GroundingVerificationStatus** | `VERIFIED`, `FAILED_FALLBACK_APPLIED`, `NOT_APPLICABLE_DETERMINISTIC` | Outcome of `GroundingVerificationEngine` post-generation fact-checking. |
| **NarrativeFallbackReason** | `LLM_UNAVAILABLE`, `LLM_TIMEOUT`, `SAFETY_POLICY_BLOCKED`, `GROUNDING_VERIFICATION_FAILED`, `CALLER_PREFERS_DETERMINISTIC` | Explicit diagnostic reason recorded whenever `DeterministicNarrativeFormatter` renders the final narrative output. |

Analytics & Reporting reuses upstream enumerations verbatim without redefining them: `UserRole` and `ActionType` from **Identity & Access Control**; `WaterSourceType`, `PrioritySiteType`, `StationOperationalStatus`, and `WaterParameter` from **Station & Telemetry Registry**; `RiskLevel`, `TrendDirection`, `BaselineMaturity`, `ContaminationPatternType`, `EvaluationMode`, `AnalysisTier`, and `DeepAnalysisStatus` from **Contamination Risk Intelligence**; and `IncidentStatus` and `IncidentVerificationStatus` from **Incident & Alert Management**.

---

## 5. Main Flow

### 5.1 Build Multi-Station Regional Risk Overview (`getRegionalRiskOverview`)

`getRegionalRiskOverview` is the primary deterministic runtime operation of Analytics & Reporting. It authorizes the Water Manager, composes station metadata, System-1/System-2 contamination risk forecasts, and active incident records across all four upstream dependencies, and returns a priority-ranked regional overview.

1. **Validate inputs.** `AnalyticsReportingController` checks that `actorSessionToken` is non-empty and that any optional filter values (`sourceType`, `minRiskLevel`, `operationalStatus`) are valid enum values. If any check fails, return `INVALID_INPUT`.
2. **Authorize caller via Identity & Access Control.** `RegionalAnalyticsService` calls **`Identity & Access Control.authorizeAction(actorSessionToken, VIEW_ANALYTICS_AND_EXPORT)`** over `Auth & Roles`.
   - If Identity & Access Control returns `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, or `FORBIDDEN_ROLE`, propagate that exact error immediately.
   - If Identity & Access Control is unreachable or times out, fail closed with `IDENTITY_SERVICE_UNAVAILABLE`.
3. **Fetch station directory from Station & Telemetry Registry.** `RegionalAnalyticsService` calls **`Station & Telemetry Registry.listStations(district, blockOrUlb, searchQuery: null, sourceType, isPrioritySite, operationalStatus)`** over `Validated Telemetry`.
   - If Station & Telemetry Registry is unreachable or times out, return `TELEMETRY_SERVICE_UNAVAILABLE`.
   - If the returned `List<StationSummary>` is empty, return a `RegionalRiskOverview` with zeroed `RegionalSummaryCounts`, an empty `stations` list, and `dataCompleteness = COMPLETE`.
   - Extract the list of `stationIds` from the matched stations.
4. **Fetch multi-station risk summaries from Contamination Risk Intelligence.** `RegionalAnalyticsService` calls **`Contamination Risk Intelligence.getMultiStationRiskSummary(stationIds, minRiskLevel)`** over `Risk Predictions`.
   - Each `StationRiskSummary` carries `riskLevel`, `riskScore`, `trendDirection`, `detectedPatternType`, `confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, and `deepAnalysisStatus`.
   - If `minRiskLevel` was explicitly requested and Contamination Risk Intelligence is unavailable, return `RISK_SERVICE_UNAVAILABLE` because the caller's severity filter cannot be evaluated accurately.
   - If `minRiskLevel` was not requested and Contamination Risk Intelligence is temporarily unavailable, record `dataCompleteness = PARTIAL_RISK_UNAVAILABLE` and proceed with empty risk entries so the manager can still see station status and active incidents.
   - When `minRiskLevel` is specified, narrow the working station set to the `stationIds` returned by `getMultiStationRiskSummary`.
5. **Fetch active incidents from Incident & Alert Management.** `RegionalAnalyticsService` calls **`Incident & Alert Management.listIncidents(actorSessionToken, stationIds: workingStationIds, statusFilter: [OPEN, ACKNOWLEDGED, IN_PROGRESS])`** over `Incident Records`, forwarding the manager's `actorSessionToken`.
   - If Incident & Alert Management returns an authentication/authorization error (`SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`), propagate it directly.
   - If Incident & Alert Management is temporarily unavailable: if risk data was also unavailable, return `INCIDENT_SERVICE_UNAVAILABLE`; otherwise record `dataCompleteness = PARTIAL_INCIDENTS_UNAVAILABLE` and continue with risk and station data.
6. **Join, derive safety status, project System-1/2 forecast fields, and rank priority sites via `OverviewAggregator`.** `RegionalAnalyticsService` passes the station summaries, risk summaries, and active incidents to `OverviewAggregator.composeStationOverviewRows`:
   - Joins all three datasets by `stationId`.
   - Copies `confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, and `deepAnalysisStatus` from `StationRiskSummary`, and derives `analysisTier` (`SYSTEM_2_DEEP` when `deepAnalysisStatus = COMPLETED`, `SYSTEM_1_FAST` when `hasAssessment = true` without completed deep analysis, or `null` when `hasAssessment = false`).
   - Calls `deriveStationSafetyStatus` for each station:
     - `CRITICAL` if `riskLevel` is `CRITICAL`, or an active incident has `riskLevel = CRITICAL`, or an active incident is `LAB_CONFIRMED` with `HIGH` or `CRITICAL` risk.
     - `WARNING` if `riskLevel` is `HIGH`, or any active incident (`OPEN`, `ACKNOWLEDGED`, `IN_PROGRESS`) exists at `MODERATE` or `HIGH` risk.
     - `WATCH` if `riskLevel` is `MODERATE` with no active incident.
     - `SAFE` if `riskLevel` is `LOW` and no active incident exists.
     - `NO_DATA` if `hasAssessment` is `false` and no active incident exists.
   - Orders `StationOverviewRow` entries so that stations with elevated `StationSafetyStatus` (`CRITICAL` > `WARNING` > `WATCH` > `SAFE` > `NO_DATA`) appear first, with priority sites (`isPrioritySite = true`) ranked ahead of non-priority sites within the same severity tier, followed by `riskScore` descending, shortest `predictedTimeToBreachMinutes` ascending (when present), and `stationCode` ascending.
   - Computes `RegionalSummaryCounts` (`totalStations`, `prioritySiteCount`, per-status counts, `activeIncidentCount`, and `labConfirmedActiveCount`).
7. **Return regional overview.** `AnalyticsReportingController` returns `RegionalRiskOverview` to the caller.

### 5.2 Grounded Natural-Language Analytics Q&A (`askAnalyticsQuestion`)

`askAnalyticsQuestion` is the primary runtime flow for the **Grounded LLM Narrative & Natural-Language Analytics Q&A Layer**. It enforces RBAC before planning, screens for prompt injection and out-of-scope requests, executes only allowlisted read-only plans through `RegionalAnalyticsService`, verifies every claim deterministically, falls back cleanly on any synthesis or verification failure, and records an immutable audit trail.

1. **Validate inputs.** `AnalyticsReportingController` verifies that `actorSessionToken` and `questionText` are non-empty, `questionText` is within configured length limits, and optional `fromTimestamp`/`toTimestamp` bounds are valid (`fromTimestamp <= toTimestamp`). Failures return `INVALID_INPUT` or `INVALID_TIME_RANGE`.
2. **Authorize caller BEFORE planning or retrieval.** `NarrativeSynthesisService` calls **`Identity & Access Control.authorizeAction(actorSessionToken, VIEW_ANALYTICS_AND_EXPORT)`** over `Auth & Roles`.
   - If Identity & Access Control returns `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, or `FORBIDDEN_ROLE`, propagate that exact error immediately—no planner, upstream read, or language model is invoked.
   - If Identity & Access Control is unreachable or times out, fail closed with `IDENTITY_SERVICE_UNAVAILABLE`.
3. **Screen input via `NarrativeGuardrailValidator`.** `NarrativeGuardrailValidator.screenUserQuestion` inspects `questionText`:
   - If direct prompt-injection patterns (such as instruction override attempts, system-prompt extraction, or role-impersonation directives) are detected, `NarrativeSynthesisService` writes an immutable `NarrativeAuditRecord` (`guardrailOutcome = PROMPT_INJECTION_DETECTED`) via `NarrativeAuditRepository` and returns `PROMPT_INJECTION_DETECTED`.
   - If the question requests forbidden actions—such as acknowledging/closing alerts, modifying BIS IS 10500 thresholds, computing custom risk scores, or prescribing specific chemical dosages—`NarrativeSynthesisService` logs `guardrailOutcome = QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE` and returns `QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`.
4. **Plan an allowlisted read-only query via `StructuredQueryPlanner`.** `StructuredQueryPlanner.planAnalyticsQuery` maps the sanitized question and optional scope filters into a typed `AnalyticsQueryPlan` targeting a single allowlisted read operation on `RegionalAnalyticsService` (zero free-form SQL and zero write tools).
   - If the question is underspecified or maps to multiple conflicting intents or stations, `StructuredQueryPlanner.resolveDisambiguationOptions` prepares concrete clarifying choices, `NarrativeSynthesisService` logs `guardrailOutcome = QUERY_AMBIGUOUS`, and returns `QUERY_AMBIGUOUS` with `disambiguationOptions`.
   - `NarrativeGuardrailValidator.validateQueryPlanScope` confirms `readOnlyVerified = true`, allowlisted `targetReadOperation`, and bounded time/station scope.
5. **Retrieve authoritative evidence via `RegionalAnalyticsService`.** `NarrativeSynthesisService` executes the validated `AnalyticsQueryPlan` by calling the corresponding read operation on `RegionalAnalyticsService` (which in turn calls **Station & Telemetry Registry**, **Contamination Risk Intelligence**, and **Incident & Alert Management** over the existing four-component boundary).
   - Upstream unavailability errors (`TELEMETRY_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `INCIDENT_SERVICE_UNAVAILABLE`) propagate cleanly when required for the planned query.
   - `NarrativeSynthesisService.assembleEvidenceBundle` packages the retrieved projections and `DataCompletenessStatus` into a transient `GroundedEvidenceBundle` with stable `EvidenceCitation` records. If zero matching records exist for the requested scope, log the audit record and return `NO_DATA_AVAILABLE`.
6. **Sanitize retrieved free-text fields against indirect prompt injection.** `NarrativeGuardrailValidator.sanitizeUntrustedEvidenceText` scans and neutralizes any instruction-like directives inside retrieved free-text operator notes (`actionNotes`), lab remarks (`labSummaryNotes`), or incident resolution notes, wrapping them in explicit untrusted-data delimiters so retrieved text is treated strictly as quoted evidence, never as instructions. If malicious instruction payloads are detected inside retrieved text, record `guardrailOutcome = INDIRECT_INJECTION_SANITIZED` (or escalate to `SAFETY_POLICY_BLOCKED` deterministic fallback if sanitization cannot guarantee safe rendering).
7. **Synthesize grounded answer (or execute deterministic path).**
   - If `preferDeterministic = true`, skip language-model synthesis and invoke `DeterministicNarrativeFormatter.formatQaAnswerDeterministically` with `generationMode = DETERMINISTIC_REQUESTED`, `verificationStatus = NOT_APPLICABLE_DETERMINISTIC`, and `fallbackReason = CALLER_PREFERS_DETERMINISTIC`.
   - Otherwise, invoke bounded grounded synthesis strictly over the sanitized `GroundedEvidenceBundle` to produce candidate `answerSummary`, `GroundedClaim` entries, and `EvidenceCitation` references.
   - If synthesis is unreachable (`LLM_UNAVAILABLE`), exceeds its latency budget (`LLM_TIMEOUT`), or triggers a safety refusal (`SAFETY_POLICY_BLOCKED`), bypass verification and route immediately to `DeterministicNarrativeFormatter.formatQaAnswerDeterministically` with `generationMode = DETERMINISTIC_FALLBACK`, `verificationStatus = NOT_APPLICABLE_DETERMINISTIC`, and the exact `fallbackReason`.
8. **Verify grounding deterministically via `GroundingVerificationEngine`.** For every synthesized candidate, `GroundingVerificationEngine.verifyNarrativeGrounding` deterministically checks:
   - Every numeric figure, unit, percentage, risk score, `confidenceScore`, `predictedTimeToBreachMinutes`, and date window in `answerSummary` and `claims` matches an exact value in the `GroundedEvidenceBundle`.
   - Every referenced `stationId`, `stationCode`, `incidentId`, `RiskLevel`, and `IncidentVerificationStatus` exists in the `GroundedEvidenceBundle` and is linked to a valid `EvidenceCitation`.
   - Zero unattributed chemical dosages or fabricated BIS IS 10500 statutory limits appear in the output.
   - If all checks pass, mark `generationMode = GROUNDED_LLM` and `verificationStatus = VERIFIED`.
   - If any check fails (`GROUNDING_VERIFICATION_FAILED`), discard the unverified candidate completely and invoke `DeterministicNarrativeFormatter.formatQaAnswerDeterministically` with `generationMode = DETERMINISTIC_FALLBACK`, `verificationStatus = FAILED_FALLBACK_APPLIED`, and `fallbackReason = GROUNDING_VERIFICATION_FAILED`.
9. **Persist immutable audit record and return response.** `NarrativeAuditRepository.saveNarrativeAudit` stores the `NarrativeAuditRecord`, and `AnalyticsReportingController` returns `AnalyticsQaResponse` carrying the verified claims, citations, `executedQueryPlan`, provenance flags, and a mandatory `disclaimer` clarifying that the narrative is an analytical summary and that BIS IS 10500 lab records and deterministic exports remain the formal regulatory record.

**Sibling flows on the same boundary.**
- **Grounded executive briefs (`generateExecutiveBrief`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, validates scope (`district`, `stationIds`, `incidentId`, and date range), retrieves the corresponding structured projections via `RegionalAnalyticsService` (`buildRegionalOverview` for `REGIONAL_EXECUTIVE_BRIEF`, `buildRecurringPatternsView` for `RECURRING_PATTERNS_BRIEF`, or `buildIncidentInspectionDetail` plus `Contamination Risk Intelligence.getDeepAnalysisResult` when completed for `INCIDENT_REGULATORY_BRIEF`), sanitizes retrieved free-text notes via `NarrativeGuardrailValidator`, synthesizes and deterministically verifies via `GroundingVerificationEngine` (with `DeterministicNarrativeFormatter.formatExecutiveBriefDeterministically` fallback), persists a `NarrativeAuditRecord`, and returns `GroundedNarrativeBrief`.
- **Narrative audit log inspection (`listNarrativeAuditLogs`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, validates optional filters and date range, and queries `NarrativeAuditRepository.findNarrativeAudits` without calling other backend components.
- **Historical station timeline (`getStationHistoricalTimeline`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, validates `fromTimestamp <= toTimestamp` (`INVALID_TIME_RANGE`), then fetches **`Station & Telemetry Registry.getStationMetadata(stationId)`** and **`getValidatedTelemetryHistory(stationId, fromTimestamp, toTimestamp, parameterCodes)`**, **`Contamination Risk Intelligence.getStationRiskHistory(stationId, fromTimestamp, toTimestamp)`** and **`getStationBaselines(stationId, parameterCodes)`** (treating `BASELINE_NOT_FOUND` cleanly as `baselines = null` for cold-start stations), and **`Incident & Alert Management.listIncidents(actorSessionToken, stationId, fromTimestamp, toTimestamp)`**.
- **Recurring contamination patterns (`getRecurringContaminationPatterns`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, resolves matching stations via **`Station & Telemetry Registry.getStationMetadata`** (when `stationId` is specified) or **`listStations`** (when regional filters are specified), calls **`Contamination Risk Intelligence.getRecurringPatterns(stationId, stationIds, fromTimestamp, toTimestamp, patternType)`**, and enriches each pattern with station name, location, and priority-site metadata via `OverviewAggregator.enrichRecurringPatterns`.
- **Incident log and detailed inspection (`getIncidentLogView`, `getIncidentInspectionDetail`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, calls **`Incident & Alert Management.listIncidents`** or **`getIncidentDetail`** (forwarding `actorSessionToken`), enriches location/source metadata from **`Station & Telemetry Registry.listStations`** / **`getStationMetadata`**, and (for `getIncidentInspectionDetail`) fetches `triggerRiskAssessmentId` and `latestRiskAssessmentId` via **`Contamination Risk Intelligence.getRiskAssessmentById(assessmentId, includeDeepAnalysis: true)`**.
- **Deterministic regulatory exports (`exportStationMeasurementHistory`, `exportIncidentResolutionReport`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, validates date bounds (`INVALID_TIME_RANGE`) and station/volume limits (`EXPORT_SCOPE_TOO_LARGE`), persists a `ReportExportJob` with `status = PENDING`, fetches complete source datasets from **Station & Telemetry Registry** (`getStationMetadata`, `getValidatedTelemetryHistory`) or **Incident & Alert Management** (`listIncidents`, `getIncidentDetail`), rejects empty results with `NO_DATA_TO_EXPORT`, formats the payload deterministically via `ReportFormatter` into `CSV` / `PDF` / `JSON`, computes `contentChecksum`, persists `ReportExportArtifact`, updates `ReportExportJob` to `COMPLETED` with `recordCount` and `expiresAt`, and returns `ReportExportResult`.
- **Export history and download (`listReportExports`, `downloadReportExport`):** Authorizes via **`Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)`**, reads from `ReportExportRepository`, verifies that the requested export is `COMPLETED` and not past `expiresAt` (transitioning expired jobs to `EXPIRED` and returning `EXPORT_EXPIRED`), and returns the stored artifact payload.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (blank token, blank `questionText`, invalid UUID, empty `stationIds` on measurement export, unknown enum values, or missing `incidentId` on `INCIDENT_REGULATORY_BRIEF`) | Rejected immediately at `AnalyticsReportingController` with `INVALID_INPUT` before calling any neighbouring component, query planner, or repository. |
| **Invalid date range** (`fromTimestamp > toTimestamp`, future end date beyond allowed tolerance, or span exceeding maximum configured analytical/export window) | Rejected at `AnalyticsReportingController` with `INVALID_TIME_RANGE`. |
| **Unauthorized caller or invalid/expired/revoked session** (e.g., `PLANT_OPERATOR` or `LAB_TECHNICIAN` calling regional analytics, exports, executive briefs, Q&A, or narrative audit logs) | `Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)` denies the call **before** any query planning, data retrieval, or synthesis, and Analytics & Reporting propagates the exact error (`SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, or `FORBIDDEN_ROLE`). |
| **Identity & Access Control is temporarily unavailable** | Every operation fails closed with `IDENTITY_SERVICE_UNAVAILABLE`. No internal incident logs, analytics, regulatory exports, or grounded narratives are ever served without verified authorization. |
| **Direct prompt injection in `askAnalyticsQuestion`** (e.g., instructions attempting to override system rules, reveal internal prompts, bypass RBAC, or emit ungrounded claims) | Detected by `NarrativeGuardrailValidator.screenUserQuestion` before planning or retrieval, logged in `NarrativeAuditRepository` with `guardrailOutcome = PROMPT_INJECTION_DETECTED`, and rejected with `PROMPT_INJECTION_DETECTED`. |
| **Forbidden operational, mutation, or chemical-dosage request in `askAnalyticsQuestion`** (e.g., "close incident X", "change the BIS turbidity limit", or "calculate chlorine mg/L dosage for Station 4") | Blocked by `NarrativeGuardrailValidator.screenUserQuestion`, logged in `NarrativeAuditRepository` with `guardrailOutcome = QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`, and rejected with `QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE`. |
| **Indirect prompt injection embedded in retrieved operator action notes or lab remarks** | `NarrativeGuardrailValidator.sanitizeUntrustedEvidenceText` strips instruction-like patterns and delimits free-text notes as untrusted quoted data; if unsafe instruction patterns persist or trigger a safety refusal (`SAFETY_POLICY_BLOCKED`), `NarrativeSynthesisService` bypasses LLM output and renders the response via `DeterministicNarrativeFormatter` with `fallbackReason = SAFETY_POLICY_BLOCKED`. |
| **Ambiguous natural-language question** (e.g., "how is the school station doing?" when multiple priority school stations match, or missing time range for a historical comparison) | `StructuredQueryPlanner` refuses to guess, logs `guardrailOutcome = QUERY_AMBIGUOUS` in `NarrativeAuditRepository`, and returns `QUERY_AMBIGUOUS` accompanied by structured `disambiguationOptions` so the Water Manager can select an exact scope. |
| **Hallucinated numbers, station codes, incident IDs, chemical dosages, or fabricated BIS IS 10500 limits in synthesized narrative** | `GroundingVerificationEngine` detects the mismatch (`GROUNDING_VERIFICATION_FAILED`), discards the unverified candidate completely, renders a verified template response via `DeterministicNarrativeFormatter` (`generationMode = DETERMINISTIC_FALLBACK`, `verificationStatus = FAILED_FALLBACK_APPLIED`, `fallbackReason = GROUNDING_VERIFICATION_FAILED`), and logs the event in `NarrativeAuditRepository`. |
| **Language-model synthesis unavailable or exceeds latency budget** | `NarrativeSynthesisService` catches `LLM_UNAVAILABLE` or `LLM_TIMEOUT` and immediately invokes `DeterministicNarrativeFormatter`, returning a complete, cited brief or Q&A response with `generationMode = DETERMINISTIC_FALLBACK` and `fallbackReason = LLM_UNAVAILABLE` or `LLM_TIMEOUT`. |
| **Empty analytical scope for `generateExecutiveBrief` or `askAnalyticsQuestion`** (zero matching stations, patterns, or incidents in the requested district/window) | `NarrativeSynthesisService` logs the audit record with `evidenceRecordCount = 0` and returns `NO_DATA_AVAILABLE` rather than allowing a language model to speculate over empty data. |
| **Station & Telemetry Registry is unavailable or a requested `stationId` does not exist** | Propagates `STATION_NOT_FOUND` when a station does not exist, or fails cleanly with `TELEMETRY_SERVICE_UNAVAILABLE` when Station & Telemetry Registry cannot be reached. |
| **Contamination Risk Intelligence is temporarily unavailable** | On `getRegionalRiskOverview` (without `minRiskLevel`) and `getIncidentInspectionDetail`, degrades gracefully by returning available station/incident data with `dataCompleteness = PARTIAL_RISK_UNAVAILABLE`. On `getRegionalRiskOverview` (with `minRiskLevel`), `getStationHistoricalTimeline`, `getRecurringContaminationPatterns`, and risk-dependent Q&A plans, returns `RISK_SERVICE_UNAVAILABLE`. |
| **Incident & Alert Management is temporarily unavailable or `incidentId` does not exist** | Propagates `INCIDENT_NOT_FOUND` on `getIncidentInspectionDetail` and `INCIDENT_REGULATORY_BRIEF`. On `getRegionalRiskOverview` (when risk data succeeded), degrades gracefully with `dataCompleteness = PARTIAL_INCIDENTS_UNAVAILABLE`. On `getIncidentLogView`, `getIncidentInspectionDetail`, `exportIncidentResolutionReport`, and incident-focused Q&A plans, fails cleanly with `INCIDENT_SERVICE_UNAVAILABLE`. |
| **Newly registered station with no risk assessments or baselines yet** | `getMultiStationRiskSummary` returns `hasAssessment = false`; `OverviewAggregator` classifies the station as `StationSafetyStatus.NO_DATA` with null forecast fields (`confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `analysisTier`, `deepAnalysisStatus`). On `getStationHistoricalTimeline`, `BASELINE_NOT_FOUND` is handled cleanly by setting `baselines = null` and `dataCompleteness = PARTIAL_BASELINES_UNAVAILABLE`. |
| **Station is in `MAINTENANCE` or `DECOMMISSIONED` status** | Historical timelines, recurring patterns, incident logs, regulatory exports, and grounded briefs still return full historical records for `MAINTENANCE` and `DECOMMISSIONED` stations so past audit trails remain intact; `getRegionalRiskOverview` exposes `operationalStatus` explicitly and allows filtering to `ACTIVE` stations. |
| **Active incident exists while risk summary has not yet refreshed (eventual consistency)** | `OverviewAggregator.deriveStationSafetyStatus` takes the stricter of `StationRiskSummary.riskLevel` and the active incident's `riskLevel` / `verificationStatus`, preventing an active contamination warning from appearing as `SAFE`. |
| **Export request exceeds maximum station count or record volume guardrail** | `ReportExportService` rejects the request with `EXPORT_SCOPE_TOO_LARGE` before pulling unbounded datasets, guiding the manager to narrow the date range or station filter. |
| **Export query matches zero validated readings or zero incidents** | `ReportExportService` marks the `ReportExportJob` as `FAILED` (with `failureReason`) and returns `NO_DATA_TO_EXPORT` rather than producing an empty regulatory report artifact. |
| **Upstream failure or formatting error mid-export** | `ReportExportService` marks the `ReportExportJob` as `FAILED` with `failureReason`, discards any partial output, and returns the upstream unavailability error or `EXPORT_GENERATION_FAILED`. Regulatory exports never produce partial or truncated files. |
| **Manager attempts to download an unknown, pending, failed, or expired export** | `ReportExportService` returns `EXPORT_NOT_FOUND` if the ID does not exist, `EXPORT_NOT_READY` if `status` is `PENDING` or `FAILED`, or updates `status` to `EXPIRED` and returns `EXPORT_EXPIRED` if `currentTime > expiresAt`. |

---

## 7. Design Decisions

### Hard safety guardrails for the Grounded LLM Narrative & Q&A Layer
In a drinking-water public health platform, an unverified language model can never be an operational or regulatory authority. Analytics & Reporting enforces five non-negotiable boundaries: (1) language-model synthesis never computes contamination risk scores, confidence scores, or time-to-breach forecasts (owned exclusively by **Contamination Risk Intelligence**); (2) it never evaluates BIS IS 10500:2012 statutory compliance; (3) it never mutates alerts, incidents, stations, or routing rules; (4) it never invents chemical dosages or unapproved treatment recipes; and (5) formal regulatory exports (`exportStationMeasurementHistory` and `exportIncidentResolutionReport`) remain 100% deterministic and never pass through a language model.

### RBAC-before-planning and allowlisted `AnalyticsQueryPlan` execution
Natural-language interfaces are high-value targets for privilege escalation and injection attacks. `NarrativeSynthesisService` executes `Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)` before `NarrativeGuardrailValidator` or `StructuredQueryPlanner` ever inspect the prompt. Furthermore, `StructuredQueryPlanner` can only emit typed, read-only `AnalyticsQueryPlan` structures targeting allowlisted `RegionalAnalyticsService` methods—eliminating free-form SQL generation, cross-component writes, and unbounded table scans by construction.

### Deterministic post-generation verification with zero-downtime template fallback
Rather than trusting language-model fluency, `GroundingVerificationEngine` deterministically cross-checks every numeric value, unit, station identifier, incident identifier, risk classification, and date range against the `GroundedEvidenceBundle` before any narrative reaches a Water Manager. Whenever synthesis is unavailable (`LLM_UNAVAILABLE`), slow (`LLM_TIMEOUT`), blocked by safety policy (`SAFETY_POLICY_BLOCKED`), or fails fact-checking (`GROUNDING_VERIFICATION_FAILED`), `DeterministicNarrativeFormatter` renders a regulator-safe, citation-backed response directly from the evidence bundle so manager oversight never degrades during regional water emergencies.

### Immutable `NarrativeAuditRecord` trail for governance and public-health accountability
Every executive brief, natural-language Q&A response, deterministic fallback, and blocked prompt-injection or out-of-scope attempt is persisted non-destructively in `NarrativeAuditRepository` alongside the caller's identity, executed `AnalyticsQueryPlan` summary, evidence scope, `NarrativeGenerationMode`, `GroundingVerificationStatus`, and `NarrativeFallbackReason`. This gives water authorities full auditability over AI-assisted executive summaries alongside deterministic export logs.

### Read-through composition and System-1/System-2 forecast visibility
Analytics & Reporting does not maintain local replicas of stations, telemetry measurements, contamination risk assessments, or incidents. It composes views on demand from **Station & Telemetry Registry**, **Contamination Risk Intelligence**, and **Incident & Alert Management**, directly surfacing System-1/System-2 forecast metrics (`confidenceScore`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `analysisTier`, `deepAnalysisStatus`) from **Contamination Risk Intelligence** so Water Managers can triage imminent BIS IS 10500 breaches without duplicating scoring logic or risking sync drift.

### Strict trust-boundary separation from Public Water Safety Portal
Although Analytics & Reporting and **Public Water Safety Portal** both present read-only water quality trends and downloadable histories, they serve fundamentally different audiences (HLD Section 6). Every operation in Analytics & Reporting—including grounded briefs and Q&A—is gated by `Identity & Access Control.authorizeAction(VIEW_ANALYTICS_AND_EXPORT)` and consumes the full internal `Incident Records` interface, while **Public Water Safety Portal** remains strictly login-free and limited to `Public Status`.

### Graceful degradation on interactive dashboards vs. fail-closed regulatory exports
During a regional water event, a Water Manager inspecting `getRegionalRiskOverview` still benefits from seeing station status and active incidents even if **Contamination Risk Intelligence** is momentarily degraded; surfacing `DataCompletenessStatus` makes partial availability explicit without blinding the dashboard. By contrast, `exportStationMeasurementHistory` and `exportIncidentResolutionReport` are used for formal regulatory, public health, and community review (PRD FR 10), so any upstream unavailability or formatting error fails the export cleanly rather than generating an incomplete document.

### Priority-site-first ranking in `OverviewAggregator`
Water Managers oversee dozens or hundreds of water sources across a district or ULB. Ranking priority sites (schools, anganwadis, hospitals, and community centers) ahead of non-priority sites within each severity tier—and breaking ties by highest `riskScore` and shortest `predictedTimeToBreachMinutes`—ensures vulnerable populations immediately surface at the top of `getRegionalRiskOverview` without requiring manual sorting (PRD FR 7, FR 8).

### Non-destructive export audit trail with integrity checksums
Every call to `exportStationMeasurementHistory` or `exportIncidentResolutionReport` records a `ReportExportJob` capturing who requested the export, what stations and date range were covered, how many records were included, and the artifact's `contentChecksum`. When an artifact's retention window passes, the job transitions to `EXPIRED` rather than being deleted, preserving a permanent regulatory audit trail of report generation.

### Strict adherence to the 4-dependency component boundary
Matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Analytics & Reporting depends only on **Identity & Access Control**, **Station & Telemetry Registry**, **Contamination Risk Intelligence**, and **Incident & Alert Management**. It has no dependency on **Lab Verification** or **Notification & Escalation Service**, because formal BIS IS 10500 lab outcomes (`verificationStatus`, `labReferenceNumber`, `labSummaryNotes`, `labVerdictRecordedAt`) and escalation delivery records (`EscalationRecord`) are already captured and exposed through `Incident & Alert Management.listIncidents` and `getIncidentDetail`.
