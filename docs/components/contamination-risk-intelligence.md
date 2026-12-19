# Low-Level Design: Contamination Risk Intelligence

**System:** AquaSense  
**Component:** Contamination Risk Intelligence  
**Version:** 2.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [station-telemetry-registry.md](station-telemetry-registry.md) | [lab-verification.md](lab-verification.md)

---

## 1. Overview and Scope

**Responsibility.** Contamination Risk Intelligence analyzes validated station readings against seasonal and diurnal baselines using a dual-process (**System-1** fast decision + **System-2** asynchronous deep analysis) machine-learning and deterministic **BIS IS 10500:2012** safety-floor engine. It detects abnormal multi-parameter contamination patterns, forecasts risk levels, trend directions, prediction confidence, and projected time-to-breach, correlates regional anomalies, calibrates models in a closed loop from finalized laboratory outcomes, summarizes recurring contamination patterns, and generates SOP-grounded plain-language shift explanations, localized citizen-safe summaries, recommended confirmatory lab tests, and immediate treatment or containment measures.

**In scope.**
- Computing and maintaining per-station normal parameter baselines partitioned by seasonal and diurnal context buckets (`SeasonalBaselineBucket`) alongside station-wide fallback baselines (`StationBaseline`), progressing from `PROVISIONAL` cold-start to `ESTABLISHED` maturity using validated historical telemetry (PRD FR 1, HLD 3.3).
- Executing a synchronous **System-1 fast decision path** (`<250 ms` latency target) on validated telemetry: multi-horizon feature windows, multivariate residual scoring and persistence filtering (analogous to EPA CANARY Bayesian Event Detection), active `ModelVersion` scoring with optional non-blocking shadow evaluation, calibrated risk scoring (`0`–`100`), `RiskLevel` (`LOW`, `MODERATE`, `HIGH`, `CRITICAL`), `TrendDirection`, `confidenceScore`, `predictedTimeToBreachMinutes`, and `projectedBreachParameter` (PRD FR 2, FR 7).
- Enforcing an unbypassable **Deterministic Safety Floor** grounded in BIS IS 10500:2012 statutory drinking-water limits so ML models can warn earlier than statutory failure but can never suppress or downgrade a hard BIS IS 10500 breach, while providing automatic `FALLBACK_DETERMINISTIC` rule evaluation if ML inference fails or exceeds its latency budget.
- Executing an asynchronous, non-blocking **System-2 deep analysis path** (triggered automatically when `warningCriteriaMet = true` or `riskLevel >= MODERATE`, or invoked on demand) to perform multi-window root-cause attribution, cross-station regional correlation, and enriched explanation and SOP guidance, persisted as an additive `DeepAnalysisEnrichment` without mutating the immutable System-1 `RiskAssessment`.
- Running a **closed-loop calibration, drift-monitoring, and model-governance lifecycle**: pulling finalized `LAB_CONFIRMED` and `FALSE_ALARM` verdicts from **Lab Verification**, matching outcomes to triggering `RiskAssessment` snapshots within a sampling-lag window, screening delayed or suspect labels, distinguishing seasonal data drift from performance drift, and governing cold-start graduation (`RULE_ONLY` → `UNSUPERVISED_MATURING` → `SUPERVISED_CALIBRATED`), `SHADOW` → `ACTIVE` promotion, and automatic or governed `ROLLED_BACK` recovery.
- Generating SOP-grounded plain-language explanations of abnormal parameter shifts, optional pre-validated citizen-safe localized summaries, prioritized BIS IS 10500 confirmatory lab test recommendations, and immediate operator treatment or containment measures (PRD FR 3).
- Recording immutable risk assessment snapshots and aggregating recurring contamination patterns per station across selectable date ranges, and serving the `Risk Predictions` interface to **Incident & Alert Management**, **Analytics & Reporting**, and **Public Water Safety Portal** (PRD FR 1, FR 2, FR 3, FR 7, FR 9, FR 14, FR 15).

**Out of scope.**
- Station registration, BIS IS 10500 limit configuration, raw sensor ingestion, probe health validation, or hardware fault detection (owned by **Station & Telemetry Registry**).
- Creating, acknowledging, escalating, or resolving contamination alerts, or tracking *AI-Predicted* versus *Lab-Confirmed* verification status (owned by **Incident & Alert Management**).
- Managing confirmatory laboratory sampling queues or recording formal BIS IS 10500 lab outcomes (owned by **Lab Verification**).
- Storing alert routing rules or delivering operator alerts, manager escalations, or maintenance notices (owned by **Notification & Escalation Service**).
- User authentication, session management, or role-based access enforcement (owned by **Identity & Access Control**; calling components or gateways enforce user authorization where required).
- Multi-station regulatory report export formatting, grounded LLM narrative briefs/Q&A, or citizen-facing portal presentation (owned by **Analytics & Reporting** and **Public Water Safety Portal**).
- Choice of machine learning framework, statistical library, model training pipeline, model serialization format, message broker, database engine, or scheduling runtime.

**Depends on.** Strictly two components, matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md):
- **Station & Telemetry Registry** via its `Validated Telemetry` and `Station Metadata` interfaces (`getStationMetadata`, `listStations`, `getLatestValidatedReadings`, and `getValidatedTelemetryHistory`, consuming `WaterParameter` values, station profiles/regional directory metadata, and BIS IS 10500 limits).
- **Lab Verification** via its `Lab Outcomes` (`Confirmatory Testing`) interface (`listCompletedOutcomes`, consuming finalized `LabOutcomeRecord` entries carrying `LabVerdict` values `LAB_CONFIRMED` and `FALSE_ALARM` and `BisParameterResult` measurements).

Contamination Risk Intelligence has **no other outbound dependencies**. It does not call **Identity & Access Control**, **Notification & Escalation Service**, or **Incident & Alert Management**. Downstream components (**Incident & Alert Management**, **Analytics & Reporting**, and **Public Water Safety Portal**) consume its `Risk Predictions` interface.

---

## 2. Internal Structure

