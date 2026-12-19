# Low-Level Design: Public Water Safety Portal

**System:** AquaSense  
**Component:** Public Water Safety Portal  
**Version:** 2.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [station-telemetry-registry.md](station-telemetry-registry.md) | [contamination-risk-intelligence.md](contamination-risk-intelligence.md) | [incident-alert-management.md](incident-alert-management.md)

---

## 1. Overview and Scope

**Responsibility.** Public Water Safety Portal provides login-free public access for citizens, parents, researchers, NGOs, and journalists to search monitored Water Quality Monitoring Stations (WQMS), view validated water quality readings alongside BIS IS 10500 limits, inspect citizen-friendly contamination risk forecasts (including confidence bands, conditional time-to-breach estimates, and pre-validated regional-language plain summaries) with clear *AI-Predicted* versus *Lab-Confirmed* verification status, explore historical water quality trends, and download validated station measurements and resolved public advisory summaries.

**In scope.**
- Unauthenticated station search and filtering by district, block/ULB, free-text name or code, water source type, priority-site flag, contamination risk level, public verification status, and optional preferred regional language (`PublicLanguageCode`, default `EN`) (PRD FR 14).
- Composing a unified citizen-facing station safety overview that combines station profile details, latest validated parameter readings (`pH`, `turbidity`, `dissolved oxygen`, `temperature`, and other configured parameters) with BIS IS 10500 compliance indicators, sanitized contamination risk forecasts (`RiskLevel`, `TrendDirection`, `confidenceScore`, deterministic `PublicConfidenceBand`, conditional `predictedTimeToBreachMinutes` and `projectedBreachParameter`, and pre-validated regional-language plain summaries with deterministic `EN` fallback), and explicit *AI-Predicted* versus *Lab-Confirmed* verification status (PRD FR 14).
- Historical water quality trend exploration across selectable date ranges, pairing validated parameter time-series and BIS IS 10500 reference limits with historical contamination risk trajectories (PRD FR 15).
- Browsing resolved public water safety advisories (`AI_PREDICTED` and `LAB_CONFIRMED`, strictly excluding false alarms) with optional preferred language selection and deterministic `EN` fallback (PRD FR 15).
- Generating downloadable open-data packages (`CSV` or `JSON`) of validated station measurements and resolved public advisory summaries, backed by language-partitioned short-lived read caching and export deduplication to withstand local advisory traffic spikes (PRD FR 15, HLD Scalability NFR).

**Out of scope.**
- User authentication, login flows, session tokens, or role-based access enforcement (100% login-free by design; **zero dependency on Identity & Access Control**).
- Live Large Language Model (LLM) inference, free-form citizen Q&A, or real-time machine translation on any public portal request (strictly prohibited on the unauthenticated public path; grounded LLM narrative briefs and Q&A exist exclusively inside authenticated **Analytics & Reporting**).
- Station registration, BIS IS 10500 limit editing, raw sensor ingestion, probe health validation, or hardware fault diagnostics (owned by **Station & Telemetry Registry**).
- Computing station baselines, scoring contamination risk, executing System-2 deep root-cause analysis, managing model versions, or generating operator treatment/laboratory playbooks (owned by **Contamination Risk Intelligence**).
- Creating, acknowledging, logging treatment actions on, escalating, or resolving contamination incidents, or exposing internal incident logs (owned by **Incident & Alert Management**).
- Managing confirmatory laboratory queues or recording BIS IS 10500 lab outcomes (owned by **Lab Verification**).
- Storing alert routing rules or delivering SMS, email, or in-app notices (owned by **Notification & Escalation Service**).
- Authenticated Water Manager regional oversight dashboards or regulatory internal incident exports (owned by **Analytics & Reporting**).
- Choice of web UI framework, CDN/caching technology, CSV/JSON serialization library, or rate-limiter implementation.

**Depends on.** Strictly three components, matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md):
- **Station & Telemetry Registry** via `Validated Telemetry` (`listStations`, `getStationMetadata`, `getLatestValidatedReadings`, `getValidatedTelemetryHistory`).
- **Contamination Risk Intelligence** via `Risk Predictions` (`getLatestRiskAssessment`, `getMultiStationRiskSummary`, `getStationRiskHistory`).
- **Incident & Alert Management** via `Public Status` (`getPublicStationStatus`, `getMultiStationPublicStatus`, `listResolvedPublicAdvisories`).

**Critical boundary invariants.**
- **Zero dependency on Identity & Access Control:** Public Water Safety Portal is 100% login-free and has no downstream backend dependents (it is a leaf consumer serving Public Viewers directly).
- **Zero live LLM inference on any public path:** Every public read and download executes strictly deterministic projection and lookup logic over pre-validated upstream data, eliminating any public prompt-injection surface, preventing latency or cost denial-of-service amplification during local contamination advisories, and preserving the `< 2s` page load and `< 30s` citizen lookup NFRs.
- **Zero exposure of internal operational or System-2 diagnostic data:** Public Water Safety Portal never calls internal incident operations (`listIncidents`, `getIncidentDetail`), internal telemetry diagnostics (`getInternalTelemetryView`), hardware fault operations (`getHardwareFaults`), or System-2 deep-analysis endpoints (`getDeepAnalysisResult`, `requestDeepAnalysis`, `getModelRegistryStatus`). It structurally never exposes System-2 `rootCauseHypotheses`, `correlatedStationIds`, `modelVersionId`, `modelVersionTag`, `recommendedActions`, `recommendedLabTests`, `TreatmentActionLog`, `EscalationRecord`, or `CLOSED_FALSE_ALARM` records.

---

## 2. Internal Structure

