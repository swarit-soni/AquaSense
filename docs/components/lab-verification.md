# Low-Level Design: Lab Verification

**System:** AquaSense  
**Component:** Lab Verification  
**Version:** 1.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [Identity & Access Control](identity-access-control.md)

---

## 1. Overview and Scope

**Responsibility.** Lab Verification manages the prioritized confirmatory water testing queue for flagged contamination alerts and records formal BIS IS 10500 laboratory outcomes to classify alerts as confirmed contamination (`LAB_CONFIRMED`) or false alarms (`FALSE_ALARM`).

**In scope.**
- Accepting confirmatory testing requests for contamination alerts flagged by **Incident & Alert Management**, capturing a snapshot of the alert's station context, priority-site status, predicted risk level, and recommended confirmatory tests.
- Computing and maintaining a deterministic priority order for the open lab testing queue so priority sites (such as schools and anganwadis), higher contamination risk levels, and longer-waiting samples are surfaced first (PRD FR 5).
- Tracking physical water sample progress through non-destructive workflow states (`QUEUED`, `SAMPLE_COLLECTED`, `IN_TESTING`, `COMPLETED`, `CANCELLED`).
- Recording formal BIS IS 10500 confirmatory test parameter measurements and a final verification verdict (`LAB_CONFIRMED` or `FALSE_ALARM`) by authenticated `LAB_TECHNICIAN` users (PRD FR 6).
- Providing query operations so **Incident & Alert Management** can retrieve verification status and completed BIS IS 10500 lab outcomes by incident or request identifier.

**Out of scope.**
- Creating, acknowledging, escalating, or closing contamination alerts, and logging plant-side treatment or containment actions (owned by **Incident & Alert Management**).
- Registering Water Quality Monitoring Stations, validating live sensor telemetry, isolating probe faults, or managing master station threshold profiles (owned by **Station & Telemetry Registry**).
- Detecting abnormal water quality patterns, forecasting contamination risk, or generating recommended confirmatory test lists (owned by **Contamination Risk Intelligence**).
- User authentication, account lifecycle, and role assignment (owned by **Identity & Access Control**).
- Alert routing, notification delivery, manager analytics exports, and login-free public views (owned by **Notification & Escalation Service**, **Analytics & Reporting**, and **Public Water Safety Portal**).
- Technology stack, database schema, transport protocol, or external Laboratory Information Management System (LIMS) integration choices.

**Depends on.**
- **Identity & Access Control** via the `Auth & Roles` interface (`authorizeAction`).

