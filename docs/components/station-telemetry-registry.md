# Low-Level Design: Station & Telemetry Registry

**System:** AquaSense  
**Component:** Station & Telemetry Registry  
**Version:** 1.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [identity-access-control.md](identity-access-control.md) | [notification-escalation-service.md](notification-escalation-service.md)

---

## 1. Overview and Scope

**Responsibility.** Station & Telemetry Registry manages Water Quality Monitoring Station (WQMS) registrations, BIS IS 10500 reference limits, and validated sensor measurements while detecting offline stations and invalid or flatlined sensor probes.

**In scope.**
- System Admin registration and editing of WQMS profiles, including location details, water source type, priority-site status (such as schools or anganwadis), monitored parameters, expected reporting intervals, and BIS IS 10500 reference limits (`MANAGE_STATIONS`, PRD FR 11).
- Automated ingestion of timestamped sensor telemetry (`pH`, `turbidity`, `dissolved oxygen`, `temperature`, and other configured parameters) from registered WQMS devices.
- Probe health validation and hardware fault detection—identifying physically invalid values (`PROBE_INVALID_READING`), frozen/flatlined sensor streams (`PROBE_FLATLINED`), and silent/offline stations (`STATION_OFFLINE`)—quarantining faulty readings, tracking fault lifecycles, and triggering hardware maintenance notices via **Notification & Escalation Service** (PRD FR 12).
- Providing the `Station Metadata` interface (station directory, location, source type, priority status, monitored parameters, and BIS IS 10500 limits) and the `Validated Telemetry` interface (live and historical validated readings alongside BIS IS 10500 limits) to authorized internal components, operators, and the login-free **Public Water Safety Portal** (PRD FR 1, FR 14, FR 15).

**Out of scope.**
- Computing historical anomaly baselines, predicting contamination risk, or generating treatment/testing recommendations (owned by **Contamination Risk Intelligence**).
- Creating, acknowledging, escalating, or resolving water contamination alerts (owned by **Incident & Alert Management**).
- Managing confirmatory laboratory testing queues or BIS IS 10500 lab outcomes (owned by **Lab Verification**).
- Storing station alert routing contacts or formatting/delivering SMS, email, or in-app messages (owned by **Notification & Escalation Service**).
- Managing internal user accounts, sessions, or role assignments (owned by **Identity & Access Control**).
- Multi-station analytical exports or citizen-facing portal presentation (owned by **Analytics & Reporting** and **Public Water Safety Portal**).
- Choice of IoT ingestion protocol, time-series database, cryptographic hashing library, or job scheduler.

**Depends on.** Strictly two components, matching [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md):
- **Identity & Access Control** via its `Auth & Roles` interface (`authorizeAction` with `MANAGE_STATIONS` for admin station/fault operations and `VIEW_INTERNAL_TELEMETRY` for authenticated internal telemetry views).
- **Notification & Escalation Service** via its `Hardware Notice` interface (`sendHardwareNotice` with `HardwareFaultType` values `STATION_OFFLINE`, `PROBE_FLATLINED`, `PROBE_INVALID_READING` and an idempotent `deduplicationKey`).

Station & Telemetry Registry has **no other outbound dependencies**. Downstream components (**Contamination Risk Intelligence**, **Incident & Alert Management**, **Analytics & Reporting**, and **Public Water Safety Portal**) pull from its `Validated Telemetry` and `Station Metadata` interfaces.

---

## 2. Internal Structure