Inside Public Water Safety Portal, work is divided into seven focused parts so anonymous request handling, cross-component read orchestration, deterministic public-boundary sanitization and localization, open-data export formatting, language-partitioned caching, and download artifact management remain cleanly separated.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **PublicPortalController** | Front desk for all login-free public viewer requests. Validates query parameters, UUIDs, enum values, optional `preferredLanguage` (`PublicLanguageCode`, defaulting to `EN`), date ranges, and export formats; enforces anonymous request rate limits during traffic spikes; delegates to `PublicStationQueryService` or `PublicDownloadService`; and returns citizen-safe views or named error codes without invoking any authentication or LLM service. | `searchPublicStations`, `getPublicStationOverview`, `getPublicStationTrends`, `listPublicResolvedAdvisories`, `requestPublicDatasetDownload`, `getPublicDownloadArtifact` |
| **PublicStationQueryService** | Core read orchestrator for station search, live station safety overviews, historical trend exploration, and resolved advisory browsing. Checks `PublicReadCacheRepository` by `(stationId, summaryLanguage)`, pulls data from **Station & Telemetry Registry**, **Contamination Risk Intelligence** (always requesting `includeDeepAnalysis = false` on `getLatestRiskAssessment`), and **Incident & Alert Management**, handles graceful partial degradation when a non-critical neighbour is unavailable, and delegates view assembly to `PublicViewComposer`. | `executeStationSearch`, `assembleStationOverview`, `assembleStationTrends`, `fetchResolvedAdvisories` |
| **PublicViewComposer** | Focused deterministic domain projection and public-boundary enforcement engine. Classifies each `ValidatedReadingItem` against BIS IS 10500 limits; deterministically projects citizen-safe forecast confidence bands and conditional time-to-breach via `projectPublicForecastMetrics`; selects pre-validated regional-language plain summaries (or falls back deterministically to `EN` with `isFallbackLanguage = true`) via `selectValidatedLocalizedSummary`; maps `PublicVerificationStatus` (`NONE`, `AI_PREDICTED`, `LAB_CONFIRMED`) into explicit citizen-facing verification badges; computes `PublicSafetyBanner`; and strips all internal System-2 diagnostics (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedSopGuidance`, `analysisModelTag`), internal model governance metadata (`modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `deepAnalysisStatus`, `safetyFloorOverrideApplied`), and operator playbooks (`recommendedActions`, `recommendedLabTests`). | `composeStationCard`, `composeStationOverview`, `composeTrendSeries`, `classifyBisCompliance`, `projectPublicForecastMetrics`, `selectValidatedLocalizedSummary`, `computeSafetyBanner` |
| **PublicDownloadService** | Orchestrates login-free open-data downloads for citizens, researchers, NGOs, and journalists. Enforces public export time-window limits, deduplicates identical recent export requests via `PublicDownloadRepository`, pulls validated telemetry or resolved public advisories from upstream components, invokes `PublicDatasetFormatter`, and persists `PublicDownloadRecord` artifacts. | `generateMeasurementDataset`, `generateAdvisoryDataset`, `retrieveDownloadRecord` |
| **PublicDatasetFormatter** | Focused open-data packaging part. Serializes validated station measurements (with BIS IS 10500 limits and compliance flags) or resolved public advisories (with verification status and optional lab reference number) into `CSV` or `JSON` payloads with clear provenance metadata distinguishing *AI-Predicted* from *Lab-Confirmed* records. | `formatValidatedMeasurements`, `formatResolvedAdvisories` |
| **PublicReadCacheRepository** | Filing clerk for short-lived `CachedStationSnapshot` records keyed by `(stationId, summaryLanguage)`. Serves hot station overview reads across supported regional languages during local water advisories to protect upstream components from traffic spikes, manages TTL expiration, and provides recent expired snapshots for stale-fallback reads when explicitly flagged. | `getSnapshot`, `putSnapshot`, `invalidateStationSnapshots` |
| **PublicDownloadRepository** | Filing clerk for `PublicDownloadRecord` artifacts. Stores generated public export payloads (`READY`, `EXPIRED`), looks up active exports by deterministic `queryFingerprint` to prevent duplicate upstream queries, and enforces artifact expiration windows. | `saveDownloadRecord`, `findById`, `findActiveByFingerprint`, `markExpired` |

**Request flow.** Every unauthenticated request enters through `PublicPortalController`, which validates input structure (including optional `preferredLanguage`, defaulting to `EN`) and checks anonymous rate limits without invoking any authentication or LLM service. Interactive browse and trend requests route to `PublicStationQueryService`, which checks `PublicReadCacheRepository` by `(stationId, summaryLanguage)`, fetches validated data from **Station & Telemetry Registry**, **Contamination Risk Intelligence**, and **Incident & Alert Management**, and passes the combined results through `PublicViewComposer` to guarantee a strict, deterministic, citizen-safe projection. Export requests route to `PublicDownloadService`, which checks `PublicDownloadRepository` for an active matching `queryFingerprint`, pulls upstream data if needed, formats the dataset through `PublicDatasetFormatter`, persists the `PublicDownloadRecord`, and serves the artifact via `getPublicDownloadArtifact`.

---

## 3. Operation Contracts

