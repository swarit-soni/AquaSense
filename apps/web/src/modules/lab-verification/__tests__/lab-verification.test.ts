import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ActionType,
  LabVerdict,
  RiskLevel,
  UserRole,
  VerificationStatus,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import {
  DEFAULT_RECOMMENDED_TESTS,
  LabVerificationRepository,
  LabVerificationService,
  createEmptyLabVerificationStore,
  type AuthPort,
  type AuthorizationResult,
} from "../index";

const TECH_USER_ID = "11111111-1111-4111-8111-111111111111";
const OPERATOR_USER_ID = "22222222-2222-4222-8222-222222222222";
const STATION_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STATION_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STATION_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

function createMockAuthPort(
  override?: Partial<AuthorizationResult> | ((...args: Parameters<AuthPort["authorizeAction"]>) => Promise<AuthorizationResult>),
): AuthPort & { authorizeAction: ReturnType<typeof vi.fn> } {
  const fn = vi.fn(
    async (
      sessionToken: string,
      action: ActionType,
      stationId?: string,
    ): Promise<AuthorizationResult> => {
      if (typeof override === "function") {
        return override(sessionToken, action, stationId);
      }
      return {
        allowed: true,
        userId: TECH_USER_ID,
        role: UserRole.LAB_TECHNICIAN,
        assignedStationIds: [],
        ...override,
      };
    },
  );
  return { authorizeAction: fn };
}

