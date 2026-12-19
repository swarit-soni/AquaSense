import { randomUUID } from "node:crypto";
import {
  ActionType,
  LAB_VERDICT_VALUES,
  LabVerdict,
  RISK_LEVEL_VALUES,
  RiskLevel,
  VERIFICATION_STATUS_VALUES,
  VerificationStatus,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError, type AppErrorCode } from "@/lib/errors";
import {
  DrizzleLabVerificationRepository,
  type ILabVerificationRepository,
} from "./drizzle-repository";
import {
  LabVerificationRepository,
  getGlobalLabVerificationRepository,
  type StoredOutcomeBundle,
} from "./repository";
import type {
  AuthPort,
  AuthorizationResult,
  BisParameterInput,
  BisParameterResult,
  CancelVerificationRequestInput,
  EnqueueVerificationRequestInput,
  GetLabOutcomeByIncidentInput,
  GetTestingQueueInput,
  GetVerificationRequestInput,
  IncidentVerificationResult,
  LabOutcome,
  LabOutcomeRecord,
  ListCompletedOutcomesInput,
  RecordLabOutcomeInput,
  UpdateSampleStatusInput,
  VerificationRequest,
  VerificationRequestDetail,
  VerificationRequestSummary,
} from "./types";

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

export const DEFAULT_RECOMMENDED_TESTS: readonly string[] = [
  "pH",
  "turbidity",
  "dissolved_oxygen",
  "total_coliform",
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROPAGATED_AUTH_ERROR_CODES = new Set<AppErrorCode>([
  "INVALID_INPUT",
  "SESSION_NOT_FOUND",
  "SESSION_EXPIRED",
  "SESSION_REVOKED",
  "ACCOUNT_DISABLED",
  "FORBIDDEN_ROLE",
  "STATION_ACCESS_DENIED",
]);

const RISK_LEVEL_RANK: Record<RiskLevel, number> = {
  [RiskLevel.CRITICAL]: 4,
  [RiskLevel.HIGH]: 3,
  [RiskLevel.MODERATE]: 2,
  [RiskLevel.LOW]: 1,
};

function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseDateInput(value: unknown, fieldName: string): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new AppError(
        "INVALID_INPUT",
        `${fieldName} must be a valid date`,
        400,
      );
    }
    return new Date(value.getTime());
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new AppError(
        "INVALID_INPUT",
        `${fieldName} must be a valid ISO date string`,
        400,
      );
    }
    return parsed;
  }
  throw new AppError("INVALID_INPUT", `${fieldName} is required`, 400);
}

function assertRiskLevel(value: unknown): asserts value is RiskLevel {
  if (
    typeof value !== "string" ||
    !(RISK_LEVEL_VALUES as readonly string[]).includes(value)
  ) {
    throw new AppError("INVALID_INPUT", `Invalid riskLevel: ${String(value)}`, 400);
  }
}

function assertVerificationStatus(
  value: unknown,
): asserts value is VerificationStatus {
  if (
    typeof value !== "string" ||
    !(VERIFICATION_STATUS_VALUES as readonly string[]).includes(value)
  ) {
    throw new AppError(
      "INVALID_INPUT",
      `Invalid verification status: ${String(value)}`,
      400,
    );
  }
}

function assertLabVerdict(value: unknown): asserts value is LabVerdict {
  if (
    typeof value !== "string" ||
    !(LAB_VERDICT_VALUES as readonly string[]).includes(value)
  ) {
    throw new AppError(
      "INVALID_INPUT",
      `Invalid lab verdict: ${String(value)}`,
      400,
    );
  }
}

// ---------------------------------------------------------------------------
// QueuePrioritizer (LLD Section 2)
// ---------------------------------------------------------------------------

