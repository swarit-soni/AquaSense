import { randomUUID } from "node:crypto";
import {
  ActionType,
  AlertDeliveryState,
  AnalysisTier,
  DeepAnalysisStatus,
  DispatchStatus,
  EscalationReason,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  LabVerdict,
  RiskLevel,
  StationOperationalStatus,
  UserRole,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError, type AppErrorCode } from "@/lib/errors";
import {
  intelligenceClient,
  type DeepAnalysisEnrichmentDto,
  type LocalizedSummaryDto,
  type RiskAssessmentDetailDto,
} from "@/lib/intelligence-client";
import {
  authorizeAction,
  verifySession,
  type AuthorizationResult,
} from "@/modules/identity-access";
import { createLabVerificationService } from "@/modules/lab-verification";
import {
  sendContaminationAlert,
  sendEscalationNotice,
} from "@/modules/notification-escalation";
import { getStationMetadata } from "@/modules/station-telemetry";
import { DrizzleIncidentRepository } from "./drizzle-repository";
import {
  InMemoryIncidentRepository,
  isIncidentTerminalStatus,
  type IIncidentRepository,
} from "./repository";
import type {
  AcknowledgeIncidentInput,
  AttachDeepAnalysisEnrichmentInput,
  ContaminationIncidentRecord,
  DeepEnrichmentAttachmentResult,
  EscalationEntry,
  EscalationRecord,
  EscalationSweepSummary,
  IncidentDeepEnrichmentRecord,
  IncidentDetail,
  IncidentEvaluationResult,
  IncidentIdentityPort,
  IncidentLabPort,
  IncidentNotificationPort,
  IncidentRecordView,
  IncidentRiskLevel,
  IncidentRiskPort,
  IncidentStationPort,
  IncidentSummary,
  LabOutcomeSyncSummary,
  ListIncidentsInput,
  LocalizedPublicText,
  LogTreatmentActionInput,
  LogTreatmentActionResult,
  ProcessRiskEvaluationInput,
  RequestLabVerificationInput,
  ResolveIncidentInput,
  SyncLabOutcomesInput,
  TreatmentActionEntry,
  TreatmentActionLogRecord,
} from "./types";

const DEFAULT_CRITICAL_ACK_TIMEOUT_MINUTES = 15;
const MAX_FUTURE_DRIFT_MS = 5 * 60_000;

const RISK_SEVERITY_RANK: Record<IncidentRiskLevel, number> = {
  [RiskLevel.MODERATE]: 1,
  [RiskLevel.HIGH]: 2,
  [RiskLevel.CRITICAL]: 3,
};

const PROPAGATED_AUTH_ERRORS = new Set<AppErrorCode>([
  "INVALID_INPUT",
  "SESSION_NOT_FOUND",
  "SESSION_EXPIRED",
  "SESSION_REVOKED",
  "ACCOUNT_DISABLED",
  "ACCOUNT_LOCKED",
  "FORBIDDEN_ROLE",
  "STATION_ACCESS_DENIED",
]);

const PROPAGATED_RISK_EVAL_ERRORS = new Set<AppErrorCode>([
  "STATION_NOT_FOUND",
  "STATION_NOT_ACTIVE",
  "RISK_ASSESSMENT_NOT_FOUND",
  "NO_VALIDATED_TELEMETRY",
  "STALE_TELEMETRY",
]);

const PROPAGATED_DEEP_ANALYSIS_ERRORS = new Set<AppErrorCode>([
  "RISK_ASSESSMENT_NOT_FOUND",
  "DEEP_ANALYSIS_NOT_FOUND",
]);

// ---------------------------------------------------------------------------
// Default Outbound Port Adapters
// ---------------------------------------------------------------------------

const defaultIdentityPort: IncidentIdentityPort = {
  authorizeAction: (input) => authorizeAction(input),
  verifySession: (token) => verifySession(token),
};

const defaultStationPort: IncidentStationPort = {
  getStationMetadata: (stationId) => getStationMetadata(stationId),
};

const defaultNotificationPort: IncidentNotificationPort = {
  sendContaminationAlert: (input) => sendContaminationAlert(input),
  sendEscalationNotice: (input) => sendEscalationNotice(input),
};

function createDefaultLabPort(): IncidentLabPort {
  const labService = createLabVerificationService({
    authPort: {
      authorizeAction: (sessionToken, action, stationId) =>
        authorizeAction({ sessionToken, action, stationId }),
    },
  });
  return {
    enqueueVerificationRequest: async (input) =>
      labService.enqueueVerificationRequest(input),
    getLabOutcomeByIncident: async (input) =>
      labService.getLabOutcomeByIncident(input),
    listCompletedOutcomes: async (input) =>
      labService.listCompletedOutcomes(input),
    cancelVerificationRequest: async (input) =>
      labService.cancelVerificationRequest(input),
  };
}

const defaultRiskPort: IncidentRiskPort = {
  getRiskAssessmentById: (assessmentId, includeDeepAnalysis = false) =>
    intelligenceClient.getRiskAssessmentById(assessmentId, includeDeepAnalysis),
  getLatestRiskAssessment: (stationId, includeDeepAnalysis = false) =>
    intelligenceClient.getLatestRiskAssessment(stationId, includeDeepAnalysis),
  evaluateStationRisk: (stationId, payload) =>
    intelligenceClient.evaluateStationRisk(stationId, payload),
  getDeepAnalysisResult: (assessmentId) =>
    intelligenceClient.getDeepAnalysisResult(assessmentId),
};

// ---------------------------------------------------------------------------
// Mapping Helpers
// ---------------------------------------------------------------------------

function mapDispatchStatusToAlertState(
  status: DispatchStatus,
): AlertDeliveryState {
  switch (status) {
    case DispatchStatus.DELIVERED:
      return AlertDeliveryState.DISPATCHED;
    case DispatchStatus.PARTIALLY_DELIVERED:
      return AlertDeliveryState.PARTIALLY_DELIVERED;
    case DispatchStatus.PENDING:
      return AlertDeliveryState.PENDING;
    case DispatchStatus.FAILED:
    default:
      return AlertDeliveryState.DELIVERY_FAILED;
  }
}

