import { z } from "zod";
import { AppError } from "@/lib/errors";
import { PublicStatusSanitizer } from "./sanitizer";
import {
  EscalationPolicyEngine,
  IncidentLifecycleService,
  type IncidentLifecycleServiceDependencies,
} from "./service";
import {
  acknowledgeIncidentInputSchema,
  attachDeepAnalysisEnrichmentInputSchema,
  checkAndTriggerEscalationsInputSchema,
  getIncidentDetailInputSchema,
  getMultiStationPublicStatusInputSchema,
  getPublicStationStatusInputSchema,
  listIncidentsInputSchema,
  listResolvedPublicAdvisoriesInputSchema,
  logTreatmentActionInputSchema,
  processRiskEvaluationInputSchema,
  requestLabVerificationInputSchema,
  resolveIncidentInputSchema,
  syncLabOutcomesInputSchema,
  type AcknowledgeIncidentInput,
  type AttachDeepAnalysisEnrichmentInput,
  type CheckAndTriggerEscalationsInput,
  type DeepEnrichmentAttachmentResult,
  type EscalationSweepSummary,
  type GetIncidentDetailInput,
  type GetMultiStationPublicStatusInput,
  type GetPublicStationStatusInput,
  type IncidentDetail,
  type IncidentEvaluationResult,
  type IncidentRecordView,
  type LabOutcomeSyncSummary,
  type ListIncidentsInput,
  type ListResolvedPublicAdvisoriesInput,
  type LogTreatmentActionInput,
  type LogTreatmentActionResult,
  type ProcessRiskEvaluationInput,
  type PublicStationSafetyStatus,
  type RequestLabVerificationInput,
  type ResolvedPublicAdvisory,
  type ResolveIncidentInput,
  type SyncLabOutcomesInput,
} from "./types";

function parseInput<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.infer<T> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_INPUT",
      "Input validation failed.",
      400,
      { issues: parsed.error.issues },
    );
  }
  return parsed.data;
}

export class IncidentAlertController {
  private readonly lifecycleService: IncidentLifecycleService;
  private readonly escalationEngine: EscalationPolicyEngine;
  private readonly publicSanitizer: PublicStatusSanitizer;

  constructor(deps: IncidentLifecycleServiceDependencies = {}) {
    this.escalationEngine =
      deps.escalationEngine ??
      new EscalationPolicyEngine(deps.repository, deps.notificationPort);
    this.lifecycleService = new IncidentLifecycleService({
      ...deps,
      escalationEngine: this.escalationEngine,
    });
    this.publicSanitizer = new PublicStatusSanitizer(deps.repository);
  }

  // ---- Incident Records Interface (10 operations) -------------------------

  async processRiskEvaluation(
    input: ProcessRiskEvaluationInput,
    now?: Date,
  ): Promise<IncidentEvaluationResult> {
    const data = parseInput(processRiskEvaluationInputSchema, input);
    return this.lifecycleService.evaluateAndRecordIncident(data, now);
  }

  async attachDeepAnalysisEnrichment(
    input: AttachDeepAnalysisEnrichmentInput,
    now?: Date,
  ): Promise<DeepEnrichmentAttachmentResult> {
    const data = parseInput(attachDeepAnalysisEnrichmentInputSchema, input);
    return this.lifecycleService.applyDeepAnalysisEnrichment(data, now);
  }

  async acknowledgeIncident(
    input: AcknowledgeIncidentInput,
    now?: Date,
  ): Promise<IncidentDetail> {
    const data = parseInput(acknowledgeIncidentInputSchema, input);
    return this.lifecycleService.recordAcknowledgement(data, now);
  }

  async logTreatmentAction(
    input: LogTreatmentActionInput,
    now?: Date,
  ): Promise<LogTreatmentActionResult> {
    const data = parseInput(logTreatmentActionInputSchema, input);
    return this.lifecycleService.appendTreatmentAction(data, now);
  }

  async requestLabVerification(
    input: RequestLabVerificationInput,
    now?: Date,
  ): Promise<IncidentDetail> {
    const data = parseInput(requestLabVerificationInputSchema, input);
    return this.lifecycleService.enqueueLabTesting(data, now);
  }

  async checkAndTriggerEscalations(
    input: CheckAndTriggerEscalationsInput = {},
  ): Promise<EscalationSweepSummary> {
    const data = parseInput(checkAndTriggerEscalationsInputSchema, input);
    return this.escalationEngine.scanUnacknowledgedCriticalIncidents(
      data.evaluatedAt,
      data.criticalAckTimeoutMinutes,
    );
  }

  async syncLabOutcomes(
    input: SyncLabOutcomesInput = {},
    now?: Date,
  ): Promise<LabOutcomeSyncSummary> {
    const data = parseInput(syncLabOutcomesInputSchema, input);
    return this.lifecycleService.pullAndApplyLabOutcomes(data, now);
  }

  async resolveIncident(
    input: ResolveIncidentInput,
    now?: Date,
  ): Promise<IncidentDetail> {
    const data = parseInput(resolveIncidentInputSchema, input);
    return this.lifecycleService.finalizeIncidentResolution(data, now);
  }