export class QueuePrioritizer {
  computePriorityScore(
    request: Pick<VerificationRequest, "isPrioritySite" | "riskLevel" | "flaggedAt">,
    referenceTime: Date = new Date(),
  ): number {
    const prioritySiteWeight = request.isPrioritySite ? 1_000_000 : 0;
    const riskWeight = RISK_LEVEL_RANK[request.riskLevel] * 100_000;
    const waitMinutes = Math.max(
      0,
      Math.floor(
        (referenceTime.getTime() - request.flaggedAt.getTime()) / 60_000,
      ),
    );
    const waitBonus = Math.min(99_999, waitMinutes);
    return prioritySiteWeight + riskWeight + waitBonus;
  }

  sortOpenRequests(requests: VerificationRequest[]): VerificationRequest[] {
    return [...requests].sort((a, b) => {
      // 1. Priority sites first
      if (a.isPrioritySite !== b.isPrioritySite) {
        return a.isPrioritySite ? -1 : 1;
      }

      // 2. Risk level: CRITICAL > HIGH > MODERATE > LOW
      const riskDiff =
        RISK_LEVEL_RANK[b.riskLevel] - RISK_LEVEL_RANK[a.riskLevel];
      if (riskDiff !== 0) {
        return riskDiff;
      }

      // 3. Oldest flaggedAt first
      const flaggedDiff = a.flaggedAt.getTime() - b.flaggedAt.getTime();
      if (flaggedDiff !== 0) {
        return flaggedDiff;
      }

      // 4. Deterministic tie-breakers
      const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createdDiff !== 0) {
        return createdDiff;
      }
      return a.id.localeCompare(b.id);
    });
  }
}

// ---------------------------------------------------------------------------
// BisComplianceValidator (LLD Section 2 & 5)
// ---------------------------------------------------------------------------

const MIN_CONTRADICTION_JUSTIFICATION_LENGTH = 20;

export class BisComplianceValidator {
  validateParameterResults(parameterResults: BisParameterInput[]): void {
    const seen = new Set<string>();

    for (const item of parameterResults) {
      if (!isNonEmptyString(item.parameterName)) {
        throw new AppError(
          "INVALID_BIS_PARAMETERS",
          "Each BIS parameter must have a non-empty parameterName",
          400,
        );
      }
      if (!isNonEmptyString(item.unit)) {
        throw new AppError(
          "INVALID_BIS_PARAMETERS",
          `Parameter '${item.parameterName}' must specify a non-empty unit`,
          400,
        );
      }

      const normalized = item.parameterName.trim().toLowerCase();
      if (seen.has(normalized)) {
        throw new AppError(
          "INVALID_BIS_PARAMETERS",
          `Duplicate BIS parameter '${item.parameterName}' in submission`,
          400,
        );
      }
      seen.add(normalized);

      if (
        typeof item.measuredValue !== "number" ||
        !Number.isFinite(item.measuredValue)
      ) {
        throw new AppError(
          "INVALID_BIS_PARAMETERS",
          `Parameter '${item.parameterName}' measuredValue must be a finite number`,
          400,
        );
      }

      if (
        typeof item.bisAcceptableLimit !== "number" ||
        !Number.isFinite(item.bisAcceptableLimit) ||
        item.bisAcceptableLimit < 0
      ) {
        throw new AppError(
          "INVALID_BIS_PARAMETERS",
          `Parameter '${item.parameterName}' bisAcceptableLimit must be a non-negative finite number`,
          400,
        );
      }

      if (item.bisPermissibleLimit !== undefined) {
        if (
          typeof item.bisPermissibleLimit !== "number" ||
          !Number.isFinite(item.bisPermissibleLimit) ||
          item.bisPermissibleLimit < 0
        ) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `Parameter '${item.parameterName}' bisPermissibleLimit must be a non-negative finite number`,
            400,
          );
        }
      }

