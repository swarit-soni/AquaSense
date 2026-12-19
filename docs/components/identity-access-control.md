# Low-Level Design: Identity & Access Control

**System:** AquaSense  
**Component:** Identity & Access Control  
**Version:** 1.0  
**Status:** Draft  
**References:** [PRD.md](../PRD.md) | [HLD.md](../HLD.md) | [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md)  
**Upstream Dependency LLDs:** None (foundational component)

---

## 1. Overview and Scope

**Responsibility.** Identity & Access Control authenticates internal AquaSense users, manages user accounts, role assignments, and station-level access scopes, and provides a single authoritative interface (`Auth & Roles`) for verifying sessions and authorizing internal actions.

**In scope.**
- Internal user account creation, profile summary lookup, and non-destructive account status management (`ACTIVE`, `DISABLED`, `LOCKED`).
- Credential-based login, active session issuance, session verification, and explicit session revocation (logout and forced invalidation).
- Role assignment across the four internal AquaSense roles (`PLANT_OPERATOR`, `LAB_TECHNICIAN`, `WATER_MANAGER`, `SYSTEM_ADMIN`) and station-level scope assignment for station-scoped roles (PRD FR 13).
- Centralized role and station-scope authorization checks for all authenticated backend components (PRD FR 1–12).

**Out of scope.**
- Public viewer access, station search, and public dataset downloads — the **Public Water Safety Portal** operates login-free and never calls this component.
- Station registration, BIS IS 10500 threshold management, and sensor telemetry validation (owned by **Station & Telemetry Registry**).
- Alert routing schedules and message delivery channels (owned by **Notification & Escalation Service**).
- Incident lifecycle tracking and lab verification workflows (owned by **Incident & Alert Management** and **Lab Verification**).
- Technology, cryptography library, token format, and database schema choices.

**Depends on.** None. As shown in [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md), Identity & Access Control has **no required interfaces**; it is a foundational provider consumed via its `Auth & Roles` interface by **Station & Telemetry Registry**, **Notification & Escalation Service**, **Incident & Alert Management**, **Lab Verification**, and **Analytics & Reporting**.

---

## 2. Internal Structure

Inside Identity & Access Control, work is split into five focused parts so request validation, authentication and lifecycle rules, authorization policy evaluation, and data storage can each evolve independently.

| Part | Responsibility | Key operations |
| :--- | :--- | :--- |
| **AuthController** | Front desk for the `Auth & Roles` interface. Receives external and inter-component requests, validates that required inputs are present and well-formed, delegates to `AuthService`, and returns the result or a named error. | `authenticateUser`, `verifySession`, `authorizeAction`, `revokeSession`, `createUser`, `assignRole`, `updateAccountStatus`, `getUserSummary` |
| **AuthService** | Core business rules. Verifies credentials, tracks failed login attempts and lockouts, manages session lifecycle, enforces admin-only account and role mutations, and coordinates policy checks. | `login`, `validateSession`, `checkAuthorization`, `logout`, `registerUser`, `updateUserRoleAndStations`, `changeAccountStatus`, `fetchUserSummary` |
| **RolePolicyEvaluator** | Focused domain policy engine. Evaluates whether a user's `UserRole` and active `StationAssignment` set permit a requested `ActionType` (and optional `stationId`). | `evaluatePermission`, `requiresStationScope` |
| **UserRepository** | Filing clerk for user accounts and station-level access assignments. The only part that reads or writes `UserAccount` and `StationAssignment` records. | `saveUser`, `findById`, `findByEmail`, `countActiveByRole`, `replaceStationAssignments`, `findActiveStationsByUser` |
| **SessionStore** | Dedicated store for `AuthSession` records. Issues, retrieves, expires, and revokes sessions, including revoking all active sessions for a user. | `saveSession`, `findByToken`, `markRevoked`, `markExpired`, `revokeAllForUser` |