  async getIncidentDetail(
    input: GetIncidentDetailInput,
  ): Promise<IncidentDetail> {
    const data = parseInput(getIncidentDetailInputSchema, input);
    return this.lifecycleService.fetchIncidentDetail(
      data.actorSessionToken,
      data.incidentId,
    );
  }

  async listIncidents(
    input: ListIncidentsInput,
  ): Promise<IncidentRecordView[]> {
    const data = parseInput(listIncidentsInputSchema, input);
    return this.lifecycleService.queryIncidents(data);
  }

  // ---- Public Status Interface (3 login-free operations) ------------------

  async getPublicStationStatus(
    input: GetPublicStationStatusInput | string,
    now?: Date,
  ): Promise<PublicStationSafetyStatus> {
    const raw = typeof input === "string" ? { stationId: input } : input;
    const data = parseInput(getPublicStationStatusInputSchema, raw);
    return this.publicSanitizer.buildPublicStationStatus(data.stationId, now);
  }

  async getMultiStationPublicStatus(
    input: GetMultiStationPublicStatusInput | string[],
    now?: Date,
  ): Promise<PublicStationSafetyStatus[]> {
    const raw = Array.isArray(input) ? { stationIds: input } : input;
    const data = parseInput(getMultiStationPublicStatusInputSchema, raw);
    return this.publicSanitizer.buildMultiStationPublicStatus(
      data.stationIds,
      now,
    );
  }

  async listResolvedPublicAdvisories(
    input: ListResolvedPublicAdvisoriesInput = {},
  ): Promise<ResolvedPublicAdvisory[]> {
    const data = parseInput(listResolvedPublicAdvisoriesInputSchema, input);
    if (
      data.fromTimestamp &&
      data.toTimestamp &&
      data.fromTimestamp.getTime() > data.toTimestamp.getTime()
    ) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }
    return this.publicSanitizer.buildResolvedPublicAdvisories({
      stationId: data.stationId,
      fromTimestamp: data.fromTimestamp,
      toTimestamp: data.toTimestamp,
    });
  }
}

const defaultController = new IncidentAlertController();

export const processRiskEvaluation = (
  input: ProcessRiskEvaluationInput,
  now?: Date,
): Promise<IncidentEvaluationResult> =>
  defaultController.processRiskEvaluation(input, now);

export const attachDeepAnalysisEnrichment = (
  input: AttachDeepAnalysisEnrichmentInput,
  now?: Date,
): Promise<DeepEnrichmentAttachmentResult> =>
  defaultController.attachDeepAnalysisEnrichment(input, now);

export const acknowledgeIncident = (
  input: AcknowledgeIncidentInput,
  now?: Date,
): Promise<IncidentDetail> =>
  defaultController.acknowledgeIncident(input, now);

export const logTreatmentAction = (
  input: LogTreatmentActionInput,
  now?: Date,
): Promise<LogTreatmentActionResult> =>
  defaultController.logTreatmentAction(input, now);

export const requestLabVerification = (
  input: RequestLabVerificationInput,
  now?: Date,
): Promise<IncidentDetail> =>
  defaultController.requestLabVerification(input, now);

export const checkAndTriggerEscalations = (
  input?: CheckAndTriggerEscalationsInput,
): Promise<EscalationSweepSummary> =>
  defaultController.checkAndTriggerEscalations(input);

export const syncLabOutcomes = (
  input?: SyncLabOutcomesInput,
  now?: Date,
): Promise<LabOutcomeSyncSummary> =>
  defaultController.syncLabOutcomes(input, now);

export const resolveIncident = (
  input: ResolveIncidentInput,
  now?: Date,
): Promise<IncidentDetail> => defaultController.resolveIncident(input, now);

export const getIncidentDetail = (
  input: GetIncidentDetailInput,
): Promise<IncidentDetail> => defaultController.getIncidentDetail(input);

export const listIncidents = (
  input: ListIncidentsInput,
): Promise<IncidentRecordView[]> => defaultController.listIncidents(input);

export const getPublicStationStatus = (
  input: GetPublicStationStatusInput | string,
  now?: Date,
): Promise<PublicStationSafetyStatus> =>
  defaultController.getPublicStationStatus(input, now);

export const getMultiStationPublicStatus = (
  input: GetMultiStationPublicStatusInput | string[],
  now?: Date,
): Promise<PublicStationSafetyStatus[]> =>
  defaultController.getMultiStationPublicStatus(input, now);

export const listResolvedPublicAdvisories = (
  input?: ListResolvedPublicAdvisoriesInput,
): Promise<ResolvedPublicAdvisory[]> =>
  defaultController.listResolvedPublicAdvisories(input);

export {
  InMemoryIncidentRepository,
  createEmptyIncidentStore,
  getGlobalIncidentStore,
  isIncidentActiveStatus,
  isIncidentTerminalStatus,
  resetIncidentStore,
  type IIncidentRepository,
  type IncidentFilterCriteria,
  type IncidentStoreState,
  type ResolvedPublicAdvisoryFilter,
} from "./repository";
export { PublicStatusSanitizer } from "./sanitizer";
export {
  EscalationPolicyEngine,
  IncidentLifecycleService,
  type IncidentLifecycleServiceDependencies,
} from "./service";
export * from "./types";