function mapLocalizedSummaries(
  summaries: LocalizedSummaryDto[] | undefined,
): LocalizedPublicText[] | null {
  if (!summaries || summaries.length === 0) {
    return null;
  }
  const validated = summaries
    .filter((s) => s.templateValidated === true && s.summaryText.trim().length > 0)
    .map((s) => ({
      languageCode: s.languageCode,
      text: s.summaryText.trim(),
      templateValidated: true,
    }));
  return validated.length > 0 ? validated : null;
}

function toIncidentSummary(record: ContaminationIncidentRecord): IncidentSummary {
  return {
    incidentId: record.id,
    stationId: record.stationId,
    stationCode: record.stationCode,
    stationName: record.stationName,
    isPrioritySite: record.isPrioritySite,
    prioritySiteType: record.prioritySiteType,
    triggerRiskAssessmentId: record.triggerRiskAssessmentId,
    latestRiskAssessmentId: record.latestRiskAssessmentId,
    riskLevel: record.riskLevel,
    peakRiskLevel: record.peakRiskLevel,
    predictedTimeToBreachMinutes: record.predictedTimeToBreachMinutes,
    projectedBreachParameter: record.projectedBreachParameter,
    confidenceScore: record.confidenceScore,
    modelVersionId: record.modelVersionId,
    modelVersionTag: record.modelVersionTag,
    evaluationMode: record.evaluationMode,
    analysisTier: record.analysisTier,
    safetyFloorOverrideApplied: record.safetyFloorOverrideApplied,
    plainLanguageSummary: record.plainLanguageSummary,
    localizedPublicGuidance: record.localizedPublicGuidance,
    recommendedLabTests: [...record.recommendedLabTests],
    recommendedActions: [...record.recommendedActions],
    status: record.status,
    verificationStatus: record.verificationStatus,
    labRequestId: record.labRequestId,
    labSyncStatus: record.labSyncStatus,
    alertDeliveryStatus: record.alertDeliveryStatus,
    openedAt: new Date(record.openedAt.getTime()),
    updatedAt: new Date(record.updatedAt.getTime()),
    version: record.version,
  };
}

function toTreatmentActionEntry(
  record: TreatmentActionLogRecord,
): TreatmentActionEntry {
  return {
    actionId: record.id,
    incidentId: record.incidentId,
    actionCategory: record.actionCategory,
    actionDescription: record.actionDescription,
    performedByUserId: record.performedByUserId,
    performedAt: new Date(record.performedAt.getTime()),
    loggedAt: new Date(record.loggedAt.getTime()),
  };
}

function toEscalationEntry(record: EscalationRecord): EscalationEntry {
  return {
    escalationId: record.id,
    incidentId: record.incidentId,
    stationId: record.stationId,
    escalationReason: record.escalationReason,
    deduplicationKey: record.deduplicationKey,
    notificationId: record.notificationId,
    deliveryStatus: record.deliveryStatus,
    unacknowledgedDurationMinutes: record.unacknowledgedDurationMinutes,
    triggeredAt: new Date(record.triggeredAt.getTime()),
    completedAt: record.completedAt
      ? new Date(record.completedAt.getTime())
      : null,
  };
}

function highestRiskLevel(
  a: IncidentRiskLevel,
  b: IncidentRiskLevel,
): IncidentRiskLevel {
  return RISK_SEVERITY_RANK[b] > RISK_SEVERITY_RANK[a] ? b : a;
}

function assertNotUnreasonablyFuture(date: Date, fieldName: string, now: Date): void {
  if (date.getTime() > now.getTime() + MAX_FUTURE_DRIFT_MS) {
    throw new AppError(
      "INVALID_INPUT",
      `${fieldName} cannot be unreasonably far in the future.`,
      400,
    );
  }
}

// ---------------------------------------------------------------------------
// EscalationPolicyEngine (LLD Section 2 & 5)
// ---------------------------------------------------------------------------

export class EscalationPolicyEngine {
  constructor(
    private readonly repository: IIncidentRepository = isDatabaseConfigured()
      ? new DrizzleIncidentRepository()
      : new InMemoryIncidentRepository(),
    private readonly notificationPort: IncidentNotificationPort = defaultNotificationPort,
  ) {}

  async evaluatePrioritySiteEscalation(
    incident: ContaminationIncidentRecord,
    triggeredAt: Date = new Date(),
  ): Promise<boolean> {
    if (!incident.isPrioritySite) {
      return false;
    }

    const existing = await this.repository.findEscalationByIncidentAndReason(
      incident.id,
      EscalationReason.PRIORITY_SITE_ALERT,
    );
    if (
      existing &&
      (existing.deliveryStatus === AlertDeliveryState.DISPATCHED ||
        existing.deliveryStatus === AlertDeliveryState.PARTIALLY_DELIVERED)
    ) {
      return false;
    }

    const record = await this.dispatchEscalation({
      incident,
      reason: EscalationReason.PRIORITY_SITE_ALERT,
      triggeredAt,
      existingRecord: existing,
    });

    return (
      record.deliveryStatus === AlertDeliveryState.DISPATCHED ||
      record.deliveryStatus === AlertDeliveryState.PARTIALLY_DELIVERED ||
      record.deliveryStatus === AlertDeliveryState.DELIVERY_FAILED
    );
  }