All operations below are exposed directly to unauthenticated Public Viewers. No operation accepts or requires a user session token, and no operation invokes live LLM inference. Every error is a named, expected outcome.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **searchPublicStations** | `district` (String, optional), `blockOrUlb` (String, optional), `searchQuery` (String, optional), `sourceType` (Enum: `WaterSourceType`, optional), `isPrioritySite` (Boolean, optional), `riskLevelFilter` (Enum: `RiskLevel`, optional), `verificationStatusFilter` (Enum: `PublicVerificationStatus`, optional), `preferredLanguage` (Enum: `PublicLanguageCode`, optional; defaults to `EN`) | `PublicStationSearchResult` (`stations`: List\<`PublicStationCard` with `stationId`, `stationCode`, `name`, `district`, `blockOrUlb`, `villageOrWard`, `latitude`, `longitude`, `sourceType`, `isPrioritySite`, `prioritySiteType`, `operationalStatus`, `safetyBanner`, `verificationStatus`, `verificationBadgeLabel`, `riskLevel` optional, `trendDirection` optional, `confidenceBand`: Enum `PublicConfidenceBand` optional, `predictedTimeToBreachMinutes`: Number optional, `projectedBreachParameter`: Enum `WaterParameter` optional, `summaryLanguage`: Enum `PublicLanguageCode`, `isFallbackLanguage`: Boolean, `localizedSummary`: String optional, `lastUpdatedAt` optional\>, `totalCount`: Number, `degradedSources`: List\<Enum: `UpstreamSource`\>, `generatedAt`: DateTime) | `INVALID_INPUT`, `RATE_LIMIT_EXCEEDED`, `TELEMETRY_SERVICE_UNAVAILABLE` |
| **getPublicStationOverview** | `stationId` (UUID), `preferredLanguage` (Enum: `PublicLanguageCode`, optional; defaults to `EN`) | `PublicStationOverview` (`stationId`, `stationCode`, `stationName`, `district`, `blockOrUlb`, `villageOrWard`, `latitude`, `longitude`, `sourceType`, `isPrioritySite`, `prioritySiteType`, `operationalStatus`, `safetyBanner`: Enum `PublicSafetyBanner`, `verificationStatus`: Enum `PublicVerificationStatus`, `verificationBadgeLabel`: String, `publicGuidance`: String optional, `summaryLanguage`: Enum `PublicLanguageCode`, `isFallbackLanguage`: Boolean, `latestReadings`: List\<`PublicParameterReading`\>, `lastValidatedAt`: DateTime optional, `riskPrediction`: `PublicRiskSummary` optional, `degradedSources`: List\<Enum: `UpstreamSource`\>, `asOfTimestamp`: DateTime) | `INVALID_INPUT`, `RATE_LIMIT_EXCEEDED`, `STATION_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE` |
| **getPublicStationTrends** | `stationId` (UUID), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional) | `PublicStationTrendView` (`stationId`, `stationCode`, `stationName`, `fromTimestamp`, `toTimestamp`, `parameterSeries`: List\<`PublicParameterTrendSeries` with `parameterCode`, `unit`, `bisAcceptableMin`, `bisAcceptableMax`, `bisPermissibleMax`, `points`: List\<`TrendDataPoint` with `recordedAt`, `value`, `bisComplianceStatus`\>\>, `riskTimeline`: List\<`PublicRiskTimelinePoint` with `evaluatedAt`, `telemetryTimestamp`, `riskLevel`, `riskScore`, `trendDirection`\>, `degradedSources`: List\<Enum: `UpstreamSource`\>, `generatedAt`: DateTime) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `RATE_LIMIT_EXCEEDED`, `STATION_NOT_FOUND`, `TELEMETRY_SERVICE_UNAVAILABLE` |
| **listPublicResolvedAdvisories** | `stationId` (UUID, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional), `preferredLanguage` (Enum: `PublicLanguageCode`, optional; defaults to `EN`) | `PublicAdvisoryListResult` (`advisories`: List\<`PublicResolvedAdvisoryView` with `advisoryId`, `stationId`, `stationCode`, `stationName`, `verificationStatus`: `AI_PREDICTED` \| `LAB_CONFIRMED`, `verificationBadgeLabel`, `peakRiskLevel`, `openedAt`, `resolvedAt`, `publicAdvisorySummary`, `summaryLanguage`: Enum `PublicLanguageCode`, `isFallbackLanguage`: Boolean, `labReferenceNumber` optional\>, `totalCount`: Number, `generatedAt`: DateTime) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `RATE_LIMIT_EXCEEDED`, `PUBLIC_STATUS_SERVICE_UNAVAILABLE` |
| **requestPublicDatasetDownload** | `datasetType` (Enum: `PublicDatasetType`), `format` (Enum: `PublicExportFormat`), `stationId` (UUID, optional — required when `datasetType` is `VALIDATED_MEASUREMENTS`), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional — valid only for `VALIDATED_MEASUREMENTS`) | `PublicDownloadSummary` (`downloadId`: UUID, `datasetType`, `format`, `stationId` optional, `fromTimestamp`, `toTimestamp`, `recordCount`: Number, `status`: Enum `DownloadArtifactStatus`, `expiresAt`: DateTime, `createdAt`: DateTime) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `EXPORT_WINDOW_TOO_LARGE`, `RATE_LIMIT_EXCEEDED`, `STATION_NOT_FOUND`, `NO_DATA_FOR_EXPORT`, `TELEMETRY_SERVICE_UNAVAILABLE`, `PUBLIC_STATUS_SERVICE_UNAVAILABLE` |
| **getPublicDownloadArtifact** | `downloadId` (UUID) | `PublicDownloadArtifact` (`downloadId`, `datasetType`, `format`, `fileName`, `contentPayload`, `recordCount`, `provenanceSummary`, `expiresAt`) | `INVALID_INPUT`, `RATE_LIMIT_EXCEEDED`, `DOWNLOAD_NOT_FOUND`, `DOWNLOAD_EXPIRED` |

**Caller usage notes.**
- **Citizens and Parents** primarily use `searchPublicStations` and `getPublicStationOverview` (optionally supplying `preferredLanguage` in their regional language) to look up their local water source in under 30 seconds without creating an account, checking BIS IS 10500 compliance, forecast confidence, conditional time-to-breach warnings, and whether any advisory is *AI-Predicted* or *Lab-Confirmed* (HLD Usability NFR, PRD FR 14).
- **Researchers, NGOs, and Journalists** primarily use `getPublicStationTrends`, `listPublicResolvedAdvisories`, `requestPublicDatasetDownload`, and `getPublicDownloadArtifact` to inspect historical water quality trajectories and download open datasets of validated measurements and resolved advisories (PRD FR 15).
- No internal backend component depends on Public Water Safety Portal.

---

## 4. Data Model

Public Water Safety Portal does **not** own authoritative station profiles, telemetry readings, risk assessments, localized summary templates, or incident records; those remain strictly owned by their upstream components. It owns only its short-lived language-partitioned read cache snapshots, generated public download artifacts, and citizen-facing view structures. All types below are conceptual.

### 4.1 CachedStationSnapshot

Short-lived read-through cache entry persisted by `PublicReadCacheRepository` to serve high-concurrency public views across supported regional languages during local water advisories.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry (part 1 of composite cache key `(stationId, summaryLanguage)`) |
| `summaryLanguage` | Enum | `PublicLanguageCode` (`EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN`) for which this snapshot is cached (part 2 of composite cache key `(stationId, summaryLanguage)`) |
| `overviewPayload` | `PublicStationOverview` | Composed citizen-safe station overview snapshot produced by `PublicViewComposer` |
| `cachedAt` | DateTime | Timestamp when this snapshot was assembled from all three healthy upstream components |
| `expiresAt` | DateTime | Freshness expiration timestamp; after `expiresAt`, a live refresh is attempted before falling back to stale data |

### 4.2 PublicDownloadRecord

Generated open-data export package persisted by `PublicDownloadRepository` for login-free public download.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the download artifact (exposed as `downloadId`) |
| `queryFingerprint` | String | Deterministic key derived from `(datasetType, format, stationId, fromTimestamp, toTimestamp, sorted parameterCodes)` to deduplicate identical concurrent or repeated public export requests |
| `datasetType` | Enum | `PublicDatasetType`: `VALIDATED_MEASUREMENTS`, `RESOLVED_ADVISORIES` |
| `format` | Enum | `PublicExportFormat`: `CSV`, `JSON` |
| `stationId` | UUID | Optional opaque reference to `MonitoringStation.id` (always present for `VALIDATED_MEASUREMENTS`; optional filter for `RESOLVED_ADVISORIES`) |
| `stationCode` | String | Optional human-readable station code snapshot for filename and provenance header |
| `fromTimestamp` | DateTime | Start of the exported date range |
| `toTimestamp` | DateTime | End of the exported date range |
| `parameterCodes` | List\<Enum\> | Optional list of `WaterParameter` values included in a `VALIDATED_MEASUREMENTS` export |
| `recordCount` | Number | Number of validated measurement rows or resolved advisory entries packaged in the artifact |
| `fileName` | String | Citizen-friendly download filename (e.g., `aquasense-WQMS-KA-BLR-014-measurements.csv`) |
| `contentPayload` | String | Formatted `CSV` or `JSON` open-data content strictly containing validated public fields |
| `provenanceSummary` | String | Transparent metadata note stating the AquaSense data source, BIS IS 10500 reference standard, export date range, and *AI-Predicted* vs. *Lab-Confirmed* definitions |
| `status` | Enum | `DownloadArtifactStatus`: `READY`, `EXPIRED` |
| `createdAt` | DateTime | Timestamp when the export artifact was generated |
| `expiresAt` | DateTime | Timestamp after which the artifact transitions to `EXPIRED` and is no longer downloadable |

