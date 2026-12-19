# Low-Level Design: Notification & Escalation Service

**System:** AquaSense  
**Component:** Notification & Escalation Service  
**Version:** 1.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** [identity-access-control.md](identity-access-control.md)

---

## 1. Overview and Scope

**Responsibility.** Notification & Escalation Service stores station-specific alert routing and escalation rules, formats plain-language operational messages, and delivers contamination alerts, water manager escalations, and hardware maintenance notices when triggered by other components.

**In scope.**
- Admin configuration and lookup of per-station alert routing rules, escalation contacts, hardware maintenance admin contacts, and enabled delivery channels (`CONFIGURE_ALERT_ROUTING`, PRD FR 13).
- Receiving `Alert & Escalation` trigger signals from **Incident & Alert Management** to deliver operator contamination warnings (PRD FR 2) and water manager escalations for unacknowledged critical or priority-site alerts (PRD FR 8).
- Receiving `Hardware Notice` trigger signals from **Station & Telemetry Registry** to deliver station offline and invalid/flatlined probe maintenance notices exclusively to `SYSTEM_ADMIN` recipients, strictly isolated from contamination alerts (PRD FR 12).
- Plain-language message formatting, multi-channel delivery (`SMS`, `EMAIL`, `IN_APP`), bounded transient-failure retries, deduplication of retried triggers, and immutable dispatch logging.

**Out of scope.**
- Detecting abnormal water quality patterns or predicting contamination risk (owned by **Contamination Risk Intelligence**).
- Managing alert lifecycles, operator acknowledgements, escalation timers, or priority-site escalation decisions (owned by **Incident & Alert Management**).
- Detecting offline stations or flatlined/invalid sensor probes (owned by **Station & Telemetry Registry**).
- Managing user accounts, credentials, roles, or phone/email profiles (owned by **Identity & Access Control**).
- External public advisories or citizen-facing portals (owned by **Public Water Safety Portal**).
- Choice of SMS gateway, email provider, push service, message queue, or database technology.

