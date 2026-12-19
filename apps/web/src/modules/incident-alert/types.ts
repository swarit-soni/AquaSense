import { z } from "zod";
import {
  ALERT_DELIVERY_STATE_VALUES,
  ANALYSIS_TIER_VALUES,
  ESCALATION_REASON_VALUES,
  EVALUATION_MODE_VALUES,
  INCIDENT_STATUS_VALUES,
  INCIDENT_VERIFICATION_STATUS_VALUES,
  LAB_SYNC_STATUS_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  PUBLIC_LANGUAGE_CODE_VALUES,
  PUBLIC_VERIFICATION_STATUS_VALUES,
  RISK_LEVEL_VALUES,
  TREATMENT_ACTION_CATEGORY_VALUES,
  WATER_PARAMETER_VALUES,
  type ActionType,
  type AlertDeliveryState,
  type AnalysisTier,
  type EscalationReason,
  type EvaluationMode,
  type IncidentStatus,
  type IncidentVerificationStatus,
  type LabSyncStatus,
  type PrioritySiteType,
  type PublicLanguageCode,
  type PublicVerificationStatus,
  type RiskLevel,
  type TreatmentActionCategory,
  type WaterParameter,
} from "@/lib/enums";
import type {
  DeepAnalysisEnrichmentDto,
  RiskAssessmentDetailDto,
} from "@/lib/intelligence-client";
import type {
  AuthorizationResult,
  AuthorizeActionInput,
  VerifiedIdentity,
} from "@/modules/identity-access";
import type {
  CancelVerificationRequestInput,
  EnqueueVerificationRequestInput,
  GetLabOutcomeByIncidentInput,
  IncidentVerificationResult,
  LabOutcomeRecord,
  ListCompletedOutcomesInput,
  VerificationRequestSummary,
} from "@/modules/lab-verification";
import type {
  NotificationDispatchResult,
  SendContaminationAlertInput,
  SendEscalationNoticeInput,
} from "@/modules/notification-escalation";
import type { StationProfile } from "@/modules/station-telemetry";

export const INCIDENT_RISK_LEVEL_VALUES = [
  "MODERATE",
  "HIGH",
  "CRITICAL",
] as const;
export type IncidentRiskLevel = (typeof INCIDENT_RISK_LEVEL_VALUES)[number];

// ---------------------------------------------------------------------------
// Core Domain Entities (LLD Section 4)
// ---------------------------------------------------------------------------

export interface LocalizedPublicText {
  languageCode: PublicLanguageCode;
  text: string;
  templateValidated: boolean;
}

export interface IncidentRootCauseHypothesis {
  hypothesisCode: string;
  description: string;
  supportingEvidence: string[];
  likelihoodScore: number;
}

export interface IncidentDeepEnrichmentRecord {
  enrichmentId: string;
  incidentId: string;
  assessmentId: string;
  rootCauseHypotheses: IncidentRootCauseHypothesis[];
  correlatedStationIds: string[];
  regionalCorrelationSummary: string;
  enrichedExplanation: string;
  refinedLabTests: string[];
  refinedActions: string[];
  analysisConfidence: number;
  analysisModelTag: string;
  completedAt: Date;
  attachedAt: Date;
}

export interface ContaminationIncidentRecord {
  id: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  triggerRiskAssessmentId: string;
  latestRiskAssessmentId: string;
  riskLevel: IncidentRiskLevel;
  peakRiskLevel: IncidentRiskLevel;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  confidenceScore: number;
  modelVersionId: string | null;
  modelVersionTag: string;
  evaluationMode: EvaluationMode;
  analysisTier: AnalysisTier;
  safetyFloorOverrideApplied: boolean;
  plainLanguageSummary: string;
  localizedPublicGuidance: LocalizedPublicText[] | null;
  recommendedLabTests: string[];
  recommendedActions: string[];
  latestEnrichmentId: string | null;
  status: IncidentStatus;
  verificationStatus: IncidentVerificationStatus;
  labRequestId: string | null;
  labSyncStatus: LabSyncStatus;
  labOutcomeId: string | null;
  labReferenceNumber: string | null;
  labSummaryNotes: string | null;
  labVerdictRecordedAt: Date | null;
  alertDeliveryStatus: AlertDeliveryState;
  acknowledgedByUserId: string | null;
  acknowledgedAt: Date | null;
  acknowledgementNote: string | null;
  resolvedByUserId: string | null;
  resolvedAt: Date | null;
  resolutionSummary: string | null;
  publicAdvisorySummary: string | null;
  localizedAdvisorySummaries: LocalizedPublicText[] | null;
  openedAt: Date;
  updatedAt: Date;
  version: number;
}