**Request flow.** Every call enters through `AuthController`, which checks input completeness and structure before invoking `AuthService`. `AuthService` executes business rules using `SessionStore` for session lookups/mutations, `UserRepository` for account and station-scope records, and `RolePolicyEvaluator` for permission decisions. No other part touches persistent storage directly.

---

## 3. Operation Contracts

All operations below are exposed under the `Auth & Roles` provided interface. Every error is a named, expected outcome so calling components can handle failures deterministically.

| Operation | Inputs | Output | Possible errors |
| :--- | :--- | :--- | :--- |
| **authenticateUser** | `email` (String), `password` (String) | `AuthSessionResult` containing `sessionToken`, `expiresAt`, and `UserSummary` (`userId`, `fullName`, `email`, `role`, `status`, `assignedStationIds`) | `INVALID_INPUT`, `INVALID_CREDENTIALS`, `ACCOUNT_DISABLED`, `ACCOUNT_LOCKED` |
| **verifySession** | `sessionToken` (String) | `VerifiedIdentity` containing `sessionId`, `userId`, `role`, `status`, `assignedStationIds`, `expiresAt` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED` |
| **authorizeAction** | `sessionToken` (String), `action` (Enum: `ActionType`), `stationId` (UUID, optional — required for station-scoped actions) | `AuthorizationResult` containing `allowed` (Boolean, always `true` on success), `userId`, `role`, `assignedStationIds` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `STATION_ACCESS_DENIED` |
| **revokeSession** | `sessionToken` (String) | `RevokedSessionSummary` containing `sessionId`, `status` (`REVOKED`), `revokedAt` | `INVALID_INPUT`, `SESSION_NOT_FOUND` |
| **createUser** | `actorSessionToken` (String), `fullName` (String), `email` (String), `phoneNumber` (String, optional), `initialPassword` (String), `role` (Enum: `UserRole`), `assignedStationIds` (List\<UUID\>, optional) | Created `UserSummary` (`userId`, `fullName`, `email`, `phoneNumber`, `role`, `status`, `assignedStationIds`) | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `EMAIL_ALREADY_EXISTS` |
| **assignRole** | `actorSessionToken` (String), `targetUserId` (UUID), `newRole` (Enum: `UserRole`), `assignedStationIds` (List\<UUID\>, optional) | Updated `UserSummary` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `USER_NOT_FOUND`, `LAST_ADMIN_PROTECTED` |
| **updateAccountStatus** | `actorSessionToken` (String), `targetUserId` (UUID), `status` (Enum: `AccountStatus` — `ACTIVE` or `DISABLED`) | Updated `UserSummary` | `INVALID_INPUT`, `SESSION_NOT_FOUND`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `FORBIDDEN_ROLE`, `USER_NOT_FOUND`, `LAST_ADMIN_PROTECTED` |
| **getUserSummary** | `userId` (UUID) | `UserSummary` (`userId`, `fullName`, `email`, `phoneNumber`, `role`, `status`, `assignedStationIds`) | `INVALID_INPUT`, `USER_NOT_FOUND` |

**Caller usage notes.**
- Downstream components (**Station & Telemetry Registry**, **Notification & Escalation Service**, **Incident & Alert Management**, **Lab Verification**, and **Analytics & Reporting**) call `authorizeAction` before executing any protected operation, or `verifySession` when only authenticated identity context is needed.
- **Notification & Escalation Service** may call `getUserSummary` to resolve recipient contact details (`fullName`, `email`, `phoneNumber`, `role`, `status`) when configuring or dispatching alerts without duplicating user records.

---

## 4. Data Model

Identity & Access Control owns user accounts, station-level access assignments, and authentication sessions. All types below are conceptual.

### 4.1 UserAccount

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the internal user |
| `fullName` | String | Display name of the operator, lab technician, manager, or admin |
| `email` | String | Unique login identifier (normalized to lowercase) |
| `phoneNumber` | String | Optional contact number for operational notifications |
| `passwordHash` | String | Non-reversible protected representation of the user's password; never returned in outputs |
| `role` | Enum | `UserRole`: `PLANT_OPERATOR`, `LAB_TECHNICIAN`, `WATER_MANAGER`, `SYSTEM_ADMIN` |
| `status` | Enum | `AccountStatus`: `ACTIVE`, `DISABLED`, `LOCKED` |
| `failedLoginAttempts` | Number | Count of consecutive failed logins since the last successful login or unlock |
| `lockedUntil` | DateTime | Optional timestamp until which login is blocked after repeated failed attempts |
| `createdAt` | DateTime | When the account was created |
| `updatedAt` | DateTime | When the account profile, role, or status was last modified |

### 4.2 StationAssignment

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the assignment record |
| `userId` | UUID | Reference to `UserAccount.id` |
| `stationId` | UUID | Opaque reference to a Water Quality Monitoring Station registered in Station & Telemetry Registry |
| `assignedByUserId` | UUID | Reference to the `SYSTEM_ADMIN` `UserAccount.id` who granted the assignment |
| `assignedAt` | DateTime | When the station scope was granted |
| `isActive` | Boolean | `true` while the assignment is in effect; set to `false` when removed to preserve audit history |

### 4.3 AuthSession

| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | UUID | Unique identifier for the session |
| `userId` | UUID | Reference to `UserAccount.id` |
| `sessionToken` | String | Opaque, unpredictable credential presented by callers on authenticated requests |
| `status` | Enum | `SessionStatus`: `ACTIVE`, `EXPIRED`, `REVOKED` |
| `issuedAt` | DateTime | When the session was created upon successful login |
| `expiresAt` | DateTime | When the session automatically becomes invalid |
| `revokedAt` | DateTime | Optional timestamp recording when the session was explicitly revoked |

### 4.4 Core Enumerations

| Enumeration | Values | Meaning |
| :--- | :--- | :--- |
| **UserRole** | `PLANT_OPERATOR`, `LAB_TECHNICIAN`, `WATER_MANAGER`, `SYSTEM_ADMIN` | Fixed internal roles aligned with PRD Target Users (excludes unauthenticated Public Viewers). |
| **AccountStatus** | `ACTIVE`, `DISABLED`, `LOCKED` | Lifecycle state of a `UserAccount`. Only `ACTIVE` accounts can authenticate or perform actions. |
| **SessionStatus** | `ACTIVE`, `EXPIRED`, `REVOKED` | Lifecycle state of an `AuthSession`. |
| **ActionType** | `MANAGE_USERS_AND_ROLES`, `MANAGE_STATIONS`, `CONFIGURE_ALERT_ROUTING`, `VIEW_INTERNAL_TELEMETRY`, `ACKNOWLEDGE_AND_ACT_ON_ALERT`, `REQUEST_LAB_VERIFICATION`, `RECORD_LAB_OUTCOME`, `VIEW_ANALYTICS_AND_EXPORT` | Named internal capabilities evaluated by `RolePolicyEvaluator`. `ACKNOWLEDGE_AND_ACT_ON_ALERT` and `REQUEST_LAB_VERIFICATION` require station-level scope for `PLANT_OPERATOR`. |

---

## 5. Main Flow: Verify Session and Authorize Action (`authorizeAction`)

`authorizeAction` is the primary runtime operation of Identity & Access Control, called by every authenticated downstream component before executing a protected action.

1. **Validate input.** `AuthController` checks that `sessionToken` is non-empty, `action` is a valid `ActionType` value, and if `stationId` is provided, it is a valid UUID. If not, return `INVALID_INPUT`.
2. **Look up the session.** `AuthService` asks `SessionStore.findByToken(sessionToken)` for the matching `AuthSession`. If no session exists, return `SESSION_NOT_FOUND`.
3. **Check session status and expiry.**
   - If `session.status` is `REVOKED`, return `SESSION_REVOKED`.
   - If `session.status` is `EXPIRED` or the current time is past `session.expiresAt`, `AuthService` asks `SessionStore.markExpired(session.id)` (if not already marked) and returns `SESSION_EXPIRED`.
4. **Load the live user account.** `AuthService` asks `UserRepository.findById(session.userId)` for the `UserAccount`. If the account is not `ACTIVE` (for example, `DISABLED` or `LOCKED`), return `ACCOUNT_DISABLED`.
5. **Load active station scope.** `AuthService` asks `UserRepository.findActiveStationsByUser(user.id)` to retrieve the user's current `assignedStationIds`.
6. **Evaluate role policy.** `AuthService` passes `user.role`, `action`, `stationId`, and `assignedStationIds` to `RolePolicyEvaluator.evaluatePermission`.
   - If `user.role` is not permitted to perform `action` (for example, a `PLANT_OPERATOR` attempting `MANAGE_STATIONS` or `RECORD_LAB_OUTCOME`), return `FORBIDDEN_ROLE`.
   - If `RolePolicyEvaluator.requiresStationScope(user.role, action)` is `true`, check that `stationId` was provided (otherwise return `INVALID_INPUT`) and that `stationId` is present in `assignedStationIds`. If not, return `STATION_ACCESS_DENIED`.
7. **Return authorization result.** `AuthController` returns `AuthorizationResult` (`allowed: true`, `userId`, `role`, `assignedStationIds`) to the calling component.

Identity & Access Control makes **no outbound calls to neighbouring components** during this or any other flow, preserving its role as a zero-dependency foundational component in [COMPONENT_DIAGRAM.md](../COMPONENT_DIAGRAM.md).

---

## 6. Error Handling and Edge Cases

| Scenario | How it is handled |
| :--- | :--- |
| **Missing or malformed input** (blank email, empty password, missing token, unknown `ActionType`, or missing `stationId` on a station-scoped action) | Rejected immediately at `AuthController` with `INVALID_INPUT`. No state is read or modified. |
| **Wrong email or wrong password during login** | `AuthService` returns `INVALID_CREDENTIALS` in both cases without revealing whether the email address exists. When the email exists, `failedLoginAttempts` is incremented. |
| **Repeated failed login attempts** | Once `failedLoginAttempts` reaches the configured lockout threshold (e.g., 5 consecutive failures), `AuthService` sets `status` to `LOCKED` and sets `lockedUntil` to a temporary cooldown period. Subsequent logins during cooldown return `ACCOUNT_LOCKED`. Once `lockedUntil` passes, a valid login resets `failedLoginAttempts` to 0 and restores `status` to `ACTIVE`. |
| **Expired session token** | `AuthService` detects `currentTime > expiresAt`, updates the session status to `EXPIRED` in `SessionStore`, and returns `SESSION_EXPIRED`. The caller must re-authenticate via `authenticateUser`. |
| **Revoked session token** (after logout or admin deactivation) | `SessionStore` holds the session with status `REVOKED`. Any subsequent `verifySession` or `authorizeAction` returns `SESSION_REVOKED`. Calling `revokeSession` on an already revoked session is idempotent and returns the existing revoked summary. |
| **Account disabled while the user holds an active session** | `updateAccountStatus` with `DISABLED` immediately calls `SessionStore.revokeAllForUser(targetUserId)`. In addition, `verifySession` and `authorizeAction` always verify `UserAccount.status` live, ensuring immediate denial (`ACCOUNT_DISABLED` or `SESSION_REVOKED`). |
| **Role mismatch for requested action** (e.g., `LAB_TECHNICIAN` trying to configure alert routing, or `PLANT_OPERATOR` trying to record BIS IS 10500 lab outcomes) | `RolePolicyEvaluator` denies the request and `AuthController` returns `FORBIDDEN_ROLE`. |
| **Station-level scope mismatch** (e.g., `PLANT_OPERATOR` attempting to acknowledge an alert for a station not in their `assignedStationIds`) | `RolePolicyEvaluator` denies the request and `AuthController` returns `STATION_ACCESS_DENIED`. Regional roles (`WATER_MANAGER`, `SYSTEM_ADMIN`) and lab chemists (`LAB_TECHNICIAN`) are not restricted to a single station unless explicitly scoped. |
| **Admin attempts to demote or disable the last active `SYSTEM_ADMIN`** | Before applying a role change away from `SYSTEM_ADMIN` or disabling a `SYSTEM_ADMIN`, `AuthService` checks `UserRepository.countActiveByRole(SYSTEM_ADMIN)`. If the count is 1, the change is refused with `LAST_ADMIN_PROTECTED`. |
| **Duplicate email during concurrent `createUser` requests** | `UserRepository` enforces uniqueness on normalized `email` at save time. Exactly one request succeeds; the concurrent duplicate receives `EMAIL_ALREADY_EXISTS`. |
| **Role or station assignments changed mid-session** | Because `verifySession` and `authorizeAction` read the user's current `UserAccount.role` and active `StationAssignment` records from `UserRepository` on every check, updated permissions take effect immediately without forcing the user to log out. |
| **Unauthenticated public viewer accessing water safety data** | Handled entirely outside this component. **Public Water Safety Portal** has no dependency on Identity & Access Control and never requests a session or role check. |

---

## 7. Design Decisions

### Zero outbound dependencies (foundational leaf provider)
Identity & Access Control stores `StationAssignment.stationId` as an opaque UUID reference rather than calling **Station & Telemetry Registry** to validate station existence. Calling Station & Telemetry Registry would introduce a circular dependency because Station & Telemetry Registry already depends on Identity & Access Control (`Auth & Roles`). Keeping Identity & Access Control free of outbound dependencies preserves an acyclic dependency graph and ensures authentication never fails because another domain component is degraded.

### Live role and account status evaluation over static session claims
Rather than trusting a role snapshot frozen at login time, `verifySession` and `authorizeAction` always check the live `UserAccount` and active `StationAssignment` records in `UserRepository`. In a public-health monitoring system, when a `SYSTEM_ADMIN` revokes an operator's station access or disables a compromised account, the restriction must take effect immediately rather than waiting for a session to expire.

### Non-destructive account deactivation and assignment history
User accounts are never hard-deleted; they transition to `DISABLED`. Likewise, removed `StationAssignment` records are marked `isActive: false` and ended sessions are marked `REVOKED` or `EXPIRED`. Downstream components (**Incident & Alert Management**, **Lab Verification**, and **Analytics & Reporting**) store `userId` references for regulatory and BIS IS 10500 audit trails, so preserving historical user records ensures `getUserSummary` can always resolve who acknowledged an alert or signed off a lab outcome.

### Separation of `RolePolicyEvaluator` from `AuthService`
Authentication mechanics (credentials, lockouts, session expiry) and authorization rules (which `UserRole` and station scopes can execute each `ActionType`) change for different reasons. Isolating permission rules in `RolePolicyEvaluator` allows new internal actions or role-scope policies to be added without risking login or session-validation correctness.

### Protection of the last active `SYSTEM_ADMIN`
AquaSense relies on `SYSTEM_ADMIN` users to register monitoring stations, update BIS IS 10500 limits, manage alert routing, and administer roles. Refusing to demote or disable the final active `SYSTEM_ADMIN` (`LAST_ADMIN_PROTECTED`) prevents accidental administrative lockout of the platform.

### Strict exclusion of the Public Water Safety Portal
Citizens, parents, researchers, and journalists must inspect validated water safety readings without creating accounts (PRD FR 14–15). By keeping Identity & Access Control strictly for internal authenticated users and giving **Public Water Safety Portal** no dependency on it, the public trust boundary remains clean, fast during local water advisories, and impossible to accidentally gate behind login walls.