**Depends on.** **Identity & Access Control** via its `Auth & Roles` interface (`authorizeAction` for admin routing-rule operations and `getUserSummary` for live recipient role, status, and contact-detail resolution). As defined in [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Notification & Escalation Service has **no other outbound dependencies**; calling components (**Incident & Alert Management** and **Station & Telemetry Registry**) pass all required station and event context in their notice trigger payloads.

---

## 2. Internal Structure

Inside Notification & Escalation Service, work is split into six focused parts so request validation, routing and dispatch orchestration, message formatting, channel delivery, and data persistence remain cleanly separated.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **NotificationController** | Front desk for the `Send Notice` interface (`Alert & Escalation`, `Hardware Notice`) and admin routing-rule operations. Validates input completeness and structure, delegates to `NotificationService`, and returns structured results or named errors. | `configureStationRouting`, `getStationRouting`, `sendContaminationAlert`, `sendEscalationNotice`, `sendHardwareNotice`, `getDispatchHistory` |
| **NotificationService** | Core business orchestrator. Enforces admin authorization via `Identity & Access Control.authorizeAction`, validates and resolves live recipient profiles via `Identity & Access Control.getUserSummary`, enforces strict audience isolation, handles idempotent deduplication, and coordinates formatting, delivery, and logging. | `upsertRoutingRule`, `fetchRoutingRule`, `dispatchContaminationAlert`, `dispatchEscalationNotice`, `dispatchHardwareNotice`, `fetchDispatchHistory` |
| **MessageFormatter** | Focused domain formatter. Composes audience-appropriate plain-language subjects and message bodies for contamination warnings, priority/critical manager escalations, and hardware maintenance notices without mixing contamination language into hardware notices. | `formatContaminationMessage`, `formatEscalationMessage`, `formatHardwareFaultMessage` |
| **ChannelDispatcher** | Delivery boundary for outbound channels (`SMS`, `EMAIL`, `IN_APP`). Dispatches formatted messages to each recipient's available channel addresses, performs bounded retries on transient delivery failures, and returns per-channel outcomes. | `deliverToRecipient`, `retryFailedDelivery` |
| **RoutingRuleRepository** | Filing clerk for `StationRoutingRule` and `RoutingContact` records. The only part that reads or writes station alert routing configurations. | `saveRoutingRule`, `findByStationId`, `deactivateRemovedContacts` |
| **NotificationLogRepository** | Filing clerk for `NotificationRecord` and `DeliveryAttempt` records. Supports deduplication lookups, immutable dispatch audit logging, and filtered history queries. | `saveNotification`, `updateNotificationStatus`, `findByDeduplicationKey`, `saveDeliveryAttempt`, `findByStationAndFilters` |

**Request flow.** Every request enters through `NotificationController`, which checks required fields and value formats before calling `NotificationService`. For admin routing and history operations, `NotificationService` authorizes the caller through **Identity & Access Control** (`authorizeAction`) and reads or writes via `RoutingRuleRepository` or `NotificationLogRepository`. For notice triggers, `NotificationService` checks deduplication in `NotificationLogRepository`, loads routing contacts from `RoutingRuleRepository`, resolves live recipient details via **Identity & Access Control** (`getUserSummary`), formats the payload with `MessageFormatter`, persists a pending `NotificationRecord`, dispatches through `ChannelDispatcher`, and records every `DeliveryAttempt` and final status in `NotificationLogRepository`.

---

## 3. Operation Contracts

All operations below are exposed under the `Send Notice` provided interface (covering `Alert & Escalation`, `Hardware Notice`, and admin routing-rule management). Every error is a named, expected outcome so calling components can handle failures deterministically.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **sendContaminationAlert** | `deduplicationKey` (String), `stationId` (UUID), `stationName` (String), `alertId` (UUID), `riskLevel` (Enum: `RiskLevel`), `verificationStatus` (Enum: `VerificationStatus`), `summary` (String), `recommendedActions` (List\<String\>), `triggeredAt` (DateTime) | `NotificationDispatchResult` (`notificationId`, `noticeType`, `overallStatus`, `deliveredCount`, `failedCount`, `dispatchedAt`) | `INVALID_INPUT`, `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, `IDENTITY_SERVICE_UNAVAILABLE`, `DELIVERY_FAILED` |
| **sendEscalationNotice** | `deduplicationKey` (String), `stationId` (UUID), `stationName` (String), `alertId` (UUID), `isPrioritySite` (Boolean), `escalationReason` (Enum: `EscalationReason`), `riskLevel` (Enum: `RiskLevel`), `summary` (String), `unacknowledgedDurationMinutes` (Number, optional), `triggeredAt` (DateTime) | `NotificationDispatchResult` (`notificationId`, `noticeType`, `overallStatus`, `deliveredCount`, `failedCount`, `dispatchedAt`) | `INVALID_INPUT`, `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, `IDENTITY_SERVICE_UNAVAILABLE`, `DELIVERY_FAILED` |
| **sendHardwareNotice** | `deduplicationKey` (String), `stationId` (UUID), `stationName` (String), `faultId` (UUID), `faultType` (Enum: `HardwareFaultType`), `affectedParameter` (String, optional), `diagnosticSummary` (String), `detectedAt` (DateTime) | `NotificationDispatchResult` (`notificationId`, `noticeType`, `overallStatus`, `deliveredCount`, `failedCount`, `dispatchedAt`) | `INVALID_INPUT`, `ROUTING_RULE_NOT_FOUND`, `NO_ACTIVE_RECIPIENTS`, `IDENTITY_SERVICE_UNAVAILABLE`, `DELIVERY_FAILED` |
| **configureStationRouting** | `actorSessionToken` (String), `stationId` (UUID), `operatorContactUserIds` (List\<UUID\>), `escalationContactUserIds` (List\<UUID\>), `hardwareAdminUserIds` (List\<UUID\>), `enabledChannels` (List\<Enum: `DeliveryChannel`\>) | `StationRoutingRuleSummary` (`ruleId`, `stationId`, `operatorContactUserIds`, `escalationContactUserIds`, `hardwareAdminUserIds`, `enabledChannels`, `isActive`, `updatedByUserId`, `updatedAt`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `RECIPIENT_NOT_FOUND`, `RECIPIENT_INACTIVE`, `RECIPIENT_ROLE_MISMATCH`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **getStationRouting** | `actorSessionToken` (String), `stationId` (UUID) | `StationRoutingRuleSummary` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `ROUTING_RULE_NOT_FOUND`, `IDENTITY_SERVICE_UNAVAILABLE` |
| **getDispatchHistory** | `actorSessionToken` (String), `stationId` (UUID), `noticeType` (Enum: `NoticeType`, optional), `fromDate` (DateTime, optional), `toDate` (DateTime, optional) | `List<NotificationRecordSummary>` (`notificationId`, `stationId`, `noticeType`, `sourceEventId`, `overallStatus`, `deliveredCount`, `failedCount`, `createdAt`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `IDENTITY_SERVICE_UNAVAILABLE` |

**Caller usage notes.**
- **Incident & Alert Management** calls `sendContaminationAlert` when opening or updating a contamination warning, and `sendEscalationNotice` when a critical warning remains unacknowledged past threshold or affects a priority site such as a school or anganwadi.
- **Station & Telemetry Registry** calls `sendHardwareNotice` when a station goes offline or a probe emits flatlined or invalid values; this operation routes exclusively to `SYSTEM_ADMIN` contacts and never notifies operators or water managers.
- **System Admins** call `configureStationRouting`, `getStationRouting`, and `getDispatchHistory` with an authenticated session token; all three operations verify `ActionType.CONFIGURE_ALERT_ROUTING` via **Identity & Access Control**.

---

## 4. Data Model

Notification & Escalation Service owns station routing rules, routing contact mappings, notification dispatch records, and individual delivery attempts. All types below are conceptual.

### 4.1 StationRoutingRule

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the station routing rule |
| `stationId` | UUID | Opaque reference to a Water Quality Monitoring Station in Station & Telemetry Registry (at most one active rule per station) |
| `enabledChannels` | List\<Enum\> | Non-empty set of `DeliveryChannel` values (`SMS`, `EMAIL`, `IN_APP`) active for this station |
| `isActive` | Boolean | `true` while the routing rule is in effect |
| `updatedByUserId` | UUID | Reference to the `SYSTEM_ADMIN` `UserAccount.id` in Identity & Access Control who last updated the rule |
| `createdAt` | DateTime | When the routing rule was first created |
| `updatedAt` | DateTime | When the routing rule was last modified |

### 4.2 RoutingContact

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the routing contact entry |
| `routingRuleId` | UUID | Reference to `StationRoutingRule.id` |
| `userId` | UUID | Opaque reference to `UserAccount.id` in Identity & Access Control; contact details (`fullName`, `email`, `phoneNumber`) are resolved live rather than duplicated |
| `audienceType` | Enum | `RoutingAudience`: `OPERATOR_ALERT`, `MANAGER_ESCALATION`, `HARDWARE_ADMIN` |
| `isActive` | Boolean | `true` while assigned; set to `false` when removed so historical routing configurations remain auditable |
| `addedAt` | DateTime | When the contact was added to the routing rule |

### 4.3 NotificationRecord

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the notification dispatch record |
| `deduplicationKey` | String | Unique caller-supplied idempotency key preventing duplicate dispatches on retries |
| `stationId` | UUID | Opaque reference to the originating Water Quality Monitoring Station |
| `sourceEventId` | UUID | Reference to the triggering `alertId` (for contamination/escalation notices) or `faultId` (for hardware notices) |
| `noticeType` | Enum | `NoticeType`: `CONTAMINATION_ALERT`, `MANAGER_ESCALATION`, `HARDWARE_MAINTENANCE` |
| `subject` | String | Rendered plain-language title or summary line of the notice |
| `messageBody` | String | Rendered plain-language message content delivered to recipients |
| `overallStatus` | Enum | `DispatchStatus`: `PENDING`, `DELIVERED`, `PARTIALLY_DELIVERED`, `FAILED` |
| `triggeredAt` | DateTime | Timestamp when the triggering event occurred in the calling component |
| `createdAt` | DateTime | Timestamp when this notification record was persisted |
| `completedAt` | DateTime | Optional timestamp when all delivery attempts finished |

### 4.4 DeliveryAttempt

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the delivery attempt record |
| `notificationId` | UUID | Reference to `NotificationRecord.id` |
| `recipientUserId` | UUID | Reference to the target `UserAccount.id` in Identity & Access Control |
| `channel` | Enum | `DeliveryChannel`: `SMS`, `EMAIL`, `IN_APP` |
| `status` | Enum | `DeliveryAttemptStatus`: `SENT`, `FAILED`, `SKIPPED_NO_CHANNEL_ADDRESS` |
| `attemptCount` | Number | Total delivery attempts made, including bounded retries |
| `failureReason` | String | Optional diagnostic detail recorded when `status` is `FAILED` or `SKIPPED_NO_CHANNEL_ADDRESS` |
| `attemptedAt` | DateTime | Timestamp of the most recent delivery attempt |

### 4.5 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **NoticeType** | `CONTAMINATION_ALERT`, `MANAGER_ESCALATION`, `HARDWARE_MAINTENANCE` | Distinguishes operator contamination warnings, water manager escalations, and admin hardware maintenance notices. |
| **RoutingAudience** | `OPERATOR_ALERT`, `MANAGER_ESCALATION`, `HARDWARE_ADMIN` | Audience slot on a `StationRoutingRule`. Maps strictly to `PLANT_OPERATOR`, `WATER_MANAGER`, and `SYSTEM_ADMIN` in Identity & Access Control. |
| **DeliveryChannel** | `SMS`, `EMAIL`, `IN_APP` | Supported outbound notification channels. |
| **DispatchStatus** | `PENDING`, `DELIVERED`, `PARTIALLY_DELIVERED`, `FAILED` | Aggregate delivery outcome of a `NotificationRecord`. |
| **DeliveryAttemptStatus** | `SENT`, `FAILED`, `SKIPPED_NO_CHANNEL_ADDRESS` | Outcome of delivering a notice to one recipient on one channel. |
| **RiskLevel** | `MODERATE`, `HIGH`, `CRITICAL` | Contamination risk severity passed by Incident & Alert Management. |
| **VerificationStatus** | `AI_PREDICTED`, `LAB_CONFIRMED` | Verification classification included in contamination alerts so recipients know whether lab confirmation is pending or complete. |
| **EscalationReason** | `UNACKNOWLEDGED_CRITICAL`, `PRIORITY_SITE_ALERT` | Reason a water manager escalation was triggered (PRD FR 8). |
| **HardwareFaultType** | `STATION_OFFLINE`, `PROBE_FLATLINED`, `PROBE_INVALID_READING` | Category of hardware fault passed by Station & Telemetry Registry (PRD FR 12). |

---

## 5. Main Flow: Dispatch Contamination Alert (`sendContaminationAlert`)

`sendContaminationAlert` is the primary runtime dispatch operation, triggered by **Incident & Alert Management** whenever an abnormal water quality pattern or elevated contamination risk requires immediate operator action.

1. **Validate input.** `NotificationController` verifies that `deduplicationKey`, `stationId`, `stationName`, `alertId`, `riskLevel`, `verificationStatus`, `summary`, `recommendedActions` (non-empty), and `triggeredAt` are present and valid. If any check fails, return `INVALID_INPUT`.
2. **Check deduplication key.** `NotificationService` calls `NotificationLogRepository.findByDeduplicationKey(deduplicationKey)`. If a `NotificationRecord` already exists for this key, return its stored `NotificationDispatchResult` immediately so retried triggers do not spam operators.
3. **Load station routing rule.** `NotificationService` calls `RoutingRuleRepository.findByStationId(stationId)` to retrieve the active `StationRoutingRule` and its active `RoutingContact` entries where `audienceType` is `OPERATOR_ALERT`. If no active rule exists for the station, return `ROUTING_RULE_NOT_FOUND`.
4. **Resolve live recipient profiles via Identity & Access Control.** For each `RoutingContact.userId`, `NotificationService` calls `Identity & Access Control.getUserSummary(userId)` over the `Auth & Roles` interface.
   - If **Identity & Access Control** is unreachable, return `IDENTITY_SERVICE_UNAVAILABLE`.
   - If `getUserSummary` returns `USER_NOT_FOUND`, or if the returned `UserSummary` has `status` other than `ACTIVE` or `role` other than `PLANT_OPERATOR`, skip that contact so notices are never sent to disabled accounts or users whose role has changed.
   - If no eligible `ACTIVE` `PLANT_OPERATOR` recipients remain, persist a `NotificationRecord` with `overallStatus = FAILED` via `NotificationLogRepository.saveNotification` and return `NO_ACTIVE_RECIPIENTS`.
5. **Format the plain-language message.** `NotificationService` passes `stationName`, `riskLevel`, `verificationStatus`, `summary`, and `recommendedActions` to `MessageFormatter.formatContaminationMessage`, producing a clear operator-facing `subject` and `messageBody` that explicitly states whether the warning is *AI-Predicted* or *Lab-Confirmed*.
6. **Persist pending notification record.** Before invoking any external delivery channel, `NotificationService` creates a `NotificationRecord` with `noticeType = CONTAMINATION_ALERT`, `sourceEventId = alertId`, and `overallStatus = PENDING`, and saves it via `NotificationLogRepository.saveNotification`.
7. **Deliver across enabled channels.** For each eligible recipient and each channel in `StationRoutingRule.enabledChannels`, `NotificationService` invokes `ChannelDispatcher.deliverToRecipient` using the recipient's live contact details from `UserSummary` (`email`, `phoneNumber`, `userId`).
   - If a channel requires an address that the recipient does not have (for example, `SMS` when `phoneNumber` is absent), `ChannelDispatcher` records `SKIPPED_NO_CHANNEL_ADDRESS` and proceeds with the remaining channels.
   - On transient channel failure, `ChannelDispatcher.retryFailedDelivery` executes bounded retries before marking the attempt `FAILED`.
   - Each outcome is persisted via `NotificationLogRepository.saveDeliveryAttempt`.
8. **Finalize status and return result.** `NotificationService` computes `overallStatus` (`DELIVERED` if every eligible recipient was reached on at least one channel; `PARTIALLY_DELIVERED` if at least one recipient was reached and another failed across all channels; `FAILED` if zero deliveries succeeded), updates the `NotificationRecord` via `NotificationLogRepository.updateNotificationStatus`, and returns `NotificationDispatchResult` (or returns `DELIVERY_FAILED` when `overallStatus` is `FAILED`).

**Sibling flows on the same boundary.**
- `sendEscalationNotice` and `sendHardwareNotice` follow the exact same 8-step pipeline, differing only in their `RoutingAudience` filter, live `UserRole` verification, and `MessageFormatter` template: `sendEscalationNotice` targets `MANAGER_ESCALATION` contacts verified as `WATER_MANAGER`, and `sendHardwareNotice` targets `HARDWARE_ADMIN` contacts verified as `SYSTEM_ADMIN` with maintenance-only wording.
- `configureStationRouting`, `getStationRouting`, and `getDispatchHistory` first call `Identity & Access Control.authorizeAction(actorSessionToken, CONFIGURE_ALERT_ROUTING)` — propagating `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, or `FORBIDDEN_ROLE` on failure. During `configureStationRouting`, `NotificationService` also validates every supplied contact `userId` via `Identity & Access Control.getUserSummary(userId)` before saving the rule.

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (blank `deduplicationKey`, invalid UUID, empty `enabledChannels`, unknown enum value, or `fromDate > toDate`) | Rejected immediately at `NotificationController` with `INVALID_INPUT` before touching storage or calling Identity & Access Control. |
| **Duplicate trigger from a caller retry** (e.g., Incident & Alert Management or Station & Telemetry Registry retries after a network timeout) | `NotificationLogRepository.findByDeduplicationKey` finds the existing `NotificationRecord` and returns its recorded `NotificationDispatchResult` idempotently without sending duplicate messages. |
| **Unauthenticated or unauthorized caller on routing or history operations** (e.g., a `PLANT_OPERATOR` or expired session attempting `configureStationRouting`) | `Identity & Access Control.authorizeAction(actorSessionToken, CONFIGURE_ALERT_ROUTING)` denies the request, and `NotificationController` propagates the exact error (`SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, or `FORBIDDEN_ROLE`). |
| **Admin configures a non-existent or disabled contact** in `configureStationRouting` | `Identity & Access Control.getUserSummary(userId)` returns `USER_NOT_FOUND` (translated to `RECIPIENT_NOT_FOUND`) or a `UserSummary` with `status != ACTIVE` (rejected with `RECIPIENT_INACTIVE`). No partial routing rule is saved. |
| **Admin assigns a user with the wrong role to a routing slot** (e.g., assigning a `PLANT_OPERATOR` to `hardwareAdminUserIds` or `escalationContactUserIds`) | `NotificationService` checks `UserSummary.role` against the required role for the slot (`PLANT_OPERATOR`, `WATER_MANAGER`, or `SYSTEM_ADMIN`) and rejects the configuration with `RECIPIENT_ROLE_MISMATCH`. |
| **Notice triggered for a station with no routing rule** | `RoutingRuleRepository.findByStationId` finds no active rule and `NotificationController` returns `ROUTING_RULE_NOT_FOUND` so the calling component knows the alert could not be routed. |
| **Configured recipient was disabled or changed role after routing was set up** | Because `NotificationService` checks `UserSummary.status` and `UserSummary.role` live via `Identity & Access Control.getUserSummary` at dispatch time, ineligible contacts are skipped automatically. If zero eligible recipients remain, a `FAILED` `NotificationRecord` is logged and `NO_ACTIVE_RECIPIENTS` is returned. |
| **Recipient lacks a phone number while `SMS` is enabled** | `ChannelDispatcher` records `SKIPPED_NO_CHANNEL_ADDRESS` for the `SMS` attempt and still delivers via `EMAIL` and `IN_APP`, preventing a missing optional phone number from blocking alert delivery. |
| **Partial channel or recipient delivery failure** | `ChannelDispatcher` performs bounded retries on transient errors. If at least one recipient is reached on at least one channel while others fail, `overallStatus` is recorded as `PARTIALLY_DELIVERED` and the exact `deliveredCount` and `failedCount` are returned. |
| **All delivery attempts fail across every channel** | The `NotificationRecord` is updated to `FAILED` with all `DeliveryAttempt` failure reasons persisted, and `DELIVERY_FAILED` is returned to the caller so critical warnings are never silently dropped. |
| **Identity & Access Control is temporarily unavailable** | Any admin operation or notice dispatch that cannot reach `Auth & Roles` fails cleanly with `IDENTITY_SERVICE_UNAVAILABLE` rather than guessing permissions or sending to unverified recipients. |
| **Concurrent `configureStationRouting` calls for the same station** | `RoutingRuleRepository.saveRoutingRule` applies the rule and contact list update atomically so a station never ends up with a half-updated contact list or duplicate active rules. |

---

## 7. Design Decisions

### Strict audience isolation between hardware faults and contamination alerts
AquaSense requires hardware and probe maintenance notices to remain strictly separate from contamination alerts (PRD FR 12, HLD Alert Separation constraint). Enforcing role-to-slot validation (`RECIPIENT_ROLE_MISMATCH`) at configuration time and re-verifying `UserSummary.role` at dispatch time guarantees that broken probes or offline stations only notify `SYSTEM_ADMIN` users and can never trigger operator contamination alarms or alert fatigue.

### Zero duplication of user profiles or station metadata
Notification & Escalation Service stores only opaque `stationId` and `userId` references. Contact details (`email`, `phoneNumber`, `role`, `status`) are resolved live from **Identity & Access Control** (`getUserSummary`), so when an admin disables a user account or updates a phone number, the change takes effect on the very next dispatch. Station display names and priority-site flags are supplied by callers in the trigger payload, keeping Notification & Escalation Service free of any dependency on **Station & Telemetry Registry** or **Incident & Alert Management** and preserving the acyclic dependency graph in [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md).

### Persist-before-deliver and explicit failure signaling
Persisting the `NotificationRecord` as `PENDING` before invoking external channels and returning explicit errors (`NO_ACTIVE_RECIPIENTS`, `DELIVERY_FAILED`, `ROUTING_RULE_NOT_FOUND`) rather than silently swallowing failures directly supports the HLD Reliability standard that critical contamination alerts and priority-site escalations must never be silently dropped.

### Idempotent dispatch via caller-supplied `deduplicationKey`
Because calling components may retry a dispatch after a transient network error or timeout, requiring a `deduplicationKey` on `sendContaminationAlert`, `sendEscalationNotice`, and `sendHardwareNotice` makes retries safe and prevents duplicate SMS or email storms during active water contamination incidents.

### Separation of `MessageFormatter` and `ChannelDispatcher` from `NotificationService`
Plain-language alert templates and outbound delivery channel mechanics change for different reasons than routing policy and authorization. Isolating them into `MessageFormatter` and `ChannelDispatcher` allows new delivery channels or localized wording updates to be added inside this component without modifying **Incident & Alert Management** or **Station & Telemetry Registry** (HLD Maintainability NFR).

### Non-destructive routing updates and immutable dispatch logs
Removed `RoutingContact` entries are deactivated (`isActive: false`) rather than hard-deleted, and `NotificationRecord` and `DeliveryAttempt` entries are never deleted after dispatch. This preserves an auditable record of who was configured and who was notified during public-health water safety events.
