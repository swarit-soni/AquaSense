# Low-Level Design: Incident & Alert Management

**System:** AquaSense  
**Component:** Incident & Alert Management  
**Version:** 2.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [identity-access-control.md](identity-access-control.md) | [station-telemetry-registry.md](station-telemetry-registry.md) | [contamination-risk-intelligence.md](contamination-risk-intelligence.md) | [notification-escalation-service.md](notification-escalation-service.md) | [lab-verification.md](lab-verification.md)

---

## 1. Overview and Scope

**Responsibility.** Incident & Alert Management owns the full operational lifecycle of water contamination warnings—opening active *AI-Predicted* incidents immediately on synchronous System-1 risk predictions that cross warning criteria, coordinating sub-minute operator alert delivery, asynchronously attaching internal System-2 deep analysis enrichments without blocking or altering safety-critical lifecycles, tracking operator acknowledgements and treatment or containment actions, triggering water manager escalations for unacknowledged critical warnings or priority sites, synchronizing formal BIS IS 10500 lab outcomes, closing resolved incidents, and projecting sanitized safety status for public transparency.

**In scope.**
- Consuming synchronous **System-1** risk assessments (`analysisTier = SYSTEM_1_FAST`) from **Contamination Risk Intelligence** (`Risk Predictions`) and station profiles from **Station & Telemetry Registry** (`Station Metadata`) to immediately open or update active `ContaminationIncident` records paired with forecast metadata (`predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`), model/safety-floor provenance (`modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`), plain-language explanations, optional pre-validated localized summaries, and recommended testing or treatment steps (PRD FR 2, FR 3).
- Dispatching operator contamination warnings and immediate priority-site escalations (`PRIORITY_SITE_ALERT` for schools, anganwadis, hospitals, community centers) through **Notification & Escalation Service** (`Alert & Escalation`) **immediately on System-1** without waiting for System-2 deep analysis, preserving the `< 1 minute` end-to-end warning dispatch NFR, alongside SLA-based escalation for unacknowledged `CRITICAL` alerts (PRD FR 2, FR 8).
- Asynchronously attaching internal-only **System-2** deep analysis enrichments (`IncidentDeepEnrichment`) via `attachDeepAnalysisEnrichment` by pulling completed results from **Contamination Risk Intelligence** (`getDeepAnalysisResult`), strictly enforcing non-destructive safety invariants so enrichment never auto-closes incidents, downgrades `peakRiskLevel`, overwrites lab verdicts, or resets escalation timers.
- Authenticated Plant & Supply Operator workflows for acknowledging active alerts, logging treatment or containment actions taken, requesting confirmatory BIS IS 10500 lab testing, and resolving incidents (PRD FR 4).
- Enqueueing confirmatory testing requests with **Lab Verification** (`Confirmatory Testing`) and pulling completed BIS IS 10500 verdicts (`LAB_CONFIRMED` or `FALSE_ALARM`) to transition incident verification status and close false alarms (PRD FR 4, FR 6).
- Providing the `Incident Records` interface for internal operators and **Analytics & Reporting** (active and historical incident logs, System-1 forecast snapshots, internal System-2 enrichments, treatment action histories, escalation records, and resolution details for dashboards, grounded narratives, and regulatory exports — PRD FR 7, FR 9, FR 10).
- Providing the login-free `Public Status` interface for **Public Water Safety Portal** (sanitized *AI-Predicted* versus *Lab-Confirmed* station status, optional pre-validated citizen-safe localized guidance/advisory summaries keyed by `PublicLanguageCode`, and resolved public advisories with strictly no internal operator logs, user IDs, escalation details, model provenance, or System-2 diagnostic internals — PRD FR 14, FR 15).

**Out of scope.**
- Station registration, BIS IS 10500 reference limit management, sensor telemetry ingestion, probe fault detection, or hardware maintenance notices (owned by **Station & Telemetry Registry**).
- Computing seasonal/diurnal baselines, executing System-1 ML or BIS safety-floor scoring, running System-2 regional correlation or root-cause attribution, or closed-loop model calibration (owned by **Contamination Risk Intelligence**).
- Managing the prioritized laboratory testing queue, sample chain-of-custody, or BIS IS 10500 parameter entry (owned by **Lab Verification**).
- Storing station alert routing contacts, formatting SMS/email/in-app templates, or executing outbound channel delivery (owned by **Notification & Escalation Service**).
- Managing user accounts, sessions, roles, or station-level access assignments (owned by **Identity & Access Control**).
- Multi-station analytical aggregation, grounded LLM executive briefs/Q&A, regulatory export file generation, or public portal search UI (owned by **Analytics & Reporting** and **Public Water Safety Portal**).
- Choice of web framework, job scheduler, message broker, or database engine.

**Depends on.** Strictly five components, matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md):
- **Identity & Access Control** via `Auth & Roles` (`authorizeAction` with `ACKNOWLEDGE_AND_ACT_ON_ALERT`, `REQUEST_LAB_VERIFICATION`, `VIEW_ANALYTICS_AND_EXPORT`, and `verifySession`).
- **Station & Telemetry Registry** via `Station Metadata` (`getStationMetadata`).
- **Contamination Risk Intelligence** via `Risk Predictions` (`evaluateStationRisk`, `getLatestRiskAssessment`, `getRiskAssessmentById`, `getDeepAnalysisResult`).
- **Notification & Escalation Service** via `Alert & Escalation` (`sendContaminationAlert`, `sendEscalationNotice`).
- **Lab Verification** via `Confirmatory Testing` (`enqueueVerificationRequest`, `getLabOutcomeByIncident`, `listCompletedOutcomes`, `cancelVerificationRequest`).

Incident & Alert Management has **no other outbound dependencies**. Downstream components (**Analytics & Reporting** and **Public Water Safety Portal**) consume its `Incident Records` and `Public Status` interfaces respectively.

---

## 2. Internal Structure