export interface TreatmentActionLogRecord {
  id: string;
  incidentId: string;
  actionCategory: TreatmentActionCategory;
  actionDescription: string;
  performedByUserId: string;
  performedAt: Date;
  loggedAt: Date;
}

export interface EscalationRecord {
  id: string;
  incidentId: string;
  stationId: string;
  escalationReason: EscalationReason;
  deduplicationKey: string;
  notificationId: string | null;
  deliveryStatus: AlertDeliveryState;
  unacknowledgedDurationMinutes: number | null;
  triggeredAt: Date;
  completedAt: Date | null;
}

// ---------------------------------------------------------------------------
// Outbound Ports (LLD Section 1)
// ---------------------------------------------------------------------------

export interface IncidentIdentityPort {
  authorizeAction(input: AuthorizeActionInput): Promise<AuthorizationResult>;
  verifySession?(sessionToken: string): Promise<VerifiedIdentity>;
}

export interface IncidentStationPort {
  getStationMetadata(stationId: string): Promise<StationProfile>;
}

export interface IncidentNotificationPort {
  sendContaminationAlert(
    input: SendContaminationAlertInput,
  ): Promise<NotificationDispatchResult>;
  sendEscalationNotice(
    input: SendEscalationNoticeInput,
  ): Promise<NotificationDispatchResult>;
}

export interface IncidentLabPort {
  enqueueVerificationRequest(
    input: EnqueueVerificationRequestInput,
  ): Promise<VerificationRequestSummary>;
  getLabOutcomeByIncident(
    input: GetLabOutcomeByIncidentInput,
  ): Promise<IncidentVerificationResult>;
  listCompletedOutcomes(
    input?: ListCompletedOutcomesInput,
  ): Promise<LabOutcomeRecord[]>;
  cancelVerificationRequest(
    input: CancelVerificationRequestInput,
  ): Promise<VerificationRequestSummary>;
}

export interface IncidentRiskPort {
  getRiskAssessmentById(
    assessmentId: string,
    includeDeepAnalysis?: boolean,
  ): Promise<RiskAssessmentDetailDto>;
  getLatestRiskAssessment(
    stationId: string,
    includeDeepAnalysis?: boolean,
  ): Promise<RiskAssessmentDetailDto>;
  evaluateStationRisk?(
    stationId: string,
    payload?: { evaluatedAt?: string },
  ): Promise<RiskAssessmentDetailDto>;
  getDeepAnalysisResult(
    assessmentId: string,
  ): Promise<DeepAnalysisEnrichmentDto>;
}

// ---------------------------------------------------------------------------
// Output DTOs (LLD Section 3)
// ---------------------------------------------------------------------------

export interface IncidentSummary {
  incidentId: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  triggerRiskAssessmentId: string;
  latestRiskAssessmentId: string;
  riskLevel: IncidentRiskLevel;
  peakRiskLevel: IncidentRiskLevel;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  confidenceScore: number;
  modelVersionId: string | null;
  modelVersionTag: string;
  evaluationMode: EvaluationMode;
  analysisTier: AnalysisTier;
  safetyFloorOverrideApplied: boolean;
  plainLanguageSummary: string;
  localizedPublicGuidance: LocalizedPublicText[] | null;
  recommendedLabTests: string[];
  recommendedActions: string[];
  status: IncidentStatus;
  verificationStatus: IncidentVerificationStatus;
  labRequestId: string | null;
  labSyncStatus: LabSyncStatus;
  alertDeliveryStatus: AlertDeliveryState;
  openedAt: Date;
  updatedAt: Date;
  version: number;
}

export type RiskEvaluationActionTaken =
  | "NO_WARNING"
  | "INCIDENT_OPENED"
  | "INCIDENT_UPDATED"
  | "NO_CHANGE";

export interface IncidentEvaluationResult {
  actionTaken: RiskEvaluationActionTaken;
  incident?: IncidentSummary;
  alertDispatchStatus?: AlertDeliveryState;
  escalationTriggered: boolean;
}