  async scanUnacknowledgedCriticalIncidents(
    evaluatedAt: Date = new Date(),
    criticalAckTimeoutMinutes: number = DEFAULT_CRITICAL_ACK_TIMEOUT_MINUTES,
  ): Promise<EscalationSweepSummary> {
    const cutoffTime = new Date(
      evaluatedAt.getTime() - criticalAckTimeoutMinutes * 60_000,
    );
    const candidates =
      await this.repository.findUnacknowledgedCriticalBefore(cutoffTime);

    let escalationsTriggeredCount = 0;
    const failedEscalationIncidentIds: string[] = [];

    for (const incident of candidates) {
      const existing = await this.repository.findEscalationByIncidentAndReason(
        incident.id,
        EscalationReason.UNACKNOWLEDGED_CRITICAL,
      );
      if (
        existing &&
        (existing.deliveryStatus === AlertDeliveryState.DISPATCHED ||
          existing.deliveryStatus === AlertDeliveryState.PARTIALLY_DELIVERED)
      ) {
        continue;
      }

      const unacknowledgedDurationMinutes = Math.max(
        0,
        Math.round(
          (evaluatedAt.getTime() - incident.openedAt.getTime()) / 60_000,
        ),
      );

      const record = await this.dispatchEscalation({
        incident,
        reason: EscalationReason.UNACKNOWLEDGED_CRITICAL,
        triggeredAt: evaluatedAt,
        unacknowledgedDurationMinutes,
        existingRecord: existing,
      });

      if (record.deliveryStatus === AlertDeliveryState.DELIVERY_FAILED) {
        failedEscalationIncidentIds.push(incident.id);
      } else {
        escalationsTriggeredCount += 1;
      }
    }

    return {
      incidentsEvaluated: candidates.length,
      escalationsTriggeredCount,
      failedEscalationIncidentIds,
    };
  }

  async dispatchEscalation(params: {
    incident: ContaminationIncidentRecord;
    reason: EscalationReason;
    triggeredAt: Date;
    unacknowledgedDurationMinutes?: number;
    existingRecord?: EscalationRecord | null;
  }): Promise<EscalationRecord> {
    const {
      incident,
      reason,
      triggeredAt,
      unacknowledgedDurationMinutes,
      existingRecord,
    } = params;
    const deduplicationKey = `escalation:${incident.id}:${reason}`;

    // Persist-before-notify invariant
    const pendingRecord: EscalationRecord = {
      id: existingRecord?.id ?? randomUUID(),
      incidentId: incident.id,
      stationId: incident.stationId,
      escalationReason: reason,
      deduplicationKey,
      notificationId: existingRecord?.notificationId ?? null,
      deliveryStatus: AlertDeliveryState.PENDING,
      unacknowledgedDurationMinutes: unacknowledgedDurationMinutes ?? null,
      triggeredAt,
      completedAt: null,
    };
    await this.repository.saveEscalationRecord(pendingRecord);

    try {
      const dispatchResult = await this.notificationPort.sendEscalationNotice({
        deduplicationKey,
        stationId: incident.stationId,
        stationName: incident.stationName,
        alertId: incident.id,
        isPrioritySite: incident.isPrioritySite,
        escalationReason: reason,
        riskLevel: incident.riskLevel,
        summary: incident.plainLanguageSummary,
        ...(unacknowledgedDurationMinutes !== undefined
          ? { unacknowledgedDurationMinutes }
          : {}),
        triggeredAt,
      });

      const completedRecord: EscalationRecord = {
        ...pendingRecord,
        notificationId: dispatchResult.notificationId,
        deliveryStatus: mapDispatchStatusToAlertState(
          dispatchResult.overallStatus,
        ),
        completedAt: new Date(),
      };
      return this.repository.saveEscalationRecord(completedRecord);
    } catch {
      const failedRecord: EscalationRecord = {
        ...pendingRecord,
        deliveryStatus: AlertDeliveryState.DELIVERY_FAILED,
        completedAt: new Date(),
      };
      return this.repository.saveEscalationRecord(failedRecord);
    }
  }
}

// ---------------------------------------------------------------------------
// IncidentLifecycleService (LLD Section 2, 3, 5, 6)
// ---------------------------------------------------------------------------

export interface IncidentLifecycleServiceDependencies {
  repository?: IIncidentRepository;
  identityPort?: IncidentIdentityPort;
  stationPort?: IncidentStationPort;
  notificationPort?: IncidentNotificationPort;
  labPort?: IncidentLabPort;
  riskPort?: IncidentRiskPort;
  escalationEngine?: EscalationPolicyEngine;
}

export class IncidentLifecycleService {
  private readonly repository: IIncidentRepository;
  private readonly identityPort: IncidentIdentityPort;
  private readonly stationPort: IncidentStationPort;
  private readonly notificationPort: IncidentNotificationPort;
  private readonly labPort: IncidentLabPort;
  private readonly riskPort: IncidentRiskPort;
  private readonly escalationEngine: EscalationPolicyEngine;

  constructor(deps: IncidentLifecycleServiceDependencies = {}) {
    this.repository =
      deps.repository ??
      (isDatabaseConfigured()
        ? new DrizzleIncidentRepository()
        : new InMemoryIncidentRepository());
    this.identityPort = deps.identityPort ?? defaultIdentityPort;
    this.stationPort = deps.stationPort ?? defaultStationPort;
    this.notificationPort = deps.notificationPort ?? defaultNotificationPort;
    this.labPort = deps.labPort ?? createDefaultLabPort();
    this.riskPort = deps.riskPort ?? defaultRiskPort;
    this.escalationEngine =
      deps.escalationEngine ??
      new EscalationPolicyEngine(this.repository, this.notificationPort);
  }

  // ---- Authorization Helpers ----------------------------------------------

  private async authorize(
    sessionToken: string,
    action: ActionType,
    stationId?: string,
  ): Promise<AuthorizationResult> {
    try {
      return await this.identityPort.authorizeAction({
        sessionToken,
        action,
        stationId,
      });
    } catch (err) {
      if (isAppError(err) && PROPAGATED_AUTH_ERRORS.has(err.code)) {
        throw err;
      }
      throw new AppError(
        "IDENTITY_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is temporarily unavailable.",
        503,
      );
    }
  }

  private async authorizeInternalRead(
    sessionToken: string,
    stationId?: string,
  ): Promise<{ auth: AuthorizationResult; isStationScoped: boolean }> {
    try {
      const auth = await this.authorize(
        sessionToken,
        ActionType.VIEW_ANALYTICS_AND_EXPORT,
      );
      return { auth, isStationScoped: false };
    } catch (err) {
      if (isAppError(err) && err.code === "FORBIDDEN_ROLE") {
        if (!stationId && this.identityPort.verifySession) {
          const identity = await this.identityPort.verifySession(sessionToken);
          if (identity.role === UserRole.PLANT_OPERATOR) {
            if (identity.assignedStationIds.length === 0) {
              return {
                auth: {
                  allowed: true,
                  userId: identity.userId,
                  role: identity.role,
                  assignedStationIds: [],
                },
                isStationScoped: true,
              };
            }
            const auth = await this.authorize(
              sessionToken,
              ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
              identity.assignedStationIds[0],
            );
            return { auth, isStationScoped: true };
          }
        }

        const auth = await this.authorize(
          sessionToken,
          ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
          stationId,
        );
        return { auth, isStationScoped: true };
      }
      throw err;
    }
  }