Inside Incident & Alert Management, work is divided into five focused parts so interface validation, System-1/System-2 incident lifecycle orchestration, escalation policy evaluation, public-boundary sanitization, and data persistence remain cleanly separated.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **IncidentAlertController** | Front desk for both `Incident Records` and `Public Status` interfaces. Validates input presence, UUID formats, enum values, localized text constraints, and date ranges; routes requests to `IncidentLifecycleService`, `EscalationPolicyEngine`, or `PublicStatusSanitizer`; and returns structured outputs or named error codes. | `processRiskEvaluation`, `attachDeepAnalysisEnrichment`, `acknowledgeIncident`, `logTreatmentAction`, `requestLabVerification`, `checkAndTriggerEscalations`, `syncLabOutcomes`, `resolveIncident`, `getIncidentDetail`, `listIncidents`, `getPublicStationStatus`, `getMultiStationPublicStatus`, `listResolvedPublicAdvisories` |
| **IncidentLifecycleService** | Core workflow orchestrator. Enforces authorization via **Identity & Access Control**, pulls synchronous System-1 risk assessments from **Contamination Risk Intelligence** and station context from **Station & Telemetry Registry**, snapshots forecast and provenance fields, dispatches operator alerts via **Notification & Escalation Service** immediately on `SYSTEM_1_FAST`, attaches asynchronous System-2 `IncidentDeepEnrichment` records idempotently under strict safety invariants, manages non-destructive incident state transitions, coordinates confirmatory lab requests and outcome synchronization with **Lab Verification**, and serves internal incident queries. | `evaluateAndRecordIncident`, `applyDeepAnalysisEnrichment`, `recordAcknowledgement`, `appendTreatmentAction`, `enqueueLabTesting`, `pullAndApplyLabOutcomes`, `finalizeIncidentResolution`, `fetchIncidentDetail`, `queryIncidents` |
| **EscalationPolicyEngine** | Focused domain policy engine. Evaluates immediate priority-site escalation rules (`PRIORITY_SITE_ALERT`) on System-1 incident creation without waiting for System-2, evaluates unacknowledged critical warning SLA rules (`UNACKNOWLEDGED_CRITICAL`) unaffected by System-2 enrichment, enforces per-reason escalation deduplication, invokes `Notification & Escalation Service.sendEscalationNotice`, and records `EscalationRecord` audit entries. | `evaluatePrioritySiteEscalation`, `scanUnacknowledgedCriticalIncidents`, `dispatchEscalation` |
| **PublicStatusSanitizer** | Focused trust-boundary projector for the `Public Status` interface. Reads persisted incidents from `IncidentRepository` and projects strictly sanitized `PublicStationSafetyStatus` and `ResolvedPublicAdvisory` records—unconditionally stripping `deepAnalysisEnrichment` (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedLabTests`, `refinedActions`, `analysisConfidence`), `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, internal user IDs, operator acknowledgement notes, `TreatmentActionLog` entries, `EscalationRecord` entries, `resolutionSummary`, and `CLOSED_FALSE_ALARM` records, while optionally exposing pre-validated citizen-safe `localizedPublicGuidance` / `localizedAdvisorySummaries` keyed by `PublicLanguageCode`. | `buildPublicStationStatus`, `buildMultiStationPublicStatus`, `buildResolvedPublicAdvisories` |
| **IncidentRepository** | Filing clerk for `ContaminationIncident`, `IncidentDeepEnrichment`, `TreatmentActionLog`, and `EscalationRecord`. The only part that reads or writes incident data; enforces at most one active (non-terminal) incident per `stationId`, optimistic concurrency (`version`) across lifecycle and enrichment updates, enrichment deduplication lookups, escalation deduplication lookups, and filtered internal/public queries. | `saveIncident`, `findById`, `findActiveByStationId`, `findActiveByStationIds`, `findUnacknowledgedCriticalBefore`, `findIncidentsPendingLabSync`, `findByFilters`, `findResolvedPublicAdvisories`, `saveDeepEnrichment`, `findDeepEnrichmentByIncidentId`, `findDeepEnrichmentByIncidentAndAssessment`, `saveTreatmentAction`, `findTreatmentActionsByIncident`, `saveEscalationRecord`, `findEscalationByIncidentAndReason`, `findEscalationsByIncident` |

**Request flow.** Every call enters through `IncidentAlertController`, which checks input completeness and structure before routing. On the synchronous hot path (`processRiskEvaluation`), `IncidentLifecycleService` pulls the System-1 assessment from **Contamination Risk Intelligence** and station metadata from **Station & Telemetry Registry**, snapshots forecast and provenance fields, persists the incident in `IncidentRepository`, dispatches the operator alert via **Notification & Escalation Service**, and triggers `EscalationPolicyEngine` for priority sites—all without waiting for System-2. Asynchronously, once System-2 completes, `attachDeepAnalysisEnrichment` pulls `getDeepAnalysisResult` from **Contamination Risk Intelligence** and attaches internal `IncidentDeepEnrichment` under optimistic concurrency without altering lifecycle state or escalation timers. Authenticated operator and manager requests enter `IncidentLifecycleService`, which authorizes the caller via **Identity & Access Control** (`Auth & Roles`) before reading or mutating `IncidentRepository` or calling **Lab Verification** / **Notification & Escalation Service**. Login-free public requests from **Public Water Safety Portal** route directly to `PublicStatusSanitizer`, which reads only from `IncidentRepository` and never calls **Identity & Access Control**.

---

## 3. Operation Contracts

All operations below are exposed under either the `Incident Records` interface (internal operations and **Analytics & Reporting**) or the `Public Status` interface (login-free **Public Water Safety Portal**). Every error is a named, expected outcome.

### 3.1 `Incident Records` Interface

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **processRiskEvaluation** | `stationId` (UUID), `assessmentId` (UUID, optional — if omitted, pulls latest risk assessment), `evaluatedAt` (DateTime, optional) | `IncidentEvaluationResult` (`actionTaken`: `NO_WARNING` \| `INCIDENT_OPENED` \| `INCIDENT_UPDATED` \| `NO_CHANGE`, optional `IncidentSummary` including System-1 snapshot fields `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, `alertDispatchStatus`, `escalationTriggered`: Boolean) | `INVALID_INPUT`, `STATION_NOT_FOUND`, `STATION_NOT_ACTIVE`, `RISK_ASSESSMENT_NOT_FOUND`, `NO_VALIDATED_TELEMETRY`, `STALE_TELEMETRY`, `STATION_SERVICE_UNAVAILABLE`, `RISK_SERVICE_UNAVAILABLE`, `CONCURRENT_MODIFICATION` |
| **attachDeepAnalysisEnrichment** | `incidentId` (UUID), `assessmentId` (UUID) | `DeepEnrichmentAttachmentResult` (`actionTaken`: `ENRICHMENT_ATTACHED` \| `NO_CHANGE`, `incidentId`, `assessmentId`, optional `IncidentDeepEnrichment`, `version`) | `INVALID_INPUT`, `INCIDENT_NOT_FOUND`, `INCIDENT_ALREADY_CLOSED`, `RISK_ASSESSMENT_NOT_FOUND`, `DEEP_ANALYSIS_NOT_FOUND`, `ENRICHMENT_NOT_APPLICABLE`, `RISK_SERVICE_UNAVAILABLE`, `CONCURRENT_MODIFICATION` |
| **acknowledgeIncident** | `actorSessionToken` (String), `incidentId` (UUID), `acknowledgementNote` (String, optional) | Updated `IncidentDetail` (`status = ACKNOWLEDGED`, `acknowledgedByUserId`, `acknowledgedAt`, `acknowledgementNote`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND`, `INVALID_STATE_TRANSITION`, `CONCURRENT_MODIFICATION` |
| **logTreatmentAction** | `actorSessionToken` (String), `incidentId` (UUID), `actionCategory` (Enum: `TreatmentActionCategory`), `actionDescription` (String), `performedAt` (DateTime) | `TreatmentActionEntry` (`actionId`, `incidentId`, `actionCategory`, `actionDescription`, `performedByUserId`, `performedAt`, `loggedAt`) and updated `IncidentSummary` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND`, `INCIDENT_ALREADY_CLOSED`, `CONCURRENT_MODIFICATION` |
| **requestLabVerification** | `actorSessionToken` (String), `incidentId` (UUID), `additionalTests` (List\<String\>, optional) | Updated `IncidentDetail` (`labRequestId`, `labSyncStatus = ENQUEUED`, `recommendedLabTests`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND`, `INCIDENT_ALREADY_CLOSED`, `LAB_VERIFICATION_ALREADY_REQUESTED`, `LAB_SERVICE_UNAVAILABLE`, `CONCURRENT_MODIFICATION` |
| **checkAndTriggerEscalations** | `evaluatedAt` (DateTime), `criticalAckTimeoutMinutes` (Number, optional — defaults to configured SLA) | `EscalationSweepSummary` (`incidentsEvaluated`, `escalationsTriggeredCount`, `failedEscalationIncidentIds`) | `INVALID_INPUT` |
| **syncLabOutcomes** | `incidentId` (UUID, optional — if omitted, syncs all completed outcomes since last cursor), `recordedAfter` (DateTime, optional) | `LabOutcomeSyncSummary` (`outcomesChecked`, `incidentsConfirmedCount`, `incidentsClosedFalseAlarmCount`, `failedNotificationIncidentIds`) | `INVALID_INPUT`, `INCIDENT_NOT_FOUND`, `LAB_SERVICE_UNAVAILABLE` |
| **resolveIncident** | `actorSessionToken` (String), `incidentId` (UUID), `resolutionSummary` (String), `publicAdvisorySummary` (String), `localizedAdvisorySummaries` (List\<`LocalizedPublicText`\>, optional), `cancelPendingLabRequest` (Boolean, optional — defaults to `false`) | Finalized `IncidentDetail` (`status = RESOLVED`, `resolvedByUserId`, `resolvedAt`, `resolutionSummary`, `publicAdvisorySummary`, `localizedAdvisorySummaries`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND`, `INCIDENT_ALREADY_CLOSED`, `LAB_OUTCOME_ALREADY_FINALIZED`, `LAB_SERVICE_UNAVAILABLE`, `CONCURRENT_MODIFICATION` |
| **getIncidentDetail** | `actorSessionToken` (String), `incidentId` (UUID) | `IncidentDetail` (full `ContaminationIncident` fields including System-1 snapshot fields, optional internal `deepAnalysisEnrichment`: `IncidentDeepEnrichment`, `treatmentActions`: List\<`TreatmentActionEntry`\>, `escalations`: List\<`EscalationEntry`\>) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE`, `INCIDENT_NOT_FOUND` |
| **listIncidents** | `actorSessionToken` (String), `stationId` (UUID, optional), `stationIds` (List\<UUID\>, optional), `statusFilter` (List\<Enum: `IncidentStatus`\>, optional), `verificationStatusFilter` (Enum: `IncidentVerificationStatus`, optional), `riskLevelFilter` (Enum: `RiskLevel`, optional), `isPrioritySite` (Boolean, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional) | `List<IncidentRecordView>` (`IncidentSummary` fields including `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionTag`, `evaluationMode`, `safetyFloorOverrideApplied`, `hasDeepEnrichment`: Boolean, plus `treatmentActionCount`, `escalationCount`, `labReferenceNumber`, `resolutionSummary`, `resolvedAt`) ordered by `openedAt` descending | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `IDENTITY_SERVICE_UNAVAILABLE` |

### 3.2 `Public Status` Interface (Login-Free)

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **getPublicStationStatus** | `stationId` (UUID) | `PublicStationSafetyStatus` (`stationId`, `hasActiveIncident`, `activeIncidentId` optional, `verificationStatus`: Enum `PublicVerificationStatus`, `riskLevel` optional, `publicGuidance` optional, `localizedPublicGuidance`: List\<`LocalizedPublicText`\> optional keyed by `PublicLanguageCode`, `lastUpdatedAt`) | `INVALID_INPUT` |
| **getMultiStationPublicStatus** | `stationIds` (List\<UUID\>) | `List<PublicStationSafetyStatus>` (one sanitized entry per requested `stationId`) | `INVALID_INPUT` |
| **listResolvedPublicAdvisories** | `stationId` (UUID, optional), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional) | `List<ResolvedPublicAdvisory>` (`advisoryId`, `stationId`, `stationCode`, `stationName`, `verificationStatus`: `AI_PREDICTED` \| `LAB_CONFIRMED`, `peakRiskLevel`, `openedAt`, `resolvedAt`, `publicAdvisorySummary`, `localizedAdvisorySummaries`: List\<`LocalizedPublicText`\> optional keyed by `PublicLanguageCode`, `labReferenceNumber` optional) ordered by `resolvedAt` descending | `INVALID_INPUT`, `INVALID_TIME_RANGE` |

**Caller usage notes.**
- **Plant & Supply Operators** call `acknowledgeIncident`, `logTreatmentAction`, `resolveIncident` (authorized via `ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT` with `stationId`), `requestLabVerification` (authorized via `ActionType.REQUEST_LAB_VERIFICATION` with `stationId`), and `getIncidentDetail` / `listIncidents` (which surface both the immediate System-1 snapshot and any attached internal `IncidentDeepEnrichment`).
- **Analytics & Reporting** calls `listIncidents` and `getIncidentDetail` with the Water Manager's session token (authorized via `ActionType.VIEW_ANALYTICS_AND_EXPORT`) to render multi-station incident dashboards, historical timelines, grounded executive narratives, and regulatory incident resolution reports.
- **Public Water Safety Portal** calls `getPublicStationStatus`, `getMultiStationPublicStatus`, and `listResolvedPublicAdvisories` without any session token; these operations never invoke **Identity & Access Control** and never expose `deepAnalysisEnrichment`, `rootCauseHypotheses`, `correlatedStationIds`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, internal operator logs, user IDs, escalation details, or `FALSE_ALARM` records.
- Scheduled or asynchronous platform workers call `processRiskEvaluation` (on System-1 assessment arrival), `attachDeepAnalysisEnrichment` (when System-2 deep analysis completes in **Contamination Risk Intelligence**), `checkAndTriggerEscalations`, and `syncLabOutcomes`.

---

## 4. Data Model

Incident & Alert Management owns contamination incidents, internal System-2 deep analysis enrichments, operator treatment or containment action logs, and water manager escalation records. All types below are conceptual.

### 4.1 ContaminationIncident

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the contamination alert/incident (passed as `alertId` to Notification & Escalation Service and `incidentId` to Lab Verification) |
| `stationId` | UUID | Opaque reference to `MonitoringStation.id` in Station & Telemetry Registry |
| `stationCode` | String | Snapshot of `StationProfile.stationCode` captured when the incident opened |
| `stationName` | String | Snapshot of `StationProfile.name` captured when the incident opened |
| `isPrioritySite` | Boolean | Snapshot of `StationProfile.isPrioritySite` (e.g., `true` for schools and anganwadis) |
| `prioritySiteType` | Enum | `PrioritySiteType`: `NONE`, `SCHOOL`, `ANGANWADI`, `HOSPITAL`, `COMMUNITY_CENTER` |
| `triggerRiskAssessmentId` | UUID | Reference to the initial System-1 `RiskAssessment.id` from Contamination Risk Intelligence that opened this incident |
| `latestRiskAssessmentId` | UUID | Reference to the most recent System-1 `RiskAssessment.id` linked to this incident |
| `riskLevel` | Enum | `RiskLevel`: `MODERATE`, `HIGH`, `CRITICAL` (current predicted risk severity) |
| `peakRiskLevel` | Enum | `RiskLevel`: highest risk severity observed across the incident's lifetime (monotonically non-decreasing; never downgraded by System-2 enrichment) |
| `predictedTimeToBreachMinutes` | Number | Optional snapshot of `RiskAssessmentDetail.predictedTimeToBreachMinutes` (`0` if already breaching; null if not approaching a BIS IS 10500 limit) |
| `projectedBreachParameter` | Enum | Optional `WaterParameter` snapshot from `RiskAssessmentDetail.projectedBreachParameter` |
| `confidenceScore` | Number | Snapshot of calibrated prediction confidence (`0.0`–`1.0`) from `RiskAssessmentDetail.confidenceScore` |
| `modelVersionId` | UUID | Optional snapshot of `RiskAssessmentDetail.modelVersionId` (internal provenance only; stripped on `Public Status`) |
| `modelVersionTag` | String | Snapshot of `RiskAssessmentDetail.modelVersionTag` (internal provenance only; stripped on `Public Status`) |
| `evaluationMode` | Enum | `EvaluationMode`: `ML_PRIMARY`, `FALLBACK_DETERMINISTIC`, `RULE_ONLY` snapshot from `RiskAssessmentDetail.evaluationMode` (internal provenance only; stripped on `Public Status`) |
| `analysisTier` | Enum | `AnalysisTier`: `SYSTEM_1_FAST` snapshot confirming immediate fast-path origin (internal provenance only; stripped on `Public Status`) |
| `safetyFloorOverrideApplied` | Boolean | Snapshot of `RiskAssessmentDetail.safetyFloorOverrideApplied` indicating whether the BIS IS 10500 Deterministic Safety Floor elevated the warning (internal provenance only; stripped on `Public Status`) |
| `plainLanguageSummary` | String | Plain-language explanation snapshot from `RiskAssessmentDetail.plainLanguageExplanation` |
| `localizedPublicGuidance` | List\<`LocalizedPublicText`\> | Optional snapshot of pre-validated (`templateValidated = true`) citizen-safe localized summaries copied from `RiskAssessmentDetail.localizedSummaries` keyed by `PublicLanguageCode` |
| `recommendedLabTests` | List\<String\> | Snapshot of recommended BIS IS 10500 confirmatory test names from `RiskAssessmentDetail.recommendedLabTests` |
| `recommendedActions` | List\<String\> | Snapshot of immediate treatment/containment instructions from `RiskAssessmentDetail.recommendedActions` |
| `latestEnrichmentId` | UUID | Optional reference to the currently attached `IncidentDeepEnrichment.enrichmentId` (internal only; stripped on `Public Status`) |
| `status` | Enum | `IncidentStatus`: `OPEN`, `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED_FALSE_ALARM` |
| `verificationStatus` | Enum | `IncidentVerificationStatus`: `AI_PREDICTED`, `LAB_CONFIRMED`, `FALSE_ALARM` |
| `labRequestId` | UUID | Optional reference to `VerificationRequest.id` in Lab Verification once enqueued |
| `labSyncStatus` | Enum | `LabSyncStatus`: `NOT_REQUESTED`, `ENQUEUED`, `OUTCOME_SYNCED`, `CANCELLED` |
| `labOutcomeId` | UUID | Optional reference to `LabOutcome.id` in Lab Verification once synced |
| `labReferenceNumber` | String | Optional official BIS IS 10500 lab register/report number copied from `LabOutcomeRecord` |
| `labSummaryNotes` | String | Optional chemist summary copied from `LabOutcomeRecord` |
| `labVerdictRecordedAt` | DateTime | Optional timestamp when the formal BIS IS 10500 verdict was recorded |
| `alertDeliveryStatus` | Enum | `AlertDeliveryState`: `PENDING`, `DISPATCHED`, `PARTIALLY_DELIVERED`, `DELIVERY_FAILED` |
| `acknowledgedByUserId` | UUID | Optional reference to `UserAccount.id` of the acknowledging operator (internal only) |
| `acknowledgedAt` | DateTime | Optional timestamp when the incident was acknowledged (internal only) |
| `acknowledgementNote` | String | Optional internal remark entered by the operator upon acknowledgement (internal only) |
| `resolvedByUserId` | UUID | Optional reference to `UserAccount.id` of the user who resolved the incident; null if auto-closed via `FALSE_ALARM` lab sync (internal only) |
| `resolvedAt` | DateTime | Optional timestamp when the incident transitioned to `RESOLVED` or `CLOSED_FALSE_ALARM` |
| `resolutionSummary` | String | Optional internal operational resolution notes (internal only) |
| `publicAdvisorySummary` | String | Optional sanitized citizen-safe summary exposed via `Public Status` once `RESOLVED`; null for `CLOSED_FALSE_ALARM` |
| `localizedAdvisorySummaries` | List\<`LocalizedPublicText`\> | Optional pre-validated (`templateValidated = true`) citizen-safe localized resolution advisories keyed by `PublicLanguageCode`, exposed via `Public Status` once `RESOLVED`; null for `CLOSED_FALSE_ALARM` |
| `openedAt` | DateTime | Timestamp when the incident was first opened (never reset by System-2 enrichment) |
| `updatedAt` | DateTime | Timestamp when the incident was last modified |
| `version` | Number | Optimistic concurrency version incremented on every state or enrichment update |

### 4.2 IncidentDeepEnrichment

Internal-only asynchronous diagnostic record attached to an active `ContaminationIncident` from **Contamination Risk Intelligence** (`getDeepAnalysisResult`). Strictly never exposed via `Public Status`.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `enrichmentId` | UUID | Unique identifier copied from `DeepAnalysisEnrichmentDetail.enrichmentId` |
| `incidentId` | UUID | Reference to `ContaminationIncident.id` |
| `assessmentId` | UUID | Reference to `RiskAssessment.id` that produced this System-2 enrichment |
| `rootCauseHypotheses` | List\<`IncidentRootCauseHypothesis`\> | Ranked root-cause hypotheses (`hypothesisCode`, `description`, `supportingEvidence`, `likelihoodScore`) copied from `DeepAnalysisEnrichmentDetail.rootCauseHypotheses` |
| `correlatedStationIds` | List\<UUID\> | Neighboring `MonitoringStation.id` values exhibiting correlated anomalies copied from `DeepAnalysisEnrichmentDetail.correlatedStationIds` |
| `regionalCorrelationSummary` | String | Plain-language summary of localized vs. regional upstream correlation copied from `DeepAnalysisEnrichmentDetail.regionalCorrelationSummary` |
| `enrichedExplanation` | String | Deeper multi-window System-2 explanation copied from `DeepAnalysisEnrichmentDetail.enrichedExplanation` |
| `refinedLabTests` | List\<String\> | Optional refined or supplemental BIS IS 10500 confirmatory test suggestions derived from System-2 root-cause attribution (additive; never erases System-1 `recommendedLabTests`) |
| `refinedActions` | List\<String\> | Refined SOP-aligned investigative and containment instructions mapped from `DeepAnalysisEnrichmentDetail.refinedSopGuidance` |
| `analysisConfidence` | Number | Aggregate confidence (`0.0`–`1.0`) summarizing System-2 hypothesis strength (derived from top `RootCauseHypothesis.likelihoodScore`) |
| `analysisModelTag` | String | Identifier of the System-2 analytical ruleset or model configuration copied from `DeepAnalysisEnrichmentDetail.analysisModelTag` |
| `completedAt` | DateTime | Timestamp when System-2 deep analysis completed (`DeepAnalysisEnrichmentDetail.completedAt`) |
| `attachedAt` | DateTime | Timestamp when Incident & Alert Management attached this enrichment to the incident |

#### 4.2.1 IncidentRootCauseHypothesis

Embedded value structure stored within `IncidentDeepEnrichment.rootCauseHypotheses` (internal only).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `hypothesisCode` | String | Standardized root-cause category code aligned with Contamination Risk Intelligence |
| `description` | String | Plain-language explanation of the hypothesized contamination mechanism |
| `supportingEvidence` | List\<String\> | Concrete observed multi-window parameter and regional correlation facts supporting the hypothesis |
| `likelihoodScore` | Number | Relative confidence weight (`0.0`–`1.0`) ranking this hypothesis against alternatives |

### 4.3 LocalizedPublicText

Embedded value structure used in `ContaminationIncident.localizedPublicGuidance` and `ContaminationIncident.localizedAdvisorySummaries` for pre-validated citizen-safe multilingual transparency.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `languageCode` | Enum | `PublicLanguageCode`: `EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN` |
| `text` | String | Pre-validated, citizen-safe localized summary text |
| `templateValidated` | Boolean | Must be `true` to be projected on `Public Status`; unvalidated entries are excluded by `PublicStatusSanitizer` |

### 4.4 TreatmentActionLog

Internal operational log of treatment and containment actions taken by operators (never exposed via `Public Status`).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the action log entry |
| `incidentId` | UUID | Reference to `ContaminationIncident.id` |
| `actionCategory` | Enum | `TreatmentActionCategory`: `TREATMENT_ADJUSTMENT`, `CONTAINMENT_ISOLATION`, `SOURCE_INSPECTION`, `PUBLIC_PRECAUTION`, `OTHER` |
| `actionDescription` | String | Plain-language description of the treatment or containment measure performed |
| `performedByUserId` | UUID | Opaque reference to `UserAccount.id` in Identity & Access Control |
| `performedAt` | DateTime | Timestamp when the physical treatment or containment action took place |
| `loggedAt` | DateTime | Timestamp when the operator recorded the entry in AquaSense |

### 4.5 EscalationRecord

Internal audit record of water manager escalations triggered for an incident (never exposed via `Public Status`).

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the escalation record |
| `incidentId` | UUID | Reference to `ContaminationIncident.id` |
| `stationId` | UUID | Reference to `ContaminationIncident.stationId` |
| `escalationReason` | Enum | `EscalationReason`: `UNACKNOWLEDGED_CRITICAL`, `PRIORITY_SITE_ALERT` |
| `deduplicationKey` | String | Deterministic idempotency key passed to `Notification & Escalation Service.sendEscalationNotice` |
| `notificationId` | UUID | Optional `NotificationRecord.id` returned by Notification & Escalation Service |
| `deliveryStatus` | Enum | `AlertDeliveryState`: `PENDING`, `DISPATCHED`, `PARTIALLY_DELIVERED`, `DELIVERY_FAILED` |
| `unacknowledgedDurationMinutes` | Number | Optional elapsed minutes unacknowledged when `escalationReason` is `UNACKNOWLEDGED_CRITICAL` |
| `triggeredAt` | DateTime | Timestamp when escalation criteria were met |
| `completedAt` | DateTime | Optional timestamp when the dispatch call finished |

### 4.6 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **IncidentStatus** | `OPEN`, `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED_FALSE_ALARM` | Operational lifecycle state of a `ContaminationIncident`. `RESOLVED` and `CLOSED_FALSE_ALARM` are terminal states. |
| **IncidentVerificationStatus** | `AI_PREDICTED`, `LAB_CONFIRMED`, `FALSE_ALARM` | Internal verification state of an incident, starting at `AI_PREDICTED` and transitioning only upon formal BIS IS 10500 lab outcomes. |
| **PublicVerificationStatus** | `NONE`, `AI_PREDICTED`, `LAB_CONFIRMED` | Sanitized verification status returned by `Public Status` (`NONE` when a station has no active incident). |
| **LabSyncStatus** | `NOT_REQUESTED`, `ENQUEUED`, `OUTCOME_SYNCED`, `CANCELLED` | Synchronization state between an incident and **Lab Verification**. |
| **AlertDeliveryState** | `PENDING`, `DISPATCHED`, `PARTIALLY_DELIVERED`, `DELIVERY_FAILED` | Handoff outcome recorded after invoking **Notification & Escalation Service**. |
| **RiskLevel** | `MODERATE`, `HIGH`, `CRITICAL` | Contamination risk severity carried from **Contamination Risk Intelligence** and aligned with **Notification & Escalation Service** (`LOW` assessments do not open incidents). |
| **WaterParameter** | `PH`, `TURBIDITY`, `DISSOLVED_OXYGEN`, `TEMPERATURE`, `TDS`, `RESIDUAL_CHLORINE`, `CONDUCTIVITY` | Water quality parameter enum aligned with **Station & Telemetry Registry** and **Contamination Risk Intelligence** (used for `projectedBreachParameter`). |
| **EvaluationMode** | `ML_PRIMARY`, `FALLBACK_DETERMINISTIC`, `RULE_ONLY` | System-1 evaluation mode aligned with **Contamination Risk Intelligence** (internal provenance only). |
| **AnalysisTier** | `SYSTEM_1_FAST`, `SYSTEM_2_DEEP` | Distinguishes immediate synchronous System-1 triggers (`SYSTEM_1_FAST`) from asynchronous System-2 enrichments (`SYSTEM_2_DEEP`). |
| **PublicLanguageCode** | `EN`, `HI`, `KN`, `TA`, `TE`, `MR`, `BN` | Supported language codes for pre-validated citizen-safe localized guidance and advisory summaries aligned with **Contamination Risk Intelligence**. |
| **EscalationReason** | `UNACKNOWLEDGED_CRITICAL`, `PRIORITY_SITE_ALERT` | Exact escalation trigger reason aligned with `Notification & Escalation Service.sendEscalationNotice`. |
| **PrioritySiteType** | `NONE`, `SCHOOL`, `ANGANWADI`, `HOSPITAL`, `COMMUNITY_CENTER` | Exact priority site classification aligned with `Station & Telemetry Registry.getStationMetadata`. |
| **TreatmentActionCategory** | `TREATMENT_ADJUSTMENT`, `CONTAINMENT_ISOLATION`, `SOURCE_INSPECTION`, `PUBLIC_PRECAUTION`, `OTHER` | Operational category for logged operator treatment or containment steps. |

---

## 5. Main Flow: Immediate System-1 Risk Evaluation and Alert Dispatch (`processRiskEvaluation`)

`processRiskEvaluation` is the primary synchronous runtime operation of Incident & Alert Management. It consumes a **System-1** (`SYSTEM_1_FAST`) contamination risk prediction, snapshots forecast and provenance metadata, opens or updates an active *AI-Predicted* incident, dispatches the operator alert, and immediately escalates if the station serves a priority site—without ever waiting for asynchronous System-2 deep analysis (`< 1 minute` NFR preserved).

1. **Validate inputs.** `IncidentAlertController` verifies that `stationId` is a valid UUID, optional `assessmentId` (if supplied) is a valid UUID, and optional `evaluatedAt` is not unreasonably far in the future. If any check fails, return `INVALID_INPUT`.
2. **Fetch System-1 risk assessment from Contamination Risk Intelligence.** `IncidentLifecycleService` calls **`Contamination Risk Intelligence.getRiskAssessmentById(assessmentId, includeDeepAnalysis: false)`** (when `assessmentId` is provided) or **`Contamination Risk Intelligence.getLatestRiskAssessment(stationId, includeDeepAnalysis: false)`** (or **`evaluateStationRisk(stationId, evaluatedAt)`** when triggered by a live evaluation cycle) over the `Risk Predictions` interface.
   - If Contamination Risk Intelligence returns `STATION_NOT_FOUND`, `STATION_NOT_ACTIVE`, `RISK_ASSESSMENT_NOT_FOUND`, `NO_VALIDATED_TELEMETRY`, or `STALE_TELEMETRY`, propagate that exact error code.
   - If Contamination Risk Intelligence returns `TELEMETRY_SERVICE_UNAVAILABLE` or is unreachable, return `RISK_SERVICE_UNAVAILABLE`.
   - `IncidentLifecycleService` proceeds immediately on the `SYSTEM_1_FAST` snapshot regardless of whether `RiskAssessmentDetail.deepAnalysisStatus` is `PENDING`, `IN_PROGRESS`, or `NOT_REQUIRED`.
3. **Check warning criteria.** `IncidentLifecycleService` inspects `RiskAssessmentDetail.warningCriteriaMet` and `RiskAssessmentDetail.riskLevel`.
   - If `warningCriteriaMet` is `false` (or `riskLevel` is `LOW`), return `IncidentEvaluationResult` with `actionTaken = NO_WARNING` without opening an incident.
4. **Fetch station metadata from Station & Telemetry Registry.** `IncidentLifecycleService` calls **`Station & Telemetry Registry.getStationMetadata(stationId)`** over the `Station Metadata` interface.
   - If Station & Telemetry Registry returns `STATION_NOT_FOUND`, propagate `STATION_NOT_FOUND`.
   - If Station & Telemetry Registry is unreachable, return `STATION_SERVICE_UNAVAILABLE`.
   - Extract `stationCode`, `name`, `isPrioritySite`, and `prioritySiteType`.
5. **Check for an existing active incident.** `IncidentLifecycleService` calls `IncidentRepository.findActiveByStationId(stationId)` (matching statuses `OPEN`, `ACKNOWLEDGED`, or `IN_PROGRESS`).
   - **If an active incident already exists:**
     - If `incident.latestRiskAssessmentId` already equals `assessment.assessmentId`, return `actionTaken = NO_CHANGE` idempotently.
     - Otherwise, update `latestRiskAssessmentId`, `riskLevel`, `peakRiskLevel` (only if `assessment.riskLevel` is higher), `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, `plainLanguageSummary`, pre-validated `localizedPublicGuidance` (filtering `localizedSummaries` where `templateValidated = true`), `recommendedLabTests`, `recommendedActions`, and increment `version`, persisting via `IncidentRepository.saveIncident`.
     - If `riskLevel` increased (for example, `MODERATE` to `HIGH` or `HIGH` to `CRITICAL`), proceed to Step 7 to notify operators of the severity increase using a new deterministic `deduplicationKey` scoped to `(incident.id, assessment.assessmentId)`. Otherwise, return `actionTaken = INCIDENT_UPDATED`.
   - **If no active incident exists:** proceed to Step 6.
6. **Persist new *AI-Predicted* contamination incident with System-1 snapshot.** `IncidentLifecycleService` constructs a new `ContaminationIncident` with `status = OPEN`, `verificationStatus = AI_PREDICTED`, `labSyncStatus = NOT_REQUESTED`, `alertDeliveryStatus = PENDING`, `triggerRiskAssessmentId = assessment.assessmentId`, `latestRiskAssessmentId = assessment.assessmentId`, `peakRiskLevel = assessment.riskLevel`, snapshots of `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier` (`SYSTEM_1_FAST`), `safetyFloorOverrideApplied`, station metadata, plain-language recommendations, and pre-validated `localizedPublicGuidance`, then persists it via `IncidentRepository.saveIncident`.
7. **Dispatch operator alert immediately via Notification & Escalation Service.** Without waiting for System-2, `IncidentLifecycleService` builds a deterministic `deduplicationKey` (from `incident.id` and `assessment.assessmentId`) and calls **`Notification & Escalation Service.sendContaminationAlert`** over the `Alert & Escalation` interface with `deduplicationKey`, `stationId`, `stationName`, `alertId = incident.id`, `riskLevel`, `verificationStatus` (`AI_PREDICTED` or `LAB_CONFIRMED`), `summary = plainLanguageSummary`, `recommendedActions`, and `triggeredAt`.
   - On receiving `NotificationDispatchResult`, map `overallStatus` (`DELIVERED` -> `DISPATCHED`, `PARTIALLY_DELIVERED` -> `PARTIALLY_DELIVERED`, `FAILED` -> `DELIVERY_FAILED`) and update `incident.alertDeliveryStatus` via `IncidentRepository.saveIncident`.
   - If Notification & Escalation Service returns `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, `IDENTITY_SERVICE_UNAVAILABLE`, `DELIVERY_FAILED`, or is unreachable, record `alertDeliveryStatus = DELIVERY_FAILED` while preserving the `OPEN` incident so operators still see it in `listIncidents`.
8. **Evaluate immediate priority-site escalation on `SYSTEM_1_FAST`.** If `StationProfile.isPrioritySite` is `true`, `IncidentLifecycleService` immediately delegates to `EscalationPolicyEngine.evaluatePrioritySiteEscalation(incident)`:
   - Checks `IncidentRepository.findEscalationByIncidentAndReason(incident.id, PRIORITY_SITE_ALERT)`. If already dispatched, skips duplicate escalation.
   - Persists an `EscalationRecord` (`escalationReason = PRIORITY_SITE_ALERT`, `deliveryStatus = PENDING`, deterministic `deduplicationKey`) via `IncidentRepository.saveEscalationRecord`.
   - Calls **`Notification & Escalation Service.sendEscalationNotice`** with `deduplicationKey`, `stationId`, `stationName`, `alertId = incident.id`, `isPrioritySite = true`, `escalationReason = PRIORITY_SITE_ALERT`, `riskLevel`, `summary`, and `triggeredAt`.
   - Updates `EscalationRecord.deliveryStatus` and `notificationId` based on the dispatch outcome (recording `DELIVERY_FAILED` on error without rolling back the incident).
9. **Return evaluation result.** `IncidentAlertController` returns `IncidentEvaluationResult` (`actionTaken = INCIDENT_OPENED` or `INCIDENT_UPDATED`, `IncidentSummary`, `alertDispatchStatus`, `escalationTriggered`).

### Secondary Flow: Attach Asynchronous System-2 Deep Analysis Enrichment (`attachDeepAnalysisEnrichment`)

When **Contamination Risk Intelligence** finishes background System-2 deliberation for an elevated assessment, an asynchronous worker invokes `attachDeepAnalysisEnrichment(incidentId, assessmentId)` to attach internal diagnostic context to the active incident.

1. **Validate inputs.** `IncidentAlertController` verifies that `incidentId` and `assessmentId` are valid UUIDs. If not, return `INVALID_INPUT`.
2. **Load target incident and enforce terminal-state guard.** `IncidentLifecycleService` calls `IncidentRepository.findById(incidentId)`.
   - If no incident exists, return `INCIDENT_NOT_FOUND`.
   - If `incident.status` is terminal (`RESOLVED` or `CLOSED_FALSE_ALARM`), reject immediately with `INCIDENT_ALREADY_CLOSED`—late System-2 results never reopen or mutate closed incidents.
3. **Check idempotency for duplicate enrichment.** `IncidentLifecycleService` calls `IncidentRepository.findDeepEnrichmentByIncidentAndAssessment(incidentId, assessmentId)`.
   - If this exact `(incidentId, assessmentId)` enrichment is already attached, return `DeepEnrichmentAttachmentResult` with `actionTaken = NO_CHANGE` idempotently.
4. **Fetch System-2 result from Contamination Risk Intelligence.** `IncidentLifecycleService` calls **`Contamination Risk Intelligence.getDeepAnalysisResult(assessmentId)`** over the `Risk Predictions` interface.
   - If Contamination Risk Intelligence returns `RISK_ASSESSMENT_NOT_FOUND` or `DEEP_ANALYSIS_NOT_FOUND`, propagate that exact error code.
   - If Contamination Risk Intelligence is unreachable or times out, return `RISK_SERVICE_UNAVAILABLE`.
5. **Verify applicability and ordering.** `IncidentLifecycleService` verifies:
   - `enrichment.stationId` equals `incident.stationId` and `enrichment.status` equals `COMPLETED`. If the station mismatches or status is `PENDING`, `IN_PROGRESS`, or `FAILED`, return `ENRICHMENT_NOT_APPLICABLE`.
   - If the incident already has a newer attached `IncidentDeepEnrichment` (whose `completedAt` is strictly later than `enrichment.completedAt`), treat the out-of-order arrival as stale and return `actionTaken = NO_CHANGE` idempotently.
6. **Attach internal `IncidentDeepEnrichment` under optimistic concurrency.** `IncidentLifecycleService` maps `DeepAnalysisEnrichmentDetail` to an internal `IncidentDeepEnrichment` (`enrichmentId`, `incidentId`, `assessmentId`, `rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedLabTests`, `refinedActions` mapped from `refinedSopGuidance`, `analysisConfidence`, `analysisModelTag`, `completedAt`, `attachedAt`), saves it via `IncidentRepository.saveDeepEnrichment`, and updates `incident.latestEnrichmentId`, `incident.updatedAt`, and `incident.version` via `IncidentRepository.saveIncident`.
   - **Strict safety invariants enforced:** `attachDeepAnalysisEnrichment` never changes `incident.status`, never auto-closes an active incident, never downgrades `incident.peakRiskLevel`, never overwrites `verificationStatus` (`LAB_CONFIRMED` or `FALSE_ALARM`), never erases System-1 `recommendedLabTests` or `recommendedActions`, and never resets `openedAt` or unacknowledged-critical SLA escalation timers.
   - If `ContaminationIncident.version` changed concurrently (e.g., an operator resolved or acknowledged the incident in parallel), `IncidentRepository.saveIncident` fails cleanly with `CONCURRENT_MODIFICATION`.
7. **Return attachment result.** `IncidentAlertController` returns `DeepEnrichmentAttachmentResult` (`actionTaken = ENRICHMENT_ATTACHED`, `incidentId`, `assessmentId`, `IncidentDeepEnrichment`, `version`).

**Sibling flows on the same boundary.**
- **Operator acknowledgement and action logging (`acknowledgeIncident`, `logTreatmentAction`):** First loads the incident via `IncidentRepository.findById(incidentId)`, then calls **`Identity & Access Control.authorizeAction(actorSessionToken, ACKNOWLEDGE_AND_ACT_ON_ALERT, incident.stationId)`**—propagating `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, or `IDENTITY_SERVICE_UNAVAILABLE`. `acknowledgeIncident` transitions `OPEN -> ACKNOWLEDGED` (stopping the unacknowledged-critical SLA timer); `logTreatmentAction` appends a `TreatmentActionLog` and advances `OPEN` or `ACKNOWLEDGED` to `IN_PROGRESS`.
- **Confirmatory lab request (`requestLabVerification`):** Loads the incident, authorizes via **`Identity & Access Control.authorizeAction(actorSessionToken, REQUEST_LAB_VERIFICATION, incident.stationId)`**, and calls **`Lab Verification.enqueueVerificationRequest`** with `incidentId`, `stationId`, `stationName`, `isPrioritySite`, `riskLevel`, combined `recommendedLabTests`, `requestedByUserId`, and `flaggedAt`. Stores returned `requestId` as `labRequestId` and sets `labSyncStatus = ENQUEUED`.
- **Unacknowledged critical escalation sweep (`checkAndTriggerEscalations`):** `EscalationPolicyEngine.scanUnacknowledgedCriticalIncidents` queries `IncidentRepository.findUnacknowledgedCriticalBefore(cutoffTime)`, skips incidents that already have a `DISPATCHED` `UNACKNOWLEDGED_CRITICAL` `EscalationRecord`, persists an `EscalationRecord`, and calls **`Notification & Escalation Service.sendEscalationNotice`** with `escalationReason = UNACKNOWLEDGED_CRITICAL` and `unacknowledgedDurationMinutes`. Runs purely on `openedAt` and `status = OPEN` with zero dependency on System-2 enrichment.
- **Lab outcome synchronization (`syncLabOutcomes`):** Calls **`Lab Verification.getLabOutcomeByIncident(incidentId)`** (single incident) or **`Lab Verification.listCompletedOutcomes(recordedAfter, incidentIds)`** (batch sync). For each `LabOutcomeRecord`:
  - If `verdict` is `LAB_CONFIRMED`, updates `verificationStatus = LAB_CONFIRMED`, `labSyncStatus = OUTCOME_SYNCED`, `labOutcomeId`, `labReferenceNumber`, `labSummaryNotes`, and `labVerdictRecordedAt`, and notifies operators via **`Notification & Escalation Service.sendContaminationAlert`** with `verificationStatus = LAB_CONFIRMED`.
  - If `verdict` is `FALSE_ALARM`, updates `verificationStatus = FALSE_ALARM`, `labSyncStatus = OUTCOME_SYNCED`, `status = CLOSED_FALSE_ALARM`, `resolvedAt`, and leaves `publicAdvisorySummary = null` and `localizedAdvisorySummaries = null` so false alarms never appear as public contamination advisories.
- **Incident resolution (`resolveIncident`):** Authorizes via **`Identity & Access Control.authorizeAction(actorSessionToken, ACKNOWLEDGE_AND_ACT_ON_ALERT, incident.stationId)`**. If `cancelPendingLabRequest` is `true` and `labSyncStatus` is `ENQUEUED`, calls **`Lab Verification.cancelVerificationRequest(incidentId, reason)`** (if Lab Verification returns `OUTCOME_ALREADY_RECORDED`, aborts with `LAB_OUTCOME_ALREADY_FINALIZED` so the caller syncs the completed lab verdict first). Otherwise transitions the incident to `RESOLVED` with `resolutionSummary`, sanitized `publicAdvisorySummary`, and optional pre-validated `localizedAdvisorySummaries`.
- **Internal queries (`getIncidentDetail`, `listIncidents`):** Authorizes via **`Identity & Access Control.authorizeAction`** (`VIEW_ANALYTICS_AND_EXPORT` for Water Managers / Analytics & Reporting, or `ACKNOWLEDGE_AND_ACT_ON_ALERT` with station scope for Plant Operators), returning full internal incident views including System-1 snapshot fields and any attached `IncidentDeepEnrichment`.
- **Public status reads (`getPublicStationStatus`, `getMultiStationPublicStatus`, `listResolvedPublicAdvisories`):** Never call **Identity & Access Control**; `PublicStatusSanitizer` reads from `IncidentRepository`, unconditionally strips `deepAnalysisEnrichment` (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedLabTests`, `refinedActions`, `analysisConfidence`), `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, and all internal logs, and optionally projects pre-validated (`templateValidated = true`) `localizedPublicGuidance` or `localizedAdvisorySummaries` keyed by `PublicLanguageCode`.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (invalid UUID, empty `stationIds`, blank `actionDescription` or `publicAdvisorySummary`, unknown enum value, future `performedAt`, or `fromTimestamp > toTimestamp`) | Rejected immediately at `IncidentAlertController` with `INVALID_INPUT` or `INVALID_TIME_RANGE` before calling neighbouring components or modifying storage. |
| **Unauthorized caller, expired/revoked session, or out-of-scope station** (e.g., `LAB_TECHNICIAN` calling `acknowledgeIncident`, or `PLANT_OPERATOR` acting on an unassigned station) | `Identity & Access Control.authorizeAction` denies the request and Incident & Alert Management propagates the exact error (`SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, or `STATION_ACCESS_DENIED`). |
| **Identity & Access Control is temporarily unavailable** | All authenticated internal operations fail closed with `IDENTITY_SERVICE_UNAVAILABLE`. Automated `processRiskEvaluation`, `attachDeepAnalysisEnrichment`, `checkAndTriggerEscalations`, `syncLabOutcomes`, and login-free `Public Status` reads continue operating uninterrupted. |
| **Station & Telemetry Registry or Contamination Risk Intelligence is unavailable during `processRiskEvaluation`** | Fails cleanly with `STATION_SERVICE_UNAVAILABLE` or `RISK_SERVICE_UNAVAILABLE` without creating partial or uncontextualized incident records. Existing active incidents remain fully operable. |
| **System-2 deep analysis unavailable, timed out, or failed in Contamination Risk Intelligence** | Has **zero impact** on System-1 incident creation, `< 1 minute` operator alert dispatch, immediate `PRIORITY_SITE_ALERT` escalation, or `UNACKNOWLEDGED_CRITICAL` SLA timers. `attachDeepAnalysisEnrichment` fails cleanly with `RISK_SERVICE_UNAVAILABLE` (if unreachable) or `ENRICHMENT_NOT_APPLICABLE` (if `status = FAILED` / `PENDING` / `IN_PROGRESS`), leaving the active incident intact. |
| **Late or post-closure System-2 enrichment** (`attachDeepAnalysisEnrichment` invoked after the incident transitioned to `RESOLVED` or `CLOSED_FALSE_ALARM`) | Rejected immediately with `INCIDENT_ALREADY_CLOSED`. Closed incidents are never reopened, altered, or mutated by delayed background enrichment. |
| **Duplicate or out-of-order System-2 enrichment** (same `(incidentId, assessmentId)` retried, or an older assessment's enrichment arrives after a newer enrichment was already attached) | Returns `DeepEnrichmentAttachmentResult` with `actionTaken = NO_CHANGE` idempotently without overwriting the newer enrichment, altering `version`, or triggering duplicate alerts. |
| **Mismatched or incomplete System-2 enrichment** (`enrichment.stationId != incident.stationId`, or `enrichment.status` is not `COMPLETED`) | Rejected cleanly with `ENRICHMENT_NOT_APPLICABLE` without modifying the incident or persisting invalid cross-station diagnostics. |
| **Repeated System-1 risk evaluations for the same ongoing contamination episode** | `IncidentRepository.findActiveByStationId` ensures at most one active incident exists per station. Re-evaluating the same `assessmentId` returns `NO_CHANGE` idempotently; newer assessments update the active incident's System-1 snapshot fields rather than flooding operators with duplicate alerts. |
| **Notification & Escalation Service is unavailable or returns `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, or `DELIVERY_FAILED`** | The `ContaminationIncident` (and any `EscalationRecord`) is persisted first and marked `alertDeliveryStatus = DELIVERY_FAILED` or `deliveryStatus = DELIVERY_FAILED`. The incident stays `OPEN` in operator/manager views and `checkAndTriggerEscalations` can retry failed escalations using the same deterministic `deduplicationKey`. |
| **Duplicate `requestLabVerification` call** (operator clicks twice or retries after timeout) | If `incident.labSyncStatus` is already `ENQUEUED` or `OUTCOME_SYNCED` (or **Lab Verification** returns `DUPLICATE_ACTIVE_REQUEST`), `IncidentLifecycleService` returns `LAB_VERIFICATION_ALREADY_REQUESTED` without duplicating lab queue items. |
| **Lab Verification is temporarily unavailable during `requestLabVerification`, `syncLabOutcomes`, or `resolveIncident` (with cancellation)** | Returns `LAB_SERVICE_UNAVAILABLE` without corrupting the incident's `labSyncStatus` or losing operator action logs. Subsequent `syncLabOutcomes` sweeps automatically catch up using `recordedAfter`. |
| **Operator attempts to resolve an incident and cancel a lab request that a chemist just completed** | `Lab Verification.cancelVerificationRequest` returns `OUTCOME_ALREADY_RECORDED`. `IncidentLifecycleService` translates this to `LAB_OUTCOME_ALREADY_FINALIZED` so the formal BIS IS 10500 verdict is synced via `syncLabOutcomes` before closure. |
| **Invalid lifecycle transitions** (e.g., acknowledging an already `ACKNOWLEDGED` or `RESOLVED` incident, or logging treatment actions on a `CLOSED_FALSE_ALARM` incident) | `IncidentLifecycleService` rejects invalid transitions with `INVALID_STATE_TRANSITION` or `INCIDENT_ALREADY_CLOSED` without mutating historical records. |
| **Concurrent modifications** (e.g., two operators acknowledging or resolving simultaneously, `syncLabOutcomes` racing with `resolveIncident`, or `attachDeepAnalysisEnrichment` racing with `resolveIncident`) | `IncidentRepository` checks `ContaminationIncident.version` on every save. The first commit succeeds and increments `version`; the conflicting write fails cleanly with `CONCURRENT_MODIFICATION` so the caller reloads the latest state. |
| **Priority-site incident is acknowledged quickly vs. unacknowledged `CRITICAL` incident** | Priority-site alerts trigger `PRIORITY_SITE_ALERT` immediately on `SYSTEM_1_FAST` upon opening regardless of operator acknowledgement speed (PRD FR 8). Non-priority `CRITICAL` incidents only trigger `UNACKNOWLEDGED_CRITICAL` if still in `OPEN` status past `criticalAckTimeoutMinutes`; acknowledging the alert transitions status to `ACKNOWLEDGED` and suppresses the timeout escalation. |
| **Public Water Safety Portal queries a station with no active incident, only `CLOSED_FALSE_ALARM` history, or unvalidated localized text** | `getPublicStationStatus` returns `hasActiveIncident = false`, `verificationStatus = NONE`, and null guidance. `listResolvedPublicAdvisories` excludes `CLOSED_FALSE_ALARM` incidents. `PublicStatusSanitizer` unconditionally strips all `IncidentDeepEnrichment` and model provenance fields and only exposes `LocalizedPublicText` entries where `templateValidated = true`. |

---

## 7. Design Decisions

### Decoupling immediate System-1 alert dispatch from asynchronous System-2 enrichment
Public-health contamination warnings must reach plant operators and priority-site managers within one minute of anomalous telemetry arriving (HLD Performance NFR). Dispatching `sendContaminationAlert` and `PRIORITY_SITE_ALERT` immediately upon receiving a `SYSTEM_1_FAST` assessment—without waiting for System-2 regional correlation or multi-window root-cause attribution—guarantees sub-minute alerting even when System-2 experiences latency spikes or partial outages.

### Additive, non-destructive System-2 enrichment with strict safety invariants
Asynchronous System-2 findings (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `refinedActions`) provide high-value investigative context for operators and Water Managers, but they are strictly advisory relative to incident safety state. Enforcing hard invariants in `attachDeepAnalysisEnrichment`—never auto-closing an active incident, never downgrading `peakRiskLevel`, never overwriting formal BIS IS 10500 `LAB_CONFIRMED` or `FALSE_ALARM` verdicts, never resetting SLA escalation timers, and rejecting updates on terminal incidents (`INCIDENT_ALREADY_CLOSED`)—prevents background analytics from ever weakening operational accountability or statutory lab authority.

### Single active incident per station prevents alert fatigue
A sustained contamination episode can produce dozens of consecutive elevated `RiskAssessment` snapshots from **Contamination Risk Intelligence**. Enforcing at most one active (non-terminal) `ContaminationIncident` per `stationId` consolidates repeated elevated assessments into a single trackable incident, updating `riskLevel`, `peakRiskLevel`, and System-1 forecast snapshots while re-notifying operators only when severity escalates or formal lab confirmation arrives.

### Persist-before-notify preserves incident visibility during notification outages
`ContaminationIncident` and `EscalationRecord` entries are always persisted in `IncidentRepository` before invoking **Notification & Escalation Service** (`sendContaminationAlert` / `sendEscalationNotice`). If outbound SMS/email delivery fails or a newly registered station lacks a routing rule, the incident still appears in operator dashboards and **Analytics & Reporting** with `alertDeliveryStatus = DELIVERY_FAILED`, and deterministic `deduplicationKey` values allow safe retries without duplicate alert storms (HLD Reliability NFR).

### Strict trust-boundary projection via `PublicStatusSanitizer`
Incident & Alert Management serves both authenticated internal oversight (**Analytics & Reporting** via `Incident Records`) and unauthenticated citizens (**Public Water Safety Portal** via `Public Status`). Isolating all public read projections inside `PublicStatusSanitizer` guarantees at a single architectural checkpoint that internal `deepAnalysisEnrichment` (`rootCauseHypotheses`, `correlatedStationIds`, `regionalCorrelationSummary`, `enrichedExplanation`, `refinedLabTests`, `refinedActions`, `analysisConfidence`), model provenance (`modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`), internal `userId` references, operator `acknowledgementNote` fields, `TreatmentActionLog` entries, `EscalationRecord` entries, `resolutionSummary` notes, and `CLOSED_FALSE_ALARM` records can never leak across the public trust boundary, while safely projecting pre-validated citizen-safe localized guidance and advisory summaries keyed by `PublicLanguageCode` (HLD Security NFR, PRD FR 14–15).

### Pull-based integration with Contamination Risk Intelligence and Lab Verification
Matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Incident & Alert Management depends on **Contamination Risk Intelligence** (`Risk Predictions`) and **Lab Verification** (`Confirmatory Testing`), while neither upstream component depends back on Incident & Alert Management. Pulling System-1 risk evaluations (`processRiskEvaluation`), System-2 deep analysis enrichments (`attachDeepAnalysisEnrichment`), and completed BIS IS 10500 outcomes (`syncLabOutcomes`) keeps the backend dependency graph strictly acyclic and resilient to transient network partitions.

### Snapshotting station metadata, System-1 forecasts, and recommendations at incident creation
When an incident opens, `ContaminationIncident` captures a snapshot of `stationCode`, `stationName`, `isPrioritySite`, `prioritySiteType`, `predictedTimeToBreachMinutes`, `projectedBreachParameter`, `confidenceScore`, `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`, `safetyFloorOverrideApplied`, `plainLanguageSummary`, `localizedPublicGuidance`, `recommendedLabTests`, and `recommendedActions`. This avoids repeated cross-component lookups during operator triage, guarantees that later station edits or model promotions/rollbacks do not retroactively rewrite what triggered a historical incident, and keeps `Incident Records` self-contained for regulatory exports in **Analytics & Reporting**.

### Non-destructive lifecycle transitions and immutable audit trails
Incidents never hard-delete; they transition strictly to terminal states (`RESOLVED` or `CLOSED_FALSE_ALARM`), while `TreatmentActionLog` and `EscalationRecord` entries are append-only. Preserving the complete chronological chain—from initial System-1 *AI-Predicted* warning and optional System-2 diagnostic enrichment, through operator acknowledgement, containment actions, priority escalations, and BIS IS 10500 *Lab-Confirmed* verdict to final resolution—provides an unbroken regulatory audit trail for district and state water authorities (PRD FR 9, FR 10).