export type DeepEnrichmentActionTaken = "ENRICHMENT_ATTACHED" | "NO_CHANGE";

export interface DeepEnrichmentAttachmentResult {
  actionTaken: DeepEnrichmentActionTaken;
  incidentId: string;
  assessmentId: string;
  enrichment?: IncidentDeepEnrichmentRecord;
  version: number;
}

export interface TreatmentActionEntry {
  actionId: string;
  incidentId: string;
  actionCategory: TreatmentActionCategory;
  actionDescription: string;
  performedByUserId: string;
  performedAt: Date;
  loggedAt: Date;
}

export interface LogTreatmentActionResult {
  action: TreatmentActionEntry;
  incident: IncidentSummary;
}

export interface EscalationEntry {
  escalationId: string;
  incidentId: string;
  stationId: string;
  escalationReason: EscalationReason;
  deduplicationKey: string;
  notificationId: string | null;
  deliveryStatus: AlertDeliveryState;
  unacknowledgedDurationMinutes: number | null;
  triggeredAt: Date;
  completedAt: Date | null;
}

export interface IncidentDetail extends ContaminationIncidentRecord {
  incidentId: string;
  deepAnalysisEnrichment: IncidentDeepEnrichmentRecord | null;
  treatmentActions: TreatmentActionEntry[];
  escalations: EscalationEntry[];
}

export interface IncidentRecordView extends IncidentSummary {
  hasDeepEnrichment: boolean;
  treatmentActionCount: number;
  escalationCount: number;
  labReferenceNumber: string | null;
  resolutionSummary: string | null;
  resolvedAt: Date | null;
}

export interface EscalationSweepSummary {
  incidentsEvaluated: number;
  escalationsTriggeredCount: number;
  failedEscalationIncidentIds: string[];
}

export interface LabOutcomeSyncSummary {
  outcomesChecked: number;
  incidentsConfirmedCount: number;
  incidentsClosedFalseAlarmCount: number;
  failedNotificationIncidentIds: string[];
}

// ---------------------------------------------------------------------------
// Public Status DTOs (LLD Section 3.2 — Login-Free, Strictly Sanitized)
// ---------------------------------------------------------------------------

export interface PublicStationSafetyStatus {
  stationId: string;
  hasActiveIncident: boolean;
  activeIncidentId: string | null;
  verificationStatus: PublicVerificationStatus;
  riskLevel: IncidentRiskLevel | null;
  publicGuidance: string | null;
  localizedPublicGuidance: LocalizedPublicText[] | null;
  lastUpdatedAt: Date;
}

export interface ResolvedPublicAdvisory {
  advisoryId: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  verificationStatus: "AI_PREDICTED" | "LAB_CONFIRMED";
  peakRiskLevel: IncidentRiskLevel;
  openedAt: Date;
  resolvedAt: Date;
  publicAdvisorySummary: string;
  localizedAdvisorySummaries: LocalizedPublicText[] | null;
  labReferenceNumber: string | null;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas (LLD Section 3)
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();
const dateInputSchema = z.coerce.date();

export const localizedPublicTextSchema = z.object({
  languageCode: z.enum(PUBLIC_LANGUAGE_CODE_VALUES),
  text: z.string().trim().min(1).max(2000),
  templateValidated: z.boolean(),
});

export const processRiskEvaluationInputSchema = z.object({
  stationId: uuidSchema,
  assessmentId: uuidSchema.optional(),
  evaluatedAt: dateInputSchema.optional(),
  /** Optional inline System-1 assessment snapshot (bypasses HTTP fetch in tests/workers). */
  assessmentSnapshot: z.custom<RiskAssessmentDetailDto>().optional(),
});
export type ProcessRiskEvaluationInput = z.input<
  typeof processRiskEvaluationInputSchema
>;

export const attachDeepAnalysisEnrichmentInputSchema = z.object({
  incidentId: uuidSchema,
  assessmentId: uuidSchema,
  /** Optional inline System-2 enrichment snapshot (bypasses HTTP fetch in tests/workers). */
  enrichmentSnapshot: z.custom<DeepAnalysisEnrichmentDto>().optional(),
});
export type AttachDeepAnalysisEnrichmentInput = z.input<
  typeof attachDeepAnalysisEnrichmentInputSchema
>;

export const acknowledgeIncidentInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  incidentId: uuidSchema,
  acknowledgementNote: z.string().trim().min(1).max(1000).optional(),
});
export type AcknowledgeIncidentInput = z.input<
  typeof acknowledgeIncidentInputSchema