  private async buildIncidentDetail(
    incident: ContaminationIncidentRecord,
  ): Promise<IncidentDetail> {
    const [enrichment, actions, escalations] = await Promise.all([
      this.repository.findDeepEnrichmentByIncidentId(incident.id),
      this.repository.findTreatmentActionsByIncident(incident.id),
      this.repository.findEscalationsByIncident(incident.id),
    ]);

    return {
      ...incident,
      incidentId: incident.id,
      deepAnalysisEnrichment: enrichment,
      treatmentActions: actions.map(toTreatmentActionEntry),
      escalations: escalations.map(toEscalationEntry),
    };
  }

  private async dispatchOperatorAlert(
    incident: ContaminationIncidentRecord,
    deduplicationKey: string,
    verificationStatus: "AI_PREDICTED" | "LAB_CONFIRMED",
    triggeredAt: Date,
  ): Promise<AlertDeliveryState> {
    const recommendedActions =
      incident.recommendedActions.length > 0
        ? incident.recommendedActions
        : [
            "Inspect water supply station immediately and collect confirmatory BIS IS 10500 water sample.",
          ];

    try {
      const result = await this.notificationPort.sendContaminationAlert({
        deduplicationKey,
        stationId: incident.stationId,
        stationName: incident.stationName,
        alertId: incident.id,
        riskLevel: incident.riskLevel,
        verificationStatus,
        summary: incident.plainLanguageSummary,
        recommendedActions,
        triggeredAt,
      });
      return mapDispatchStatusToAlertState(result.overallStatus);
    } catch {
      return AlertDeliveryState.DELIVERY_FAILED;
    }
  }

  // ---- 1. processRiskEvaluation -------------------------------------------