Inside Contamination Risk Intelligence, work is divided into eleven focused parts so fast synchronous risk scoring, unbypassable BIS IS 10500 safety enforcement, asynchronous deep root-cause analysis, seasonal/diurnal baseline management, closed-loop lab calibration, SOP-grounded guidance, and persistence remain cleanly separated.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **RiskIntelligenceController** | Front desk for the `Risk Predictions` interface. Validates input presence, UUIDs, enum values, date ranges, and governance parameters; delegates to `RiskAssessmentService`, `BaselineService`, or `CalibrationService`; and returns structured outputs or named error codes. | `evaluateStationRisk`, `getLatestRiskAssessment`, `getRiskAssessmentById`, `getMultiStationRiskSummary`, `getStationRiskHistory`, `getStationBaselines`, `recomputeStationBaseline`, `getRecurringPatterns`, `requestDeepAnalysis`, `getDeepAnalysisResult`, `syncCalibrationFeedback`, `getModelRegistryStatus`, `promoteModelVersion`, `rollbackModelVersion` |
| **RiskAssessmentService** | Core runtime orchestrator for risk forecasting, prediction queries, and System-2 scheduling. Fetches station metadata and validated telemetry from **Station & Telemetry Registry**, enforces `(stationId, telemetryTimestamp)` idempotency, coordinates `System1FastEvaluator`, `DeterministicSafetyFloor`, and `RecommendationEngine`, persists immutable `RiskAssessment` snapshots, updates `RecurringPattern` summaries, and triggers non-blocking `System2DeepAnalyzer` jobs when escalation criteria are met. | `runRiskEvaluation`, `fetchLatestAssessment`, `fetchAssessmentById`, `fetchMultiStationSummary`, `fetchRiskHistory`, `fetchRecurringPatterns`, `triggerDeepAnalysis`, `fetchDeepAnalysis` |
| **System1FastEvaluator** | Synchronous fast decision engine (`<250 ms` target). Computes multi-horizon feature windows (short-term delta, rolling slope, diurnal deviation), compares readings against the matching `SeasonalBaselineBucket` (with station-wide `StationBaseline` fallback), runs multivariate residual scoring and persistence filtering (analogous to EPA CANARY Bayesian Event Detection), scores using the active `ModelVersion` (plus optional non-blocking shadow logging for `SHADOW` candidates), and forecasts `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `RiskLevel`, `TrendDirection`, and `ContaminationPatternType`. | `computeMultiHorizonFeatures`, `evaluateMultivariateResiduals`, `applyPersistenceFilter`, `scoreWithActiveAndShadowModels`, `forecastTimeToBreach` |
| **DeterministicSafetyFloor** | Non-negotiable BIS IS 10500:2012 statutory guard and fallback engine. Executes as an unbypassable post-check after `System1FastEvaluator`: verifies every validated reading against `bisAcceptableMin`, `bisAcceptableMax`, and `bisPermissibleMax`, elevating `riskLevel`, `riskScore`, and `warningCriteriaMet` whenever a hard BIS IS 10500 limit is breached (`safetyFloorOverrideApplied = true`). Also provides pure `FALLBACK_DETERMINISTIC` rule evaluation whenever ML inference fails, times out, or the scope is in `RULE_ONLY` cold-start mode. | `enforceBisSafetyFloor`, `evaluateDeterministicFallback` |
| **System2DeepAnalyzer** | Asynchronous, non-blocking deep deliberation engine triggered automatically when `warningCriteriaMet = true` or `riskLevel >= MODERATE`, or invoked on demand via `requestDeepAnalysis`. Queries extended historical telemetry and neighboring stations (`Station & Telemetry Registry.listStations`, `getLatestValidatedReadings`, `getValidatedTelemetryHistory`) to perform multi-window root-cause attribution, cross-station regional correlation, and grounded generative explanation and non-dosage SOP guidance refinement (with strict non-override guardrails and automatic deterministic attribution fallback). Persists an additive `DeepAnalysisEnrichment` without mutating the immutable System-1 `RiskAssessment`. | `enqueueDeepAnalysis`, `executeDeepAnalysis`, `correlateRegionalStations`, `attributeRootCauses` |
| **BaselineService** | Manages per-station normal parameter envelopes partitioned by `(SeasonBucket, DiurnalBucket)` alongside station-wide fallback baselines. Fetches validated historical telemetry from **Station & Telemetry Registry**, excludes outlier spikes and `HIGH`/`CRITICAL` contamination intervals, computes statistical envelopes and `BaselineMaturity` (`PROVISIONAL` vs `ESTABLISHED`), and versions active baselines non-destructively. | `computeBaselinesForStation`, `resolveMatchingBaselineBucket`, `fetchActiveBaselines` |
| **CalibrationService** | Closed-loop learning, drift monitoring, and model-governance engine. Pulls finalized outcomes from **Lab Verification** (`listCompletedOutcomes`), matches each `LabOutcomeRecord` to its triggering `RiskAssessment` within a sampling-lag window, screens delayed, contradictory, or suspect labels (`FeedbackQualityStatus`), computes calibrated performance metrics, distinguishes seasonal data drift from performance drift (`DriftStatus`), and governs cold-start graduation, `SHADOW` → `ACTIVE` promotion, and automatic or governed `ROLLED_BACK` recovery. | `syncLabOutcomes`, `screenAndMatchFeedback`, `evaluateDriftAndPerformance`, `fetchModelRegistryStatus`, `promoteCandidateModel`, `rollbackActiveModel` |
| **RecommendationEngine** | SOP-grounded domain guidance generator. Translates detected parameter deviations, `ContaminationPatternType`, `WaterSourceType`, `RiskLevel`, and BIS IS 10500 Standard Operating Procedures into plain-language shift explanations, optional pre-validated citizen-safe localized summaries (`PublicLanguageCode`), prioritized BIS IS 10500 confirmatory lab test recommendations, and immediate operator treatment or containment measures. | `buildPlainLanguageExplanation`, `buildLocalizedSummaries`, `suggestConfirmatoryLabTests`, `suggestImmediateActions` |
| **BaselineRepository** | Filing clerk for `StationBaseline` and `SeasonalBaselineBucket` records. Persists versioned station-wide and seasonal/diurnal baselines, marks prior versions inactive without deleting them, and retrieves active baseline sets. | `saveBaselines`, `saveSeasonalBuckets`, `deactivatePreviousBaselines`, `findActiveByStation`, `findActiveBucket` |
| **RiskAssessmentRepository** | Filing clerk for `RiskAssessment`, `DeepAnalysisEnrichment`, and `RecurringPattern` records. Enforces `(stationId, telemetryTimestamp)` idempotency on `RiskAssessment`, persists immutable assessments and additive System-2 enrichments, serves latest/historical/multi-station risk queries, and updates recurring pattern episode counts. | `saveAssessment`, `findById`, `findByStationAndTelemetryTimestamp`, `findLatestByStation`, `findLatestByStations`, `findHistoryByStation`, `saveDeepAnalysisEnrichment`, `findDeepAnalysisByAssessmentId`, `upsertRecurringPattern`, `findRecurringPatterns` |
| **ModelRegistryStore** | Filing clerk for `ModelVersion` and `CalibrationFeedbackRecord` records, plus calibration sync watermarks and shadow-evaluation summaries. Enforces `labOutcomeId` deduplication, tracks `ModelLifecycleStatus` transitions with optimistic concurrency, and maintains full promotion and rollback audit history. | `saveModelVersion`, `findActiveModel`, `findShadowModels`, `findModelById`, `updateModelLifecycleStatus`, `saveCalibrationFeedback`, `findFeedbackByLabOutcomeId`, `findCalibrationSyncWatermark`, `updateCalibrationSyncWatermark` |

**Request flow.** Every call enters through `RiskIntelligenceController`, which validates input structure before routing to `RiskAssessmentService`, `BaselineService`, or `CalibrationService`. On the hot runtime path (`evaluateStationRisk`), `RiskAssessmentService` pulls validated telemetry from **Station & Telemetry Registry**, loads the matching seasonal/diurnal baseline via `BaselineService`, runs `System1FastEvaluator` within the `<250 ms` budget, enforces `DeterministicSafetyFloor`, generates SOP-grounded explanations and localized summaries via `RecommendationEngine`, persists the immutable `RiskAssessment` via `RiskAssessmentRepository`, and—if elevated—enqueues `System2DeepAnalyzer` asynchronously before returning immediately. In the background, `System2DeepAnalyzer` enriches flagged assessments with regional correlation and root-cause attribution (`DeepAnalysisEnrichment`). Periodically, `CalibrationService` pulls completed verdicts from **Lab Verification** (`listCompletedOutcomes`), screens and matches them to past assessments, updates drift/performance indicators in `ModelRegistryStore`, and gates model promotions or rollbacks. Read-only prediction, baseline, and model-registry queries serve directly from repositories without calling upstream services.

---

## 3. Operation Contracts

All operations below are exposed under the `Risk Predictions` interface of Contamination Risk Intelligence. Every error is a named, expected outcome.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **evaluateStationRisk** | `stationId` (UUID), `evaluatedAt` (DateTime, optional; defaults to current time) | `RiskAssessmentDetail` (`assessmentId`, `stationId`, `stationCode`, `evaluatedAt`, `telemetryTimestamp`, `riskLevel`, `riskScore`, `trendDirection`, `baselineMaturity`, `warningCriteriaMet`, `detectedPatternType`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, `deepAnalysisStatus`, `plainLanguageExplanation`, `localizedSummaries`: List\<`LocalizedSummary`\> optional, `parameterDeviations`: List\<`ParameterDeviation`\>, `recommendedLabTests`: List\<`RecommendedLabTest`\>, `recommendedActions`: List\<`RecommendedAction`\>, `deepAnalysisEnrichment`: optional `DeepAnalysisEnrichmentDetail` if already completed) | `INVALID_INPUT`, `STATION_NOT_FOUND`, `STATION_NOT_ACTIVE`, `NO_VALIDATED_TELEMETRY`, `STALE_TELEMETRY`, `TELEMETRY_SERVICE_UNAVAILABLE` |
| **getLatestRiskAssessment** | `stationId` (UUID), `includeDeepAnalysis` (Boolean, optional; defaults to `true`) | `RiskAssessmentDetail` (most recent persisted assessment for the station, including `deepAnalysisEnrichment` when completed and requested) | `INVALID_INPUT`, `RISK_ASSESSMENT_NOT_FOUND` |
| **getRiskAssessmentById** | `assessmentId` (UUID), `includeDeepAnalysis` (Boolean, optional; defaults to `true`) | `RiskAssessmentDetail` (exact historical assessment snapshot, paired with additive `deepAnalysisEnrichment` if present and requested) | `INVALID_INPUT`, `RISK_ASSESSMENT_NOT_FOUND` |
| **getMultiStationRiskSummary** | `stationIds` (List\<UUID\>), `minRiskLevel` (Enum: `RiskLevel`, optional) | `List<StationRiskSummary>` (`stationId`, `hasAssessment`, `latestAssessmentId`, `riskLevel`, `riskScore`, `trendDirection`, `warningCriteriaMet`, `detectedPatternType`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `evaluationMode`, `safetyFloorOverrideApplied`, `deepAnalysisStatus`, `plainLanguageExplanation`, `localizedSummaries`, `evaluatedAt`, `telemetryTimestamp`, `baselineMaturity`) | `INVALID_INPUT` |
| **getStationRiskHistory** | `stationId` (UUID), `fromTimestamp` (DateTime), `toTimestamp` (DateTime) | `StationRiskHistory` (`stationId`, `fromTimestamp`, `toTimestamp`, `assessments`: List\<`RiskAssessmentSummary` with `assessmentId`, `evaluatedAt`, `telemetryTimestamp`, `riskLevel`, `riskScore`, `trendDirection`, `warningCriteriaMet`, `detectedPatternType`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionTag`, `evaluationMode`, `safetyFloorOverrideApplied`, `deepAnalysisStatus`\>) | `INVALID_INPUT`, `INVALID_TIME_RANGE` |
| **getStationBaselines** | `stationId` (UUID), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional), `seasonBucket` (Enum: `SeasonBucket`, optional), `diurnalBucket` (Enum: `DiurnalBucket`, optional) | `StationBaselineProfile` (`stationId`, `computedAt`, `overallMaturity`: Enum `BaselineMaturity`, `baselines`: List\<`ParameterBaselineSummary`\>, `seasonalBuckets`: List\<`SeasonalBaselineBucketSummary` with `bucketId`, `parameterCode`, `seasonBucket`, `diurnalBucket`, `unit`, `normalMean`, `normalStdDev`, `normalMin`, `normalMax`, `sampleCount`, `maturityStatus`, `windowStart`, `windowEnd`\>) | `INVALID_INPUT`, `BASELINE_NOT_FOUND` |
| **recomputeStationBaseline** | `stationId` (UUID), `lookbackDays` (Number, optional; defaults to standard rolling window), `asOfTimestamp` (DateTime, optional; defaults to current time) | Updated `StationBaselineProfile` (recomputed station-wide `baselines` and `seasonalBuckets`) | `INVALID_INPUT`, `STATION_NOT_FOUND`, `STATION_NOT_ACTIVE`, `INSUFFICIENT_BASELINE_DATA`, `TELEMETRY_SERVICE_UNAVAILABLE` |
| **getRecurringPatterns** | `stationId` (UUID, optional), `stationIds` (List\<UUID\>, optional), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `patternType` (Enum: `ContaminationPatternType`, optional) | `List<RecurringPatternSummary>` (`patternId`, `stationId`, `patternType`, `affectedParameters`: List\<Enum: `WaterParameter`\>, `occurrenceCount`, `peakRiskLevel`, `typicalTimeWindow`, `firstObservedAt`, `lastObservedAt`, `summaryDescription`) | `INVALID_INPUT`, `INVALID_TIME_RANGE` |
| **requestDeepAnalysis** | `assessmentId` (UUID), `reason` (String, optional) | `DeepAnalysisJobStatus` (`assessmentId`, `enrichmentId` optional, `deepAnalysisStatus`: Enum `DeepAnalysisStatus`, `requestedAt`) | `INVALID_INPUT`, `RISK_ASSESSMENT_NOT_FOUND`, `DEEP_ANALYSIS_ALREADY_COMPLETED`, `DEEP_ANALYSIS_IN_PROGRESS` |
| **getDeepAnalysisResult** | `assessmentId` (UUID) | `DeepAnalysisEnrichmentDetail` (`enrichmentId`, `assessmentId`, `stationId`, `status`: Enum `DeepAnalysisStatus`, `rootCauseHypotheses`: List\<`RootCauseHypothesis`\>, `correlatedStationIds`: List\<UUID\>, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedSopGuidance`: List\<`RecommendedAction`\>, `analysisModelTag`, `requestedAt`, `startedAt`, `completedAt`, `failureReason` optional) | `INVALID_INPUT`, `RISK_ASSESSMENT_NOT_FOUND`, `DEEP_ANALYSIS_NOT_FOUND` |
| **syncCalibrationFeedback** | `sinceTimestamp` (DateTime, optional; defaults to stored calibration watermark), `maxRecords` (Number, optional) | `CalibrationSyncSummary` (`syncedAt`, `outcomesFetched`, `matchedCount`, `acceptedCount`, `excludedLagCount`, `quarantinedCount`, `unmatchedCount`, `driftAlertsRaised`: List\<UUID\> of affected `ModelVersion` IDs, `newWatermark`) | `INVALID_INPUT`, `LAB_VERIFICATION_SERVICE_UNAVAILABLE` |
| **getModelRegistryStatus** | `scope` (Enum: `ModelScope`, optional), `scopeKey` (String, optional), `lifecycleStatus` (Enum: `ModelLifecycleStatus`, optional) | `ModelRegistryOverview` (`asOfTimestamp`, `models`: List\<`ModelVersionSummary` with `modelVersionId`, `modelVersionTag`, `scope`, `scopeKey`, `maturityStage`, `lifecycleStatus`, `driftStatus`, `labeledSampleCount`, `falseAlarmRate`, `confirmedDetectionRecall`, `brierCalibrationScore`, `shadowEvaluationsCount`, `promotionGatePassed`, `activatedAt`, `lastEvaluatedAt`\>) | `INVALID_INPUT` |
| **promoteModelVersion** | `modelVersionId` (UUID), `approvedByReference` (String), `promotionNote` (String) | Updated `ModelVersionSummary` (transitioned from `SHADOW` to `ACTIVE`; prior `ACTIVE` model transitioned to `RETIRED`) | `INVALID_INPUT`, `MODEL_VERSION_NOT_FOUND`, `INVALID_MODEL_LIFECYCLE_TRANSITION`, `PROMOTION_GATE_NOT_MET`, `CONCURRENT_MODEL_UPDATE` |
| **rollbackModelVersion** | `modelVersionId` (UUID), `reason` (String), `triggeredByReference` (String) | `ModelRollbackResult` (`rolledBackModelId`, `restoredActiveModelId` optional, `fallbackModeActivated`: Enum `EvaluationMode`, `rolledBackAt`, `reason`) | `INVALID_INPUT`, `MODEL_VERSION_NOT_FOUND`, `INVALID_MODEL_LIFECYCLE_TRANSITION`, `CONCURRENT_MODEL_UPDATE` |

**Caller usage notes.**
- **Incident & Alert Management** calls `evaluateStationRisk`, `getLatestRiskAssessment`, `getRiskAssessmentById`, and optionally `getDeepAnalysisResult` over `Risk Predictions` to inspect `warningCriteriaMet`, `riskLevel`, `predictedTimeToBreachMinutes`, `confidenceScore`, `safetyFloorOverrideApplied`, `plainLanguageExplanation`, `recommendedLabTests`, and `recommendedActions` when opening or enriching contamination warnings.
- **Analytics & Reporting** calls `getMultiStationRiskSummary`, `getStationRiskHistory`, `getStationBaselines`, `getRiskAssessmentById`, `getDeepAnalysisResult`, `getRecurringPatterns`, and `getModelRegistryStatus` to populate regional manager overviews, historical timelines, recurring contamination pattern views, and grounded executive narratives.
- **Public Water Safety Portal** calls `getMultiStationRiskSummary`, `getLatestRiskAssessment`, `getStationRiskHistory`, and `getStationBaselines` without login to show public risk predictions, trend directions, plain-language explanations, pre-validated `localizedSummaries`, and normal baselines alongside validated readings.
- Scheduled platform jobs call `evaluateStationRisk`, `recomputeStationBaseline`, and `syncCalibrationFeedback`; governed administrative workflows (authorized upstream via **Identity & Access Control** before invoking Contamination Risk Intelligence) call `requestDeepAnalysis`, `promoteModelVersion`, and `rollbackModelVersion`.

---

## 4. Data Model

Contamination Risk Intelligence owns station-wide and seasonal/diurnal normal baselines, immutable System-1 contamination risk assessments, additive System-2 deep analysis enrichments, model registry versions, closed-loop calibration feedback records, and aggregated recurring contamination patterns. All types below are conceptual.

### 4.1 StationBaseline

Station-wide normal operating envelope used as the fallback baseline when a specific `(SeasonBucket, DiurnalBucket)` does not yet have sufficient validated history.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the baseline record |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry |
| `parameterCode` | Enum | `WaterParameter` (aligned with Station & Telemetry Registry) |
| `unit` | String | Measurement unit recorded with the baseline (e.g., `pH`, `NTU`, `mg/L`, `°C`, `µS/cm`) |
| `normalMean` | Number | Mean value of validated non-anomalous readings in the lookback window |
| `normalStdDev` | Number | Standard deviation of validated non-anomalous readings in the lookback window |
| `normalMin` | Number | Lower bound of the station's expected normal operating range |
| `normalMax` | Number | Upper bound of the station's expected normal operating range |
| `sampleCount` | Number | Count of validated readings used to compute this baseline |
| `maturityStatus` | Enum | `BaselineMaturity`: `PROVISIONAL`, `ESTABLISHED` |
| `windowStart` | DateTime | Start timestamp of the historical validated telemetry window used |
| `windowEnd` | DateTime | End timestamp of the historical validated telemetry window used |
| `isActive` | Boolean | `true` for the current active baseline; set to `false` when superseded to preserve auditability |
| `computedAt` | DateTime | Timestamp when this baseline version was computed |

### 4.2 SeasonalBaselineBucket

Context-aware normal operating envelope partitioned by Indian hydrological season and time-of-day diurnal cycle.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the seasonal/diurnal baseline bucket (exposed as `bucketId`) |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry |
| `parameterCode` | Enum | `WaterParameter` (aligned with Station & Telemetry Registry) |
| `seasonBucket` | Enum | `SeasonBucket`: `WINTER`, `PRE_MONSOON`, `MONSOON`, `POST_MONSOON` |
| `diurnalBucket` | Enum | `DiurnalBucket`: `NIGHT`, `MORNING_PEAK`, `MIDDAY`, `EVENING_PEAK` |
| `unit` | String | Measurement unit recorded with the bucket |
| `normalMean` | Number | Mean value of validated non-anomalous readings within this `(seasonBucket, diurnalBucket)` |
| `normalStdDev` | Number | Standard deviation of validated non-anomalous readings within this bucket |
| `normalMin` | Number | Lower bound of expected normal operating range for this bucket |
| `normalMax` | Number | Upper bound of expected normal operating range for this bucket |
| `sampleCount` | Number | Count of validated readings contributing to this bucket |
| `maturityStatus` | Enum | `BaselineMaturity`: `PROVISIONAL` when sparse, `ESTABLISHED` once bucket sample threshold is met |
| `windowStart` | DateTime | Start timestamp of the historical telemetry window used |
| `windowEnd` | DateTime | End timestamp of the historical telemetry window used |
| `isActive` | Boolean | `true` for the current active bucket version; set to `false` when superseded |
| `computedAt` | DateTime | Timestamp when this bucket version was computed |

### 4.3 RiskAssessment

Immutable snapshot produced by the synchronous System-1 evaluation path and `DeterministicSafetyFloor`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the immutable assessment snapshot (exposed as `assessmentId`) |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry |
| `stationCode` | String | Human-readable station code snapshot captured from `StationProfile` at evaluation time |
| `evaluatedAt` | DateTime | Timestamp when the risk evaluation was executed |
| `telemetryTimestamp` | DateTime | `lastValidatedAt` from `LatestValidatedTelemetry`; unique per `stationId` to guarantee evaluation idempotency |
| `riskLevel` | Enum | `RiskLevel`: `LOW`, `MODERATE`, `HIGH`, `CRITICAL` |
| `riskScore` | Number | Calibrated contamination risk score from `0` (completely normal) to `100` (severe multi-parameter contamination risk) |
| `trendDirection` | Enum | `TrendDirection`: `IMPROVING`, `STABLE`, `WORSENING`, `RAPIDLY_WORSENING` |
| `baselineMaturity` | Enum | `BaselineMaturity` (`PROVISIONAL` or `ESTABLISHED`) of the baseline bucket or fallback used |
| `warningCriteriaMet` | Boolean | `true` when abnormal patterns, elevated risk, or the BIS IS 10500 safety floor cross warning criteria |
| `detectedPatternType` | Enum | `ContaminationPatternType` identifying the dominant abnormal water quality signature (`NONE` when normal) |
| `predictedTimeToBreachMinutes` | Number | Optional projected minutes until a BIS IS 10500 acceptable/permissible limit is breached (`0` if already breaching; null if trend is not approaching a limit) |
| `projectedBreachParameter` | Enum | Optional `WaterParameter` projected to breach BIS IS 10500 limits earliest (null if no breach is projected) |
| `confidenceScore` | Number | Calibrated prediction confidence from `0.0` to `1.0` reflecting data completeness, baseline maturity, persistence consistency, and model calibration |
| `modelVersionId` | UUID | Optional reference to `ModelVersion.id` used during evaluation (null when `evaluationMode` is `RULE_ONLY` or `FALLBACK_DETERMINISTIC` without a registered rule version) |
| `modelVersionTag` | String | Human-readable model or deterministic-rule version tag captured at evaluation time (e.g., `cri-v2.1-monsoon` or `bis-deterministic-v1`) |
| `evaluationMode` | Enum | `EvaluationMode`: `ML_PRIMARY`, `FALLBACK_DETERMINISTIC`, `RULE_ONLY` |
| `analysisTier` | Enum | `AnalysisTier`: `SYSTEM_1_FAST` for the immutable snapshot (System-2 outputs live in `DeepAnalysisEnrichment`) |
| `safetyFloorOverrideApplied` | Boolean | `true` if `DeterministicSafetyFloor` elevated `riskLevel`, `riskScore`, or `warningCriteriaMet` above the ML model's raw output due to a hard BIS IS 10500 breach |
| `deepAnalysisStatus` | Enum | `DeepAnalysisStatus`: initial state (`NOT_REQUIRED` or `PENDING`) recorded at snapshot creation; read operations project the latest status from `DeepAnalysisEnrichment` without mutating the snapshot |
| `plainLanguageExplanation` | String | Clear, SOP-grounded summary of observed parameter shifts relative to seasonal/diurnal baselines and BIS IS 10500 limits |
| `localizedSummaries` | List\<`LocalizedSummary`\> | Optional list of pre-validated, citizen-safe plain-language summaries keyed by `PublicLanguageCode` |
| `parameterDeviations` | List\<`ParameterDeviation`\> | Per-parameter breakdown of observed values, baseline bounds, BIS IS 10500 limits, and deviation scores |
| `recommendedLabTests` | List\<`RecommendedLabTest`\> | Prioritized confirmatory BIS IS 10500 lab tests suggested for this assessment (empty when `riskLevel` is `LOW` and `detectedPatternType` is `NONE`) |
| `recommendedActions` | List\<`RecommendedAction`\> | Immediate operator treatment or containment steps suggested for this assessment (empty when `riskLevel` is `LOW` and `detectedPatternType` is `NONE`) |

### 4.4 ParameterDeviation

Embedded value structure stored within `RiskAssessment.parameterDeviations`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `parameterCode` | Enum | `WaterParameter` evaluated |
| `observedValue` | Number | Latest validated measurement value from Station & Telemetry Registry |
| `unit` | String | Measurement unit of the reading |
| `baselineMin` | Number | Optional lower bound from active `SeasonalBaselineBucket` or fallback `StationBaseline` |
| `baselineMax` | Number | Optional upper bound from active `SeasonalBaselineBucket` or fallback `StationBaseline` |
| `bisAcceptableMin` | Number | Optional BIS IS 10500 acceptable lower limit from `ValidatedReadingItem` |
| `bisAcceptableMax` | Number | Optional BIS IS 10500 acceptable upper limit from `ValidatedReadingItem` |
| `bisPermissibleMax` | Number | Optional BIS IS 10500 permissible upper limit from `ValidatedReadingItem` |
| `deviationScore` | Number | Normalized per-parameter anomaly contribution (`0` to `100`) |
| `deviationDirection` | Enum | `DeviationDirection`: `NORMAL`, `BELOW_BASELINE`, `ABOVE_BASELINE`, `APPROACHING_BIS_LIMIT`, `BREACHING_BIS_LIMIT` |

### 4.5 RecommendedLabTest

Embedded value structure stored within `RiskAssessment.recommendedLabTests`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `testCode` | String | Standardized BIS IS 10500 confirmatory test code (e.g., `BIS_COLIFORM_E_COLI`, `BIS_HEAVY_METALS`, `BIS_CHEMICAL_OXYGEN_DEMAND`) |
| `testName` | String | Human-readable laboratory test name |
| `priority` | Enum | `RecommendationPriority`: `ROUTINE`, `URGENT`, `IMMEDIATE` |
| `rationale` | String | Plain-language explanation linking the recommended lab test to the detected parameter shift |

### 4.6 RecommendedAction

Embedded value structure stored within `RiskAssessment.recommendedActions` and `DeepAnalysisEnrichment.refinedSopGuidance`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `actionCategory` | Enum | `ActionCategory`: `TREATMENT_ADJUSTMENT`, `CONTAINMENT_ISOLATION`, `SOURCE_INSPECTION`, `PUBLIC_PRECAUTION` |
| `instruction` | String | Plain-language immediate treatment or containment action grounded in approved SOPs |
| `priority` | Enum | `RecommendationPriority`: `ROUTINE`, `URGENT`, `IMMEDIATE` |

### 4.7 LocalizedSummary

Embedded value structure stored within `RiskAssessment.localizedSummaries`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `languageCode` | Enum | `PublicLanguageCode`: `EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN` |
| `summaryText` | String | Pre-validated, citizen-safe plain-language summary of current water risk status and trend |
| `templateValidated` | Boolean | `true` confirming the summary was assembled from approved deterministic/validated templates without unverified free-form claims |

### 4.8 DeepAnalysisEnrichment

Additive asynchronous record produced by `System2DeepAnalyzer` (`analysisTier = SYSTEM_2_DEEP`) linked 1-to-1 with a `RiskAssessment`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the enrichment record (exposed as `enrichmentId`) |
| `assessmentId` | UUID | Reference to `RiskAssessment.id` (strictly 1-to-1; never mutates the underlying `RiskAssessment`) |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` |
| `status` | Enum | `DeepAnalysisStatus`: `PENDING`, `IN_PROGRESS`, `COMPLETED`, `FAILED` |
| `rootCauseHypotheses` | List\<`RootCauseHypothesis`\> | Ranked multi-window root-cause hypotheses produced by System-2 |
| `correlatedStationIds` | List\<UUID\> | Neighboring `MonitoringStation.id` values exhibiting temporally correlated anomalies (empty if isolated or no neighbors) |
| `regionalCorrelationSummary` | String | Plain-language summary of whether the anomaly appears localized to one source or part of a wider upstream/regional event |
| `enrichedExplanation` | String | Deeper multi-window explanation contextualizing trajectory, seasonal norms, and regional findings |
| `refinedSopGuidance` | List\<`RecommendedAction`\> | Additional or refined SOP-aligned investigative and containment steps informed by root-cause and regional correlation |
| `analysisModelTag` | String | Identifier of the System-2 analytical ruleset or model configuration that produced this enrichment |
| `requestedAt` | DateTime | Timestamp when System-2 analysis was enqueued |
| `startedAt` | DateTime | Optional timestamp when background deliberation began |
| `completedAt` | DateTime | Optional timestamp when enrichment completed or failed |
| `failureReason` | String | Optional diagnostic reason when `status = FAILED` |

#### 4.8.1 RootCauseHypothesis

Embedded value structure stored within `DeepAnalysisEnrichment.rootCauseHypotheses`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `hypothesisCode` | String | Standardized root-cause category code (e.g., `UPSTREAM_MONSOON_RUNOFF`, `CHLORINE_DOSING_DROP`, `INDUSTRIAL_EFFLUENT_SLUG`, `DISTRIBUTION_INTRUSION`) |
| `description` | String | Plain-language explanation of the hypothesized contamination mechanism |
| `supportingEvidence` | List\<String\> | Concrete observed multi-window parameter and regional correlation facts supporting the hypothesis |
| `likelihoodScore` | Number | Relative confidence weight (`0.0` to `1.0`) ranking this hypothesis against alternatives |

### 4.9 ModelVersion

Registry record governing the lifecycle, cold-start maturity, shadow validation, drift health, and rollback lineage of scoring models.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the model version (exposed as `modelVersionId`) |
| `modelVersionTag` | String | Unique human-readable version identifier (e.g., `cri-global-v2.3`, `cri-river-v1.4`) |
| `scope` | Enum | `ModelScope`: `GLOBAL`, `SOURCE_TYPE`, `DISTRICT`, `STATION` |
| `scopeKey` | String | Target scope selector (e.g., `ALL`, `RIVER`, district name, or `stationId`) |
| `maturityStage` | Enum | `ModelMaturityStage`: `RULE_ONLY`, `UNSUPERVISED_MATURING`, `SUPERVISED_CALIBRATED` |
| `lifecycleStatus` | Enum | `ModelLifecycleStatus`: `SHADOW`, `ACTIVE`, `RETIRED`, `ROLLED_BACK` |
| `driftStatus` | Enum | `DriftStatus`: `NOMINAL`, `DATA_DRIFT_WARNING`, `PERFORMANCE_DRIFT_CRITICAL` |
| `labeledSampleCount` | Number | Count of `ACCEPTED` lab-verified calibration feedback records evaluated against this model |
| `falseAlarmRate` | Number | Optional observed false-alarm ratio (`0.0` to `1.0`) computed from `ACCEPTED` lab outcomes |
| `confirmedDetectionRecall` | Number | Optional recall (`0.0` to `1.0`) on `LAB_CONFIRMED` contamination events |
| `brierCalibrationScore` | Number | Optional probability calibration score (`0.0` best to `1.0` worst) measuring confidence accuracy |
| `shadowEvaluationsCount` | Number | Count of live telemetry evaluations logged while in `SHADOW` mode |
| `promotionGatePassed` | Boolean | `true` when minimum shadow evaluations, recall, false-alarm ceiling, and calibration thresholds are all satisfied |
| `previousActiveModelId` | UUID | Optional reference to the prior `ACTIVE` `ModelVersion.id` to support deterministic rollback |
| `rollbackReason` | String | Optional explanation recorded when `lifecycleStatus` transitions to `ROLLED_BACK` |
| `createdAt` | DateTime | Timestamp when this model version was registered |
| `activatedAt` | DateTime | Optional timestamp when this model version became `ACTIVE` |
| `retiredOrRolledBackAt` | DateTime | Optional timestamp when superseded (`RETIRED`) or rolled back (`ROLLED_BACK`) |
| `lastEvaluatedAt` | DateTime | Optional timestamp of the latest calibration or drift health check |
| `version` | Number | Optimistic concurrency version incremented on every lifecycle transition |

### 4.10 CalibrationFeedbackRecord

Closed-loop record linking a finalized BIS IS 10500 `LabOutcomeRecord` from **Lab Verification** to the triggering `RiskAssessment` after quality and sampling-lag screening.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the calibration feedback record |
| `labOutcomeId` | UUID | Unique opaque reference to `LabOutcome.id` in Lab Verification (enforces sync idempotency) |
| `incidentId` | UUID | Opaque reference to `LabOutcome.incidentId` |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` |
| `matchedAssessmentId` | UUID | Optional reference to the triggering `RiskAssessment.id` (null when `qualityStatus = UNMATCHED_ASSESSMENT`) |
| `modelVersionId` | UUID | Optional reference to `ModelVersion.id` active during the matched assessment |
| `labVerdict` | Enum | `LabVerdict`: `LAB_CONFIRMED` or `FALSE_ALARM` (aligned with Lab Verification) |
| `predictedRiskLevel` | Enum | Optional `RiskLevel` from the matched `RiskAssessment` |
| `telemetryTimestamp` | DateTime | Optional `telemetryTimestamp` of the matched `RiskAssessment` |
| `labTestedAt` | DateTime | Timestamp when the laboratory analysis was performed (`LabOutcomeRecord.testedAt`) |
| `labRecordedAt` | DateTime | Timestamp when the outcome was finalized in Lab Verification (`LabOutcomeRecord.recordedAt`) |
| `samplingLagHours` | Number | Optional elapsed hours between `telemetryTimestamp` and `labTestedAt` |
| `qualityStatus` | Enum | `FeedbackQualityStatus`: `ACCEPTED`, `EXCESSIVE_SAMPLING_LAG`, `QUARANTINED_SUSPECT`, `UNMATCHED_ASSESSMENT` |
| `qualityNotes` | String | Plain-language diagnostic note explaining why a record was accepted, excluded for lag, quarantined, or unmatched |
| `ingestedAt` | DateTime | Timestamp when `CalibrationService` ingested and screened this feedback record |

### 4.11 RecurringPattern

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the recurring pattern summary (exposed as `patternId`) |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry |
| `patternType` | Enum | `ContaminationPatternType` (excluding `NONE`) |
| `affectedParameters` | List\<Enum\> | List of `WaterParameter` values commonly involved in this recurring pattern |
| `occurrenceCount` | Number | Number of distinct elevated contamination risk episodes matching this pattern |
| `peakRiskLevel` | Enum | Highest `RiskLevel` observed across episodes of this pattern |
| `typicalTimeWindow` | String | Plain-language temporal recurrence summary (e.g., early morning post-runoff or weekday discharge window) |
| `firstObservedAt` | DateTime | Timestamp of the first recorded episode matching this pattern |
| `lastObservedAt` | DateTime | Timestamp of the most recent recorded episode matching this pattern |
| `summaryDescription` | String | Plain-language pattern summary for Water Managers in Analytics & Reporting |

### 4.12 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **WaterParameter** | `PH`, `TURBIDITY`, `DISSOLVED_OXYGEN`, `TEMPERATURE`, `TDS`, `RESIDUAL_CHLORINE`, `CONDUCTIVITY` | Exact water quality parameter enum aligned with Station & Telemetry Registry. |
| **RiskLevel** | `LOW`, `MODERATE`, `HIGH`, `CRITICAL` | Standardized contamination risk classification consumed by Incident & Alert Management, Analytics & Reporting, and Public Water Safety Portal. |
| **TrendDirection** | `IMPROVING`, `STABLE`, `WORSENING`, `RAPIDLY_WORSENING` | Direction and momentum of contamination risk based on multi-horizon validated telemetry trajectory. |
| **BaselineMaturity** | `PROVISIONAL`, `ESTABLISHED` | Indicates whether a baseline or seasonal/diurnal bucket is backed by sparse cold-start history (`PROVISIONAL`) or sufficient validated history (`ESTABLISHED`). |
| **ContaminationPatternType** | `NONE`, `MICROBIAL_RUNOFF`, `INDUSTRIAL_CHEMICAL_DISCHARGE`, `ACIDIFICATION_SHIFT`, `ALKALINE_SPIKE`, `ORGANIC_OXYGEN_DEPLETION`, `DISINFECTION_LOSS`, `MULTI_PARAMETER_ANOMALY` | Classified contamination signature used to drive explanations, lab test suggestions, treatment steps, and recurring pattern summaries. |
| **DeviationDirection** | `NORMAL`, `BELOW_BASELINE`, `ABOVE_BASELINE`, `APPROACHING_BIS_LIMIT`, `BREACHING_BIS_LIMIT` | Per-parameter deviation state relative to both seasonal/diurnal baselines and BIS IS 10500 limits. |
| **RecommendationPriority** | `ROUTINE`, `URGENT`, `IMMEDIATE` | Urgency level assigned to recommended confirmatory lab tests and immediate operator actions. |
| **ActionCategory** | `TREATMENT_ADJUSTMENT`, `CONTAINMENT_ISOLATION`, `SOURCE_INSPECTION`, `PUBLIC_PRECAUTION` | Operational category for recommended operator measures. |
| **EvaluationMode** | `ML_PRIMARY`, `FALLBACK_DETERMINISTIC`, `RULE_ONLY` | Execution mode used to compute a `RiskAssessment`: active ML model (`ML_PRIMARY`), runtime fallback to deterministic rules (`FALLBACK_DETERMINISTIC`), or cold-start rule-only stage (`RULE_ONLY`). |
| **AnalysisTier** | `SYSTEM_1_FAST`, `SYSTEM_2_DEEP` | Distinguishes synchronous fast-path assessments (`SYSTEM_1_FAST`) from asynchronous deep-deliberation enrichments (`SYSTEM_2_DEEP`). |
| **DeepAnalysisStatus** | `NOT_REQUIRED`, `PENDING`, `IN_PROGRESS`, `COMPLETED`, `FAILED` | Lifecycle status of asynchronous System-2 deep analysis for a `RiskAssessment`. |
| **SeasonBucket** | `WINTER`, `PRE_MONSOON`, `MONSOON`, `POST_MONSOON` | Hydrological season partition for context-aware station baselines. |
| **DiurnalBucket** | `NIGHT`, `MORNING_PEAK`, `MIDDAY`, `EVENING_PEAK` | Time-of-day partition capturing diurnal supply, demand, and photosynthesis/temperature cycles. |
| **ModelScope** | `GLOBAL`, `SOURCE_TYPE`, `DISTRICT`, `STATION` | Granularity at which a `ModelVersion` applies during System-1 model resolution (most specific active scope wins). |
| **ModelMaturityStage** | `RULE_ONLY`, `UNSUPERVISED_MATURING`, `SUPERVISED_CALIBRATED` | Cold-start graduation stage reflecting data maturity and availability of lab-verified labels. |
| **ModelLifecycleStatus** | `SHADOW`, `ACTIVE`, `RETIRED`, `ROLLED_BACK` | Deployment governance state of a `ModelVersion` in `ModelRegistryStore`. |
| **DriftStatus** | `NOMINAL`, `DATA_DRIFT_WARNING`, `PERFORMANCE_DRIFT_CRITICAL` | Health state distinguishing benign seasonal/input distribution shifts from genuine prediction accuracy degradation. |
| **FeedbackQualityStatus** | `ACCEPTED`, `EXCESSIVE_SAMPLING_LAG`, `QUARANTINED_SUSPECT`, `UNMATCHED_ASSESSMENT` | Screening outcome determining whether a `LabOutcomeRecord` enters model calibration metrics and training sets. |
| **PublicLanguageCode** | `EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN` | Supported language codes for pre-validated, citizen-safe localized summaries. |
| **LabVerdict** | `LAB_CONFIRMED`, `FALSE_ALARM` | Formal BIS IS 10500 laboratory verdict aligned with Lab Verification. |

---

## 5. Main Flow: Evaluate Station Contamination Risk (`evaluateStationRisk`)

`evaluateStationRisk` is the primary runtime operation of Contamination Risk Intelligence. It executes the synchronous **System-1 fast decision path** (`<250 ms` target) guarded by the unbypassable **BIS IS 10500 Deterministic Safety Floor**, persists an immutable `RiskAssessment`, and triggers **System-2 deep analysis** asynchronously without delaying urgent operator alerts.

1. **Validate inputs.** `RiskIntelligenceController` checks that `stationId` is a valid UUID and that optional `evaluatedAt` (if provided) is a valid timestamp not unreasonably far in the future. If any check fails, return `INVALID_INPUT`.
2. **Fetch station profile from Station & Telemetry Registry.** `RiskAssessmentService` calls **`Station & Telemetry Registry.getStationMetadata(stationId)`**.
   - If Station & Telemetry Registry returns `STATION_NOT_FOUND`, propagate `STATION_NOT_FOUND`.
   - If Station & Telemetry Registry is unreachable or times out, return `TELEMETRY_SERVICE_UNAVAILABLE`.
   - Inspect `StationProfile.operationalStatus`: if it is `MAINTENANCE` or `DECOMMISSIONED`, return `STATION_NOT_ACTIVE`.
3. **Fetch latest validated readings from Station & Telemetry Registry.** `RiskAssessmentService` calls **`Station & Telemetry Registry.getLatestValidatedReadings(stationId)`**.
   - Propagate `STATION_NOT_FOUND` or return `TELEMETRY_SERVICE_UNAVAILABLE` if the call fails.
   - If `LatestValidatedTelemetry.readings` is empty or `lastValidatedAt` is null, return `NO_VALIDATED_TELEMETRY`.
   - Verify freshness by comparing `evaluatedAt - lastValidatedAt` against `StationProfile.expectedReportingIntervalMinutes`; if stale, return `STALE_TELEMETRY`.
4. **Enforce snapshot idempotency.** `RiskAssessmentService` calls `RiskAssessmentRepository.findByStationAndTelemetryTimestamp(stationId, lastValidatedAt)`. If an assessment already exists for this exact `(stationId, telemetryTimestamp)` pair, return the stored `RiskAssessmentDetail` (including any completed `DeepAnalysisEnrichment`) immediately without writing duplicate records or re-incrementing recurring patterns.
5. **Fetch multi-horizon recent telemetry window.** `RiskAssessmentService` calls **`Station & Telemetry Registry.getValidatedTelemetryHistory(stationId, recentWindowStart, lastValidatedAt)`** to retrieve recent validated readings needed for short-term slope, persistence filtering, and time-to-breach projection. If Station & Telemetry Registry is unavailable, return `TELEMETRY_SERVICE_UNAVAILABLE`.
6. **Resolve seasonal and diurnal baseline context.** `RiskAssessmentService` calls `BaselineService.resolveMatchingBaselineBucket(stationId, lastValidatedAt)`:
   - Maps `lastValidatedAt` to `(SeasonBucket, DiurnalBucket)` and loads active `SeasonalBaselineBucket` records from `BaselineRepository.findActiveBucket`.
   - For any parameter lacking an `ESTABLISHED` seasonal/diurnal bucket, falls back cleanly to the station-wide active `StationBaseline` (`BaselineRepository.findActiveByStation`) or proceeds conservatively in `PROVISIONAL` cold-start mode anchored on BIS IS 10500 limits.
7. **Execute System-1 fast decision path (`<250 ms` budget).** `RiskAssessmentService` invokes `System1FastEvaluator`:
   - `computeMultiHorizonFeatures` extracts short-term deltas, rolling slopes, and diurnal deviations relative to the resolved baseline bounds and BIS IS 10500 limits, producing `List<ParameterDeviation>`.
   - `evaluateMultivariateResiduals` and `applyPersistenceFilter` score correlated multi-parameter residuals across consecutive validated readings (analogous to EPA CANARY Bayesian Event Detection) so transient single-sample noise does not trigger false alarms while sustained shifts are caught early.
   - `scoreWithActiveAndShadowModels` queries `ModelRegistryStore.findActiveModel` (resolving most specific active scope: `STATION` → `DISTRICT` → `SOURCE_TYPE` → `GLOBAL`):
     - If an `ACTIVE` ML model exists (`UNSUPERVISED_MATURING` or `SUPERVISED_CALIBRATED`) and completes within the `<250 ms` latency budget, it outputs calibrated `riskScore` (`0`–`100`), `RiskLevel`, `TrendDirection`, `confidenceScore`, `detectedPatternType`, `predictedTimeToBreachMinutes`, and `projectedBreachParameter` with `evaluationMode = ML_PRIMARY`. Any `SHADOW` candidate models are scored asynchronously in the background for governance logging without influencing the live result.
     - If no active ML model exists (`RULE_ONLY` cold-start), or if ML inference fails or exceeds the latency budget, `RiskAssessmentService` immediately delegates to `DeterministicSafetyFloor.evaluateDeterministicFallback`, stamping `evaluationMode = RULE_ONLY` or `FALLBACK_DETERMINISTIC`.
8. **Enforce the unbypassable BIS IS 10500 Deterministic Safety Floor.** `RiskAssessmentService` passes the System-1 output and validated readings into `DeterministicSafetyFloor.enforceBisSafetyFloor`:
   - Inspects every `ValidatedReadingItem` against `bisAcceptableMin`, `bisAcceptableMax`, and `bisPermissibleMax`.
   - If any parameter breaches a BIS IS 10500 permissible limit (or severe acceptable limit) and System-1 produced a lower severity or `warningCriteriaMet = false`, `DeterministicSafetyFloor` overrides `riskLevel` upward (at least `HIGH` for acceptable-limit breach with persistence, `CRITICAL` for permissible-limit breach), raises `riskScore`, sets `warningCriteriaMet = true`, sets `predictedTimeToBreachMinutes = 0` with `projectedBreachParameter`, and stamps `safetyFloorOverrideApplied = true`. Models can warn *earlier* than BIS IS 10500 failure, but can never suppress a statutory breach.
9. **Generate SOP-grounded explanations, localized summaries, and recommendations.** `RiskAssessmentService` invokes `RecommendationEngine`:
   - `buildPlainLanguageExplanation` composes a clear summary of shifted parameters, baseline/BIS comparison, trend direction, and time-to-breach projection.
   - `buildLocalizedSummaries` assembles optional pre-validated citizen-safe summaries (`List<LocalizedSummary>`).
   - `suggestConfirmatoryLabTests` and `suggestImmediateActions` select prioritized BIS IS 10500 confirmatory tests and SOP-aligned treatment/containment steps (both empty when `riskLevel = LOW` and `detectedPatternType = NONE`).
10. **Persist immutable System-1 snapshot and update recurring patterns.** `RiskAssessmentService` determines whether System-2 deliberation is needed (`deepAnalysisStatus = PENDING` if `warningCriteriaMet = true` or `riskLevel >= MODERATE`, otherwise `NOT_REQUIRED`), saves the immutable `RiskAssessment` (`analysisTier = SYSTEM_1_FAST`) via `RiskAssessmentRepository.saveAssessment`, and—when `warningCriteriaMet = true` and `detectedPatternType != NONE`—updates `RecurringPattern` via `RiskAssessmentRepository.upsertRecurringPattern` using an episode cooldown window.
11. **Enqueue non-blocking System-2 deep analysis and return immediately.**
    - If `deepAnalysisStatus = PENDING`, `RiskAssessmentService` calls `System2DeepAnalyzer.enqueueDeepAnalysis(assessmentId)` and returns `RiskAssessmentDetail` **immediately** to the caller so **Incident & Alert Management** dispatches urgent warnings well within the HLD `<1 minute` target.
    - Asynchronously in the background, `System2DeepAnalyzer.executeDeepAnalysis` transitions `DeepAnalysisEnrichment` to `IN_PROGRESS`, calls **`Station & Telemetry Registry.listStations`** (filtering neighboring stations in the same district/block or water source) and **`Station & Telemetry Registry.getLatestValidatedReadings`** / **`getValidatedTelemetryHistory`** for neighbors, performs multi-window root-cause attribution (`rootCauseHypotheses`) and regional correlation (`correlatedStationIds`), refines SOP guidance, and persists the additive `DeepAnalysisEnrichment` (`COMPLETED` or `FAILED`) via `RiskAssessmentRepository.saveDeepAnalysisEnrichment` without modifying `RiskAssessment`.

### Secondary Flow: Closed-Loop Calibration Sync (`syncCalibrationFeedback`)

1. **Load sync watermark.** `CalibrationService` reads the last processed `recordedAt` watermark from `ModelRegistryStore.findCalibrationSyncWatermark` (or uses caller-supplied `sinceTimestamp`).
2. **Pull finalized lab outcomes from Lab Verification.** `CalibrationService` calls **`Lab Verification.listCompletedOutcomes(recordedAfter: watermark)`**. If Lab Verification is unreachable, return `LAB_VERIFICATION_SERVICE_UNAVAILABLE` without advancing the watermark.
3. **Deduplicate and match each outcome.** For each `LabOutcomeRecord`, skip if `ModelRegistryStore.findFeedbackByLabOutcomeId(outcome.outcomeId)` already exists. Otherwise query `RiskAssessmentRepository.findHistoryByStation` across the pre-test lookback window to locate the triggering `RiskAssessment`; if none exists, record `qualityStatus = UNMATCHED_ASSESSMENT`.
4. **Screen sampling lag and label integrity.** `CalibrationService.screenAndMatchFeedback` computes `samplingLagHours = outcome.testedAt - assessment.telemetryTimestamp`:
   - If `samplingLagHours` exceeds the configured hydrological validity window (water parcel likely flushed before sampling), mark `EXCESSIVE_SAMPLING_LAG`.
   - If the verdict exhibits internal inconsistency or anomalous poisoning signatures (for example, `FALSE_ALARM` despite severe unannotated BIS breaches or suspicious batch patterns), mark `QUARANTINED_SUSPECT`.
   - Otherwise mark `ACCEPTED`.
5. **Persist feedback, evaluate drift, and guard active models.** Persist each `CalibrationFeedbackRecord` via `ModelRegistryStore.saveCalibrationFeedback`. Using `ACCEPTED` records, `CalibrationService.evaluateDriftAndPerformance` updates `falseAlarmRate`, `confirmedDetectionRecall`, `brierCalibrationScore`, `labeledSampleCount`, and `DriftStatus` on the associated `ModelVersion`. If an `ACTIVE` ML model enters `PERFORMANCE_DRIFT_CRITICAL` beyond safety thresholds, trigger automatic rollback (`ROLLED_BACK`) to `previousActiveModelId` (or `FALLBACK_DETERMINISTIC`), advance the sync watermark, and return `CalibrationSyncSummary`.

**Sibling flows on the same boundary.**
- **Baseline recomputation (`recomputeStationBaseline`):** Calls **`Station & Telemetry Registry.getStationMetadata`** and **`getValidatedTelemetryHistory`**, excludes contamination spikes and `HIGH`/`CRITICAL` intervals, computes both station-wide `StationBaseline` and `(SeasonBucket, DiurnalBucket)` `SeasonalBaselineBucket` envelopes, deactivates prior versions non-destructively, and saves the new active sets.
- **Model governance (`promoteModelVersion`, `rollbackModelVersion`, `getModelRegistryStatus`):** Validates `promotionGatePassed` and lifecycle rules (`SHADOW -> ACTIVE`, `ACTIVE -> ROLLED_BACK`) with optimistic concurrency (`ModelVersion.version`), retiring or restoring the prior active model cleanly.
- **On-demand System-2 (`requestDeepAnalysis`, `getDeepAnalysisResult`) and read-only queries (`getLatestRiskAssessment`, `getRiskAssessmentById`, `getMultiStationRiskSummary`, `getStationRiskHistory`, `getStationBaselines`, `getRecurringPatterns`):** Serve directly from repositories without calling upstream services (except `System2DeepAnalyzer` background execution).

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (invalid UUID, empty `stationIds`, unknown enum, non-positive `lookbackDays`, blank `promotionNote` or `reason`) | Rejected immediately at `RiskIntelligenceController` with `INVALID_INPUT` before touching storage or calling upstream components. |
| **Invalid date range on history or pattern queries** (`fromTimestamp > toTimestamp` or range exceeding configured maximum window) | Rejected at `RiskIntelligenceController` with `INVALID_TIME_RANGE`. |
| **Station does not exist** | `Station & Telemetry Registry.getStationMetadata` returns `STATION_NOT_FOUND`, which is propagated directly to the caller. |
| **Station is in `MAINTENANCE` or `DECOMMISSIONED` status** | `evaluateStationRisk` and `recomputeStationBaseline` return `STATION_NOT_ACTIVE` so calibration activity or retired stations never produce live risk predictions or alter baselines. Historical assessments remain readable. |
| **Newly registered station with no validated telemetry yet** | `evaluateStationRisk` returns `NO_VALIDATED_TELEMETRY`; `recomputeStationBaseline` returns `INSUFFICIENT_BASELINE_DATA`. No fabricated baseline or assessment is created. |
| **Cold-start insufficient labeled data or sparse seasonal bucket** | Newly onboarded scopes start at `ModelMaturityStage = RULE_ONLY` (`evaluationMode = RULE_ONLY`), graduate to `UNSUPERVISED_MATURING` once validated baseline history accumulates, and reach `SUPERVISED_CALIBRATED` only after sufficient `ACCEPTED` lab outcomes exist. If a specific `(SeasonBucket, DiurnalBucket)` is sparse, `BaselineService` falls back to station-wide `StationBaseline` and marks `baselineMaturity = PROVISIONAL`. |
| **Conflicting ML score vs. BIS IS 10500 statutory limit** (e.g., ML model outputs `LOW` or `MODERATE` despite `TURBIDITY` exceeding `bisPermissibleMax` or `PH` outside `6.5`–`8.5`) | `DeterministicSafetyFloor.enforceBisSafetyFloor` runs unconditionally after `System1FastEvaluator`, elevates `riskLevel` and `riskScore`, forces `warningCriteriaMet = true`, sets `predictedTimeToBreachMinutes = 0`, and records `safetyFloorOverrideApplied = true`. ML can warn earlier, never suppress a hard BIS breach. |
| **System-1 ML runtime error or `<250 ms` latency budget exceeded** | `RiskAssessmentService` catches the inference failure or deadline expiry and immediately executes `DeterministicSafetyFloor.evaluateDeterministicFallback`, persisting a valid `RiskAssessment` with `evaluationMode = FALLBACK_DETERMINISTIC` so live warning generation never stalls or fails. |
| **System-2 deep analysis timeout, error, or upstream `listStations` failure** | Because System-2 runs asynchronously after System-1 has already persisted and returned `RiskAssessment`, alerts are never delayed or rolled back. `System2DeepAnalyzer` records `DeepAnalysisEnrichment` with `status = FAILED` and `failureReason`, allowing later retry via `requestDeepAnalysis`. |
| **Sparse or zero regional neighbor stations during System-2 correlation** | `System2DeepAnalyzer` completes normally with single-station multi-window root-cause attribution, sets `correlatedStationIds = []`, and notes in `regionalCorrelationSummary` that no active neighboring stations were available for regional cross-check. |
| **Seasonal data drift vs. true performance drift** | Input distribution shifts (such as monsoon turbidity shifts) without rising false alarms or missed confirmed events set `DriftStatus = DATA_DRIFT_WARNING` and trigger seasonal baseline refresh rather than rolling back a healthy model. Degrading recall or spiking false-alarm rates against `ACCEPTED` lab outcomes set `DriftStatus = PERFORMANCE_DRIFT_CRITICAL` and trigger governed or automatic rollback. |
| **Delayed, poisoned, or contradictory lab feedback** | `CalibrationService` screens every `LabOutcomeRecord`: outcomes collected past the hydrological lag threshold are stored with `EXCESSIVE_SAMPLING_LAG`; contradictory or anomalous labels are stored with `QUARANTINED_SUSPECT`. Both are retained for auditability but strictly excluded from calibration metrics and retraining sets. |
| **Unmatched lab outcome** (e.g., manual confirmatory test recorded without a preceding `RiskAssessment`) | Stored in `CalibrationFeedbackRecord` with `qualityStatus = UNMATCHED_ASSESSMENT` and `matchedAssessmentId = null` without failing the sync batch. |
| **Lab Verification is temporarily unavailable during `syncCalibrationFeedback`** | Returns `LAB_VERIFICATION_SERVICE_UNAVAILABLE` and leaves the calibration sync watermark unchanged so outcomes are cleanly picked up on the next sync cycle. |
| **Model promotion gate not met or invalid lifecycle transition** | `promoteModelVersion` rejects non-`SHADOW` models with `INVALID_MODEL_LIFECYCLE_TRANSITION` and unvalidated candidates with `PROMOTION_GATE_NOT_MET`. `rollbackModelVersion` rejects non-`ACTIVE` models with `INVALID_MODEL_LIFECYCLE_TRANSITION`. Concurrent governance writes fail cleanly with `CONCURRENT_MODEL_UPDATE`. |
| **Active model rolled back (`ROLLED_BACK`) with no prior active ML version** | `rollbackModelVersion` marks the degraded model `ROLLED_BACK`, restores `previousActiveModelId` if a healthy prior version exists, or automatically activates `FALLBACK_DETERMINISTIC` so System-1 scoring continues uninterrupted. |
| **Stale telemetry or partial parameter coverage** | If `evaluatedAt - lastValidatedAt` exceeds the station's freshness threshold, `evaluateStationRisk` returns `STALE_TELEMETRY`. If one probe is quarantined in Station & Telemetry Registry, System-1 evaluates remaining validated parameters, lowers `confidenceScore` proportionally, and notes unavailable parameters in `plainLanguageExplanation`. |
| **Concurrent or duplicate `evaluateStationRisk` calls for the same telemetry snapshot** | `RiskAssessmentRepository` enforces uniqueness on `(stationId, telemetryTimestamp)` and returns the already-persisted `RiskAssessmentDetail` idempotently without duplicating records or double-counting `RecurringPattern`. |
| **Station & Telemetry Registry is temporarily unavailable** | `evaluateStationRisk` and `recomputeStationBaseline` fail cleanly with `TELEMETRY_SERVICE_UNAVAILABLE` without corrupting stored baselines or assessments. All read operations continue serving persisted data uninterrupted. |
| **Duplicate or in-progress on-demand `requestDeepAnalysis`** | Returns `DEEP_ANALYSIS_ALREADY_COMPLETED` if a `COMPLETED` enrichment exists, or `DEEP_ANALYSIS_IN_PROGRESS` if a job is currently `PENDING` or `IN_PROGRESS`; allows re-enqueueing if the prior enrichment `FAILED`. |

---

## 7. Design Decisions

### Decoupled System-1 fast path and System-2 asynchronous deep analysis
Public-health water monitoring requires sub-minute end-to-end alert delivery (HLD Performance NFR) alongside rich root-cause investigation for water managers and operators. Separating `System1FastEvaluator` (synchronous, `<250 ms` target, single-station multi-horizon scoring + persistence filtering) from `System2DeepAnalyzer` (asynchronous, cross-station regional correlation and multi-window root-cause attribution) ensures urgent contamination warnings reach **Incident & Alert Management** immediately without ever waiting on multi-station queries or heavy analytical deliberation.

### Unbypassable BIS IS 10500 Deterministic Safety Floor
Statistical and machine-learning models excel at detecting subtle pre-breach multi-parameter shifts, but public-health compliance cannot rely on probabilistic inference alone. Running `DeterministicSafetyFloor` as a mandatory post-check guarantees a strict one-way safety invariant: an ML model may elevate a warning *earlier* than statutory thresholds, but it can *never* downgrade or suppress a confirmed BIS IS 10500 breach. The same deterministic rule set also provides zero-downtime `FALLBACK_DETERMINISTIC` resilience if ML inference fails or exceeds its latency budget.

### Immutable System-1 `RiskAssessment` with additive System-2 `DeepAnalysisEnrichment`
Because **Incident & Alert Management** anchors active alerts to `assessmentId` and **Analytics & Reporting** exports historical timelines for regulatory audits, `RiskAssessment` snapshots are strictly immutable and idempotently keyed by `(stationId, telemetryTimestamp)`. Storing System-2 outputs in a separate, additive `DeepAnalysisEnrichment` linked 1-to-1 by `assessmentId` allows richer regional context and root-cause hypotheses to arrive asynchronously without ever rewriting the original triggering risk score, explanation, or safety-floor provenance.

### Cold-start graduation, shadow deployment, and governed rollback
Newly monitored stations lack lab-verified contamination history, and unverified model updates in a drinking-water domain carry high public-health risk. Explicitly modeling `ModelMaturityStage` (`RULE_ONLY` → `UNSUPERVISED_MATURING` → `SUPERVISED_CALIBRATED`) and `ModelLifecycleStatus` (`SHADOW` → `ACTIVE` → `RETIRED` / `ROLLED_BACK`) ensures new models prove themselves silently in `SHADOW` mode against live telemetry and lab outcomes (`promotionGatePassed`) before governing live warnings, and can be reverted immediately if performance drift is detected.

### Sampling-lag and quality screening for closed-loop calibration
In flowing rivers, borewells, and distribution networks, a physical grab sample collected many hours after a sensor anomaly often measures a different parcel of water than the one that triggered the warning. Screening every `LabOutcomeRecord` from **Lab Verification** for `EXCESSIVE_SAMPLING_LAG` and `QUARANTINED_SUSPECT` anomalies prevents delayed or corrupted feedback from poisoning model calibration, while separating `DATA_DRIFT_WARNING` (expected seasonal shifts) from `PERFORMANCE_DRIFT_CRITICAL` prevents unnecessary rollbacks during monsoon onset.

### Seasonal and diurnal baseline bucketing with outlier-resistant recomputation
Indian water sources exhibit strong seasonal shifts (`WINTER`, `PRE_MONSOON`, `MONSOON`, `POST_MONSOON`) and diurnal cycles (`NIGHT`, `MORNING_PEAK`, `MIDDAY`, `EVENING_PEAK`). Partitioning baselines into `SeasonalBaselineBucket` records with station-wide `StationBaseline` fallback drastically reduces seasonal false alarms, while excluding extreme outliers and `HIGH`/`CRITICAL` episodes during `recomputeStationBaseline` prevents prolonged contamination events from normalizing unsafe water conditions.

### Strict two-dependency acyclic boundary and audience-neutral outputs
Matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Contamination Risk Intelligence depends strictly on **Station & Telemetry Registry** (`Validated Telemetry`, `Station Metadata`) and **Lab Verification** (`Lab Outcomes`). Consuming only `VALIDATED` readings isolates risk intelligence from broken sensor probes; pulling completed lab outcomes keeps the dependency graph strictly acyclic with zero coupling to **Incident & Alert Management**, **Identity & Access Control**, or **Notification & Escalation Service**. Storing only water quality intelligence and pre-validated citizen-safe `localizedSummaries`—never user identities, operator logs, or routing contacts—ensures `Risk Predictions` safely serves both internal operations and the login-free **Public Water Safety Portal**.