Inside Station & Telemetry Registry, work is divided into six focused parts so request handling, station configuration, telemetry ingestion, probe-health validation, and data storage remain cleanly separated.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **StationTelemetryController** | Front desk for `Station Metadata`, `Validated Telemetry`, admin station/fault management, and WQMS telemetry ingestion. Validates input presence and structure, delegates to `StationRegistryService` or `TelemetryIngestionService`, and returns structured outputs or named errors. | `registerStation`, `updateStation`, `getStationMetadata`, `listStations`, `ingestTelemetry`, `checkOfflineStations`, `getLatestValidatedReadings`, `getValidatedTelemetryHistory`, `getInternalTelemetryView`, `getHardwareFaults`, `resolveHardwareFault` |
| **StationRegistryService** | Business rules for station lifecycle and configuration. Authorizes admin mutations via `Identity & Access Control.authorizeAction(MANAGE_STATIONS)`, validates BIS IS 10500 and physical probe bounds, manages station metadata lookups/search, and handles admin hardware fault inspection and manual resolution. | `createStation`, `modifyStation`, `fetchStationMetadata`, `searchStations`, `listHardwareFaults`, `closeHardwareFault` |
| **TelemetryIngestionService** | Core runtime orchestrator for incoming WQMS packets, offline-station scans, and telemetry reads. Verifies station device credentials, enforces idempotency, invokes `ProbeHealthValidator`, stores validated and quarantined readings, opens/auto-resolves `HardwareFault` records, triggers `Notification & Escalation Service.sendHardwareNotice`, and enforces `VIEW_INTERNAL_TELEMETRY` on internal views. | `processTelemetryPacket`, `scanForOfflineStations`, `fetchLatestValidated`, `fetchValidatedHistory`, `fetchInternalTelemetryView` |
| **ProbeHealthValidator** | Focused domain validation engine. Checks incoming parameter values against configured physical sensor bounds (`PROBE_INVALID_READING`), evaluates recent station reading windows for unchanging/frozen streams (`PROBE_FLATLINED`), and evaluates station silence against expected reporting intervals (`STATION_OFFLINE`). | `validateReading`, `detectFlatline`, `isStationOffline` |
| **StationRepository** | Filing clerk for `MonitoringStation` and `ParameterLimit` records. The only part that reads or writes station profiles, device credential hashes, and BIS IS 10500 reference limits. | `saveStation`, `findById`, `findByStationCode`, `searchStations`, `findActiveStations`, `updateLastSeenAt`, `saveParameterLimits`, `findActiveLimitsByStation` |
| **TelemetryRepository** | Filing clerk for `TelemetryReading` and `HardwareFault` records. Persists validated and quarantined readings, strictly filters `Validated Telemetry` queries to `VALIDATED` records only, retrieves recent reading windows for flatline checks, and manages hardware fault records. | `saveReadings`, `findByStationAndPacketId`, `findRecentReadings`, `findLatestValidatedByStation`, `findValidatedHistory`, `saveHardwareFault`, `findOpenFault`, `findHardwareFaultById`, `findHardwareFaults`, `updateHardwareFault` |

**Request flow.** Every request enters through `StationTelemetryController`, which validates required inputs and formats before routing to `StationRegistryService` (for station configuration, metadata lookups, and fault administration) or `TelemetryIngestionService` (for WQMS ingestion, offline checks, and telemetry queries). Admin mutations and internal telemetry views authorize the caller through **Identity & Access Control** (`authorizeAction`) before accessing repositories. During telemetry ingestion and offline checks, `TelemetryIngestionService` uses `ProbeHealthValidator`, persists results through `TelemetryRepository` and `StationRepository`, and invokes **Notification & Escalation Service** (`sendHardwareNotice`) whenever a new hardware fault is opened.

---

## 3. Operation Contracts