  async evaluateAndRecordIncident(
    input: ProcessRiskEvaluationInput,
    now: Date = new Date(),
  ): Promise<IncidentEvaluationResult> {
    const evaluatedAt = input.evaluatedAt
      ? new Date(input.evaluatedAt)
      : new Date(now.getTime());
    assertNotUnreasonablyFuture(evaluatedAt, "evaluatedAt", now);

    // Step 2: Obtain System-1 risk assessment (inline snapshot or RiskPort)
    let assessment: RiskAssessmentDetailDto;
    if (input.assessmentSnapshot) {
      assessment = input.assessmentSnapshot;
    } else {
      try {
        if (input.assessmentId) {
          assessment = await this.riskPort.getRiskAssessmentById(
            input.assessmentId,
            false,
          );
        } else {
          assessment = await this.riskPort.getLatestRiskAssessment(
            input.stationId,
            false,
          );
        }
      } catch (err) {
        if (isAppError(err) && PROPAGATED_RISK_EVAL_ERRORS.has(err.code)) {
          throw err;
        }
        throw new AppError(
          "RISK_SERVICE_UNAVAILABLE",
          "Contamination Risk Intelligence service is temporarily unavailable.",
          503,
        );
      }
    }

    // Step 3: Check warning criteria
    if (!assessment.warningCriteriaMet || assessment.riskLevel === RiskLevel.LOW) {
      return {
        actionTaken: "NO_WARNING",
        escalationTriggered: false,
      };
    }

    const incidentRiskLevel = assessment.riskLevel as IncidentRiskLevel;

    // Step 4: Fetch station metadata
    let station;
    try {
      station = await this.stationPort.getStationMetadata(input.stationId);
    } catch (err) {
      if (isAppError(err) && err.code === "STATION_NOT_FOUND") {
        throw err;
      }
      throw new AppError(
        "STATION_SERVICE_UNAVAILABLE",
        "Station & Telemetry Registry service is temporarily unavailable.",
        503,
      );
    }

    if (station.operationalStatus !== StationOperationalStatus.ACTIVE) {
      throw new AppError(
        "STATION_NOT_ACTIVE",
        `Station ${station.stationCode} is not active (status: ${station.operationalStatus}).`,
        409,
      );
    }

    const recommendedLabTests = assessment.recommendedLabTests.map(
      (t) => t.testName,
    );
    const recommendedActions =
      assessment.recommendedActions.length > 0
        ? assessment.recommendedActions.map((a) => a.instruction)
        : [
            "Inspect water supply station immediately and initiate precautionary containment.",
          ];
    const localizedPublicGuidance = mapLocalizedSummaries(
      assessment.localizedSummaries,
    );

    // Step 5: Check for existing active incident
    const existing = await this.repository.findActiveByStationId(
      input.stationId,
    );

    if (existing) {
      if (existing.latestRiskAssessmentId === assessment.assessmentId) {
        return {
          actionTaken: "NO_CHANGE",
          incident: toIncidentSummary(existing),
          alertDispatchStatus: existing.alertDeliveryStatus,
          escalationTriggered: false,
        };
      }

      const severityIncreased =
        RISK_SEVERITY_RANK[incidentRiskLevel] >
        RISK_SEVERITY_RANK[existing.riskLevel];

      let updated = await this.repository.saveIncident(
        {
          ...existing,
          latestRiskAssessmentId: assessment.assessmentId,
          riskLevel: incidentRiskLevel,
          peakRiskLevel: highestRiskLevel(
            existing.peakRiskLevel,
            incidentRiskLevel,
          ),
          predictedTimeToBreachMinutes:
            assessment.predictedTimeToBreachMinutes ?? null,
          projectedBreachParameter: assessment.projectedBreachParameter ?? null,
          confidenceScore: assessment.confidenceScore,
          modelVersionId: assessment.modelVersionId ?? null,
          modelVersionTag: assessment.modelVersionTag,
          evaluationMode: assessment.evaluationMode,
          analysisTier: assessment.analysisTier ?? AnalysisTier.SYSTEM_1_FAST,
          safetyFloorOverrideApplied: assessment.safetyFloorOverrideApplied,
          plainLanguageSummary: assessment.plainLanguageExplanation,
          localizedPublicGuidance,
          recommendedLabTests,
          recommendedActions,
          updatedAt: evaluatedAt,
        },
        existing.version,
      );

      let alertDispatchStatus = updated.alertDeliveryStatus;
      let escalationTriggered = false;

      if (severityIncreased) {
        const dedupKey = `alert:${updated.id}:${assessment.assessmentId}`;
        alertDispatchStatus = await this.dispatchOperatorAlert(
          updated,
          dedupKey,
          updated.verificationStatus === IncidentVerificationStatus.LAB_CONFIRMED
            ? "LAB_CONFIRMED"
            : "AI_PREDICTED",
          evaluatedAt,
        );
        updated = await this.repository.saveIncident(
          {
            ...updated,
            alertDeliveryStatus: alertDispatchStatus,
            updatedAt: new Date(),
          },
          updated.version,
        );

        if (updated.isPrioritySite) {
          escalationTriggered =
            await this.escalationEngine.evaluatePrioritySiteEscalation(
              updated,
              evaluatedAt,
            );
        }
      }

      return {
        actionTaken: "INCIDENT_UPDATED",
        incident: toIncidentSummary(updated),
        alertDispatchStatus,
        escalationTriggered,
      };
    }

    // Step 6: Persist new AI-Predicted incident with System-1 snapshot
    const incidentId = randomUUID();
    const newIncident: ContaminationIncidentRecord = {
      id: incidentId,
      stationId: station.stationId,
      stationCode: station.stationCode,
      stationName: station.name,
      isPrioritySite: station.isPrioritySite,
      prioritySiteType: station.prioritySiteType,
      triggerRiskAssessmentId: assessment.assessmentId,
      latestRiskAssessmentId: assessment.assessmentId,
      riskLevel: incidentRiskLevel,
      peakRiskLevel: incidentRiskLevel,
      predictedTimeToBreachMinutes:
        assessment.predictedTimeToBreachMinutes ?? null,
      projectedBreachParameter: assessment.projectedBreachParameter ?? null,
      confidenceScore: assessment.confidenceScore,
      modelVersionId: assessment.modelVersionId ?? null,
      modelVersionTag: assessment.modelVersionTag,
      evaluationMode: assessment.evaluationMode,
      analysisTier: assessment.analysisTier ?? AnalysisTier.SYSTEM_1_FAST,
      safetyFloorOverrideApplied: assessment.safetyFloorOverrideApplied,
      plainLanguageSummary: assessment.plainLanguageExplanation,
      localizedPublicGuidance,
      recommendedLabTests,
      recommendedActions,
      latestEnrichmentId: null,
      status: IncidentStatus.OPEN,
      verificationStatus: IncidentVerificationStatus.AI_PREDICTED,
      labRequestId: null,
      labSyncStatus: LabSyncStatus.NOT_REQUESTED,
      labOutcomeId: null,
      labReferenceNumber: null,
      labSummaryNotes: null,
      labVerdictRecordedAt: null,
      alertDeliveryStatus: AlertDeliveryState.PENDING,
      acknowledgedByUserId: null,
      acknowledgedAt: null,
      acknowledgementNote: null,
      resolvedByUserId: null,
      resolvedAt: null,
      resolutionSummary: null,
      publicAdvisorySummary: null,
      localizedAdvisorySummaries: null,
      openedAt: evaluatedAt,
      updatedAt: evaluatedAt,
      version: 1,
    };

    let persisted = await this.repository.saveIncident(newIncident);

    // Step 7: Immediately dispatch operator alert on SYSTEM_1_FAST (no wait for System-2)
    const alertDedupKey = `alert:${persisted.id}:${assessment.assessmentId}`;
    const alertDispatchStatus = await this.dispatchOperatorAlert(
      persisted,
      alertDedupKey,
      "AI_PREDICTED",
      evaluatedAt,
    );

    persisted = await this.repository.saveIncident(
      {
        ...persisted,
        alertDeliveryStatus: alertDispatchStatus,
        updatedAt: new Date(),
      },
      persisted.version,
    );

    // Step 8: Immediate priority-site escalation on SYSTEM_1_FAST
    let escalationTriggered = false;
    if (persisted.isPrioritySite) {
      escalationTriggered =
        await this.escalationEngine.evaluatePrioritySiteEscalation(
          persisted,
          evaluatedAt,
        );
    }

    return {
      actionTaken: "INCIDENT_OPENED",
      incident: toIncidentSummary(persisted),
      alertDispatchStatus,
      escalationTriggered,
    };
  }

  // ---- 2. attachDeepAnalysisEnrichment ------------------------------------