>;

export const logTreatmentActionInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  incidentId: uuidSchema,
  actionCategory: z.enum(TREATMENT_ACTION_CATEGORY_VALUES),
  actionDescription: z.string().trim().min(1).max(2000),
  performedAt: dateInputSchema,
});
export type LogTreatmentActionInput = z.input<
  typeof logTreatmentActionInputSchema
>;

export const requestLabVerificationInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  incidentId: uuidSchema,
  additionalTests: z.array(z.string().trim().min(1).max(120)).optional(),
});
export type RequestLabVerificationInput = z.input<
  typeof requestLabVerificationInputSchema
>;

export const checkAndTriggerEscalationsInputSchema = z.object({
  evaluatedAt: dateInputSchema.default(() => new Date()),
  criticalAckTimeoutMinutes: z.number().positive().max(1440).optional(),
});
export type CheckAndTriggerEscalationsInput = z.input<
  typeof checkAndTriggerEscalationsInputSchema
>;

export const syncLabOutcomesInputSchema = z.object({
  incidentId: uuidSchema.optional(),
  recordedAfter: dateInputSchema.optional(),
});
export type SyncLabOutcomesInput = z.input<typeof syncLabOutcomesInputSchema>;

export const resolveIncidentInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  incidentId: uuidSchema,
  resolutionSummary: z.string().trim().min(1).max(3000),
  publicAdvisorySummary: z.string().trim().min(1).max(2000),
  localizedAdvisorySummaries: z.array(localizedPublicTextSchema).optional(),
  cancelPendingLabRequest: z.boolean().optional().default(false),
});
export type ResolveIncidentInput = z.input<typeof resolveIncidentInputSchema>;

export const getIncidentDetailInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  incidentId: uuidSchema,
});
export type GetIncidentDetailInput = z.input<
  typeof getIncidentDetailInputSchema
>;

export const listIncidentsInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema.optional(),
  stationIds: z.array(uuidSchema).min(1).optional(),
  statusFilter: z.array(z.enum(INCIDENT_STATUS_VALUES)).min(1).optional(),
  verificationStatusFilter: z.enum(INCIDENT_VERIFICATION_STATUS_VALUES).optional(),
  riskLevelFilter: z.enum(RISK_LEVEL_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
});
export type ListIncidentsInput = z.input<typeof listIncidentsInputSchema>;

export const getPublicStationStatusInputSchema = z.object({
  stationId: uuidSchema,
});
export type GetPublicStationStatusInput = z.input<
  typeof getPublicStationStatusInputSchema
>;

export const getMultiStationPublicStatusInputSchema = z.object({
  stationIds: z.array(uuidSchema).min(1),
});
export type GetMultiStationPublicStatusInput = z.input<
  typeof getMultiStationPublicStatusInputSchema
>;

export const listResolvedPublicAdvisoriesInputSchema = z.object({
  stationId: uuidSchema.optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
});
export type ListResolvedPublicAdvisoriesInput = z.input<
  typeof listResolvedPublicAdvisoriesInputSchema
>;

export type {
  ActionType,
  AlertDeliveryState,
  AnalysisTier,
  EscalationReason,
  EvaluationMode,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  PrioritySiteType,
  PublicLanguageCode,
  PublicVerificationStatus,
  RiskLevel,
  TreatmentActionCategory,
  WaterParameter,
};

export {
  ALERT_DELIVERY_STATE_VALUES,
  ANALYSIS_TIER_VALUES,
  ESCALATION_REASON_VALUES,
  EVALUATION_MODE_VALUES,
  INCIDENT_STATUS_VALUES,
  INCIDENT_VERIFICATION_STATUS_VALUES,
  LAB_SYNC_STATUS_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  PUBLIC_LANGUAGE_CODE_VALUES,
  PUBLIC_VERIFICATION_STATUS_VALUES,
  RISK_LEVEL_VALUES,
  TREATMENT_ACTION_CATEGORY_VALUES,
  WATER_PARAMETER_VALUES,
};