All operations below are exposed under the `Station Metadata`, `Validated Telemetry`, admin management, and automated ingestion boundaries of Station & Telemetry Registry. Every error is a named, expected outcome.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **registerStation** | `actorSessionToken` (String), `stationCode` (String), `name` (String), `district` (String), `blockOrUlb` (String), `villageOrWard` (String), `latitude` (Number), `longitude` (Number), `sourceType` (Enum: `WaterSourceType`), `isPrioritySite` (Boolean), `prioritySiteType` (Enum: `PrioritySiteType`), `expectedReportingIntervalMinutes` (Number), `parameterLimits` (List\<`ParameterLimitInput`\>) | `StationRegistrationResult` (`StationProfile`, `initialDeviceKey` returned once for WQMS provisioning) | `INVALID_INPUT`, `INVALID_LIMIT_CONFIGURATION`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_CODE_ALREADY_EXISTS`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **updateStation** | `actorSessionToken` (String), `stationId` (UUID), `name` (String, optional), `district` (String, optional), `blockOrUlb` (String, optional), `villageOrWard` (String, optional), `latitude` (Number, optional), `longitude` (Number, optional), `sourceType` (Enum: `WaterSourceType`, optional), `isPrioritySite` (Boolean, optional), `prioritySiteType` (Enum: `PrioritySiteType`, optional), `operationalStatus` (Enum: `StationOperationalStatus`, optional), `expectedReportingIntervalMinutes` (Number, optional), `parameterLimits` (List\<`ParameterLimitInput`\>, optional) | Updated `StationProfile` | `INVALID_INPUT`, `INVALID_LIMIT_CONFIGURATION`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_NOT_FOUND`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **getStationMetadata** *(Station Metadata)* | `stationId` (UUID) | `StationProfile` (`stationId`, `stationCode`, `name`, `district`, `blockOrUlb`, `villageOrWard`, `latitude`, `longitude`, `sourceType`, `isPrioritySite`, `prioritySiteType`, `operationalStatus`, `expectedReportingIntervalMinutes`, `lastSeenAt`, `parameterLimits`) | `INVALID_INPUT`, `STATION_NOT_FOUND` |
| **listStations** *(Station Metadata)* | `district` (String, optional), `blockOrUlb` (String, optional), `searchQuery` (String, optional), `sourceType` (Enum: `WaterSourceType`, optional), `isPrioritySite` (Boolean, optional), `operationalStatus` (Enum: `StationOperationalStatus`, optional) | `List<StationSummary>` (`stationId`, `stationCode`, `name`, `district`, `blockOrUlb`, `villageOrWard`, `latitude`, `longitude`, `sourceType`, `isPrioritySite`, `prioritySiteType`, `operationalStatus`, `lastSeenAt`) | `INVALID_INPUT` |
| **ingestTelemetry** | `stationCode` (String), `deviceKey` (String), `packetId` (String), `recordedAt` (DateTime), `readings` (List\<`RawParameterReading`\>: `parameterCode`, `value`, `unit`) | `TelemetryIngestionResult` (`stationId`, `packetId`, `validatedCount`, `quarantinedCount`, `openedFaultIds`, `resolvedFaultIds`, `receivedAt`) | `INVALID_INPUT`, `STATION_NOT_FOUND`, `INVALID_DEVICE_CREDENTIALS`, `STATION_IN_MAINTENANCE`, `STATION_DECOMMISSIONED`, `FUTURE_TIMESTAMP_REJECTED`, `UNCONFIGURED_PARAMETER` |
| **checkOfflineStations** | `evaluatedAt` (DateTime) | `OfflineCheckSummary` (`stationsChecked`, `newlyOfflineStationIds`, `openedFaultIds`, `failedNoticeFaultIds`) | `INVALID_INPUT` |
| **getLatestValidatedReadings** *(Validated Telemetry)* | `stationId` (UUID) | `LatestValidatedTelemetry` (`stationId`, `stationCode`, `lastValidatedAt`, `readings`: List\<`ValidatedReadingItem` with `parameterCode`, `value`, `unit`, `recordedAt`, `bisAcceptableMin`, `bisAcceptableMax`, `bisPermissibleMax`\>) | `INVALID_INPUT`, `STATION_NOT_FOUND` |
| **getValidatedTelemetryHistory** *(Validated Telemetry)* | `stationId` (UUID), `fromTimestamp` (DateTime), `toTimestamp` (DateTime), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional) | `ValidatedTelemetryHistory` (`stationId`, `stationCode`, `fromTimestamp`, `toTimestamp`, `parameterLimits`, `readings`: List\<`ValidatedReadingItem`\>) | `INVALID_INPUT`, `STATION_NOT_FOUND`, `INVALID_TIME_RANGE` |
| **getInternalTelemetryView** | `actorSessionToken` (String), `stationId` (UUID), `fromTimestamp` (DateTime, optional), `toTimestamp` (DateTime, optional), `parameterCodes` (List\<Enum: `WaterParameter`\>, optional) | `InternalTelemetryView` (`StationProfile`, `latestValidatedReadings`, `historicalValidatedReadings`, `openHardwareFaultCount`, `stationConnectivityStatus`) | `INVALID_INPUT`, `INVALID_TIME_RANGE`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED`, `STATION_NOT_FOUND`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **getHardwareFaults** | `actorSessionToken` (String), `stationId` (UUID, optional), `status` (Enum: `HardwareFaultStatus`, optional), `faultType` (Enum: `HardwareFaultType`, optional) | `List<HardwareFaultSummary>` (`faultId`, `stationId`, `stationCode`, `faultType`, `affectedParameter`, `status`, `diagnosticSummary`, `noticeDeliveryStatus`, `detectedAt`, `resolvedAt`, `resolutionNote`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **resolveHardwareFault** | `actorSessionToken` (String), `faultId` (UUID), `resolutionNote` (String) | Updated `HardwareFaultSummary` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `FAULT_NOT_FOUND`, `FAULT_ALREADY_RESOLVED`, `IDENTITY_SERVICE_UNAVAILABLE` |

**Caller usage notes.**
- **Contamination Risk Intelligence** calls `getLatestValidatedReadings` and `getValidatedTelemetryHistory` over `Validated Telemetry` to compute normal baselines and detect abnormal water quality shifts.
- **Incident & Alert Management** calls `getStationMetadata` over `Station Metadata` to inspect location, source type, and `isPrioritySite` / `prioritySiteType` when evaluating priority-site escalation rules.
- **Analytics & Reporting** calls `listStations`, `getStationMetadata`, `getLatestValidatedReadings`, and `getValidatedTelemetryHistory` to build multi-station regional overviews, timelines, and regulatory exports.
- **Public Water Safety Portal** calls `listStations`, `getStationMetadata`, `getLatestValidatedReadings`, and `getValidatedTelemetryHistory` without a session token; these operations never expose `deviceKeyHash`, quarantined sensor data, or internal hardware fault diagnostics.
- **Plant & Supply Operators** and other authenticated internal roles call `getInternalTelemetryView` (authorized with `VIEW_INTERNAL_TELEMETRY`) to inspect live/recent validated readings alongside BIS IS 10500 limits and station connectivity health.
- **System Admins** call `registerStation`, `updateStation`, `getHardwareFaults`, and `resolveHardwareFault` (authorized with `MANAGE_STATIONS`).

---

## 4. Data Model

Station & Telemetry Registry owns station profiles, per-station BIS IS 10500 parameter limits, sensor telemetry readings (both validated and quarantined), and hardware fault records. All types below are conceptual.

### 4.1 MonitoringStation

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the Water Quality Monitoring Station |
| `stationCode` | String | Unique human-readable station code (e.g., `WQMS-KA-BLR-014`) |
| `name` | String | Display name of the station or water source |
| `district` | String | Administrative district where the station is located |
| `blockOrUlb` | String | Block, taluk, or Urban Local Body (ULB) |
| `villageOrWard` | String | Village, Gram Panchayat, or municipal ward |
| `latitude` | Number | Geographic latitude in decimal degrees (`-90` to `90`) |
| `longitude` | Number | Geographic longitude in decimal degrees (`-180` to `180`) |
| `sourceType` | Enum | `WaterSourceType`: `RIVER`, `BOREWELL`, `OVERHEAD_TANK`, `WTP_OUTLET`, `HANDPUMP`, `LAKE_RESERVOIR` |
| `isPrioritySite` | Boolean | `true` if the station serves a sensitive priority site (PRD FR 8, FR 11) |
| `prioritySiteType` | Enum | `PrioritySiteType`: `NONE`, `SCHOOL`, `ANGANWADI`, `HOSPITAL`, `COMMUNITY_CENTER` |
| `operationalStatus` | Enum | `StationOperationalStatus`: `ACTIVE`, `MAINTENANCE`, `DECOMMISSIONED` |
| `expectedReportingIntervalMinutes` | Number | Expected cadence (in minutes) between WQMS telemetry packets; used to detect `STATION_OFFLINE` |
| `deviceKeyHash` | String | Non-reversible protected credential used to authenticate automated WQMS packets; never returned in any output |
| `lastSeenAt` | DateTime | Optional timestamp of the most recent authenticated telemetry packet received from the station |
| `createdByUserId` | UUID | Opaque reference to the `SYSTEM_ADMIN` `UserAccount.id` in Identity & Access Control |
| `updatedByUserId` | UUID | Opaque reference to the `SYSTEM_ADMIN` `UserAccount.id` who last modified the station |
| `createdAt` | DateTime | When the station was registered |
| `updatedAt` | DateTime | When the station profile or status was last updated |

### 4.2 ParameterLimit

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the parameter configuration |
| `stationId` | UUID | Reference to `MonitoringStation.id` |
| `parameterCode` | Enum | `WaterParameter`: `PH`, `TURBIDITY`, `DISSOLVED_OXYGEN`, `TEMPERATURE`, `TDS`, `RESIDUAL_CHLORINE`, `CONDUCTIVITY` |
| `unit` | String | Expected measurement unit (e.g., `pH`, `NTU`, `mg/L`, `°C`, `µS/cm`) |
| `bisAcceptableMin` | Number | Optional BIS IS 10500 acceptable lower limit (e.g., `6.5` for pH) |
| `bisAcceptableMax` | Number | Optional BIS IS 10500 acceptable upper limit (e.g., `8.5` for pH, `1.0` NTU for turbidity) |
| `bisPermissibleMax` | Number | Optional BIS IS 10500 permissible upper limit in the absence of an alternate source (e.g., `5.0` NTU for turbidity) |
| `physicalMin` | Number | Absolute physical probe lower bound below which a reading is flagged `PROBE_INVALID_READING` (e.g., `0.0` for pH or turbidity) |
| `physicalMax` | Number | Absolute physical probe upper bound above which a reading is flagged `PROBE_INVALID_READING` (e.g., `14.0` for pH) |
| `flatlineWindowCount` | Number | Minimum count of consecutive identical readings required to classify a probe as `PROBE_FLATLINED` |
| `isActive` | Boolean | `true` while actively monitored on this station; set to `false` when removed to preserve historical limit references |
| `updatedAt` | DateTime | When the limit configuration was last updated |

### 4.3 TelemetryReading

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the sensor reading |
| `stationId` | UUID | Reference to `MonitoringStation.id` |
| `packetId` | String | Device-supplied idempotency identifier scoped to `stationId` |
| `parameterCode` | Enum | `WaterParameter` measured by this reading |
| `value` | Number | Numeric measurement value reported by the sensor |
| `unit` | String | Unit of measurement recorded with the reading |
| `recordedAt` | DateTime | Timestamp when the WQMS captured the reading |
| `receivedAt` | DateTime | Timestamp when Station & Telemetry Registry ingested the reading |
| `validationStatus` | Enum | `ReadingValidationStatus`: `VALIDATED`, `QUARANTINED_INVALID`, `QUARANTINED_FLATLINED` |
| `quarantineReason` | String | Optional diagnostic reason when quarantined; null for `VALIDATED` readings |

### 4.4 HardwareFault

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the hardware fault (passed as `faultId` to Notification & Escalation Service) |
| `stationId` | UUID | Reference to `MonitoringStation.id` |
| `faultType` | Enum | `HardwareFaultType`: `STATION_OFFLINE`, `PROBE_FLATLINED`, `PROBE_INVALID_READING` |
| `affectedParameter` | Enum | Optional `WaterParameter` for probe-specific faults; null for `STATION_OFFLINE` |
| `status` | Enum | `HardwareFaultStatus`: `OPEN`, `RESOLVED` |
| `diagnosticSummary` | String | Plain-language hardware diagnostic description forwarded to System Admins |
| `noticeDeduplicationKey` | String | Deterministic idempotency key passed to `Notification & Escalation Service.sendHardwareNotice` |
| `noticeDeliveryStatus` | Enum | `NoticeDeliveryState`: `PENDING`, `DISPATCHED`, `DELIVERY_FAILED` |
| `detectedAt` | DateTime | Timestamp when the hardware fault was first detected |
| `resolvedAt` | DateTime | Optional timestamp when the fault was closed |
| `resolvedByUserId` | UUID | Optional `SYSTEM_ADMIN` `UserAccount.id` if manually resolved; null if auto-resolved by valid telemetry |
| `resolutionNote` | String | Optional description of maintenance performed or automatic recovery |

### 4.5 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **WaterSourceType** | `RIVER`, `BOREWELL`, `OVERHEAD_TANK`, `WTP_OUTLET`, `HANDPUMP`, `LAKE_RESERVOIR` | Classification of the monitored water source. |
| **PrioritySiteType** | `NONE`, `SCHOOL`, `ANGANWADI`, `HOSPITAL`, `COMMUNITY_CENTER` | Specific priority institution served by the water source (`NONE` when `isPrioritySite` is `false`). |
| **StationOperationalStatus** | `ACTIVE`, `MAINTENANCE`, `DECOMMISSIONED` | Operational lifecycle state of a `MonitoringStation`. Only `ACTIVE` stations accept live telemetry and offline monitoring. |
| **WaterParameter** | `PH`, `TURBIDITY`, `DISSOLVED_OXYGEN`, `TEMPERATURE`, `TDS`, `RESIDUAL_CHLORINE`, `CONDUCTIVITY` | Supported automated water quality parameters. |
| **ReadingValidationStatus** | `VALIDATED`, `QUARANTINED_INVALID`, `QUARANTINED_FLATLINED` | Outcome of `ProbeHealthValidator`. Only `VALIDATED` readings are ever returned by `Validated Telemetry` operations. |
| **HardwareFaultType** | `STATION_OFFLINE`, `PROBE_FLATLINED`, `PROBE_INVALID_READING` | Exact hardware fault classification aligned with `Notification & Escalation Service.sendHardwareNotice`. |
| **HardwareFaultStatus** | `OPEN`, `RESOLVED` | Lifecycle state of a `HardwareFault`. |
| **NoticeDeliveryState** | `PENDING`, `DISPATCHED`, `DELIVERY_FAILED` | Tracks whether the hardware maintenance notice was successfully handed off to Notification & Escalation Service. |

---

## 5. Main Flow: Ingest and Validate Telemetry (`ingestTelemetry`)

`ingestTelemetry` is the primary runtime operation of Station & Telemetry Registry. It accepts incoming WQMS packets, validates every sensor reading against probe-health rules, isolates faulty readings from downstream contamination analysis, and notifies System Admins of hardware faults.

1. **Validate packet structure.** `StationTelemetryController` checks that `stationCode`, `deviceKey`, `packetId`, `recordedAt`, and `readings` (non-empty list with valid `WaterParameter` codes, finite numeric values, non-empty units, and no duplicate `parameterCode` entries within the packet) are present and well-formed. If any check fails, return `INVALID_INPUT`.
2. **Authenticate the station and check operational status.** `TelemetryIngestionService` looks up the station via `StationRepository.findByStationCode(stationCode)`.
   - If no station matches, return `STATION_NOT_FOUND`.
   - Verify `deviceKey` against `MonitoringStation.deviceKeyHash`; if it does not match, return `INVALID_DEVICE_CREDENTIALS`.
   - If `operationalStatus` is `DECOMMISSIONED`, return `STATION_DECOMMISSIONED`. If `operationalStatus` is `MAINTENANCE`, return `STATION_IN_MAINTENANCE` so calibration tests do not enter the validated dataset.
3. **Enforce idempotency and timestamp sanity.** `TelemetryIngestionService` calls `TelemetryRepository.findByStationAndPacketId(station.id, packetId)`. If this packet was already processed, return its recorded `TelemetryIngestionResult` immediately without writing duplicate readings. Next, verify that `recordedAt` is not ahead of current server time beyond a small clock-skew allowance; otherwise return `FUTURE_TIMESTAMP_REJECTED`.
4. **Load active parameter limits and recent history.** `TelemetryIngestionService` retrieves the station's active `ParameterLimit` entries via `StationRepository.findActiveLimitsByStation(station.id)`. If any incoming reading specifies a `parameterCode` not actively configured for this station (or with a mismatched unit), return `UNCONFIGURED_PARAMETER`. For each configured parameter in the packet, `TelemetryIngestionService` fetches the last `flatlineWindowCount - 1` readings via `TelemetryRepository.findRecentReadings`.
5. **Validate probe health per parameter.** For each incoming reading, `TelemetryIngestionService` calls `ProbeHealthValidator.validateReading(reading, parameterLimit, recentReadings)`:
   - **Physical bounds check:** If `value < physicalMin` or `value > physicalMax` (for example, `pH = -1.5` or `turbidity = -12`), mark the reading `QUARANTINED_INVALID` and tag a `PROBE_INVALID_READING` fault.
   - **Flatline check:** Otherwise, if `ProbeHealthValidator.detectFlatline` finds that the previous `flatlineWindowCount - 1` consecutive readings equal the incoming `value` without variation, mark the reading `QUARANTINED_FLATLINED` and tag a `PROBE_FLATLINED` fault.
   - **Pass:** Otherwise, mark the reading `VALIDATED`.
6. **Persist readings and update station heartbeat.** `TelemetryIngestionService` saves all `TelemetryReading` records (both `VALIDATED` and quarantined) via `TelemetryRepository.saveReadings` and updates `MonitoringStation.lastSeenAt` via `StationRepository.updateLastSeenAt`. Because all `Validated Telemetry` queries filter strictly on `validationStatus = VALIDATED`, quarantined readings are immediately invisible to **Contamination Risk Intelligence**, **Analytics & Reporting**, and **Public Water Safety Portal**.
7. **Auto-resolve recovered hardware faults.**
   - If an `OPEN` `STATION_OFFLINE` fault exists for this station, `TelemetryIngestionService` marks it `RESOLVED` via `TelemetryRepository.updateHardwareFault` with an automatic recovery note.
   - For each parameter that produced a `VALIDATED` reading, if an `OPEN` `PROBE_INVALID_READING` or `PROBE_FLATLINED` fault exists for `(station.id, parameterCode)`, mark it `RESOLVED`.
8. **Open new hardware faults and notify System Admins via Notification & Escalation Service.** For each parameter that failed validation (`QUARANTINED_INVALID` or `QUARANTINED_FLATLINED`):
   - Call `TelemetryRepository.findOpenFault(station.id, faultType, parameterCode)`. If an identical fault is already `OPEN`, skip creating a duplicate fault so admins are not spammed on every polling cycle.
   - Otherwise, persist a new `HardwareFault` (`status = OPEN`, `noticeDeliveryStatus = PENDING`, deterministic `noticeDeduplicationKey` derived from `fault.id`) via `TelemetryRepository.saveHardwareFault`.
   - Call **`Notification & Escalation Service.sendHardwareNotice`** over the `Hardware Notice` interface with `deduplicationKey`, `stationId`, `stationName`, `faultId`, `faultType` (`PROBE_INVALID_READING` or `PROBE_FLATLINED`), `affectedParameter`, `diagnosticSummary`, and `detectedAt`.
   - If `sendHardwareNotice` returns a `NotificationDispatchResult`, update `HardwareFault.noticeDeliveryStatus = DISPATCHED`. If it returns `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, `IDENTITY_SERVICE_UNAVAILABLE`, `DELIVERY_FAILED`, or is unreachable, update `HardwareFault.noticeDeliveryStatus = DELIVERY_FAILED` while preserving the `OPEN` fault and quarantined reading.