  async applyDeepAnalysisEnrichment(
    input: AttachDeepAnalysisEnrichmentInput,
    now: Date = new Date(),
  ): Promise<DeepEnrichmentAttachmentResult> {
    // Step 2: Load target incident & enforce terminal-state guard
    const incident = await this.repository.findById(input.incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${input.incidentId} was not found.`,
        404,
      );
    }

    if (isIncidentTerminalStatus(incident.status)) {
      throw new AppError(
        "INCIDENT_ALREADY_CLOSED",
        `Cannot attach System-2 enrichment to closed incident ${incident.id} (status: ${incident.status}).`,
        409,
      );
    }

    // Step 3: Idempotency check for duplicate (incidentId, assessmentId)
    const duplicate =
      await this.repository.findDeepEnrichmentByIncidentAndAssessment(
        input.incidentId,
        input.assessmentId,
      );
    if (duplicate) {
      return {
        actionTaken: "NO_CHANGE",
        incidentId: incident.id,
        assessmentId: input.assessmentId,
        enrichment: duplicate,
        version: incident.version,
      };
    }

    // Step 4: Fetch System-2 result
    let remote: DeepAnalysisEnrichmentDto;
    if (input.enrichmentSnapshot) {
      remote = input.enrichmentSnapshot;
    } else {
      try {
        remote = await this.riskPort.getDeepAnalysisResult(input.assessmentId);
      } catch (err) {
        if (isAppError(err) && PROPAGATED_DEEP_ANALYSIS_ERRORS.has(err.code)) {
          throw err;
        }
        throw new AppError(
          "RISK_SERVICE_UNAVAILABLE",
          "Contamination Risk Intelligence service is temporarily unavailable.",
          503,
        );
      }
    }

    // Step 5: Verify station match and COMPLETED status
    if (
      remote.stationId !== incident.stationId ||
      remote.status !== DeepAnalysisStatus.COMPLETED
    ) {
      throw new AppError(
        "ENRICHMENT_NOT_APPLICABLE",
        `Deep analysis enrichment for assessment ${input.assessmentId} is not applicable (station match: ${remote.stationId === incident.stationId}, status: ${remote.status}).`,
        422,
      );
    }

    const completedAt = remote.completedAt
      ? new Date(remote.completedAt)
      : new Date(now.getTime());

    // Out-of-order stale enrichment check
    const latestAttached =
      await this.repository.findDeepEnrichmentByIncidentId(incident.id);
    if (
      latestAttached &&
      latestAttached.completedAt.getTime() > completedAt.getTime()
    ) {
      return {
        actionTaken: "NO_CHANGE",
        incidentId: incident.id,
        assessmentId: input.assessmentId,
        enrichment: latestAttached,
        version: incident.version,
      };
    }

    // Step 6: Map & persist internal enrichment under optimistic concurrency.
    // Strict safety invariants: never alters status, peakRiskLevel, verificationStatus,
    // openedAt, recommendedLabTests, or recommendedActions.
    const topConfidence =
      remote.rootCauseHypotheses.length > 0
        ? Math.max(
            ...remote.rootCauseHypotheses.map((h) => h.likelihoodScore),
          )
        : 0;

    const enrichmentRecord: IncidentDeepEnrichmentRecord = {
      enrichmentId: remote.enrichmentId,
      incidentId: incident.id,
      assessmentId: input.assessmentId,
      rootCauseHypotheses: remote.rootCauseHypotheses.map((h) => ({
        hypothesisCode: h.hypothesisCode,
        description: h.description,
        supportingEvidence: [...h.supportingEvidence],
        likelihoodScore: h.likelihoodScore,
      })),
      correlatedStationIds: [...remote.correlatedStationIds],
      regionalCorrelationSummary: remote.regionalCorrelationSummary,
      enrichedExplanation: remote.enrichedExplanation,
      refinedLabTests: [],
      refinedActions: remote.refinedSopGuidance.map((a) => a.instruction),
      analysisConfidence: topConfidence,
      analysisModelTag: remote.analysisModelTag,
      completedAt,
      attachedAt: now,
    };

    const savedIncident = await this.repository.saveIncident(
      {
        ...incident,
        latestEnrichmentId: enrichmentRecord.enrichmentId,
        updatedAt: now,
      },
      incident.version,
    );
    const savedEnrichment =
      await this.repository.saveDeepEnrichment(enrichmentRecord);

    return {
      actionTaken: "ENRICHMENT_ATTACHED",
      incidentId: savedIncident.id,
      assessmentId: input.assessmentId,
      enrichment: savedEnrichment,
      version: savedIncident.version,
    };
  }

  // ---- 3. acknowledgeIncident ---------------------------------------------

  async recordAcknowledgement(
    input: AcknowledgeIncidentInput,
    now: Date = new Date(),
  ): Promise<IncidentDetail> {
    const incident = await this.repository.findById(input.incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${input.incidentId} was not found.`,
        404,
      );
    }

    const auth = await this.authorize(
      input.actorSessionToken,
      ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
      incident.stationId,
    );

    if (incident.status !== IncidentStatus.OPEN) {
      throw new AppError(
        "INVALID_STATE_TRANSITION",
        `Incident ${incident.id} cannot be acknowledged from status ${incident.status}.`,
        409,
      );
    }

    const updated = await this.repository.saveIncident(
      {
        ...incident,
        status: IncidentStatus.ACKNOWLEDGED,
        acknowledgedByUserId: auth.userId,
        acknowledgedAt: now,
        acknowledgementNote: input.acknowledgementNote?.trim() ?? null,
        updatedAt: now,
      },
      incident.version,
    );