describe("LabVerificationService", () => {
  let repository: LabVerificationRepository;
  let authPort: ReturnType<typeof createMockAuthPort>;
  let currentTime: Date;
  let service: LabVerificationService;

  beforeEach(() => {
    repository = new LabVerificationRepository(
      createEmptyLabVerificationStore(),
    );
    authPort = createMockAuthPort();
    currentTime = new Date("2026-05-01T12:00:00.000Z");
    service = new LabVerificationService({
      authPort,
      repository,
      now: () => new Date(currentTime.getTime()),
    });
  });

  // -------------------------------------------------------------------------
  // 1. Enqueue & Deduplication
  // -------------------------------------------------------------------------

  describe("enqueueVerificationRequest", () => {
    it("enqueues a request in QUEUED status with default BIS IS 10500 tests when omitted", async () => {
      const incidentId = randomUUID();
      const flaggedAt = new Date("2026-05-01T11:30:00.000Z");

      const created = await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Anganwadi Ward 4 Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        requestedByUserId: OPERATOR_USER_ID,
        flaggedAt,
      });

      expect(created.incidentId).toBe(incidentId);
      expect(created.stationId).toBe(STATION_A);
      expect(created.status).toBe(VerificationStatus.QUEUED);
      expect(created.recommendedTests).toEqual([...DEFAULT_RECOMMENDED_TESTS]);
      expect(created.version).toBe(1);
      expect(created.priorityScore).toBeGreaterThan(1_000_000);
    });

    it("rejects duplicate active requests for the same incidentId with DUPLICATE_ACTIVE_REQUEST", async () => {
      const incidentId = randomUUID();
      await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Ward 4 Tank",
        isPrioritySite: false,
        riskLevel: RiskLevel.MODERATE,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await expect(
        service.enqueueVerificationRequest({
          incidentId,
          stationId: STATION_A,
          stationName: "Ward 4 Tank",
          isPrioritySite: false,
          riskLevel: RiskLevel.HIGH,
          flaggedAt: "2026-05-01T10:05:00.000Z",
        }),
      ).rejects.toThrowError(AppError);

      try {
        await service.enqueueVerificationRequest({
          incidentId,
          stationId: STATION_A,
          stationName: "Ward 4 Tank",
          isPrioritySite: false,
          riskLevel: RiskLevel.HIGH,
          flaggedAt: "2026-05-01T10:05:00.000Z",
        });
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe("DUPLICATE_ACTIVE_REQUEST");
      }
    });

    it("allows re-enqueuing an incident after a prior request was CANCELLED", async () => {
      const incidentId = randomUUID();
      const first = await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Ward 4 Tank",
        isPrioritySite: false,
        riskLevel: RiskLevel.MODERATE,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await service.cancelVerificationRequest({
        incidentId,
        reason: "Sensor maintenance false trigger",
      });

      const second = await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Ward 4 Tank",
        isPrioritySite: false,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T11:00:00.000Z",
      });

      expect(second.requestId).not.toBe(first.requestId);
      expect(second.status).toBe(VerificationStatus.QUEUED);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Queue Priority Ordering
  // -------------------------------------------------------------------------

  describe("getTestingQueue", () => {
    it("sorts priority sites first, then CRITICAL > HIGH > MODERATE > LOW, then oldest flaggedAt", async () => {
      const nonPriorityCriticalOld = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "River Intake North",
        isPrioritySite: false,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T08:00:00.000Z",
      });

      const priorityLow = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_B,
        stationName: "Primary School Borewell",
        isPrioritySite: true,
        riskLevel: RiskLevel.LOW,
        flaggedAt: "2026-05-01T11:50:00.000Z",
      });

      const priorityHighNewer = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_B,
        stationName: "Anganwadi Center 2",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T11:00:00.000Z",
      });

      const priorityHighOlder = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_C,
        stationName: "District Hospital Outlet",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T09:00:00.000Z",
      });

      const priorityCritical = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_C,
        stationName: "Girls High School Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T11:30:00.000Z",
      });

      const nonPriorityModerate = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "WTP Outlet 1",
        isPrioritySite: false,
        riskLevel: RiskLevel.MODERATE,
        flaggedAt: "2026-05-01T07:00:00.000Z",
      });

      const nonPriorityHigh = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "WTP Outlet 2",
        isPrioritySite: false,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      const queue = await service.getTestingQueue({
        sessionToken: "valid-lab-token",
      });

      expect(queue.map((item) => item.requestId)).toEqual([
        priorityCritical.requestId,
        priorityHighOlder.requestId,
        priorityHighNewer.requestId,
        priorityLow.requestId,
        nonPriorityCriticalOld.requestId,
        nonPriorityHigh.requestId,
        nonPriorityModerate.requestId,
      ]);

      expect(authPort.authorizeAction).toHaveBeenCalledWith(
        "valid-lab-token",
        ActionType.RECORD_LAB_OUTCOME,
        undefined,
      );
    });

    it("filters queue to assignedStationIds when technician is station-scoped", async () => {
      const scopedAuth = createMockAuthPort({
        assignedStationIds: [STATION_B],
      });
      const scopedService = new LabVerificationService({
        authPort: scopedAuth,
        repository,
        now: () => new Date(currentTime.getTime()),
      });

      await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "Station A",
        isPrioritySite: true,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });
      const reqB = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_B,
        stationName: "Station B",
        isPrioritySite: false,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      const queue = await scopedService.getTestingQueue({
        sessionToken: "scoped-token",
      });
      expect(queue).toHaveLength(1);
      expect(queue[0].requestId).toBe(reqB.requestId);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Sample Status State Machine
  // -------------------------------------------------------------------------

  describe("updateSampleStatus", () => {
    it("enforces valid transitions QUEUED -> SAMPLE_COLLECTED -> IN_TESTING and increments version", async () => {
      const req = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "School Overhead Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      const collected = await service.updateSampleStatus({
        sessionToken: "lab-token",
        requestId: req.requestId,
        newStatus: VerificationStatus.SAMPLE_COLLECTED,
        sampleCode: "SMP-2026-0042",
        notes: "Collected 500mL sterile bottle from outlet tap",
      });

      expect(collected.status).toBe(VerificationStatus.SAMPLE_COLLECTED);
      expect(collected.sampleCode).toBe("SMP-2026-0042");
      expect(collected.assignedTechnicianId).toBe(TECH_USER_ID);
      expect(collected.version).toBe(2);

      const inTesting = await service.updateSampleStatus({
        sessionToken: "lab-token",
        requestId: req.requestId,
        newStatus: VerificationStatus.IN_TESTING,
        notes: "Incubation started for total coliform",
      });

      expect(inTesting.status).toBe(VerificationStatus.IN_TESTING);
      expect(inTesting.version).toBe(3);
    });

    it("rejects skipping QUEUED -> IN_TESTING with INVALID_STATE_TRANSITION", async () => {
      const req = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "School Overhead Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await expect(
        service.updateSampleStatus({
          sessionToken: "lab-token",
          requestId: req.requestId,
          newStatus: VerificationStatus.IN_TESTING,
        }),
      ).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    });

    it("rejects SAMPLE_COLLECTED without sampleCode with INVALID_INPUT", async () => {
      const req = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "School Overhead Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await expect(
        service.updateSampleStatus({
          sessionToken: "lab-token",
          requestId: req.requestId,
          newStatus: VerificationStatus.SAMPLE_COLLECTED,
        }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    });

    it("detects concurrent modification when expectedVersion is stale", async () => {
      const req = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "School Overhead Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await service.updateSampleStatus({
        sessionToken: "lab-token",
        requestId: req.requestId,
        newStatus: VerificationStatus.SAMPLE_COLLECTED,
        sampleCode: "SMP-101",
      });

      await expect(
        service.updateSampleStatus({
          sessionToken: "lab-token",
          requestId: req.requestId,
          newStatus: VerificationStatus.IN_TESTING,
          expectedVersion: 1, // stale version (current is 2)
        }),
      ).rejects.toMatchObject({ code: "CONCURRENT_MODIFICATION" });
    });
  });

  // -------------------------------------------------------------------------
  // 4. Immutable recordLabOutcome & BIS IS 10500 Validation
  // -------------------------------------------------------------------------

  describe("recordLabOutcome", () => {
    it("records an immutable LAB_CONFIRMED outcome, computes BIS compliance, and prevents double recording", async () => {
      const incidentId = randomUUID();
      const req = await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Anganwadi Tank",
        isPrioritySite: true,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T09:00:00.000Z",
      });

      await service.updateSampleStatus({
        sessionToken: "lab-token",
        requestId: req.requestId,
        newStatus: VerificationStatus.SAMPLE_COLLECTED,
        sampleCode: "SMP-900",
      });
      await service.updateSampleStatus({
        sessionToken: "lab-token",
        requestId: req.requestId,
        newStatus: VerificationStatus.IN_TESTING,
      });

      const outcome = await service.recordLabOutcome({
        sessionToken: "lab-token",
        requestId: req.requestId,
        verdict: LabVerdict.LAB_CONFIRMED,
        labReferenceNumber: "BIS-KA-2026-0812",
        testedAt: "2026-05-01T11:45:00.000Z",
        parameterResults: [
          {
            parameterName: "turbidity",
            measuredValue: 8.4,
            unit: "NTU",
            bisAcceptableLimit: 1.0,
            bisPermissibleLimit: 5.0,
          },
          {
            parameterName: "total_coliform",
            measuredValue: 18,
            unit: "MPN/100mL",
            bisAcceptableLimit: 0,
          },
          {
            parameterName: "pH",
            measuredValue: 7.2,
            unit: "pH units",
            bisAcceptableLimit: 8.5,
          },
        ],
        summaryNotes:
          "Confirmed microbial contamination and elevated turbidity exceeding BIS IS 10500 limits.",
      });

      expect(outcome.requestId).toBe(req.requestId);
      expect(outcome.incidentId).toBe(incidentId);
      expect(outcome.verdict).toBe(LabVerdict.LAB_CONFIRMED);
      expect(outcome.verifiedByUserId).toBe(TECH_USER_ID);
      expect(outcome.parameterResults).toHaveLength(3);
      expect(
        outcome.parameterResults.find((p) => p.parameterName === "turbidity")
          ?.withinAcceptableLimit,
      ).toBe(false);
      expect(
        outcome.parameterResults.find(
          (p) => p.parameterName === "total_coliform",
        )?.withinAcceptableLimit,
      ).toBe(false);
      expect(
        outcome.parameterResults.find((p) => p.parameterName === "pH")
          ?.withinAcceptableLimit,
      ).toBe(true);

      // Request detail reflects COMPLETED + immutable outcome
      const detail = await service.getVerificationRequest({
        sessionToken: "lab-token",
        requestId: req.requestId,
      });
      expect(detail.status).toBe(VerificationStatus.COMPLETED);
      expect(detail.outcome?.outcomeId).toBe(outcome.outcomeId);

      // Attempting to record a second outcome fails with OUTCOME_ALREADY_RECORDED
      await expect(
        service.recordLabOutcome({
          sessionToken: "lab-token",
          requestId: req.requestId,
          verdict: LabVerdict.FALSE_ALARM,
          labReferenceNumber: "BIS-KA-2026-0813",
          testedAt: "2026-05-01T11:50:00.000Z",
          parameterResults: [
            {
              parameterName: "turbidity",
              measuredValue: 0.5,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
          ],
          summaryNotes: "Retest attempt",
        }),
      ).rejects.toMatchObject({ code: "OUTCOME_ALREADY_RECORDED" });

      // Attempting to cancel a completed request fails with OUTCOME_ALREADY_RECORDED
      await expect(
        service.cancelVerificationRequest({
          incidentId,
          reason: "Late cancellation",
        }),
      ).rejects.toThrowError(AppError);
      try {
        await service.cancelVerificationRequest({
          incidentId,
          reason: "Late cancellation",
        });
      } catch (err) {
        expect((err as AppError).code).toBe("OUTCOME_ALREADY_RECORDED");
      }
    });

    it("rejects implausible BIS parameters and unexplained verdict contradictions with INVALID_BIS_PARAMETERS", async () => {
      const req = await service.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "Village Handpump",
        isPrioritySite: false,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T09:00:00.000Z",
      });

      // pH out of 0-14 range
      await expect(
        service.recordLabOutcome({
          sessionToken: "lab-token",
          requestId: req.requestId,
          verdict: LabVerdict.LAB_CONFIRMED,
          labReferenceNumber: "BIS-BAD-1",
          testedAt: "2026-05-01T11:00:00.000Z",
          parameterResults: [
            {
              parameterName: "pH",
              measuredValue: 19,
              unit: "pH units",
              bisAcceptableLimit: 8.5,
            },
          ],
          summaryNotes: "Invalid pH reading",
        }),
      ).rejects.toMatchObject({ code: "INVALID_BIS_PARAMETERS" });

      // Duplicate parameter names
      await expect(
        service.recordLabOutcome({
          sessionToken: "lab-token",
          requestId: req.requestId,
          verdict: LabVerdict.FALSE_ALARM,
          labReferenceNumber: "BIS-BAD-2",
          testedAt: "2026-05-01T11:00:00.000Z",
          parameterResults: [
            {
              parameterName: "turbidity",
              measuredValue: 0.4,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
            {
              parameterName: "Turbidity",
              measuredValue: 0.5,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
          ],
          summaryNotes: "Duplicate parameters",
        }),
      ).rejects.toMatchObject({ code: "INVALID_BIS_PARAMETERS" });

      // Unexplained contradiction: FALSE_ALARM despite turbidity breach
      await expect(
        service.recordLabOutcome({
          sessionToken: "lab-token",
          requestId: req.requestId,
          verdict: LabVerdict.FALSE_ALARM,
          labReferenceNumber: "BIS-BAD-3",
          testedAt: "2026-05-01T11:00:00.000Z",
          parameterResults: [
            {
              parameterName: "turbidity",
              measuredValue: 6.5,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
          ],
          summaryNotes: "Looks fine",
        }),
      ).rejects.toMatchObject({ code: "INVALID_BIS_PARAMETERS" });
    });

    it("fails closed with AUTH_SERVICE_UNAVAILABLE when AuthPort throws an unexpected error", async () => {
      const failingAuth = createMockAuthPort(async () => {
        throw new Error("Connection refused");
      });
      const failingService = new LabVerificationService({
        authPort: failingAuth,
        repository,
        now: () => new Date(currentTime.getTime()),
      });

      const req = await failingService.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "Station A",
        isPrioritySite: false,
        riskLevel: RiskLevel.MODERATE,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await expect(
        failingService.recordLabOutcome({
          sessionToken: "lab-token",
          requestId: req.requestId,
          verdict: LabVerdict.FALSE_ALARM,
          labReferenceNumber: "BIS-001",
          testedAt: "2026-05-01T11:00:00.000Z",
          parameterResults: [
            {
              parameterName: "turbidity",
              measuredValue: 0.5,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
          ],
          summaryNotes: "All within BIS IS 10500 acceptable limits.",
        }),
      ).rejects.toMatchObject({ code: "AUTH_SERVICE_UNAVAILABLE" });
    });

    it("propagates FORBIDDEN_ROLE from AuthPort", async () => {
      const forbiddenAuth = createMockAuthPort(async () => {
        throw new AppError(
          "FORBIDDEN_ROLE",
          "PLANT_OPERATOR cannot record lab outcomes",
          403,
        );
      });
      const guardedService = new LabVerificationService({
        authPort: forbiddenAuth,
        repository,
        now: () => new Date(currentTime.getTime()),
      });

      const req = await guardedService.enqueueVerificationRequest({
        incidentId: randomUUID(),
        stationId: STATION_A,
        stationName: "Station A",
        isPrioritySite: false,
        riskLevel: RiskLevel.MODERATE,
        flaggedAt: "2026-05-01T10:00:00.000Z",
      });

      await expect(
        guardedService.recordLabOutcome({
          sessionToken: "operator-token",
          requestId: req.requestId,
          verdict: LabVerdict.FALSE_ALARM,
          labReferenceNumber: "BIS-002",
          testedAt: "2026-05-01T11:00:00.000Z",
          parameterResults: [
            {
              parameterName: "turbidity",
              measuredValue: 0.5,
              unit: "NTU",
              bisAcceptableLimit: 1.0,
            },
          ],
          summaryNotes: "Within limits",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN_ROLE" });
    });
  });

  // -------------------------------------------------------------------------
  // 5. Inter-Component Reads: getLabOutcomeByIncident & listCompletedOutcomes
  // -------------------------------------------------------------------------

  describe("getLabOutcomeByIncident & listCompletedOutcomes", () => {
    it("returns pending status before completion and full outcome after completion", async () => {
      const incidentId = randomUUID();
      const req = await service.enqueueVerificationRequest({
        incidentId,
        stationId: STATION_A,
        stationName: "Station A",
        isPrioritySite: false,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T09:00:00.000Z",
      });

      const pending = await service.getLabOutcomeByIncident({ incidentId });
      expect(pending.requestId).toBe(req.requestId);
      expect(pending.status).toBe(VerificationStatus.QUEUED);
      expect(pending.outcome).toBeUndefined();

      await service.recordLabOutcome({
        sessionToken: "lab-token",
        requestId: req.requestId,
        verdict: LabVerdict.FALSE_ALARM,
        labReferenceNumber: "BIS-FA-100",
        testedAt: "2026-05-01T11:00:00.000Z",
        parameterResults: [
          {
            parameterName: "pH",
            measuredValue: 7.4,
            unit: "pH units",
            bisAcceptableLimit: 8.5,
          },
        ],
        summaryNotes: "Sample clean, sensor transient spike.",
      });

      const completed = await service.getLabOutcomeByIncident({ incidentId });
      expect(completed.status).toBe(VerificationStatus.COMPLETED);
      expect(completed.outcome?.verdict).toBe(LabVerdict.FALSE_ALARM);
      expect(completed.outcome?.labReferenceNumber).toBe("BIS-FA-100");
    });

    it("lists completed outcomes unauthenticated in chronological order with recordedAfter and incidentIds filters", async () => {
      const inc1 = randomUUID();
      const inc2 = randomUUID();
      const inc3 = randomUUID();

      const req1 = await service.enqueueVerificationRequest({
        incidentId: inc1,
        stationId: STATION_A,
        stationName: "Station A",
        isPrioritySite: true,
        riskLevel: RiskLevel.CRITICAL,
        flaggedAt: "2026-05-01T08:00:00.000Z",
      });
      const req2 = await service.enqueueVerificationRequest({
        incidentId: inc2,
        stationId: STATION_B,
        stationName: "Station B",
        isPrioritySite: false,
        riskLevel: RiskLevel.HIGH,
        flaggedAt: "2026-05-01T08:30:00.000Z",
      });
      // req3 stays QUEUED (not completed)
      await service.enqueueVerificationRequest({
        incidentId: inc3,
        stationId: STATION_C,
        stationName: "Station C",
        isPrioritySite: false,
        riskLevel: RiskLevel.LOW,
        flaggedAt: "2026-05-01T09:00:00.000Z",
      });

      currentTime = new Date("2026-05-01T12:00:00.000Z");
      const out1 = await service.recordLabOutcome({
        sessionToken: "lab-token",
        requestId: req1.requestId,
        verdict: LabVerdict.LAB_CONFIRMED,
        labReferenceNumber: "BIS-2026-001",
        testedAt: "2026-05-01T11:30:00.000Z",
        parameterResults: [
          {
            parameterName: "turbidity",
            measuredValue: 7.5,
            unit: "NTU",
            bisAcceptableLimit: 1.0,
          },
        ],
        summaryNotes: "Confirmed high turbidity.",
      });

      currentTime = new Date("2026-05-01T13:00:00.000Z");
      const out2 = await service.recordLabOutcome({
        sessionToken: "lab-token",
        requestId: req2.requestId,
        verdict: LabVerdict.FALSE_ALARM,
        labReferenceNumber: "BIS-2026-002",
        testedAt: "2026-05-01T12:30:00.000Z",
        parameterResults: [
          {
            parameterName: "dissolved_oxygen",
            measuredValue: 7.1,
            unit: "mg/L",
            bisAcceptableLimit: 5.0,
          },
        ],
        summaryNotes: "Dissolved oxygen normal.",
      });

      authPort.authorizeAction.mockClear();

      // Unauthenticated read of all completed outcomes
      const allCompleted = await service.listCompletedOutcomes();
      expect(authPort.authorizeAction).not.toHaveBeenCalled();
      expect(allCompleted.map((o) => o.outcomeId)).toEqual([
        out1.outcomeId,
        out2.outcomeId,
      ]);

      // Filter by recordedAfter
      const afterNoon = await service.listCompletedOutcomes({
        recordedAfter: "2026-05-01T12:00:00.000Z",
      });
      expect(afterNoon.map((o) => o.outcomeId)).toEqual([out2.outcomeId]);

      // Filter by incidentIds
      const onlyInc1 = await service.listCompletedOutcomes({
        incidentIds: [inc1, inc3],
      });
      expect(onlyInc1.map((o) => o.outcomeId)).toEqual([out1.outcomeId]);
    });
  });
});