9. **Return ingestion summary.** `StationTelemetryController` returns `TelemetryIngestionResult` (`stationId`, `packetId`, `validatedCount`, `quarantinedCount`, `openedFaultIds`, `resolvedFaultIds`, `receivedAt`).

**Sibling flows on the same boundary.**
- **Offline detection (`checkOfflineStations`):** Loads all `ACTIVE` stations via `StationRepository.findActiveStations`, evaluates `ProbeHealthValidator.isStationOffline(station, evaluatedAt)` against `expectedReportingIntervalMinutes`, skips any station that already has an `OPEN` `STATION_OFFLINE` fault, persists a new `HardwareFault` (`faultType = STATION_OFFLINE`, `affectedParameter = null`), and calls **`Notification & Escalation Service.sendHardwareNotice`**.
- **Admin station and fault management (`registerStation`, `updateStation`, `getHardwareFaults`, `resolveHardwareFault`):** First calls **`Identity & Access Control.authorizeAction(actorSessionToken, MANAGE_STATIONS)`**, propagating `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, or `IDENTITY_SERVICE_UNAVAILABLE` on failure.
- **Internal telemetry inspection (`getInternalTelemetryView`):** First calls **`Identity & Access Control.authorizeAction(actorSessionToken, VIEW_INTERNAL_TELEMETRY, stationId)`**, propagating auth and `STATION_ACCESS_DENIED` errors before returning validated readings, BIS IS 10500 limits, and internal connectivity status.
- **Public and downstream read interfaces (`getStationMetadata`, `listStations`, `getLatestValidatedReadings`, `getValidatedTelemetryHistory`):** Require no user session token, return only non-sensitive metadata and `VALIDATED` readings, and serve **Contamination Risk Intelligence**, **Incident & Alert Management**, **Analytics & Reporting**, and **Public Water Safety Portal**.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (blank `stationCode`, invalid coordinates outside `-90..90` / `-180..180`, empty `readings` list, unknown enum value, or `isPrioritySite = true` paired with `prioritySiteType = NONE`) | Rejected immediately at `StationTelemetryController` with `INVALID_INPUT` before touching storage or calling neighbouring components. |
| **Invalid BIS IS 10500 or physical probe bounds** (e.g., `bisAcceptableMin > bisAcceptableMax`, `bisAcceptableMax > bisPermissibleMax`, `physicalMin >= physicalMax`, or `flatlineWindowCount < 2`) | Rejected in `StationRegistryService` with `INVALID_LIMIT_CONFIGURATION`; no partial station or limit update is persisted. |
| **Duplicate `stationCode` during concurrent `registerStation` calls** | `StationRepository.saveStation` enforces uniqueness on normalized `stationCode`. Exactly one call succeeds; the concurrent duplicate receives `STATION_CODE_ALREADY_EXISTS`. |
| **Unauthorized caller on admin or internal operations** (e.g., a `PLANT_OPERATOR` calling `registerStation` or an expired session calling `getInternalTelemetryView`) | `Identity & Access Control.authorizeAction` denies the request and `StationTelemetryController` propagates the exact error (`SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, or `STATION_ACCESS_DENIED`). |
| **Identity & Access Control is temporarily unavailable** | Admin mutations (`registerStation`, `updateStation`, `getHardwareFaults`, `resolveHardwareFault`) and `getInternalTelemetryView` fail closed with `IDENTITY_SERVICE_UNAVAILABLE`. Automated `ingestTelemetry` and login-free `Station Metadata` / `Validated Telemetry` reads continue uninterrupted because they do not depend on `Auth & Roles`. |
| **Invalid WQMS device credential** | `TelemetryIngestionService` rejects the packet with `INVALID_DEVICE_CREDENTIALS` without updating `lastSeenAt` or persisting readings. |
| **Telemetry submitted for a `MAINTENANCE` or `DECOMMISSIONED` station** | Rejected with `STATION_IN_MAINTENANCE` or `STATION_DECOMMISSIONED` so probe calibration tests or retired hardware never contaminate validated telemetry or trigger false alerts. |
| **Duplicate telemetry packet from a WQMS network retry** | `TelemetryRepository.findByStationAndPacketId` finds the already-processed `packetId` and returns the stored `TelemetryIngestionResult` idempotently without duplicating readings or re-evaluating flatline windows. |
| **Future-dated sensor timestamp** (clock drift on a field WQMS) | Rejected with `FUTURE_TIMESTAMP_REJECTED` so corrupt timestamps do not break time-series ordering or `getLatestValidatedReadings`. |
| **Telemetry packet contains a parameter not configured for the station** | Rejected with `UNCONFIGURED_PARAMETER` so uncalibrated or unexpected channels cannot bypass `ProbeHealthValidator`. |
| **Continuous invalid or flatlined readings from a broken probe** | Each faulty reading is persisted as `QUARANTINED_INVALID` or `QUARANTINED_FLATLINED` and excluded from `Validated Telemetry`, while `TelemetryRepository.findOpenFault` suppresses duplicate `HardwareFault` creation and repeated `sendHardwareNotice` calls until the existing `OPEN` fault is resolved. |
| **Notification & Escalation Service is unavailable or returns `ROUTING_RULE_NOT_FOUND` / `NO_ACTIVE_RECIPIENTS` / `DELIVERY_FAILED`** | The faulty reading remains quarantined and the `HardwareFault` remains `OPEN` with `noticeDeliveryStatus = DELIVERY_FAILED` so System Admins still see the fault in `getHardwareFaults` and bad data is never leaked downstream. |
| **Invalid date range on history queries** (`fromTimestamp > toTimestamp` or range exceeding configured maximum export window) | Rejected with `INVALID_TIME_RANGE`. |
| **Admin attempts to resolve a non-existent or already-resolved hardware fault** | `StationRegistryService` returns `FAULT_NOT_FOUND` or `FAULT_ALREADY_RESOLVED` without overwriting existing resolution audit details. |