      // Physical plausibility bounds
      if (normalized === "ph") {
        if (item.measuredValue < 0 || item.measuredValue > 14) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `pH measuredValue (${item.measuredValue}) must be within 0 to 14`,
            400,
          );
        }
        if (item.bisAcceptableLimit < 0 || item.bisAcceptableLimit > 14) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `pH bisAcceptableLimit (${item.bisAcceptableLimit}) must be within 0 to 14`,
            400,
          );
        }
        if (
          item.bisPermissibleLimit !== undefined &&
          (item.bisPermissibleLimit < 0 || item.bisPermissibleLimit > 14)
        ) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `pH bisPermissibleLimit (${item.bisPermissibleLimit}) must be within 0 to 14`,
            400,
          );
        }
      } else if (normalized === "temperature") {
        if (item.measuredValue < -5 || item.measuredValue > 100) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `Temperature measuredValue (${item.measuredValue}) is outside plausible water bounds (-5 to 100)`,
            400,
          );
        }
      } else {
        if (item.measuredValue < 0) {
          throw new AppError(
            "INVALID_BIS_PARAMETERS",
            `Parameter '${item.parameterName}' measuredValue (${item.measuredValue}) cannot be negative`,
            400,
          );
        }
      }
    }
  }

  evaluateStandardCompliance(input: BisParameterInput): boolean {
    const normalized = input.parameterName.trim().toLowerCase();

    if (normalized === "ph") {
      // BIS IS 10500 acceptable pH range is 6.5 - 8.5
      if (input.bisAcceptableLimit >= 6.5) {
        return (
          input.measuredValue >= 6.5 &&
          input.measuredValue <= input.bisAcceptableLimit
        );
      }
      return (
        input.measuredValue >= input.bisAcceptableLimit &&
        input.measuredValue <= 8.5
      );
    }

    if (normalized === "dissolved_oxygen" || normalized === "do") {
      // Higher dissolved oxygen is better; acceptable limit is a minimum floor
      return input.measuredValue >= input.bisAcceptableLimit;
    }

    if (normalized === "residual_chlorine") {
      // BIS IS 10500: minimum 0.2 mg/L acceptable, optional upper permissible limit (e.g. 1.0 mg/L)
      if (input.measuredValue < input.bisAcceptableLimit) {
        return false;
      }
      if (
        input.bisPermissibleLimit !== undefined &&
        input.measuredValue > input.bisPermissibleLimit
      ) {
        return false;
      }
      return true;
    }

    // Standard upper-bound BIS IS 10500 parameters (turbidity, TDS, coliform, nitrate, etc.)
    return input.measuredValue <= input.bisAcceptableLimit;
  }

  validateVerdictConsistency(
    verdict: LabVerdict,
    results: BisParameterResult[],
    summaryNotes: string,
  ): void {
    const hasBreach = results.some((r) => !r.withinAcceptableLimit);
    const contradicts =
      (verdict === LabVerdict.FALSE_ALARM && hasBreach) ||
      (verdict === LabVerdict.LAB_CONFIRMED && !hasBreach);

    if (
      contradicts &&
      summaryNotes.trim().length < MIN_CONTRADICTION_JUSTIFICATION_LENGTH
    ) {
      throw new AppError(
        "INVALID_BIS_PARAMETERS",
        `Verdict '${verdict}' contradicts BIS IS 10500 parameter compliance flags; summaryNotes must provide an explicit chemist justification (at least ${MIN_CONTRADICTION_JUSTIFICATION_LENGTH} characters)`,
        400,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

function toRequestSummary(req: VerificationRequest): VerificationRequestSummary {
  return {
    requestId: req.id,
    incidentId: req.incidentId,
    stationId: req.stationId,
    stationName: req.stationName,
    isPrioritySite: req.isPrioritySite,
    riskLevel: req.riskLevel,
    status: req.status,
    priorityScore: req.priorityScore,
    recommendedTests: [...req.recommendedTests],
    flaggedAt: new Date(req.flaggedAt.getTime()),
    ...(req.sampleCode !== undefined ? { sampleCode: req.sampleCode } : {}),
    ...(req.collectedAt !== undefined
      ? { collectedAt: new Date(req.collectedAt.getTime()) }
      : {}),
    ...(req.sampleNotes !== undefined ? { sampleNotes: req.sampleNotes } : {}),
    ...(req.requestedByUserId !== undefined
      ? { requestedByUserId: req.requestedByUserId }
      : {}),
    ...(req.assignedTechnicianId !== undefined
      ? { assignedTechnicianId: req.assignedTechnicianId }
      : {}),
    ...(req.cancellationReason !== undefined
      ? { cancellationReason: req.cancellationReason }
      : {}),
    updatedAt: new Date(req.updatedAt.getTime()),
    version: req.version,
  };
}

function toOutcomeRecord(bundle: StoredOutcomeBundle): LabOutcomeRecord {
  const { outcome, parameterResults } = bundle;
  return {
    outcomeId: outcome.id,
    requestId: outcome.requestId,
    incidentId: outcome.incidentId,
    stationId: outcome.stationId,
    verdict: outcome.verdict,
    labReferenceNumber: outcome.labReferenceNumber,
    verifiedByUserId: outcome.verifiedByUserId,
    testedAt: new Date(outcome.testedAt.getTime()),
    recordedAt: new Date(outcome.recordedAt.getTime()),
    parameterResults: parameterResults.map((p) => ({ ...p })),
    summaryNotes: outcome.summaryNotes,
  };
}

// ---------------------------------------------------------------------------
// LabVerificationService (LLD Section 2 & 3)
// ---------------------------------------------------------------------------

export interface LabVerificationServiceOptions {
  authPort: AuthPort;
  repository?: ILabVerificationRepository;
  prioritizer?: QueuePrioritizer;
  complianceValidator?: BisComplianceValidator;
  now?: () => Date;
}

export class LabVerificationService {
  private readonly authPort: AuthPort;
  private readonly repository: ILabVerificationRepository;
  private readonly prioritizer: QueuePrioritizer;
  private readonly complianceValidator: BisComplianceValidator;
  private readonly now: () => Date;

  constructor(options: LabVerificationServiceOptions) {
    this.authPort = options.authPort;
    this.repository =
      options.repository ??
      (isDatabaseConfigured()
        ? new DrizzleLabVerificationRepository()
        : getGlobalLabVerificationRepository());
    this.prioritizer = options.prioritizer ?? new QueuePrioritizer();
    this.complianceValidator =
      options.complianceValidator ?? new BisComplianceValidator();
    this.now = options.now ?? (() => new Date());
  }

  private async authorizeLabTechnician(
    sessionToken: string,
    stationId?: string,
  ): Promise<AuthorizationResult> {
    if (!isNonEmptyString(sessionToken)) {
      throw new AppError("INVALID_INPUT", "sessionToken is required", 400);
    }

    let result: AuthorizationResult;
    try {
      result = await this.authPort.authorizeAction(
        sessionToken,
        ActionType.RECORD_LAB_OUTCOME,
        stationId,
      );
    } catch (err) {
      if (isAppError(err) && PROPAGATED_AUTH_ERROR_CODES.has(err.code)) {
        throw err;
      }
      throw new AppError(
        "AUTH_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is unavailable",
        503,
      );
    }

    if (!result.allowed) {
      throw new AppError(
        "FORBIDDEN_ROLE",
        "User is not authorized to perform RECORD_LAB_OUTCOME",
        403,
      );
    }

    if (
      stationId !== undefined &&
      result.assignedStationIds.length > 0 &&
      !result.assignedStationIds.includes(stationId)
    ) {
      throw new AppError(
        "STATION_ACCESS_DENIED",
        `User ${result.userId} does not have access to station ${stationId}`,
        403,
      );
    }

    return result;
  }

  // 1. enqueueVerificationRequest
  async enqueueVerificationRequest(
    input: EnqueueVerificationRequestInput,
  ): Promise<VerificationRequestSummary> {
    if (!isValidUuid(input.incidentId)) {
      throw new AppError("INVALID_INPUT", "incidentId must be a valid UUID", 400);
    }
    if (!isValidUuid(input.stationId)) {
      throw new AppError("INVALID_INPUT", "stationId must be a valid UUID", 400);
    }
    if (!isNonEmptyString(input.stationName)) {
      throw new AppError("INVALID_INPUT", "stationName is required", 400);
    }
    if (typeof input.isPrioritySite !== "boolean") {
      throw new AppError("INVALID_INPUT", "isPrioritySite must be a boolean", 400);
    }
    assertRiskLevel(input.riskLevel);
    if (
      input.requestedByUserId !== undefined &&
      !isValidUuid(input.requestedByUserId)
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "requestedByUserId must be a valid UUID",
        400,
      );
    }
    const flaggedAt = parseDateInput(input.flaggedAt, "flaggedAt");

    const cleanedTests =
      input.recommendedTests
        ?.map((t) => t.trim())
        .filter((t) => t.length > 0) ?? [];
    const recommendedTests =
      cleanedTests.length > 0 ? cleanedTests : [...DEFAULT_RECOMMENDED_TESTS];

    const existingActive = await this.repository.findActiveRequestByIncidentId(
      input.incidentId,
    );
    if (existingActive) {
      throw new AppError(
        "DUPLICATE_ACTIVE_REQUEST",
        `An active or completed verification request (${existingActive.id}) already exists for incident ${input.incidentId}`,
        409,
      );
    }

    const currentTime = this.now();
    const priorityScore = this.prioritizer.computePriorityScore(
      {
        isPrioritySite: input.isPrioritySite,
        riskLevel: input.riskLevel,
        flaggedAt,
      },
      currentTime,
    );

    const request: VerificationRequest = {
      id: randomUUID(),
      incidentId: input.incidentId,
      stationId: input.stationId,
      stationName: input.stationName.trim(),
      isPrioritySite: input.isPrioritySite,
      riskLevel: input.riskLevel,
      recommendedTests,
      priorityScore,
      status: VerificationStatus.QUEUED,
      ...(input.requestedByUserId !== undefined
        ? { requestedByUserId: input.requestedByUserId }
        : {}),
      flaggedAt,
      createdAt: currentTime,
      updatedAt: currentTime,
      version: 1,
    };

    const saved = await this.repository.saveRequest(request);
    return toRequestSummary(saved);
  }

  // 2. getTestingQueue
  async getTestingQueue(
    input: GetTestingQueueInput,
  ): Promise<VerificationRequestSummary[]> {
    if (!isNonEmptyString(input.sessionToken)) {
      throw new AppError("INVALID_INPUT", "sessionToken is required", 400);
    }
    if (input.statusFilter !== undefined) {
      if (!Array.isArray(input.statusFilter)) {
        throw new AppError(
          "INVALID_INPUT",
          "statusFilter must be an array of VerificationStatus",
          400,
        );
      }
      for (const s of input.statusFilter) {
        assertVerificationStatus(s);
      }
    }
    if (input.riskLevelFilter !== undefined) {
      assertRiskLevel(input.riskLevelFilter);
    }

    const auth = await this.authorizeLabTechnician(input.sessionToken);

    let requests = await this.repository.findOpenRequests(input.statusFilter);

    // Station scope filtering when technician is assigned specific stations
    if (auth.assignedStationIds.length > 0) {
      const allowedStations = new Set(auth.assignedStationIds);
      requests = requests.filter((req) => allowedStations.has(req.stationId));
    }

    if (input.prioritySiteOnly) {
      requests = requests.filter((req) => req.isPrioritySite);
    }

    if (input.riskLevelFilter !== undefined) {
      requests = requests.filter(
        (req) => req.riskLevel === input.riskLevelFilter,
      );
    }

    const currentTime = this.now();
    const rescored = requests.map((req) => ({
      ...req,
      priorityScore: this.prioritizer.computePriorityScore(req, currentTime),
    }));

    return this.prioritizer.sortOpenRequests(rescored).map(toRequestSummary);
  }

  // 3. getVerificationRequest
  async getVerificationRequest(
    input: GetVerificationRequestInput,
  ): Promise<VerificationRequestDetail> {
    if (!isNonEmptyString(input.sessionToken)) {
      throw new AppError("INVALID_INPUT", "sessionToken is required", 400);
    }
    if (!isValidUuid(input.requestId)) {
      throw new AppError("INVALID_INPUT", "requestId must be a valid UUID", 400);
    }

    const request = await this.repository.findRequestById(input.requestId);
    if (!request) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `Verification request ${input.requestId} not found`,
        404,
      );
    }

    await this.authorizeLabTechnician(input.sessionToken, request.stationId);

    const outcomeBundle =
      request.status === VerificationStatus.COMPLETED
        ? await this.repository.findOutcomeByRequestId(request.id)
        : null;

    return {
      ...request,
      ...(outcomeBundle ? { outcome: toOutcomeRecord(outcomeBundle) } : {}),
    };
  }

  // 4. updateSampleStatus
  async updateSampleStatus(
    input: UpdateSampleStatusInput,
  ): Promise<VerificationRequestSummary> {
    if (!isNonEmptyString(input.sessionToken)) {
      throw new AppError("INVALID_INPUT", "sessionToken is required", 400);
    }
    if (!isValidUuid(input.requestId)) {
      throw new AppError("INVALID_INPUT", "requestId must be a valid UUID", 400);
    }
    assertVerificationStatus(input.newStatus);

    if (
      input.newStatus !== VerificationStatus.SAMPLE_COLLECTED &&
      input.newStatus !== VerificationStatus.IN_TESTING
    ) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `updateSampleStatus only supports transitions to SAMPLE_COLLECTED or IN_TESTING, got ${input.newStatus}`,
        409,
      );
    }

    if (
      input.newStatus === VerificationStatus.SAMPLE_COLLECTED &&
      !isNonEmptyString(input.sampleCode)
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "sampleCode is required when transitioning to SAMPLE_COLLECTED",
        400,
      );
    }

    const collectedAt =
      input.collectedAt !== undefined
        ? parseDateInput(input.collectedAt, "collectedAt")
        : undefined;

    const request = await this.repository.findRequestById(input.requestId);
    if (!request) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `Verification request ${input.requestId} not found`,
        404,
      );
    }

    const auth = await this.authorizeLabTechnician(
      input.sessionToken,
      request.stationId,
    );

    // Enforce strict state machine: QUEUED -> SAMPLE_COLLECTED -> IN_TESTING
    const isValidTransition =
      (request.status === VerificationStatus.QUEUED &&
        input.newStatus === VerificationStatus.SAMPLE_COLLECTED) ||
      (request.status === VerificationStatus.SAMPLE_COLLECTED &&
        input.newStatus === VerificationStatus.IN_TESTING);

    if (!isValidTransition) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `Cannot transition verification request ${request.id} from ${request.status} to ${input.newStatus}`,
        409,
      );
    }

    const expectedVersion = input.expectedVersion ?? request.version;
    const currentTime = this.now();

    const updated: VerificationRequest = {
      ...request,
      status: input.newStatus,
      assignedTechnicianId: auth.userId,
      ...(input.sampleCode !== undefined
        ? { sampleCode: input.sampleCode.trim() }
        : {}),
      ...(input.newStatus === VerificationStatus.SAMPLE_COLLECTED
        ? { collectedAt: collectedAt ?? currentTime }
        : collectedAt !== undefined
          ? { collectedAt }
          : {}),
      ...(input.notes !== undefined ? { sampleNotes: input.notes.trim() } : {}),
      updatedAt: currentTime,
      version: request.version + 1,
    };

    const saved = await this.repository.saveRequest(updated, expectedVersion);
    return toRequestSummary(saved);
  }

  // 5. recordLabOutcome
  async recordLabOutcome(
    input: RecordLabOutcomeInput,
  ): Promise<LabOutcomeRecord> {
    // Step 1: Validate input shape before any auth or repository access
    if (!isNonEmptyString(input.sessionToken)) {
      throw new AppError("INVALID_INPUT", "sessionToken is required", 400);
    }
    if (!isValidUuid(input.requestId)) {
      throw new AppError("INVALID_INPUT", "requestId must be a valid UUID", 400);
    }
    assertLabVerdict(input.verdict);
    if (!isNonEmptyString(input.labReferenceNumber)) {
      throw new AppError("INVALID_INPUT", "labReferenceNumber is required", 400);
    }
    if (!isNonEmptyString(input.summaryNotes)) {
      throw new AppError("INVALID_INPUT", "summaryNotes is required", 400);
    }
    if (
      !Array.isArray(input.parameterResults) ||
      input.parameterResults.length === 0
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "parameterResults must be a non-empty list",
        400,
      );
    }

    const testedAt = parseDateInput(input.testedAt, "testedAt");
    const currentTime = this.now();
    if (testedAt.getTime() > currentTime.getTime()) {
      throw new AppError(
        "INVALID_INPUT",
        "testedAt cannot be in the future",
        400,
      );
    }

    // Step 2: Load the verification request
    const request = await this.repository.findRequestById(input.requestId);
    if (!request) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `Verification request ${input.requestId} not found`,
        404,
      );
    }

    // Step 3: Authorize the lab technician via Identity & Access Control
    const auth = await this.authorizeLabTechnician(
      input.sessionToken,
      request.stationId,
    );

    // Step 4: Verify request lifecycle state
    if (request.status === VerificationStatus.COMPLETED) {
      throw new AppError(
        "OUTCOME_ALREADY_RECORDED",
        `Lab outcome has already been recorded for verification request ${request.id}`,
        409,
      );
    }
    if (request.status === VerificationStatus.CANCELLED) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `Cannot record lab outcome for cancelled verification request ${request.id}`,
        409,
      );
    }

    // Step 5: Validate BIS IS 10500 parameters and verdict consistency
    this.complianceValidator.validateParameterResults(input.parameterResults);

    const outcomeId = randomUUID();
    const evaluatedParameters: BisParameterResult[] =
      input.parameterResults.map((param) => ({
        id: randomUUID(),
        outcomeId,
        parameterName: param.parameterName.trim(),
        measuredValue: param.measuredValue,
        unit: param.unit.trim(),
        bisAcceptableLimit: param.bisAcceptableLimit,
        ...(param.bisPermissibleLimit !== undefined
          ? { bisPermissibleLimit: param.bisPermissibleLimit }
          : {}),
        withinAcceptableLimit:
          this.complianceValidator.evaluateStandardCompliance(param),
      }));

    this.complianceValidator.validateVerdictConsistency(
      input.verdict,
      evaluatedParameters,
      input.summaryNotes,
    );

    // Step 6: Persist outcome and complete request atomically
    const outcome: LabOutcome = {
      id: outcomeId,
      requestId: request.id,
      incidentId: request.incidentId,
      stationId: request.stationId,
      verdict: input.verdict,
      labReferenceNumber: input.labReferenceNumber.trim(),
      verifiedByUserId: auth.userId,
      testedAt,
      recordedAt: currentTime,
      summaryNotes: input.summaryNotes.trim(),
    };

    const expectedVersion = input.expectedVersion ?? request.version;
    const completedRequest: VerificationRequest = {
      ...request,
      status: VerificationStatus.COMPLETED,
      assignedTechnicianId: request.assignedTechnicianId ?? auth.userId,
      updatedAt: currentTime,
      version: request.version + 1,
    };

    const saved = await this.repository.saveOutcomeWithParameters(
      completedRequest,
      outcome,
      evaluatedParameters,
      expectedVersion,
    );

    // Step 7: Return finalized outcome
    return toOutcomeRecord({
      outcome: saved.outcome,
      parameterResults: saved.parameterResults,
    });
  }

  // 6. cancelVerificationRequest
  async cancelVerificationRequest(
    input: CancelVerificationRequestInput,
  ): Promise<VerificationRequestSummary> {
    if (!isValidUuid(input.incidentId)) {
      throw new AppError("INVALID_INPUT", "incidentId must be a valid UUID", 400);
    }
    if (!isNonEmptyString(input.reason)) {
      throw new AppError("INVALID_INPUT", "reason is required", 400);
    }

    const request = await this.repository.findLatestRequestByIncidentId(
      input.incidentId,
    );
    if (!request) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `No verification request found for incident ${input.incidentId}`,
        404,
      );
    }

    if (request.status === VerificationStatus.COMPLETED) {
      throw new AppError(
        "OUTCOME_ALREADY_RECORDED",
        `Cannot cancel verification request ${request.id} because a formal lab outcome has already been recorded`,
        409,
      );
    }

    if (request.status === VerificationStatus.CANCELLED) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `Verification request ${request.id} is already CANCELLED`,
        409,
      );
    }

    const currentTime = this.now();
    const cancelled: VerificationRequest = {
      ...request,
      status: VerificationStatus.CANCELLED,
      cancellationReason: input.reason.trim(),
      updatedAt: currentTime,
      version: request.version + 1,
    };

    const saved = await this.repository.saveRequest(cancelled, request.version);
    return toRequestSummary(saved);
  }

  // 7. getLabOutcomeByIncident
  async getLabOutcomeByIncident(
    input: GetLabOutcomeByIncidentInput,
  ): Promise<IncidentVerificationResult> {
    if (!isValidUuid(input.incidentId)) {
      throw new AppError("INVALID_INPUT", "incidentId must be a valid UUID", 400);
    }

    const request = await this.repository.findLatestRequestByIncidentId(
      input.incidentId,
    );
    if (!request) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `No verification request found for incident ${input.incidentId}`,
        404,
      );
    }

    const outcomeBundle =
      request.status === VerificationStatus.COMPLETED
        ? await this.repository.findOutcomeByRequestId(request.id)
        : null;

    return {
      requestId: request.id,
      incidentId: request.incidentId,
      status: request.status,
      ...(outcomeBundle ? { outcome: toOutcomeRecord(outcomeBundle) } : {}),
    };
  }

  // 8. listCompletedOutcomes (unauthenticated inter-component read)
  async listCompletedOutcomes(
    input: ListCompletedOutcomesInput = {},
  ): Promise<LabOutcomeRecord[]> {
    let recordedAfter: Date | undefined;
    if (input.recordedAfter !== undefined) {
      recordedAfter = parseDateInput(input.recordedAfter, "recordedAfter");
    }

    let incidentIds: string[] | undefined;
    if (input.incidentIds !== undefined) {
      if (!Array.isArray(input.incidentIds)) {
        throw new AppError(
          "INVALID_INPUT",
          "incidentIds must be an array of UUIDs",
          400,
        );
      }
      for (const id of input.incidentIds) {
        if (!isValidUuid(id)) {
          throw new AppError(
            "INVALID_INPUT",
            `Invalid incidentId in filter: ${String(id)}`,
            400,
          );
        }
      }
      incidentIds = input.incidentIds;
    }

    const outcomes = await this.repository.findCompletedOutcomes({
      recordedAfter,
      incidentIds,
    });
    return outcomes.map(toOutcomeRecord);
  }
}

export function createLabVerificationService(
  options: LabVerificationServiceOptions,
): LabVerificationService {
  return new LabVerificationService(options);
}