As defined in [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Lab Verification has **no other required interfaces**. **Incident & Alert Management** depends on Lab Verification via the `Confirmatory Testing` interface to enqueue requests and retrieve completed outcomes; Lab Verification does not call back into Incident & Alert Management or any other domain component.

---

## 2. Internal Structure

Inside Lab Verification, work is separated into five focused parts so interface validation, workflow orchestration, queue prioritization, BIS IS 10500 compliance checks, and persistence can each evolve independently.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **LabVerificationController** | Front desk for the `Confirmatory Testing` interface. Receives inter-component requests from Incident & Alert Management and authenticated requests from Lab Technicians, validates input presence and structure, delegates to `LabVerificationService`, and returns structured results or named errors. | `enqueueVerificationRequest`, `getTestingQueue`, `getVerificationRequest`, `updateSampleStatus`, `recordLabOutcome`, `cancelVerificationRequest`, `getLabOutcomeByIncident`, `listCompletedOutcomes` |
| **LabVerificationService** | Core workflow coordinator. Enforces authorization via Identity & Access Control (`Auth & Roles`), prevents duplicate active requests per incident, enforces valid sample lifecycle transitions, coordinates priority calculation and BIS IS 10500 validation, and finalizes immutable outcomes. | `createRequest`, `fetchPrioritizedQueue`, `fetchRequestDetails`, `transitionSampleStatus`, `submitLabOutcome`, `cancelRequest`, `fetchOutcomeForIncident`, `fetchCompletedOutcomes` |
| **QueuePrioritizer** | Focused domain policy engine. Computes a deterministic priority score and sorts open verification requests so priority sites (schools, anganwadis), higher predicted risk levels, and older unverified alerts appear first. | `computePriorityScore`, `sortOpenRequests` |
| **BisComplianceValidator** | Focused domain validation engine. Verifies that recorded BIS IS 10500 parameter measurements are physically plausible, carry valid reference limits and units, accurately flag acceptable-limit compliance, and include required chemist justification if the verdict contradicts individual parameter flags. | `validateParameterResults`, `evaluateStandardCompliance`, `validateVerdictConsistency` |
| **LabVerificationRepository** | Filing clerk for all Lab Verification data. The only part that reads or writes `VerificationRequest`, `LabOutcome`, and `BisParameterResult` records, enforcing one active request per `incidentId`, optimistic concurrency checks, and outcome immutability. | `saveRequest`, `findRequestById`, `findActiveRequestByIncidentId`, `findOpenRequests`, `saveOutcomeWithParameters`, `findOutcomeByRequestId`, `findOutcomeByIncidentId`, `findCompletedOutcomes` |

**Request flow.** Every call enters through `LabVerificationController`, which checks input completeness and shape before delegating to `LabVerificationService`. For Lab Technician operations (`getTestingQueue`, `getVerificationRequest`, `updateSampleStatus`, `recordLabOutcome`), `LabVerificationService` invokes `authorizeAction` on **Identity & Access Control** (`Auth & Roles`) before reading or mutating lab data. `LabVerificationService` then uses `QueuePrioritizer` to rank open requests, `BisComplianceValidator` to validate formal test results, and `LabVerificationRepository` to persist or query records. No other part touches persistent storage directly.

---

## 3. Operation Contracts

All operations below are exposed under the `Confirmatory Testing` provided interface. Every error is a named, expected outcome so calling components and clients can handle failures deterministically.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **enqueueVerificationRequest** | `incidentId` (UUID), `stationId` (UUID), `stationName` (String), `isPrioritySite` (Boolean), `riskLevel` (Enum: `RiskLevel`), `recommendedTests` (List\<String\>, optional), `requestedByUserId` (UUID, optional), `flaggedAt` (DateTime) | Created `VerificationRequestSummary` (`requestId`, `incidentId`, `stationId`, `stationName`, `isPrioritySite`, `riskLevel`, `status`, `priorityScore`, `recommendedTests`, `flaggedAt`) | `INVALID_INPUT`, `DUPLICATE_ACTIVE_REQUEST` |
| **getTestingQueue** | `sessionToken` (String), `statusFilter` (List\<Enum: `VerificationStatus`\>, optional — defaults to `QUEUED`, `SAMPLE_COLLECTED`, `IN_TESTING`), `prioritySiteOnly` (Boolean, optional), `riskLevelFilter` (Enum: `RiskLevel`, optional) | Ordered `List<VerificationRequestSummary>` ranked highest to lowest priority by `QueuePrioritizer` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `AUTH_SERVICE_UNAVAILABLE` |
| **getVerificationRequest** | `sessionToken` (String), `requestId` (UUID) | `VerificationRequestDetail` containing the full `VerificationRequest` fields plus `LabOutcomeRecord` (and its `List<BisParameterResult>`) if `status` is `COMPLETED` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `REQUEST_NOT_FOUND`, `AUTH_SERVICE_UNAVAILABLE` |
| **updateSampleStatus** | `sessionToken` (String), `requestId` (UUID), `newStatus` (Enum: `VerificationStatus` — `SAMPLE_COLLECTED` or `IN_TESTING`), `sampleCode` (String, optional — required when transitioning to `SAMPLE_COLLECTED`), `collectedAt` (DateTime, optional), `notes` (String, optional) | Updated `VerificationRequestSummary` including `assignedTechnicianId`, `sampleCode`, `status`, and `updatedAt` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `REQUEST_NOT_FOUND`, `INVALID_STATE_TRANSITION`, `CONCURRENT_MODIFICATION`, `AUTH_SERVICE_UNAVAILABLE` |
| **recordLabOutcome** | `sessionToken` (String), `requestId` (UUID), `verdict` (Enum: `LabVerdict`), `labReferenceNumber` (String), `testedAt` (DateTime), `parameterResults` (List\<`BisParameterInput`\> with `parameterName`, `measuredValue`, `unit`, `bisAcceptableLimit`, `bisPermissibleLimit` optional), `summaryNotes` (String) | Finalized `LabOutcomeRecord` (`outcomeId`, `requestId`, `incidentId`, `stationId`, `verdict`, `labReferenceNumber`, `verifiedByUserId`, `testedAt`, `recordedAt`, `parameterResults`, `summaryNotes`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `REQUEST_NOT_FOUND`, `OUTCOME_ALREADY_RECORDED`, `INVALID_STATE_TRANSITION`, `INVALID_BIS_PARAMETERS`, `CONCURRENT_MODIFICATION`, `AUTH_SERVICE_UNAVAILABLE` |
| **cancelVerificationRequest** | `incidentId` (UUID), `reason` (String) | Updated `VerificationRequestSummary` with `status` set to `CANCELLED` | `INVALID_INPUT`, `REQUEST_NOT_FOUND`, `OUTCOME_ALREADY_RECORDED`, `INVALID_STATE_TRANSITION` |
| **getLabOutcomeByIncident** | `incidentId` (UUID) | `IncidentVerificationResult` containing `requestId`, `incidentId`, `status` (`VerificationStatus`), and optional `LabOutcomeRecord` (populated when `status` is `COMPLETED`) | `INVALID_INPUT`, `REQUEST_NOT_FOUND` |
| **listCompletedOutcomes** | `recordedAfter` (DateTime, optional), `incidentIds` (List\<UUID\>, optional) | `List<LabOutcomeRecord>` ordered chronologically by `recordedAt` ascending | `INVALID_INPUT` |

**Caller usage notes.**
- **Incident & Alert Management** calls `enqueueVerificationRequest` when an operator requests confirmatory lab testing or a critical alert is flagged, `cancelVerificationRequest` if an unverified alert is superseded or invalidated before lab completion, and `getLabOutcomeByIncident` or `listCompletedOutcomes` to retrieve formal BIS IS 10500 outcomes (`LAB_CONFIRMED` or `FALSE_ALARM`) and update incident status.
- Authenticated **Lab Technicians** (`LAB_TECHNICIAN`) call `getTestingQueue`, `getVerificationRequest`, `updateSampleStatus`, and `recordLabOutcome`. Each of these operations is authorized via **Identity & Access Control**'s `authorizeAction` using `ActionType` = `RECORD_LAB_OUTCOME`.

---

## 4. Data Model

Lab Verification owns confirmatory testing queue requests, finalized BIS IS 10500 lab outcomes, and individual parameter measurements. All types below are conceptual.

### 4.1 VerificationRequest

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the confirmatory testing request |
| `incidentId` | UUID | Opaque reference to the contamination alert in Incident & Alert Management |
| `stationId` | UUID | Opaque reference to the WQMS station in Station & Telemetry Registry |
| `stationName` | String | Snapshot of the station's display name at enqueue time for lab queue presentation |
| `isPrioritySite` | Boolean | Snapshot indicating whether the station serves a priority site (e.g., school or anganwadi) |
| `riskLevel` | Enum | `RiskLevel`: `CRITICAL`, `HIGH`, `MODERATE`, `LOW` snapshot at enqueue time |
| `recommendedTests` | List\<String\> | Recommended confirmatory tests supplied when the alert was flagged; defaults to standard BIS IS 10500 core panel if omitted |
| `priorityScore` | Number | Deterministic numeric score computed by `QueuePrioritizer` for ordering the open queue |
| `status` | Enum | `VerificationStatus`: `QUEUED`, `SAMPLE_COLLECTED`, `IN_TESTING`, `COMPLETED`, `CANCELLED` |
| `sampleCode` | String | Optional physical sample tracking label recorded when the water sample is collected |
| `collectedAt` | DateTime | Optional timestamp recording when the physical water sample was collected |
| `sampleNotes` | String | Optional field or lab handling remarks recorded during sample collection or testing |
| `requestedByUserId` | UUID | Optional opaque reference to the `UserAccount.id` of the operator who requested verification |
| `assignedTechnicianId` | UUID | Optional opaque reference to the `UserAccount.id` of the `LAB_TECHNICIAN` handling or completing the request |
| `cancellationReason` | String | Optional explanation recorded if the request transitions to `CANCELLED` |
| `flaggedAt` | DateTime | Timestamp when the contamination alert was flagged for confirmatory testing |
| `createdAt` | DateTime | When the verification request record was created |
| `updatedAt` | DateTime | When the verification request was last modified |
| `version` | Number | Optimistic concurrency version incremented on every state transition |

### 4.2 LabOutcome

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the formal BIS IS 10500 lab outcome |
| `requestId` | UUID | Reference to `VerificationRequest.id` (strictly 1-to-1 with a `COMPLETED` request) |
| `incidentId` | UUID | Reference to `VerificationRequest.incidentId` to support direct outcome queries by incident |
| `stationId` | UUID | Reference to `VerificationRequest.stationId` |
| `verdict` | Enum | `LabVerdict`: `LAB_CONFIRMED` or `FALSE_ALARM` |
| `labReferenceNumber` | String | Official district, block, or sub-divisional lab register/report number for regulatory traceability |
| `verifiedByUserId` | UUID | Opaque reference to the `UserAccount.id` of the `LAB_TECHNICIAN` who signed off the outcome |
| `testedAt` | DateTime | Timestamp when the laboratory analysis was performed |
| `recordedAt` | DateTime | Timestamp when the outcome was finalized in AquaSense |
| `summaryNotes` | String | Plain-language chemist summary of findings and justification for the verdict |

### 4.3 BisParameterResult

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the individual parameter measurement |
| `outcomeId` | UUID | Reference to `LabOutcome.id` |
| `parameterName` | String | Standardized BIS IS 10500 parameter name (e.g., `pH`, `turbidity`, `dissolved_oxygen`, `total_coliform`, `e_coli`, `tds`, `residual_chlorine`, `nitrate`) |
| `measuredValue` | Number | Quantitative laboratory measurement value |
| `unit` | String | Standard measurement unit (e.g., `pH units`, `NTU`, `mg/L`, `MPN/100mL`) |
| `bisAcceptableLimit` | Number | BIS IS 10500 acceptable limit applicable to the parameter at testing time |
| `bisPermissibleLimit` | Number | Optional BIS IS 10500 permissible limit in the absence of an alternate source |
| `withinAcceptableLimit` | Boolean | Computed compliance indicator (`true` if `measuredValue` satisfies `bisAcceptableLimit`, `false` otherwise) |

### 4.4 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **VerificationStatus** | `QUEUED`, `SAMPLE_COLLECTED`, `IN_TESTING`, `COMPLETED`, `CANCELLED` | Lifecycle state of a `VerificationRequest`. `COMPLETED` and `CANCELLED` are terminal states. |
| **LabVerdict** | `LAB_CONFIRMED`, `FALSE_ALARM` | Formal BIS IS 10500 conclusion recorded by a `LAB_TECHNICIAN` to confirm contamination or close a false alarm. |
| **RiskLevel** | `CRITICAL`, `HIGH`, `MODERATE`, `LOW` | Predicted contamination risk severity carried from the flagged alert to inform queue prioritization. |

---

## 5. Main Flow: Record Formal BIS IS 10500 Lab Outcome (`recordLabOutcome`)

`recordLabOutcome` is the primary operation of Lab Verification, turning an open *AI-Predicted* contamination warning into a formal, auditable BIS IS 10500 verdict.

1. **Validate input shape.** `LabVerificationController` verifies that `sessionToken`, `requestId`, `verdict` (`LAB_CONFIRMED` or `FALSE_ALARM`), `labReferenceNumber`, `testedAt`, `summaryNotes`, and a non-empty `parameterResults` list are present and well-formed, and that `testedAt` is not in the future. If any check fails, return `INVALID_INPUT`.
2. **Load the verification request.** `LabVerificationService` calls `LabVerificationRepository.findRequestById(requestId)` to retrieve the target `VerificationRequest`. If no record exists, return `REQUEST_NOT_FOUND`.
3. **Authorize the lab technician via Identity & Access Control.** `LabVerificationService` calls **Identity & Access Control**'s `Auth & Roles` operation `authorizeAction(sessionToken, action: RECORD_LAB_OUTCOME, stationId: request.stationId)`.
   - If **Identity & Access Control** returns `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, or `STATION_ACCESS_DENIED`, `LabVerificationService` aborts immediately and returns that exact error code to the caller.
   - If **Identity & Access Control** is unreachable or fails unexpectedly, `LabVerificationService` fails closed and returns `AUTH_SERVICE_UNAVAILABLE`.
   - On success, `LabVerificationService` receives `AuthorizationResult` (`allowed: true`, `userId`, `role`, `assignedStationIds`).
4. **Verify request lifecycle state.** `LabVerificationService` checks `request.status`:
   - If `status` is `COMPLETED`, return `OUTCOME_ALREADY_RECORDED`.
   - If `status` is `CANCELLED`, return `INVALID_STATE_TRANSITION`.
   - If `status` is `QUEUED`, `SAMPLE_COLLECTED`, or `IN_TESTING`, the request is eligible for outcome recording.
5. **Validate BIS IS 10500 parameters and verdict consistency.** `LabVerificationService` passes `parameterResults`, `verdict`, and `summaryNotes` to `BisComplianceValidator`:
   - `validateParameterResults` checks that parameter names and units are non-empty, no duplicate parameter names appear in the same submission, physical bounds are valid (such as `pH` within 0–14 and non-negative turbidity, TDS, or microbial counts), and `bisAcceptableLimit` is valid.
   - `evaluateStandardCompliance` computes `withinAcceptableLimit` for each `BisParameterResult`.
   - `validateVerdictConsistency` checks whether the technician's `verdict` aligns with the computed parameter compliance flags; if a technician marks `FALSE_ALARM` despite a parameter breaching its acceptable limit (or `LAB_CONFIRMED` despite all measured parameters passing), `summaryNotes` must contain an explicit explanation. Any validation failure returns `INVALID_BIS_PARAMETERS`.
6. **Persist outcome and complete request atomically.** `LabVerificationService` constructs the immutable `LabOutcome` (stamping `verifiedByUserId` with `AuthorizationResult.userId` and `recordedAt` with the current timestamp) and its `BisParameterResult` records, sets `VerificationRequest.status` to `COMPLETED`, records `assignedTechnicianId` if unset, increments `version`, and calls `LabVerificationRepository.saveOutcomeWithParameters(request, outcome, parameterResults)`. If another update modified `request.version` concurrently, the repository rejects the write and `LabVerificationService` returns `CONCURRENT_MODIFICATION`.
7. **Return finalized outcome.** `LabVerificationController` returns the `LabOutcomeRecord` to the caller. **Incident & Alert Management** subsequently retrieves this outcome via `getLabOutcomeByIncident` or `listCompletedOutcomes` under the `Confirmatory Testing` interface to update the incident's verification status to *Lab-Confirmed* or *False Alarm*.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (blank `sessionToken`, invalid UUID, unknown `LabVerdict` or `RiskLevel`, empty `parameterResults`, blank `labReferenceNumber`, or future `testedAt`) | Rejected immediately at `LabVerificationController` with `INVALID_INPUT` before any authorization call or repository read/write occurs. |
| **Duplicate enqueue for an already active incident** (e.g., network retry or second operator clicking "Request Lab Testing" for the same alert) | `LabVerificationRepository.findActiveRequestByIncidentId(incidentId)` detects an existing request in `QUEUED`, `SAMPLE_COLLECTED`, `IN_TESTING`, or `COMPLETED` state and refuses the duplicate with `DUPLICATE_ACTIVE_REQUEST`. The queue never accumulates duplicate entries for the same alert. |
| **Unauthorized caller attempting to view queue or record outcomes** (e.g., `PLANT_OPERATOR` or `WATER_MANAGER` calling `getTestingQueue` or `recordLabOutcome`) | **Identity & Access Control** (`authorizeAction` with `RECORD_LAB_OUTCOME`) denies the request with `FORBIDDEN_ROLE`. Lab Verification propagates `FORBIDDEN_ROLE` without exposing queue items or modifying state. |
| **Expired/revoked session or disabled technician account** | `authorizeAction` returns `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, or `ACCOUNT_DISABLED`. Lab Verification propagates the exact error code so the client prompts re-authentication. |
| **Station-scoped lab technician accessing an out-of-scope station** | `getTestingQueue` filters returned open requests to `AuthorizationResult.assignedStationIds` whenever that list is non-empty. Direct operations (`getVerificationRequest`, `updateSampleStatus`, `recordLabOutcome`) pass `request.stationId` to `authorizeAction`, which returns `STATION_ACCESS_DENIED` if out of scope. |
| **Identity & Access Control is unavailable** | Lab Verification fails closed on all authenticated technician operations and returns `AUTH_SERVICE_UNAVAILABLE`. No queue contents are returned and no outcomes are recorded without verified authorization. |
| **Attempt to overwrite an already finalized BIS IS 10500 outcome** | `LabVerificationService` detects `request.status == COMPLETED` (and `LabVerificationRepository` enforces 1-to-1 outcome uniqueness per request) and returns `OUTCOME_ALREADY_RECORDED`. Finalized lab records remain immutable. |
| **Two lab technicians concurrently updating or finalizing the same request** | `LabVerificationRepository` checks `VerificationRequest.version` on write. The first commit succeeds and increments `version`; the second fails with `CONCURRENT_MODIFICATION` so the second technician reloads the latest state rather than silently overwriting work. |
| **Invalid or implausible BIS IS 10500 measurements** (e.g., `pH` of 19, negative turbidity, duplicate parameter entries, or unexplained contradiction between parameter breaches and `FALSE_ALARM`) | `BisComplianceValidator` rejects the payload with `INVALID_BIS_PARAMETERS` before any persistence occurs, preserving the integrity of regulatory lab records. |
| **Incident cancelled while sample is in queue vs. already completed** | `cancelVerificationRequest` transitions `QUEUED`, `SAMPLE_COLLECTED`, or `IN_TESTING` requests to `CANCELLED` (preserving the record for audit). If a formal outcome has already been recorded (`COMPLETED`), cancellation is refused with `OUTCOME_ALREADY_RECORDED`. Conversely, attempting to update or record an outcome on a `CANCELLED` request returns `INVALID_STATE_TRANSITION`. |
| **Enqueue request arrives with empty `recommendedTests`** | Rather than blocking an urgent contamination alert from reaching the lab queue, `LabVerificationService` populates `recommendedTests` with the standard BIS IS 10500 core screening panel (`pH`, `turbidity`, `dissolved_oxygen`, `total_coliform`) and enqueues the request normally. |
| **Querying `getLabOutcomeByIncident` before testing is finished** | Returns `IncidentVerificationResult` with the current non-terminal `status` (`QUEUED`, `SAMPLE_COLLECTED`, or `IN_TESTING`) and an empty/absent `LabOutcomeRecord`, allowing Incident & Alert Management to display live verification progress without treating pending tests as errors. |

---

## 7. Design Decisions

### Acyclic unidirectional boundary with Incident & Alert Management
In [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), **Incident & Alert Management** depends on **Lab Verification** via `Confirmatory Testing`, while Lab Verification has no dependency back on Incident & Alert Management. Rather than pushing callbacks directly into Incident & Alert Management, Lab Verification exposes `getLabOutcomeByIncident` and `listCompletedOutcomes` so Incident & Alert Management pulls verified outcomes cleanly. This keeps the backend dependency graph strictly acyclic and prevents circular availability failures between alert management and laboratory verification.

### Snapshotting station and risk context at enqueue time
`VerificationRequest` stores `stationName`, `isPrioritySite`, `riskLevel`, and `recommendedTests` supplied by Incident & Alert Management when the request is enqueued, instead of querying **Station & Telemetry Registry** or **Contamination Risk Intelligence** on every queue load. This enforces the single-dependency boundary (`Auth & Roles` only), keeps lab queue loading fast under low-bandwidth regional network conditions, and preserves an exact historical record of the risk context that prompted confirmatory testing.

### Immutable BIS IS 10500 outcomes for regulatory auditability
Once a `LabOutcome` and its `BisParameterResult` entries are finalized, they cannot be overwritten or deleted (`OUTCOME_ALREADY_RECORDED`), and cancelled requests transition to `CANCELLED` rather than being deleted. Because formal BIS IS 10500 outcomes govern *Lab-Confirmed* public water safety advisories and regulatory exports, immutable, technician-attributed records (`verifiedByUserId`, `labReferenceNumber`, `recordedAt`) guarantee an unbroken audit trail.

### Dedicated `QueuePrioritizer` for public-health-first ordering
Ranking open confirmatory tests is isolated in `QueuePrioritizer` rather than embedded in repository queries or controller logic. Priority sites (schools and anganwadis) and `CRITICAL` risk predictions always receive top priority, while queue wait time (`flaggedAt`) gradually elevates older requests so lower-risk samples do not starve indefinitely. Isolating this policy allows health authorities to tune prioritization weights without touching workflow or storage logic.

### Flexible sample-tracking transitions for offline regional labs
District and block water testing laboratories perform physical sampling and chemical analysis offline and often enter results in batches over variable connectivity. While `VerificationRequest` supports `QUEUED -> SAMPLE_COLLECTED -> IN_TESTING -> COMPLETED` for full chain-of-custody tracking, `recordLabOutcome` deliberately permits direct completion from `QUEUED` or `SAMPLE_COLLECTED`. This ensures field connectivity gaps never delay recording a confirmed contamination verdict.

### Fail-closed authorization delegated exclusively to Identity & Access Control
Lab Verification stores no user credentials, roles, or session state. Every Lab Technician operation delegates to **Identity & Access Control**'s `authorizeAction` (`RECORD_LAB_OUTCOME`) and fails closed (`AUTH_SERVICE_UNAVAILABLE`) if Identity & Access Control cannot be reached. This guarantees that role revocations or disabled accounts take immediate effect and prevents unauthorized actors from altering formal water safety outcomes.