---

## 7. Design Decisions

### Quarantine-at-ingestion boundary protects all downstream consumers
Invalid and flatlined readings are detected inside Station & Telemetry Registry by `ProbeHealthValidator` before they can ever be exposed through `Validated Telemetry`. Quarantined readings are stored with explicit `QUARANTINED_INVALID` or `QUARANTINED_FLATLINED` status for hardware diagnostics, while `getLatestValidatedReadings` and `getValidatedTelemetryHistory` strictly return `VALIDATED` records only. This guarantees that broken probes never skew baselines in **Contamination Risk Intelligence**, never trigger false contamination warnings in **Incident & Alert Management**, and never appear on the **Public Water Safety Portal** (HLD Reliability and Security NFRs).

### Separate physical probe bounds from BIS IS 10500 drinking-water limits
A genuinely contaminated water source can breach BIS IS 10500 limits (for example, `pH = 4.2` or `turbidity = 45 NTU`) while still representing real physical water conditions that **Contamination Risk Intelligence** must detect immediately. Conversely, physically impossible values (such as `pH = -3.0` or `pH = 22.0` or negative turbidity) indicate a broken sensor. Modeling `physicalMin`/`physicalMax` separately from `bisAcceptableMin`/`bisAcceptableMax`/`bisPermissibleMax` on `ParameterLimit` ensures severe real contamination passes into `Validated Telemetry`, while hardware failures are isolated as `PROBE_INVALID_READING`.