### 4.3 PublicStationOverview *(Projected View Model)*

Citizen-safe composite structure assembled by `PublicViewComposer` from `StationProfile`, `LatestValidatedTelemetry`, `RiskAssessmentDetail`, and `PublicStationSafetyStatus`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` |
| `stationCode` | String | Human-readable station code from `StationProfile` |
| `stationName` | String | Display name of the monitored water source from `StationProfile` |
| `district` | String | Administrative district from `StationProfile` |
| `blockOrUlb` | String | Block, taluk, or Urban Local Body from `StationProfile` |
| `villageOrWard` | String | Village, Gram Panchayat, or municipal ward from `StationProfile` |
| `latitude` | Number | Geographic latitude from `StationProfile` |
| `longitude` | Number | Geographic longitude from `StationProfile` |
| `sourceType` | Enum | `WaterSourceType` aligned with Station & Telemetry Registry |
| `isPrioritySite` | Boolean | Priority-site indicator from `StationProfile` |
| `prioritySiteType` | Enum | `PrioritySiteType` aligned with Station & Telemetry Registry |
| `operationalStatus` | Enum | `StationOperationalStatus` (`ACTIVE`, `MAINTENANCE`, `DECOMMISSIONED`) |
| `safetyBanner` | Enum | `PublicSafetyBanner` computed by `PublicViewComposer` |
| `verificationStatus` | Enum | `PublicVerificationStatus`: `NONE`, `AI_PREDICTED`, `LAB_CONFIRMED` |
| `verificationBadgeLabel` | String | Explicit human-readable label distinguishing *No Active Advisory*, *AI-Predicted Warning (Pending Lab Verification)*, and *Lab-Confirmed Contamination (BIS IS 10500)* |
| `publicGuidance` | String | Optional citizen-safe precaution guidance copied from `PublicStationSafetyStatus.publicGuidance` |
| `summaryLanguage` | Enum | `PublicLanguageCode` of the citizen-safe plain summary delivered in this overview (`preferredLanguage` when a pre-validated localized summary exists; otherwise `EN`) |
| `isFallbackLanguage` | Boolean | `true` if `preferredLanguage` was requested in a non-`EN` language but no pre-validated localized summary was available and the portal fell back deterministically to `EN`; `false` otherwise |
| `latestReadings` | List\<`PublicParameterReading`\> | Latest validated measurements paired with BIS IS 10500 limits and compliance status |
| `lastValidatedAt` | DateTime | Optional timestamp of the most recent validated reading from `LatestValidatedTelemetry` |
| `riskPrediction` | `PublicRiskSummary` | Optional sanitized contamination risk forecast derived from `RiskAssessmentDetail` |
| `degradedSources` | List\<Enum\> | List of `UpstreamSource` values that were unavailable during assembly (empty when all three upstream components responded normally) |
| `asOfTimestamp` | DateTime | Timestamp when this overview was assembled or cached |

### 4.4 PublicParameterReading *(Embedded Value Structure)*

| Field | Type | Notes |
| :--- | :--- | :--- |
| `parameterCode` | Enum | `WaterParameter` aligned with Station & Telemetry Registry |
| `value` | Number | Validated numeric measurement value |
| `unit` | String | Measurement unit (e.g., `pH`, `NTU`, `mg/L`, `°C`, `µS/cm`) |
| `recordedAt` | DateTime | Timestamp when the WQMS captured the validated reading |
| `bisAcceptableMin` | Number | Optional BIS IS 10500 acceptable lower limit |
| `bisAcceptableMax` | Number | Optional BIS IS 10500 acceptable upper limit |
| `bisPermissibleMax` | Number | Optional BIS IS 10500 permissible upper limit |
| `bisComplianceStatus` | Enum | `BisComplianceStatus` evaluated by `PublicViewComposer` |

### 4.5 PublicRiskSummary *(Embedded Value Structure)*

Sanitized citizen-safe projection of `RiskAssessmentDetail` produced by `PublicViewComposer`. Explicitly omits internal operator playbooks (`recommendedActions`, `recommendedLabTests`), internal model governance fields (`modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `deepAnalysisStatus`, `safetyFloorOverrideApplied`), and all System-2 deep analysis fields (`deepAnalysisEnrichment`, `rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedSopGuidance`, `analysisModelTag`).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `assessmentId` | UUID | Opaque reference to `RiskAssessment.id` in Contamination Risk Intelligence |
| `riskLevel` | Enum | `RiskLevel`: `LOW`, `MODERATE`, `HIGH`, `CRITICAL` |
| `riskScore` | Number | Calibrated contamination risk score (`0`–`100`) |
| `trendDirection` | Enum | `TrendDirection`: `IMPROVING`, `STABLE`, `WORSENING`, `RAPIDLY_WORSENING` |
| `baselineMaturity` | Enum | `BaselineMaturity`: `PROVISIONAL`, `ESTABLISHED` |
| `confidenceScore` | Number | Calibrated forecast confidence (`0.0`–`1.0`) copied from `RiskAssessmentDetail.confidenceScore` |
| `confidenceBand` | Enum | `PublicConfidenceBand` (`HIGH`, `MODERATE`, `LOW_PROVISIONAL`) deterministically derived from `confidenceScore` and `baselineMaturity` by `projectPublicForecastMetrics` |
| `predictedTimeToBreachMinutes` | Number | Optional projected minutes until a BIS IS 10500 limit breach (`0` if already breaching); **conditionally populated** only when `riskLevel` is `MODERATE` \| `HIGH` \| `CRITICAL`, `trendDirection` is `WORSENING` \| `RAPIDLY_WORSENING`, and `confidenceBand != LOW_PROVISIONAL`; otherwise strictly `null` |
| `projectedBreachParameter` | Enum | Optional `WaterParameter` projected to breach BIS IS 10500 limits earliest; populated **only** when `predictedTimeToBreachMinutes` is populated, otherwise strictly `null` |
| `detectedPatternType` | Enum | `ContaminationPatternType` aligned with Contamination Risk Intelligence |
| `plainLanguageExplanation` | String | Pre-validated citizen-safe plain-language summary selected for `summaryLanguage` by `selectValidatedLocalizedSummary` (from `localizedSummaries` where `templateValidated = true`, or deterministic `EN` fallback) |
| `summaryLanguage` | Enum | `PublicLanguageCode` of `plainLanguageExplanation` |
| `isFallbackLanguage` | Boolean | `true` when the requested non-`EN` `preferredLanguage` was unavailable and `plainLanguageExplanation` fell back deterministically to `EN` |
| `evaluatedAt` | DateTime | Timestamp when the risk assessment was computed |
| `telemetryTimestamp` | DateTime | Timestamp of the validated telemetry snapshot evaluated |