    return this.buildIncidentDetail(updated);
  }

  // ---- 4. logTreatmentAction ----------------------------------------------

  async appendTreatmentAction(
    input: LogTreatmentActionInput,
    now: Date = new Date(),
  ): Promise<LogTreatmentActionResult> {
    const performedAt = new Date(input.performedAt);
    assertNotUnreasonablyFuture(performedAt, "performedAt", now);

    const incident = await this.repository.findById(input.incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${input.incidentId} was not found.`,
        404,
      );
    }

    const auth = await this.authorize(
      input.actorSessionToken,
      ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
      incident.stationId,
    );

    if (isIncidentTerminalStatus(incident.status)) {
      throw new AppError(
        "INCIDENT_ALREADY_CLOSED",
        `Cannot log treatment action on closed incident ${incident.id} (status: ${incident.status}).`,
        409,
      );
    }

    const actionRecord: TreatmentActionLogRecord = {
      id: randomUUID(),
      incidentId: incident.id,
      actionCategory: input.actionCategory,
      actionDescription: input.actionDescription.trim(),
      performedByUserId: auth.userId,
      performedAt,
      loggedAt: now,
    };
    const savedAction = await this.repository.saveTreatmentAction(actionRecord);

    const nextStatus =
      incident.status === IncidentStatus.OPEN ||
      incident.status === IncidentStatus.ACKNOWLEDGED
        ? IncidentStatus.IN_PROGRESS
        : incident.status;

    const updatedIncident = await this.repository.saveIncident(
      {
        ...incident,
        status: nextStatus,
        updatedAt: now,
      },
      incident.version,
    );

    return {
      action: toTreatmentActionEntry(savedAction),
      incident: toIncidentSummary(updatedIncident),
    };
  }

  // ---- 5. requestLabVerification ------------------------------------------

  async enqueueLabTesting(
    input: RequestLabVerificationInput,
    now: Date = new Date(),
  ): Promise<IncidentDetail> {
    const incident = await this.repository.findById(input.incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${input.incidentId} was not found.`,
        404,
      );
    }

    const auth = await this.authorize(
      input.actorSessionToken,
      ActionType.REQUEST_LAB_VERIFICATION,
      incident.stationId,
    );

    if (isIncidentTerminalStatus(incident.status)) {
      throw new AppError(
        "INCIDENT_ALREADY_CLOSED",
        `Cannot request lab verification for closed incident ${incident.id}.`,
        409,
      );
    }

    if (
      incident.labSyncStatus === LabSyncStatus.ENQUEUED ||
      incident.labSyncStatus === LabSyncStatus.OUTCOME_SYNCED
    ) {
      throw new AppError(
        "LAB_VERIFICATION_ALREADY_REQUESTED",
        `Lab verification has already been requested for incident ${incident.id} (status: ${incident.labSyncStatus}).`,
        409,
      );
    }

    const combinedTests = Array.from(
      new Set([
        ...incident.recommendedLabTests,
        ...(input.additionalTests ?? []).map((t) => t.trim()).filter(Boolean),
      ]),
    );

    let verificationSummary;
    try {
      verificationSummary = await this.labPort.enqueueVerificationRequest({
        incidentId: incident.id,
        stationId: incident.stationId,
        stationName: incident.stationName,
        isPrioritySite: incident.isPrioritySite,
        riskLevel: incident.riskLevel,
        recommendedTests: combinedTests.length > 0 ? combinedTests : undefined,
        requestedByUserId: auth.userId,
        flaggedAt: incident.openedAt,
      });
    } catch (err) {
      if (isAppError(err) && err.code === "DUPLICATE_ACTIVE_REQUEST") {
        throw new AppError(
          "LAB_VERIFICATION_ALREADY_REQUESTED",
          `An active lab verification request already exists for incident ${incident.id}.`,
          409,
        );
      }
      throw new AppError(
        "LAB_SERVICE_UNAVAILABLE",
        "Lab Verification service is temporarily unavailable.",
        503,
      );
    }

    const updated = await this.repository.saveIncident(
      {
        ...incident,
        labRequestId: verificationSummary.requestId,
        labSyncStatus: LabSyncStatus.ENQUEUED,
        recommendedLabTests: verificationSummary.recommendedTests,
        updatedAt: now,
      },
      incident.version,
    );

    return this.buildIncidentDetail(updated);
  }

  // ---- 6. syncLabOutcomes -------------------------------------------------

  async pullAndApplyLabOutcomes(
    input: SyncLabOutcomesInput = {},
    now: Date = new Date(),
  ): Promise<LabOutcomeSyncSummary> {
    let outcomesChecked = 0;
    let incidentsConfirmedCount = 0;
    let incidentsClosedFalseAlarmCount = 0;
    const failedNotificationIncidentIds: string[] = [];

    const applyOutcome = async (
      incident: ContaminationIncidentRecord,
      outcome: {
        outcomeId: string;
        verdict: LabVerdict;
        labReferenceNumber: string;
        summaryNotes: string;
        recordedAt: Date;
      },
    ): Promise<void> => {
      outcomesChecked += 1;

      // Idempotent skip if already synced with same outcome
      if (
        incident.labSyncStatus === LabSyncStatus.OUTCOME_SYNCED &&
        incident.labOutcomeId === outcome.outcomeId
      ) {
        return;
      }

      if (outcome.verdict === LabVerdict.LAB_CONFIRMED) {
        const updated = await this.repository.saveIncident(
          {
            ...incident,
            verificationStatus: IncidentVerificationStatus.LAB_CONFIRMED,
            labSyncStatus: LabSyncStatus.OUTCOME_SYNCED,
            labOutcomeId: outcome.outcomeId,
            labReferenceNumber: outcome.labReferenceNumber,
            labSummaryNotes: outcome.summaryNotes,
            labVerdictRecordedAt: new Date(outcome.recordedAt),
            updatedAt: now,
          },
          incident.version,
        );
        incidentsConfirmedCount += 1;

        const dedupKey = `lab-confirmed:${updated.id}:${outcome.outcomeId}`;
        const dispatchState = await this.dispatchOperatorAlert(
          updated,
          dedupKey,
          "LAB_CONFIRMED",
          now,
        );
        if (dispatchState === AlertDeliveryState.DELIVERY_FAILED) {
          failedNotificationIncidentIds.push(updated.id);
        }
      } else {
        // FALSE_ALARM -> close as CLOSED_FALSE_ALARM and clear public advisory fields
        await this.repository.saveIncident(
          {
            ...incident,
            verificationStatus: IncidentVerificationStatus.FALSE_ALARM,
            labSyncStatus: LabSyncStatus.OUTCOME_SYNCED,
            status: IncidentStatus.CLOSED_FALSE_ALARM,
            labOutcomeId: outcome.outcomeId,
            labReferenceNumber: outcome.labReferenceNumber,
            labSummaryNotes: outcome.summaryNotes,
            labVerdictRecordedAt: new Date(outcome.recordedAt),
            resolvedAt: now,
            publicAdvisorySummary: null,
            localizedAdvisorySummaries: null,
            updatedAt: now,
          },
          incident.version,
        );
        incidentsClosedFalseAlarmCount += 1;
      }
    };

    if (input.incidentId) {
      const incident = await this.repository.findById(input.incidentId);
      if (!incident) {
        throw new AppError(
          "INCIDENT_NOT_FOUND",
          `Incident ${input.incidentId} was not found.`,
          404,
        );
      }

      try {
        const verification = await this.labPort.getLabOutcomeByIncident({
          incidentId: incident.id,
        });
        if (verification.outcome) {
          await applyOutcome(incident, verification.outcome);
        }
      } catch (err) {
        if (isAppError(err) && err.code === "REQUEST_NOT_FOUND") {
          return {
            outcomesChecked: 0,
            incidentsConfirmedCount: 0,
            incidentsClosedFalseAlarmCount: 0,
            failedNotificationIncidentIds: [],
          };
        }
        throw new AppError(
          "LAB_SERVICE_UNAVAILABLE",
          "Lab Verification service is temporarily unavailable.",
          503,
        );
      }
    } else {
      let outcomes;
      try {
        outcomes = await this.labPort.listCompletedOutcomes({
          recordedAfter: input.recordedAfter
            ? new Date(input.recordedAfter)
            : undefined,
        });
      } catch {
        throw new AppError(
          "LAB_SERVICE_UNAVAILABLE",
          "Lab Verification service is temporarily unavailable.",
          503,
        );
      }

      for (const outcome of outcomes) {
        const incident = await this.repository.findById(outcome.incidentId);
        if (!incident) continue;
        await applyOutcome(incident, outcome);
      }
    }

    return {
      outcomesChecked,
      incidentsConfirmedCount,
      incidentsClosedFalseAlarmCount,
      failedNotificationIncidentIds,
    };
  }

  // ---- 7. resolveIncident -------------------------------------------------

  async finalizeIncidentResolution(
    input: ResolveIncidentInput,
    now: Date = new Date(),
  ): Promise<IncidentDetail> {
    const incident = await this.repository.findById(input.incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${input.incidentId} was not found.`,
        404,
      );
    }

    const auth = await this.authorize(
      input.actorSessionToken,
      ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
      incident.stationId,
    );

    if (isIncidentTerminalStatus(incident.status)) {
      throw new AppError(
        "INCIDENT_ALREADY_CLOSED",
        `Incident ${incident.id} is already closed (status: ${incident.status}).`,
        409,
      );
    }

    let nextLabSyncStatus = incident.labSyncStatus;
    if (
      input.cancelPendingLabRequest &&
      incident.labSyncStatus === LabSyncStatus.ENQUEUED
    ) {
      try {
        await this.labPort.cancelVerificationRequest({
          incidentId: incident.id,
          reason: input.resolutionSummary.trim(),
        });
        nextLabSyncStatus = LabSyncStatus.CANCELLED;
      } catch (err) {
        if (isAppError(err) && err.code === "OUTCOME_ALREADY_RECORDED") {
          throw new AppError(
            "LAB_OUTCOME_ALREADY_FINALIZED",
            `Lab outcome for incident ${incident.id} was already recorded; sync lab outcomes before resolving.`,
            409,
          );
        }
        throw new AppError(
          "LAB_SERVICE_UNAVAILABLE",
          "Lab Verification service is temporarily unavailable.",
          503,
        );
      }
    }

    const localizedAdvisorySummaries =
      input.localizedAdvisorySummaries &&
      input.localizedAdvisorySummaries.length > 0
        ? input.localizedAdvisorySummaries.map((item) => ({
            languageCode: item.languageCode,
            text: item.text.trim(),
            templateValidated: item.templateValidated,
          }))
        : null;

    const updated = await this.repository.saveIncident(
      {
        ...incident,
        status: IncidentStatus.RESOLVED,
        labSyncStatus: nextLabSyncStatus,
        resolvedByUserId: auth.userId,
        resolvedAt: now,
        resolutionSummary: input.resolutionSummary.trim(),
        publicAdvisorySummary: input.publicAdvisorySummary.trim(),
        localizedAdvisorySummaries,
        updatedAt: now,
      },
      incident.version,
    );

    return this.buildIncidentDetail(updated);
  }

  // ---- 8. getIncidentDetail -----------------------------------------------

  async fetchIncidentDetail(
    actorSessionToken: string,
    incidentId: string,
  ): Promise<IncidentDetail> {
    const incident = await this.repository.findById(incidentId);
    if (!incident) {
      throw new AppError(
        "INCIDENT_NOT_FOUND",
        `Incident ${incidentId} was not found.`,
        404,
      );
    }

    await this.authorizeInternalRead(actorSessionToken, incident.stationId);
    return this.buildIncidentDetail(incident);
  }

  // ---- 9. listIncidents ---------------------------------------------------

  async queryIncidents(
    input: ListIncidentsInput,
  ): Promise<IncidentRecordView[]> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;

    if (
      fromTimestamp &&
      toTimestamp &&
      fromTimestamp.getTime() > toTimestamp.getTime()
    ) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }

    const { auth, isStationScoped } = await this.authorizeInternalRead(
      input.actorSessionToken,
      input.stationId,
    );

    let effectiveStationIds = input.stationIds;

    if (isStationScoped) {
      const assignedSet = new Set(auth.assignedStationIds);
      if (input.stationId && !assignedSet.has(input.stationId)) {
        throw new AppError(
          "STATION_ACCESS_DENIED",
          `User ${auth.userId} does not have access to station ${input.stationId}.`,
          403,
        );
      }
      if (input.stationIds) {
        const unauthorized = input.stationIds.find(
          (id) => !assignedSet.has(id),
        );
        if (unauthorized) {
          throw new AppError(
            "STATION_ACCESS_DENIED",
            `User ${auth.userId} does not have access to station ${unauthorized}.`,
            403,
          );
        }
      } else if (!input.stationId) {
        effectiveStationIds = [...auth.assignedStationIds];
        if (effectiveStationIds.length === 0) {
          return [];
        }
      }
    }

    const records = await this.repository.findByFilters({
      stationId: input.stationId,
      stationIds: effectiveStationIds,
      statusFilter: input.statusFilter,
      verificationStatusFilter: input.verificationStatusFilter,
      riskLevelFilter: input.riskLevelFilter,
      isPrioritySite: input.isPrioritySite,
      fromTimestamp,
      toTimestamp,
    });

    const views: IncidentRecordView[] = [];
    for (const record of records) {
      const [enrichment, actions, escalations] = await Promise.all([
        this.repository.findDeepEnrichmentByIncidentId(record.id),
        this.repository.findTreatmentActionsByIncident(record.id),
        this.repository.findEscalationsByIncident(record.id),
      ]);

      views.push({
        ...toIncidentSummary(record),
        hasDeepEnrichment: enrichment !== null,
        treatmentActionCount: actions.length,
        escalationCount: escalations.length,
        labReferenceNumber: record.labReferenceNumber,
        resolutionSummary: record.resolutionSummary,
        resolvedAt: record.resolvedAt ? new Date(record.resolvedAt.getTime()) : null,
      });
    }

    return views;
  }
}