### Strict hardware-fault isolation with zero contamination-pipeline coupling
When a station goes offline or a probe fails, Station & Telemetry Registry calls only **Notification & Escalation Service** (`sendHardwareNotice`), which routes exclusively to `SYSTEM_ADMIN` contacts. It has no dependency on **Contamination Risk Intelligence** or **Incident & Alert Management**, enforcing the HLD Alert Separation constraint by architecture rather than convention.

### Resilient fault isolation independent of notification availability
During `ingestTelemetry` and `checkOfflineStations`, quarantined readings and `HardwareFault` records are persisted before invoking `Notification & Escalation Service.sendHardwareNotice`. If Notification & Escalation Service is temporarily degraded or lacks a routing rule for a newly registered station, the fault is still tracked (`noticeDeliveryStatus = DELIVERY_FAILED`) and faulty readings remain quarantined.

### Dual-boundary read design preserving login-free public transparency
`Station Metadata` (`getStationMetadata`, `listStations`) and `Validated Telemetry` (`getLatestValidatedReadings`, `getValidatedTelemetryHistory`) intentionally require no user session token and strip all internal fields (`deviceKeyHash`, quarantined readings, hardware diagnostics). This allows **Public Water Safety Portal** to remain completely login-free (PRD FR 14–15) and **Contamination Risk Intelligence** to run autonomously, while authenticated internal diagnostics (`getInternalTelemetryView`) and station/fault administration (`registerStation`, `updateStation`, `getHardwareFaults`, `resolveHardwareFault`) remain strictly gated by **Identity & Access Control**.

### Non-destructive station decommissioning and parameter limit history
Stations transition to `DECOMMISSIONED` rather than being deleted, and removed `ParameterLimit` entries are marked `isActive = false`. Because **Incident & Alert Management**, **Analytics & Reporting**, and **Public Water Safety Portal** reference `stationId` across multi-year regulatory timelines and historical exports, preserving retired stations and past limits keeps historical reports accurate and auditable.