### 4.6 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **PublicSafetyBanner** | `SAFE`, `CAUTION_ELEVATED_RISK`, `ADVISORY_AI_PREDICTED`, `CONFIRMED_CONTAMINATION`, `DATA_UNAVAILABLE` | Top-level citizen-facing safety classification derived from verification status, risk level, BIS IS 10500 compliance, and upstream availability. |
| **BisComplianceStatus** | `WITHIN_ACCEPTABLE`, `WITHIN_PERMISSIBLE`, `EXCEEDS_PERMISSIBLE`, `NO_BIS_LIMIT` | Comparison of a validated parameter reading against BIS IS 10500 acceptable and permissible limits. |
| **PublicVerificationStatus** | `NONE`, `AI_PREDICTED`, `LAB_CONFIRMED` | Exact verification status enum aligned with **Incident & Alert Management** (`Public Status`). |
| **RiskLevel** | `LOW`, `MODERATE`, `HIGH`, `CRITICAL` | Exact contamination risk classification aligned with **Contamination Risk Intelligence** (`Risk Predictions`). |
| **TrendDirection** | `IMPROVING`, `STABLE`, `WORSENING`, `RAPIDLY_WORSENING` | Exact trajectory direction aligned with **Contamination Risk Intelligence** (`Risk Predictions`). |
| **BaselineMaturity** | `PROVISIONAL`, `ESTABLISHED` | Exact baseline maturity enum aligned with **Contamination Risk Intelligence** (`Risk Predictions`). |
| **PublicConfidenceBand** | `HIGH`, `MODERATE`, `LOW_PROVISIONAL` | Citizen-friendly confidence band deterministically mapped from `confidenceScore` and `baselineMaturity`; suppresses imprecise time-to-breach projections when `LOW_PROVISIONAL`. |
| **PublicLanguageCode** | `EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN` | Supported language codes for pre-validated citizen-safe localized summaries, aligned with **Contamination Risk Intelligence**. |
| **PublicDatasetType** | `VALIDATED_MEASUREMENTS`, `RESOLVED_ADVISORIES` | Supported login-free open-data download categories (PRD FR 15). |
| **PublicExportFormat** | `CSV`, `JSON` | Supported open-data file formats for public downloads. |
| **DownloadArtifactStatus** | `READY`, `EXPIRED` | Lifecycle state of a generated `PublicDownloadRecord`. |
| **UpstreamSource** | `STATION_TELEMETRY`, `RISK_INTELLIGENCE`, `PUBLIC_STATUS` | Identifies any upstream dependency that degraded during view assembly so the portal communicates partial availability transparently. |

---

## 5. Main Flow: View Public Station Water Safety Overview (`getPublicStationOverview`)

`getPublicStationOverview` is the primary citizen-facing operation of Public Water Safety Portal. It composes a login-free, zero-LLM, easy-to-understand safety overview for a single monitored station—complete with BIS IS 10500 compliance, confidence-gated forecast metrics, pre-validated regional-language summary, and *AI-Predicted* versus *Lab-Confirmed* status—across its three upstream neighbours.

1. **Validate input and enforce anonymous rate limit.** `PublicPortalController` verifies that `stationId` is a valid UUID and that optional `preferredLanguage` (defaulting to `EN` when omitted) is a valid `PublicLanguageCode` (`EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN`). If `stationId` is malformed or `preferredLanguage` is unrecognized, return `INVALID_INPUT`. Check anonymous request throttling; if the caller exceeds the public burst limit, return `RATE_LIMIT_EXCEEDED`. No authentication, session check, or LLM call is performed.
2. **Check language-partitioned short-lived read cache.** `PublicStationQueryService` calls `PublicReadCacheRepository.getSnapshot(stationId, preferredLanguage)`. If a `CachedStationSnapshot` exists and `currentTime < expiresAt`, return `snapshot.overviewPayload` immediately without calling upstream components.
3. **Fetch station metadata and latest validated readings from Station & Telemetry Registry.** `PublicStationQueryService` calls **`Station & Telemetry Registry.getStationMetadata(stationId)`** and **`Station & Telemetry Registry.getLatestValidatedReadings(stationId)`** over the `Validated Telemetry` interface.
   - If Station & Telemetry Registry returns `STATION_NOT_FOUND`, propagate `STATION_NOT_FOUND`.
   - If Station & Telemetry Registry is unreachable or times out, check whether an expired `CachedStationSnapshot` exists for `(stationId, preferredLanguage)` (or fallback `(stationId, EN)`) within the stale-fallback window; if so, return it with `STATION_TELEMETRY` appended to `degradedSources` (setting `isFallbackLanguage = true` if the `EN` snapshot was served for a non-`EN` request). Otherwise, return `TELEMETRY_SERVICE_UNAVAILABLE`.
4. **Fetch latest contamination risk prediction from Contamination Risk Intelligence.** `PublicStationQueryService` calls **`Contamination Risk Intelligence.getLatestRiskAssessment(stationId, includeDeepAnalysis = false)`** over the `Risk Predictions` interface so internal System-2 enrichments are never even fetched across the boundary.
   - If Contamination Risk Intelligence returns `RISK_ASSESSMENT_NOT_FOUND` (for example, a newly registered station), set `riskAssessment = null` without marking the source degraded.
   - If Contamination Risk Intelligence is unreachable or times out, degrade gracefully: set `riskAssessment = null` and append `RISK_INTELLIGENCE` to `degradedSources` so the viewer can still inspect validated readings and BIS IS 10500 limits.
5. **Fetch sanitized verification status from Incident & Alert Management.** `PublicStationQueryService` calls **`Incident & Alert Management.getPublicStationStatus(stationId)`** over the `Public Status` interface.
   - Receive `PublicStationSafetyStatus` (`hasActiveIncident`, `verificationStatus`: `NONE` | `AI_PREDICTED` | `LAB_CONFIRMED`, `riskLevel`, `publicGuidance`, `lastUpdatedAt`).
   - If Incident & Alert Management is unreachable or times out, degrade gracefully: set `publicStatus = null` and append `PUBLIC_STATUS` to `degradedSources`.
