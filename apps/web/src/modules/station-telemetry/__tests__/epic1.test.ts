import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  AccountStatus,
  ActionType,
  DeliveryChannel,
  HardwareFaultStatus,
  HardwareFaultType,
  NoticeDeliveryState,
  NoticeType,
  PrioritySiteType,
  UserRole,
  WaterParameter,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  ensureSeeded,
  resetAllEpic1Stores,
} from "@/lib/seed";
import {
  assignRole,
  authenticateUser,
  authorizeAction,
  createUser,
  getUserSummary,
  revokeSession,
  updateAccountStatus,
  verifySession,
} from "@/modules/identity-access";
import {
  configureStationRouting,
  getDeliveryAttempts,
  getDispatchHistory,
  getSandboxDeliveries,
  getStationRouting,
  sendContaminationAlert,
  sendEscalationNotice,
  sendHardwareNotice,
} from "@/modules/notification-escalation";
import {
  checkOfflineStations,
  getHardwareFaults,
  getInternalTelemetryView,
  getLatestValidatedReadings,
  getStationMetadata,
  getValidatedTelemetryHistory,
  ingestTelemetry,
  listStations,
  resolveHardwareFault,
  updateStation,
} from "@/modules/station-telemetry";

async function expectAppError(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<AppError> {
  try {
    await promise;
    throw new Error(`Expected AppError('${expectedCode}') but resolved`);
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    const appErr = err as AppError;
    expect(appErr.code).toBe(expectedCode);
    return appErr;
  }
}

describe("AquaSense Epic 1 — Core Platform Modules", () => {
  beforeEach(() => {
    resetAllEpic1Stores();
  });

  // -------------------------------------------------------------------------
  // 1. Seed & Idempotency
  // -------------------------------------------------------------------------
  describe("Demo Seed (ensureSeeded)", () => {
    it("is idempotent and seeds 4 demo accounts, 6 Indian stations (including School & Anganwadi), and 24h validated telemetry", async () => {
      const first = await ensureSeeded();
      const second = await ensureSeeded();

      expect(second).toBe(first);
      expect(first.stations).toHaveLength(6);

      const stations = await listStations();
      expect(stations).toHaveLength(6);

      const school = stations.find(
        (s) => s.prioritySiteType === PrioritySiteType.SCHOOL,
      );
      const anganwadi = stations.find(
        (s) => s.prioritySiteType === PrioritySiteType.ANGANWADI,
      );
      expect(school).toBeDefined();
      expect(school?.isPrioritySite).toBe(true);
      expect(anganwadi).toBeDefined();
      expect(anganwadi?.isPrioritySite).toBe(true);

      // Verify BIS IS 10500 limits and 24 hours of validated telemetry on school station
      const meta = await getStationMetadata(school!.stationId);
      expect(meta.parameterLimits.length).toBeGreaterThanOrEqual(6);

      const latest = await getLatestValidatedReadings(school!.stationId);
      expect(latest.readings.length).toBe(6);

      const history = await getValidatedTelemetryHistory({
        stationId: school!.stationId,
        fromTimestamp: new Date(Date.now() - 25 * 60 * 60 * 1000),
        toTimestamp: new Date(Date.now() + 60 * 1000),
      });
      // 24 hours * 6 parameters = 144 validated readings
      expect(history.readings.length).toBe(144);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Identity & Access Control
  // -------------------------------------------------------------------------
  describe("Identity & Access Control", () => {
    it("enforces role authorization, station-level scoping for PLANT_OPERATOR, and LAST_ADMIN_PROTECTED", async () => {
      const seeded = await ensureSeeded();
      const [stationA, stationB] = seeded.stations;

      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });
      const labLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.lab.email,
        password: DEMO_PASSWORD,
      });

      // Restrict operator to ONLY stationA
      await assignRole({
        actorSessionToken: adminLogin.sessionToken,
        targetUserId: seeded.users.operatorId,
        newRole: UserRole.PLANT_OPERATOR,
        assignedStationIds: [stationA.stationId],
      });

      const operatorLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.operator.email,
        password: DEMO_PASSWORD,
      });

      // Operator allowed on assigned stationA
      const allowedOp = await authorizeAction({
        sessionToken: operatorLogin.sessionToken,
        action: ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
        stationId: stationA.stationId,
      });
      expect(allowedOp.allowed).toBe(true);

      // Operator denied on unassigned stationB -> STATION_ACCESS_DENIED
      await expectAppError(
        authorizeAction({
          sessionToken: operatorLogin.sessionToken,
          action: ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
          stationId: stationB.stationId,
        }),
        "STATION_ACCESS_DENIED",
      );

      // Operator denied admin/lab actions -> FORBIDDEN_ROLE
      await expectAppError(
        authorizeAction({
          sessionToken: operatorLogin.sessionToken,
          action: ActionType.MANAGE_STATIONS,
        }),
        "FORBIDDEN_ROLE",
      );
      await expectAppError(
        authorizeAction({
          sessionToken: operatorLogin.sessionToken,
          action: ActionType.RECORD_LAB_OUTCOME,
        }),
        "FORBIDDEN_ROLE",
      );

      // Lab technician allowed RECORD_LAB_OUTCOME, denied CONFIGURE_ALERT_ROUTING
      const labAllowed = await authorizeAction({
        sessionToken: labLogin.sessionToken,
        action: ActionType.RECORD_LAB_OUTCOME,
      });
      expect(labAllowed.allowed).toBe(true);
      await expectAppError(
        authorizeAction({
          sessionToken: labLogin.sessionToken,
          action: ActionType.CONFIGURE_ALERT_ROUTING,
        }),
        "FORBIDDEN_ROLE",
      );

      // LAST_ADMIN_PROTECTED: cannot demote or disable the only active SYSTEM_ADMIN
      await expectAppError(
        assignRole({
          actorSessionToken: adminLogin.sessionToken,
          targetUserId: seeded.users.adminId,
          newRole: UserRole.WATER_MANAGER,
        }),
        "LAST_ADMIN_PROTECTED",
      );
      await expectAppError(
        updateAccountStatus({
          actorSessionToken: adminLogin.sessionToken,
          targetUserId: seeded.users.adminId,
          status: AccountStatus.DISABLED,
        }),
        "LAST_ADMIN_PROTECTED",
      );

      // Creating a second SYSTEM_ADMIN allows demoting the first
      const secondAdmin = await createUser({
        actorSessionToken: adminLogin.sessionToken,
        fullName: "Second Admin",
        email: "admin2@aquasense.in",
        initialPassword: "password123",
        role: UserRole.SYSTEM_ADMIN,
      });
      expect(secondAdmin.role).toBe(UserRole.SYSTEM_ADMIN);

      const demoted = await assignRole({
        actorSessionToken: adminLogin.sessionToken,
        targetUserId: seeded.users.adminId,
        newRole: UserRole.WATER_MANAGER,
      });
      expect(demoted.role).toBe(UserRole.WATER_MANAGER);
    });

    it("enforces SESSION_REVOKED, SESSION_EXPIRED, ACCOUNT_DISABLED, and ACCOUNT_LOCKED", async () => {
      const seeded = await ensureSeeded();
      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });
      const operatorLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.operator.email,
        password: DEMO_PASSWORD,
      });

      // Valid session verification
      const verified = await verifySession(operatorLogin.sessionToken);
      expect(verified.userId).toBe(seeded.users.operatorId);

      // Expired session check (passing future time)
      const farFuture = new Date(Date.now() + 48 * 60 * 60 * 1000);
      await expectAppError(
        verifySession(operatorLogin.sessionToken, farFuture),
        "SESSION_EXPIRED",
      );

      // Fresh session -> revokeSession -> SESSION_REVOKED
      const opLogin2 = await authenticateUser({
        email: DEMO_ACCOUNTS.operator.email,
        password: DEMO_PASSWORD,
      });
      const revoked = await revokeSession(opLogin2.sessionToken);
      expect(revoked.status).toBe("REVOKED");
      await expectAppError(
        verifySession(opLogin2.sessionToken),
        "SESSION_REVOKED",
      );

      // Disabling account revokes active sessions and blocks login
      const opLogin3 = await authenticateUser({
        email: DEMO_ACCOUNTS.operator.email,
        password: DEMO_PASSWORD,
      });
      await updateAccountStatus({
        actorSessionToken: adminLogin.sessionToken,
        targetUserId: seeded.users.operatorId,
        status: AccountStatus.DISABLED,
      });
      await expectAppError(
        verifySession(opLogin3.sessionToken),
        "SESSION_REVOKED",
      );
      await expectAppError(
        authenticateUser({
          email: DEMO_ACCOUNTS.operator.email,
          password: DEMO_PASSWORD,
        }),
        "ACCOUNT_DISABLED",
      );

      // 5 consecutive failed logins trigger ACCOUNT_LOCKED
      for (let i = 0; i < 4; i += 1) {
        await expectAppError(
          authenticateUser({
            email: DEMO_ACCOUNTS.lab.email,
            password: "wrong-password",
          }),
          "INVALID_CREDENTIALS",
        );
      }
      await expectAppError(
        authenticateUser({
          email: DEMO_ACCOUNTS.lab.email,
          password: "wrong-password",
        }),
        "ACCOUNT_LOCKED",
      );
      const lockedSummary = await getUserSummary(seeded.users.labId);
      expect(lockedSummary.status).toBe(AccountStatus.LOCKED);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Notification & Escalation Service
  // -------------------------------------------------------------------------
  describe("Notification & Escalation Service", () => {
    it("enforces audience isolation, role validation on routing, and idempotent deduplication", async () => {
      const seeded = await ensureSeeded();
      const station = seeded.stations[0];
      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });

      // Attempting to put a PLANT_OPERATOR into hardwareAdminUserIds fails with RECIPIENT_ROLE_MISMATCH
      await expectAppError(
        configureStationRouting({
          actorSessionToken: adminLogin.sessionToken,
          stationId: station.stationId,
          operatorContactUserIds: [seeded.users.operatorId],
          escalationContactUserIds: [seeded.users.managerId],
          hardwareAdminUserIds: [seeded.users.operatorId],
          enabledChannels: [DeliveryChannel.IN_APP],
        }),
        "RECIPIENT_ROLE_MISMATCH",
      );

      const routing = await getStationRouting({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
      });
      expect(routing.hardwareAdminUserIds).toEqual([seeded.users.adminId]);

      // Contamination alert goes ONLY to PLANT_OPERATOR and is idempotent on deduplicationKey
      const alertId = crypto.randomUUID();
      const dedupKey = `alert-dedup-${alertId}`;
      const firstDispatch = await sendContaminationAlert({
        deduplicationKey: dedupKey,
        stationId: station.stationId,
        stationName: station.name,
        alertId,
        riskLevel: "HIGH",
        verificationStatus: "AI_PREDICTED",
        summary: "Elevated turbidity detected at school overhead tank.",
        recommendedActions: ["Inspect filtration unit", "Collect lab sample"],
        triggeredAt: new Date(),
      });
      const secondDispatch = await sendContaminationAlert({
        deduplicationKey: dedupKey,
        stationId: station.stationId,
        stationName: station.name,
        alertId,
        riskLevel: "HIGH",
        verificationStatus: "AI_PREDICTED",
        summary: "Elevated turbidity detected at school overhead tank.",
        recommendedActions: ["Inspect filtration unit", "Collect lab sample"],
        triggeredAt: new Date(),
      });
      expect(secondDispatch.notificationId).toBe(firstDispatch.notificationId);

      const alertAttempts = await getDeliveryAttempts(
        firstDispatch.notificationId,
      );
      expect(alertAttempts.length).toBeGreaterThan(0);
      expect(
        alertAttempts.every((a) => a.recipientUserId === seeded.users.operatorId),
      ).toBe(true);

      // Escalation notice goes ONLY to WATER_MANAGER
      const esc = await sendEscalationNotice({
        deduplicationKey: `esc-${alertId}`,
        stationId: station.stationId,
        stationName: station.name,
        alertId,
        isPrioritySite: true,
        escalationReason: "PRIORITY_SITE_ALERT",
        riskLevel: "CRITICAL",
        summary: "Priority site school tank requires immediate oversight.",
        triggeredAt: new Date(),
      });
      const escAttempts = await getDeliveryAttempts(esc.notificationId);
      expect(
        escAttempts.every((a) => a.recipientUserId === seeded.users.managerId),
      ).toBe(true);

      // Hardware notice goes ONLY to SYSTEM_ADMIN
      const hw = await sendHardwareNotice({
        deduplicationKey: `hw-${crypto.randomUUID()}`,
        stationId: station.stationId,
        stationName: station.name,
        faultId: crypto.randomUUID(),
        faultType: HardwareFaultType.PROBE_INVALID_READING,
        affectedParameter: WaterParameter.PH,
        diagnosticSummary: "pH probe returned -4.0 pH.",
        detectedAt: new Date(),
      });
      const hwAttempts = await getDeliveryAttempts(hw.notificationId);
      expect(hwAttempts.length).toBe(3); // IN_APP, EMAIL, SMS
      expect(
        hwAttempts.every((a) => a.recipientUserId === seeded.users.adminId),
      ).toBe(true);

      const history = await getDispatchHistory({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
      });
      expect(history.length).toBe(3);
    });
  });

  // -------------------------------------------------------------------------
  // 4. Hardware Fault Quarantine & Strict Admin-Only Hardware Notice
  // -------------------------------------------------------------------------
  describe("Station & Telemetry Registry — ProbeHealthValidator & Quarantine", () => {
    it("quarantines physically invalid readings (QUARANTINED_INVALID), excludes them from Validated Telemetry, and dispatches HARDWARE_MAINTENANCE ONLY to SYSTEM_ADMIN", async () => {
      const seeded = await ensureSeeded();
      const station = seeded.stations[0];
      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });

      const beforeLatest = await getLatestValidatedReadings(station.stationId);
      const beforePh = beforeLatest.readings.find(
        (r) => r.parameterCode === WaterParameter.PH,
      );
      expect(beforePh).toBeDefined();

      const now = new Date();
      // Ingest physically impossible pH (-3.5) and negative turbidity (-8.0), alongside valid temperature (25.1)
      const ingestResult = await ingestTelemetry({
        stationCode: station.stationCode,
        deviceKey: station.deviceKey,
        packetId: "pkt-invalid-probe-001",
        recordedAt: now,
        readings: [
          { parameterCode: WaterParameter.PH, value: -3.5, unit: "pH" },
          { parameterCode: WaterParameter.TURBIDITY, value: -8.0, unit: "NTU" },
          { parameterCode: WaterParameter.TEMPERATURE, value: 25.1, unit: "°C" },
        ],
      });

      expect(ingestResult.validatedCount).toBe(1);
      expect(ingestResult.quarantinedCount).toBe(2);
      expect(ingestResult.openedFaultIds).toHaveLength(2);

      // Validated Telemetry MUST NEVER return quarantined values
      const afterLatest = await getLatestValidatedReadings(station.stationId);
      const afterPh = afterLatest.readings.find(
        (r) => r.parameterCode === WaterParameter.PH,
      );
      const afterTurbidity = afterLatest.readings.find(
        (r) => r.parameterCode === WaterParameter.TURBIDITY,
      );
      const afterTemp = afterLatest.readings.find(
        (r) => r.parameterCode === WaterParameter.TEMPERATURE,
      );

      expect(afterPh?.value).toBe(beforePh?.value);
      expect(afterPh?.value).not.toBe(-3.5);
      expect(afterTurbidity?.value).toBeGreaterThanOrEqual(0);
      expect(afterTemp?.value).toBe(25.1);

      const history = await getValidatedTelemetryHistory({
        stationId: station.stationId,
        fromTimestamp: new Date(now.getTime() - 60_000),
        toTimestamp: new Date(now.getTime() + 60_000),
      });
      expect(history.readings.some((r) => r.value === -3.5)).toBe(false);
      expect(history.readings.some((r) => r.value === -8.0)).toBe(false);
      expect(history.readings.some((r) => r.value === 25.1)).toBe(true);

      // HardwareFaults opened & dispatched
      const openFaults = await getHardwareFaults({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        status: HardwareFaultStatus.OPEN,
      });
      expect(openFaults).toHaveLength(2);
      expect(
        openFaults.every(
          (f) =>
            f.faultType === HardwareFaultType.PROBE_INVALID_READING &&
            f.noticeDeliveryStatus === NoticeDeliveryState.DISPATCHED,
        ),
      ).toBe(true);

      // Verify HARDWARE_MAINTENANCE notices were delivered ONLY to SYSTEM_ADMIN
      const hwNotices = await getDispatchHistory({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        noticeType: NoticeType.HARDWARE_MAINTENANCE,
      });
      expect(hwNotices).toHaveLength(2);

      for (const notice of hwNotices) {
        const attempts = await getDeliveryAttempts(notice.notificationId);
        expect(attempts.length).toBeGreaterThan(0);
        for (const attempt of attempts) {
          expect(attempt.recipientUserId).toBe(seeded.users.adminId);
          expect(attempt.recipientUserId).not.toBe(seeded.users.operatorId);
          expect(attempt.recipientUserId).not.toBe(seeded.users.managerId);
        }
      }

      // Sandbox delivery log must contain zero entries for operator or manager
      const sandbox = getSandboxDeliveries();
      expect(
        sandbox.every((entry) => entry.recipientUserId === seeded.users.adminId),
      ).toBe(true);
    });

    it("quarantines flatlined probes (QUARANTINED_FLATLINED across >= 4 consecutive intervals), excludes them from Validated Telemetry, and auto-resolves on recovery", async () => {
      const seeded = await ensureSeeded();
      const station = seeded.stations[1];
      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });

      const baseTime = Date.now() - 4 * 60_000;
      const flatVal = 7.77;

      // Send 3 identical readings (first 3 are still VALIDATED since window = 4)
      for (let i = 0; i < 3; i += 1) {
        const res = await ingestTelemetry({
          stationCode: station.stationCode,
          deviceKey: station.deviceKey,
          packetId: `flatline-pkt-${i}`,
          recordedAt: new Date(baseTime + i * 60_000),
          readings: [
            { parameterCode: WaterParameter.PH, value: flatVal, unit: "pH" },
          ],
        });
        expect(res.validatedCount).toBe(1);
        expect(res.quarantinedCount).toBe(0);
      }

      // 4th consecutive identical reading -> QUARANTINED_FLATLINED + PROBE_FLATLINED fault
      const fourthTs = new Date(baseTime + 3 * 60_000);
      const fourthRes = await ingestTelemetry({
        stationCode: station.stationCode,
        deviceKey: station.deviceKey,
        packetId: "flatline-pkt-3",
        recordedAt: fourthTs,
        readings: [
          { parameterCode: WaterParameter.PH, value: flatVal, unit: "pH" },
        ],
      });
      expect(fourthRes.validatedCount).toBe(0);
      expect(fourthRes.quarantinedCount).toBe(1);
      expect(fourthRes.openedFaultIds).toHaveLength(1);

      // 4th timestamp must NOT appear in validated history
      const fourthWindow = await getValidatedTelemetryHistory({
        stationId: station.stationId,
        fromTimestamp: fourthTs,
        toTimestamp: fourthTs,
        parameterCodes: [WaterParameter.PH],
      });
      expect(fourthWindow.readings).toHaveLength(0);

      // Verify OPEN PROBE_FLATLINED fault and admin-only notification
      const openFaults = await getHardwareFaults({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        status: HardwareFaultStatus.OPEN,
        faultType: HardwareFaultType.PROBE_FLATLINED,
      });
      expect(openFaults).toHaveLength(1);
      expect(openFaults[0].affectedParameter).toBe(WaterParameter.PH);

      const hwNotices = await getDispatchHistory({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        noticeType: NoticeType.HARDWARE_MAINTENANCE,
      });
      expect(hwNotices).toHaveLength(1);
      const attempts = await getDeliveryAttempts(hwNotices[0].notificationId);
      expect(
        attempts.every((a) => a.recipientUserId === seeded.users.adminId),
      ).toBe(true);

      // Sending a new varied valid reading auto-resolves the PROBE_FLATLINED fault
      const recoveryRes = await ingestTelemetry({
        stationCode: station.stationCode,
        deviceKey: station.deviceKey,
        packetId: "flatline-recovery-001",
        recordedAt: new Date(baseTime + 4 * 60_000),
        readings: [
          { parameterCode: WaterParameter.PH, value: 7.35, unit: "pH" },
        ],
      });
      expect(recoveryRes.validatedCount).toBe(1);
      expect(recoveryRes.resolvedFaultIds).toContain(openFaults[0].faultId);
    });

    it("detects offline stations, supports admin fault resolution, and gates getInternalTelemetryView", async () => {
      const seeded = await ensureSeeded();
      const station = seeded.stations[2];
      const adminLogin = await authenticateUser({
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_PASSWORD,
      });

      // Evaluate 2 hours in the future -> stations exceed 2 * 15m = 30m threshold
      const checkSummary = await checkOfflineStations({
        evaluatedAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
      });
      expect(checkSummary.stationsChecked).toBe(6);
      expect(checkSummary.newlyOfflineStationIds).toContain(station.stationId);

      const openOffline = await getHardwareFaults({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        status: HardwareFaultStatus.OPEN,
        faultType: HardwareFaultType.STATION_OFFLINE,
      });
      expect(openOffline).toHaveLength(1);

      // Manually resolve fault and verify double-resolve throws FAULT_ALREADY_RESOLVED
      const resolved = await resolveHardwareFault({
        actorSessionToken: adminLogin.sessionToken,
        faultId: openOffline[0].faultId,
        resolutionNote: "Replaced cellular modem antenna on site.",
      });
      expect(resolved.status).toBe(HardwareFaultStatus.RESOLVED);
      await expectAppError(
        resolveHardwareFault({
          actorSessionToken: adminLogin.sessionToken,
          faultId: openOffline[0].faultId,
          resolutionNote: "Duplicate close",
        }),
        "FAULT_ALREADY_RESOLVED",
      );

      // Admin can inspect internal telemetry view and update station metadata
      const view = await getInternalTelemetryView({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
      });
      expect(view.station.stationId).toBe(station.stationId);
      expect(view.latestValidatedReadings.readings.length).toBe(6);

      const updated = await updateStation({
        actorSessionToken: adminLogin.sessionToken,
        stationId: station.stationId,
        name: "Parvati WTP Clear Water Outlet (Upgraded)",
      });
      expect(updated.name).toBe("Parvati WTP Clear Water Outlet (Upgraded)");
    });
  });
});