6. **Compose, localize, and sanitize the public view.** `PublicStationQueryService` passes `StationProfile`, `LatestValidatedTelemetry`, optional `RiskAssessmentDetail`, optional `PublicStationSafetyStatus`, `preferredLanguage`, and `degradedSources` to `PublicViewComposer.composeStationOverview`:
   - **Evaluate BIS IS 10500 compliance:** For each `ValidatedReadingItem`, `classifyBisCompliance` compares `value` against `bisAcceptableMin`, `bisAcceptableMax`, and `bisPermissibleMax`, producing `List<PublicParameterReading>`.
   - **Project forecast confidence and conditional time-to-breach:** If `RiskAssessmentDetail` is present, `projectPublicForecastMetrics` deterministically maps `confidenceScore` and `baselineMaturity` to `PublicConfidenceBand`:
     - `LOW_PROVISIONAL` if `baselineMaturity = PROVISIONAL` or `confidenceScore` is below the moderate-confidence threshold.
     - `HIGH` if `baselineMaturity = ESTABLISHED` and `confidenceScore` meets or exceeds the high-confidence threshold.
     - `MODERATE` otherwise.
     - `predictedTimeToBreachMinutes` and `projectedBreachParameter` are projected **only** when `riskLevel` is `MODERATE`, `HIGH`, or `CRITICAL`, **and** `trendDirection` is `WORSENING` or `RAPIDLY_WORSENING`, **and** `confidenceBand != LOW_PROVISIONAL`; in all other cases, both fields are suppressed to `null`.
   - **Select pre-validated regional-language summary:** `selectValidatedLocalizedSummary` searches `RiskAssessmentDetail.localizedSummaries` for an entry matching `preferredLanguage` with `templateValidated = true`. If found, it uses that `summaryText` with `summaryLanguage = preferredLanguage` and `isFallbackLanguage = false`. If missing or unvalidated, it deterministically selects the validated `EN` entry (or `RiskAssessmentDetail.plainLanguageExplanation`) with `summaryLanguage = EN` and `isFallbackLanguage = (preferredLanguage != EN)`. No live LLM or machine translation is ever invoked.
   - **Strip internal diagnostics and playbooks:** Build `PublicRiskSummary` containing only citizen-safe fields, explicitly stripping `recommendedActions`, `recommendedLabTests`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `deepAnalysisStatus`, `safetyFloorOverrideApplied`, and any `deepAnalysisEnrichment` (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedSopGuidance`, `analysisModelTag`).
   - **Assign verification badge and safety banner:** Map `verificationStatus` into a clear `verificationBadgeLabel` distinguishing *AI-Predicted* from *Lab-Confirmed*, and compute `PublicSafetyBanner`:
     - `CONFIRMED_CONTAMINATION` if `verificationStatus` is `LAB_CONFIRMED`.
     - `ADVISORY_AI_PREDICTED` if `verificationStatus` is `AI_PREDICTED`.
     - `DATA_UNAVAILABLE` if `PUBLIC_STATUS` is in `degradedSources` or `latestReadings` is empty (preventing a false `SAFE` banner when active advisory status or validated readings cannot be verified).
     - `CAUTION_ELEVATED_RISK` if `verificationStatus` is `NONE` but `riskLevel` is `MODERATE`, `HIGH`, or `CRITICAL`, or any validated reading has `EXCEEDS_PERMISSIBLE`.
     - `SAFE` otherwise.
7. **Populate language-partitioned read cache on healthy assembly.** If `degradedSources` is empty, `PublicStationQueryService` stores a fresh `CachedStationSnapshot` keyed by `(stationId, preferredLanguage)` (carrying the resolved `summaryLanguage` and `isFallbackLanguage` inside `overviewPayload`) via `PublicReadCacheRepository.putSnapshot`. Degraded views are never cached as fresh snapshots.
8. **Return citizen-safe overview.** `PublicPortalController` returns `PublicStationOverview` to the Public Viewer.

**Sibling flows on the same boundary.**
- **Station search (`searchPublicStations`):** Validates optional filters and `preferredLanguage` (default `EN`). Calls **`Station & Telemetry Registry.listStations`** with location, source type, priority, and text filters. For the returned `stationIds`, calls **`Contamination Risk Intelligence.getMultiStationRiskSummary(stationIds)`** and **`Incident & Alert Management.getMultiStationPublicStatus(stationIds)`** in parallel. `PublicViewComposer.composeStationCard` applies `projectPublicForecastMetrics` and `selectValidatedLocalizedSummary` to each station summary, applies optional `riskLevelFilter` and `verificationStatusFilter`, and degrades gracefully if either risk or status is temporarily unavailable.
- **Historical trend exploration (`getPublicStationTrends`):** Validates `fromTimestamp <= toTimestamp`, calls **`Station & Telemetry Registry.getStationMetadata(stationId)`** and **`Station & Telemetry Registry.getValidatedTelemetryHistory(stationId, fromTimestamp, toTimestamp, parameterCodes)`**, and calls **`Contamination Risk Intelligence.getStationRiskHistory(stationId, fromTimestamp, toTimestamp)`**. `PublicViewComposer.composeTrendSeries` groups validated points by `WaterParameter`, attaches BIS IS 10500 limits and `BisComplianceStatus` to every point, and aligns the historical risk timeline while stripping internal model tags and evaluation modes.
- **Resolved public advisories (`listPublicResolvedAdvisories`):** Validates optional `preferredLanguage` (default `EN`) and time bounds, calls **`Incident & Alert Management.listResolvedPublicAdvisories(stationId, fromTimestamp, toTimestamp)`**, attaches clear *AI-Predicted* versus *Lab-Confirmed* verification labels via `PublicViewComposer`, and sets `summaryLanguage` and `isFallbackLanguage` deterministically (falling back to `EN` with `isFallbackLanguage = true` when a non-`EN` `preferredLanguage` is requested and no pre-validated localized advisory text exists—never calling a live LLM). Results are ordered by `resolvedAt` descending.
- **Open-data dataset export (`requestPublicDatasetDownload` and `getPublicDownloadArtifact`):** Validates `datasetType`, `format`, and maximum public export window (`EXPORT_WINDOW_TOO_LARGE` if exceeded). Computes deterministic `queryFingerprint` and checks `PublicDownloadRepository.findActiveByFingerprint`. On cache miss:
  - For `VALIDATED_MEASUREMENTS`: calls **`Station & Telemetry Registry.getStationMetadata(stationId)`** and **`Station & Telemetry Registry.getValidatedTelemetryHistory(stationId, fromTimestamp, toTimestamp, parameterCodes)`**, rejects empty results with `NO_DATA_FOR_EXPORT`, and serializes via `PublicDatasetFormatter.formatValidatedMeasurements`.
  - For `RESOLVED_ADVISORIES`: calls **`Incident & Alert Management.listResolvedPublicAdvisories(stationId, fromTimestamp, toTimestamp)`**, rejects empty results with `NO_DATA_FOR_EXPORT`, and serializes via `PublicDatasetFormatter.formatResolvedAdvisories`.
  - Persists `PublicDownloadRecord` via `PublicDownloadRepository.saveDownloadRecord` and returns `PublicDownloadSummary`; subsequent `getPublicDownloadArtifact(downloadId)` serves the stored `PublicDownloadArtifact` until `expiresAt`.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (invalid UUID, unknown `WaterParameter` / `WaterSourceType` / `RiskLevel` / `PublicVerificationStatus` / `PublicDatasetType` / `PublicExportFormat`, unrecognized `preferredLanguage` outside `PublicLanguageCode`, `VALIDATED_MEASUREMENTS` export requested without `stationId`, or `parameterCodes` supplied for `RESOLVED_ADVISORIES`) | Rejected immediately at `PublicPortalController` with `INVALID_INPUT` before calling upstream components or touching storage. |
| **Invalid date range** (`fromTimestamp > toTimestamp` or future-only invalid bounds on trend, advisory, or export queries) | Rejected at `PublicPortalController` with `INVALID_TIME_RANGE` (or propagated if returned by an upstream component). |
| **Public export date range exceeds maximum allowed window** (e.g., an anonymous caller requests 10 years of high-frequency readings in a single synchronous download) | Rejected in `PublicDownloadService` with `EXPORT_WINDOW_TOO_LARGE` so heavy anonymous exports cannot exhaust backend memory or starve live monitoring queries. |
| **Anonymous traffic spike or automated scraping burst** | `PublicPortalController` enforces anonymous rate limits and returns `RATE_LIMIT_EXCEEDED` while serving language-partitioned `CachedStationSnapshot` and deduplicated `PublicDownloadRecord` entries to legitimate viewers. Because no LLM is ever called on the public path, bursts cannot trigger runaway inference latency or token cost. |
| **Low-confidence or `PROVISIONAL` baseline risk assessment** (e.g., newly registered station or sparse seasonal bucket where `baselineMaturity = PROVISIONAL` or `confidenceScore` is low) | `PublicViewComposer.projectPublicForecastMetrics` assigns `confidenceBand = LOW_PROVISIONAL` and strictly suppresses `predictedTimeToBreachMinutes` and `projectedBreachParameter` to `null` so citizens are never misled or alarmed by imprecise countdowns. |
| **Stable, improving, or `LOW`-risk station with a residual upstream breach estimate** | `PublicViewComposer.projectPublicForecastMetrics` suppresses `predictedTimeToBreachMinutes` and `projectedBreachParameter` to `null` whenever `riskLevel = LOW` or `trendDirection` is `STABLE` or `IMPROVING`, ensuring countdown indicators appear only during active worsening risk. |
| **Requested `preferredLanguage` translation is missing or marked `templateValidated = false`** | `PublicViewComposer.selectValidatedLocalizedSummary` deterministically falls back to the pre-validated `EN` summary (`summaryLanguage = EN`, `isFallbackLanguage = true`) without failing the request and without invoking any live LLM translation. |
| **Upstream payload contains System-2 diagnostics or internal operator playbooks** (e.g., `deepAnalysisEnrichment` with `rootCauseHypotheses` and `correlatedStationIds`, `modelVersionId`, `modelVersionTag`, `recommendedActions`, or `recommendedLabTests`) | `PublicStationQueryService` requests `includeDeepAnalysis = false` on `getLatestRiskAssessment`, and `PublicViewComposer` enforces a strict allow-list projection that strips all System-2 diagnostics, model governance metadata, and operator playbooks before caching or returning any response. |
| **Queried station does not exist** | `Station & Telemetry Registry.getStationMetadata` returns `STATION_NOT_FOUND`, which `PublicStationQueryService` or `PublicDownloadService` propagates directly to the caller. |
| **Newly registered station with no validated readings or no risk assessment yet** | `getPublicStationOverview` succeeds with `latestReadings = []`, `riskPrediction = null`, `verificationStatus = NONE`, `summaryLanguage = EN`, `isFallbackLanguage = (preferredLanguage != EN)`, and `safetyBanner = DATA_UNAVAILABLE`—clearly informing citizens that monitoring data is not yet available rather than displaying a misleading `SAFE` banner or an error. |
| **Station is in `MAINTENANCE` or `DECOMMISSIONED` operational status** | Remains searchable and viewable with its `operationalStatus` clearly indicated, and historical validated readings and resolved advisories remain downloadable. Underlying hardware probe faults are never fetched or exposed. |
| **Contamination Risk Intelligence is temporarily unavailable** | `searchPublicStations`, `getPublicStationOverview`, and `getPublicStationTrends` degrade gracefully: `riskPrediction` or `riskTimeline` is omitted, `RISK_INTELLIGENCE` is added to `degradedSources`, and validated readings with BIS IS 10500 limits continue serving uninterrupted. |
| **Incident & Alert Management (`Public Status`) is temporarily unavailable** | `getPublicStationOverview` and `searchPublicStations` degrade gracefully by adding `PUBLIC_STATUS` to `degradedSources` and setting `safetyBanner = DATA_UNAVAILABLE` (never `SAFE` when active advisory status cannot be confirmed). `listPublicResolvedAdvisories` and `RESOLVED_ADVISORIES` exports return `PUBLIC_STATUS_SERVICE_UNAVAILABLE`. |
| **Station & Telemetry Registry is temporarily unavailable** | `getPublicStationOverview` serves a recently expired `CachedStationSnapshot` for `(stationId, preferredLanguage)` (or falls back to `(stationId, EN)` with `isFallbackLanguage = true`) flagged with `STATION_TELEMETRY` in `degradedSources` if within the stale-fallback window; otherwise `searchPublicStations`, `getPublicStationOverview`, `getPublicStationTrends`, and `VALIDATED_MEASUREMENTS` exports return `TELEMETRY_SERVICE_UNAVAILABLE`. |
| **Export query matches zero validated readings or zero resolved advisories** | `PublicDownloadService` returns `NO_DATA_FOR_EXPORT` instead of persisting and serving an empty download artifact. |
| **Concurrent identical public download requests** (e.g., dozens of journalists or citizens downloading the same station's recent dataset during a local advisory) | `PublicDownloadRepository.findActiveByFingerprint` matches the deterministic `queryFingerprint` and returns the existing `READY` `PublicDownloadSummary` without re-querying upstream services or regenerating the file. |
| **Caller requests a non-existent or expired `downloadId`** | `PublicDownloadService` returns `DOWNLOAD_NOT_FOUND` (if no record matches) or `DOWNLOAD_EXPIRED` (if `currentTime >= expiresAt` or `status = EXPIRED`). |
| **Caller supplies an internal session header or attempts to inspect internal logs, false alarms, or hardware faults** | Public Water Safety Portal ignores all user session credentials and has no dependency on **Identity & Access Control**, no access to `listIncidents` / `getIncidentDetail`, and no access to `getHardwareFaults`. `TreatmentActionLog`, `EscalationRecord`, `CLOSED_FALSE_ALARM` records, user IDs, escalation contacts, and quarantined probe readings are structurally unreachable. |

---

## 7. Design Decisions

### Strict login-free trust boundary with zero Identity & Access Control coupling
Matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md) and [HLD.md](../HLD.md), Public Water Safety Portal has zero dependency on **Identity & Access Control** and zero authenticated endpoints. Enforcing public access at the component boundary guarantees that citizens can check local water safety in under 30 seconds without creating an account (PRD FR 14, HLD Usability NFR) and ensures that an internal authentication outage can never take down public water safety transparency.

### Strict prohibition of live LLM inference on the unauthenticated public path
Unlike **Analytics & Reporting** (which provides authenticated, RBAC-scoped grounded LLM narrative briefs and Q&A for Water Managers), Public Water Safety Portal executes **zero live LLM inference** on any endpoint. Keeping live LLMs completely off the unauthenticated public boundary eliminates public prompt-injection and jailbreak surfaces, prevents attackers or viral local water advisories from triggering latency spikes or unbounded token-cost denial-of-service, guarantees zero risk of hallucinated drinking-water health advice, and preserves the `< 2s` load and `< 30s` lookup NFRs. Regional-language accessibility is instead delivered deterministically by selecting pre-validated, template-checked `localizedSummaries` authored upstream by **Contamination Risk Intelligence** (`RecommendationEngine`), with a deterministic `EN` fallback (`isFallbackLanguage = true`) whenever a requested language is unavailable.

### Confidence-gated conditional projection of `predictedTimeToBreachMinutes`
Surfacing raw time-to-breach estimates unconditionally on a citizen portal would cause unnecessary alarm during stable conditions or mislead residents when a newly registered station still has a `PROVISIONAL` baseline. `PublicViewComposer.projectPublicForecastMetrics` therefore maps `confidenceScore` and `baselineMaturity` into a clear `PublicConfidenceBand` (`HIGH`, `MODERATE`, `LOW_PROVISIONAL`) and exposes `predictedTimeToBreachMinutes` and `projectedBreachParameter` **only** when `riskLevel` is `MODERATE` | `HIGH` | `CRITICAL`, `trendDirection` is `WORSENING` | `RAPIDLY_WORSENING`, and `confidenceBand != LOW_PROVISIONAL`. Citizens receive actionable advance warning during genuine worsening events while noisy or low-confidence estimates remain suppressed.

### Defense-in-depth sanitization against System-2 diagnostics and internal operational data
Even though **Station & Telemetry Registry** (`Validated Telemetry`) already quarantines invalid/flatlined readings and **Incident & Alert Management** (`Public Status`) already strips `TreatmentActionLog`, `EscalationRecord`, and `CLOSED_FALSE_ALARM` records via `PublicStatusSanitizer`, `PublicViewComposer` applies a strict allow-list projection layer. In addition to requesting `includeDeepAnalysis = false` from **Contamination Risk Intelligence**, it explicitly strips internal System-2 diagnostics (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedSopGuidance`, `analysisModelTag`), internal model governance metadata (`modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `deepAnalysisStatus`, `safetyFloorOverrideApplied`), and operator playbooks (`recommendedActions`, `recommendedLabTests`). Citizens see clear plain-language risk explanations and sanitized `publicGuidance` rather than speculative root-cause hypotheses or water treatment plant dosing instructions (HLD Security NFR).

### Architectural separation from Analytics & Reporting
Although both **Analytics & Reporting** and **Public Water Safety Portal** aggregate telemetry, risk predictions, and incident outcomes into read-only views and downloadable datasets, keeping them as separate leaf components enforces fundamentally different trust boundaries, AI policies, and scaling profiles. **Analytics & Reporting** serves authenticated Water Managers with internal incident logs, System-2 diagnostics, regulatory resolution reports, and grounded LLM briefs; **Public Water Safety Portal** serves unauthenticated public traffic spikes with zero-LLM deterministic projections, language-partitioned read caching, and anonymous rate limits.

### Graceful partial degradation without false-safety assurances
Because Public Water Safety Portal aggregates three upstream components, a transient outage in one neighbour should not blank out the entire portal. If **Contamination Risk Intelligence** is degraded, citizens still see validated sensor readings against BIS IS 10500 limits and verified advisory status. However, if **Incident & Alert Management** (`Public Status`) is unreachable, `PublicViewComposer` explicitly sets `safetyBanner = DATA_UNAVAILABLE` rather than `SAFE`, ensuring AquaSense never reassures citizens that water is safe when active advisory status cannot be confirmed.

### Language-partitioned read caching and fingerprint-deduplicated public exports
During a local contamination advisory, thousands of residents, parents, and journalists—often viewing in regional languages such as Hindi, Kannada, Tamil, Telugu, Marathi, or Bengali—may inspect the same station or download the same historical dataset simultaneously (HLD Scalability NFR). Partitioning `CachedStationSnapshot` by `(stationId, summaryLanguage)` in `PublicReadCacheRepository` and deduplicating identical export requests by `queryFingerprint` in `PublicDownloadRepository` absorbs multi-language burst traffic inside Public Water Safety Portal without degrading live ingestion or operator alerting in core components.

### Explicit *AI-Predicted* versus *Lab-Confirmed* transparency across views and downloads
Every station card, station overview, resolved advisory list entry, and exported dataset provenance header explicitly distinguishes `AI_PREDICTED` warnings from `LAB_CONFIRMED` BIS IS 10500 verdicts (and includes `labReferenceNumber` where available). Making verification provenance first-class prevents citizens from confusing early predictive warnings with formal laboratory confirmation while preserving full public trust in AquaSense's early-warning mission (PRD FR 14, FR 15).
