import { z } from "zod";
import {
  ANALYSIS_TIER_VALUES,
  CONTAMINATION_PATTERN_TYPE_VALUES,
  DATA_COMPLETENESS_STATUS_VALUES,
  DEEP_ANALYSIS_STATUS_VALUES,
  EXPORT_FORMAT_VALUES,
  EXPORT_STATUS_VALUES,
  GROUNDING_VERIFICATION_STATUS_VALUES,
  INCIDENT_STATUS_VALUES,
  INCIDENT_VERIFICATION_STATUS_VALUES,
  NARRATIVE_AUDIT_TYPE_VALUES,
  NARRATIVE_BRIEF_TYPE_VALUES,
  NARRATIVE_FALLBACK_REASON_VALUES,
  NARRATIVE_GENERATION_MODE_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  QUERY_INTENT_VALUES,
  REPORT_TYPE_VALUES,
  RISK_LEVEL_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  STATION_SAFETY_STATUS_VALUES,
  TREND_DIRECTION_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
  type AnalysisTier,
  type ContaminationPatternType,
  type DataCompletenessStatus,
  type DeepAnalysisStatus,
  type ExportFormat,
  type ExportStatus,
  type GroundingVerificationStatus,
  type IncidentStatus,
  type IncidentVerificationStatus,
  type NarrativeAuditType,
  type NarrativeBriefType,
  type NarrativeFallbackReason,
  type NarrativeGenerationMode,
  type PrioritySiteType,
  type QueryIntent,
  type ReportType,
  type RiskLevel,
  type StationOperationalStatus,
  type StationSafetyStatus,
  type TrendDirection,
  type UserRole,
  type WaterParameter,
  type WaterSourceType,
} from "@/lib/enums";
import type {
  DeepAnalysisEnrichmentDto,
  RecurringPatternSummaryDto,
  RiskAssessmentDetailDto,
  RiskAssessmentSummaryDto,
  StationBaselineProfileDto,
  StationRiskHistoryDto,
  StationRiskSummaryDto,
  SynthesizeNarrativeRequestDto,
  SynthesizeNarrativeResponseDto,
} from "@/lib/intelligence-client";
import type {
  AuthorizationResult,
  AuthorizeActionInput,
} from "@/modules/identity-access";
import type {
  GetIncidentDetailInput,
  IncidentDetail,
  IncidentRecordView,
  ListIncidentsInput,
} from "@/modules/incident-alert";
import type {
  GetValidatedTelemetryHistoryInput,
  ListStationsInput,
  ParameterLimitSummary,
  StationProfile,
  StationSummary,
  ValidatedReadingItem,
  ValidatedTelemetryHistory,
} from "@/modules/station-telemetry";

// ---------------------------------------------------------------------------
// Persistent Domain Records (LLD Section 4.1 - 4.3)
// ---------------------------------------------------------------------------

export interface ReportExportJob {
  id: string;
  reportType: ReportType;
  format: ExportFormat;
  status: ExportStatus;
  requestedByUserId: string;
  requestedByRole: UserRole;
  districtFilter: string | null;
  blockOrUlbFilter: string | null;
  stationIds: string[];
  parameterCodes: WaterParameter[] | null;
  incidentStatusFilters: IncidentStatus[] | null;
  verificationStatusFilter: IncidentVerificationStatus | null;
  fromTimestamp: Date;
  toTimestamp: Date;
  recordCount: number;
  failureReason: string | null;
  requestedAt: Date;
  completedAt: Date | null;
  expiresAt: Date | null;
}

export interface ReportExportArtifact {
  id: string;
  exportJobId: string;
  fileName: string;
  format: ExportFormat;
  contentChecksum: string;
  sizeBytes: number;
  storageReference: string;
  payloadContent: string;
  createdAt: Date;
}

export interface NarrativeAuditRecord {
  id: string;
  auditType: NarrativeAuditType;
  briefType: NarrativeBriefType | null;
  requestedByUserId: string;
  requestedByRole: UserRole;
  sanitizedPromptText: string | null;
  queryIntent: QueryIntent | null;
  executedQueryPlanSummary: string | null;
  districtFilter: string | null;
  blockOrUlbFilter: string | null;
  stationIds: string[];
  incidentId: string | null;
  fromTimestamp: Date | null;
  toTimestamp: Date | null;
  generationMode: NarrativeGenerationMode;
  verificationStatus: GroundingVerificationStatus;
  fallbackReason: NarrativeFallbackReason | null;
  guardrailOutcome: string;
  citationCount: number;
  evidenceRecordCount: number;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Derived Read Projections (LLD Section 3 & 4.4)
// ---------------------------------------------------------------------------

export interface StationOverviewRow {
  stationId: string;
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyStatus: StationSafetyStatus;
  riskLevel: RiskLevel | null;
  riskScore: number | null;
  trendDirection: TrendDirection | null;
  detectedPatternType: ContaminationPatternType | null;
  confidenceScore: number | null;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  analysisTier: AnalysisTier | null;
  deepAnalysisStatus: DeepAnalysisStatus | null;
  hasActiveIncident: boolean;
  activeIncidentId: string | null;
  incidentStatus: IncidentStatus | null;
  verificationStatus: IncidentVerificationStatus | null;
  lastSeenAt: Date | null;
  lastEvaluatedAt: Date | null;
}

export interface RegionalSummaryCounts {
  totalStations: number;
  prioritySiteCount: number;
  criticalCount: number;
  warningCount: number;
  watchCount: number;
  safeCount: number;
  noDataCount: number;
  activeIncidentCount: number;
  labConfirmedActiveCount: number;
}

export interface RegionalRiskOverview {
  generatedAt: Date;
  totals: RegionalSummaryCounts;
  stations: StationOverviewRow[];
  dataCompleteness: DataCompletenessStatus;
}

export interface StationHistoricalTimeline {
  stationProfile: StationProfile;
  fromTimestamp: Date;
  toTimestamp: Date;
  baselines: StationBaselineProfileDto | null;
  parameterLimits: ParameterLimitSummary[];
  telemetryReadings: ValidatedReadingItem[];
  riskHistory: RiskAssessmentSummaryDto[];
  incidents: IncidentRecordView[];
  dataCompleteness: DataCompletenessStatus;
}

export interface EnrichedRecurringPattern extends RecurringPatternSummaryDto {
  stationCode: string;
  stationName: string;
  district: string;
  blockOrUlb: string;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
}

export interface RecurringPatternsReport {
  fromTimestamp: Date;
  toTimestamp: Date;
  totalPatterns: number;
  patterns: EnrichedRecurringPattern[];
}

export interface EnrichedIncidentLogRow extends IncidentRecordView {
  district: string | null;
  blockOrUlb: string | null;
  villageOrWard: string | null;
  sourceType: WaterSourceType | null;
}

export interface IncidentLogView {
  totalCount: number;
  incidents: EnrichedIncidentLogRow[];
}

export interface IncidentInspectionDetail {
  incidentDetail: IncidentDetail;
  stationProfile: StationProfile;
  triggerRiskAssessment: RiskAssessmentDetailDto | null;
  latestRiskAssessment: RiskAssessmentDetailDto | null;
  dataCompleteness: DataCompletenessStatus;
}

// ---------------------------------------------------------------------------
// Export DTOs
// ---------------------------------------------------------------------------

export interface ReportExportResult {
  exportId: string;
  reportType: ReportType;
  format: ExportFormat;
  status: ExportStatus;
  recordCount: number;
  fileName: string;
  contentChecksum: string;
  generatedAt: Date;
  expiresAt: Date;
}

export interface ReportExportSummary {
  exportId: string;
  reportType: ReportType;
  format: ExportFormat;
  status: ExportStatus;
  requestedByUserId: string;
  districtFilter: string | null;
  blockOrUlbFilter: string | null;
  stationIds: string[];
  fromTimestamp: Date;
  toTimestamp: Date;
  recordCount: number;
  fileName: string | null;
  requestedAt: Date;
  completedAt: Date | null;
  expiresAt: Date | null;
}

export interface ReportExportDownload {
  exportId: string;
  reportType: ReportType;
  format: ExportFormat;
  fileName: string;
  contentChecksum: string;
  recordCount: number;
  generatedAt: Date;
  payloadContent: string;
}

// ---------------------------------------------------------------------------
// Grounded LLM Value Structures (LLD Section 4.5 & 4.6)
// ---------------------------------------------------------------------------

export const ALLOWLISTED_READ_OPERATIONS = [
  "buildRegionalOverview",
  "buildStationTimeline",
  "buildRecurringPatternsView",
  "buildIncidentLogView",
  "buildIncidentInspectionDetail",
] as const;

export type AllowlistedReadOperation =
  (typeof ALLOWLISTED_READ_OPERATIONS)[number];

export interface AnalyticsQueryPlan {
  planId: string;
  queryIntent: QueryIntent;
  targetReadOperation: AllowlistedReadOperation;
  district?: string;
  blockOrUlb?: string;
  stationIds?: string[];
  incidentId?: string;
  isPrioritySite?: boolean;
  minRiskLevel?: RiskLevel;
  patternType?: ContaminationPatternType;
  parameterCodes?: WaterParameter[];
  fromTimestamp?: Date;
  toTimestamp?: Date;
  readOnlyVerified: true;
}

export interface DisambiguationOption {
  optionId: string;
  label: string;
  description: string;
  suggestedQuestion: string;
  scopeHint?: {
    stationId?: string;
    stationCode?: string;
    district?: string;
    queryIntent?: QueryIntent;
  };
}

export interface GroundedClaim {
  claimId: string;
  statementText: string;
  citationIds: string[];
  numericValuesVerified: boolean;
}

export type CitationSourceComponent =
  | "STATION_TELEMETRY_REGISTRY"
  | "CONTAMINATION_RISK_INTELLIGENCE"
  | "INCIDENT_ALERT_MANAGEMENT";

export type CitationEntityType =
  | "STATION_OVERVIEW"
  | "TELEMETRY_READING"
  | "RISK_ASSESSMENT"
  | "DEEP_ANALYSIS_ENRICHMENT"
  | "RECURRING_PATTERN"
  | "INCIDENT_RECORD";

export interface EvidenceCitation {
  citationId: string;
  sourceComponent: CitationSourceComponent;
  entityType: CitationEntityType;
  entityId: string;
  stationCode: string | null;
  observedAt: Date | null;
  excerptLabel: string;
}

export interface GroundedEvidenceBundle {
  bundleId: string;
  scopeSummary: string;
  dataCompleteness: DataCompletenessStatus;
  recordCount: number;
  stationIds: string[];
  stationCodes: string[];
  incidentIds: string[];
  allowedNumbers: number[];
  citations: EvidenceCitation[];
  indirectInjectionDetected: boolean;
  severelyUnsafeEvidence: boolean;
  regionalOverview?: RegionalRiskOverview;
  stationTimeline?: StationHistoricalTimeline;
  recurringPatterns?: RecurringPatternsReport;
  incidentLog?: IncidentLogView;
  incidentDetail?: IncidentInspectionDetail;
  sanitizedNotes: string[];
}

export interface GroundedNarrativeBrief {
  auditId: string;
  briefType: NarrativeBriefType;
  title: string;
  executiveSummary: string;
  claims: GroundedClaim[];
  citations: EvidenceCitation[];
  dataCompleteness: DataCompletenessStatus;
  generationMode: NarrativeGenerationMode;
  verificationStatus: GroundingVerificationStatus;
  fallbackReason: NarrativeFallbackReason | null;
  disclaimer: string;
  generatedAt: Date;
}

export interface AnalyticsQaResponse {
  auditId: string;
  questionText: string;
  executedQueryPlan: AnalyticsQueryPlan;
  answerSummary: string;
  claims: GroundedClaim[];
  citations: EvidenceCitation[];
  dataCompleteness: DataCompletenessStatus;
  generationMode: NarrativeGenerationMode;
  verificationStatus: GroundingVerificationStatus;
  fallbackReason: NarrativeFallbackReason | null;
  disclaimer: string;
  answeredAt: Date;
}

export interface NarrativeAuditSummary {
  auditId: string;
  auditType: NarrativeAuditType;
  briefType: NarrativeBriefType | null;
  requestedByUserId: string;
  requestedByRole: UserRole;
  queryIntent: QueryIntent | null;
  districtFilter: string | null;
  blockOrUlbFilter: string | null;
  stationIds: string[];
  fromTimestamp: Date | null;
  toTimestamp: Date | null;
  generationMode: NarrativeGenerationMode;
  verificationStatus: GroundingVerificationStatus;
  fallbackReason: NarrativeFallbackReason | null;
  guardrailOutcome: string;
  citationCount: number;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Outbound Ports (Strict 4-Dependency Boundary + Internal LLM Port)
// ---------------------------------------------------------------------------

export interface AnalyticsIdentityPort {
  authorizeAction(input: AuthorizeActionInput): Promise<AuthorizationResult>;
}

export interface AnalyticsStationPort {
  listStations(input?: ListStationsInput): Promise<StationSummary[]>;
  getStationMetadata(stationId: string): Promise<StationProfile>;
  getValidatedTelemetryHistory(
    input: GetValidatedTelemetryHistoryInput,
  ): Promise<ValidatedTelemetryHistory>;
}

export interface AnalyticsRiskPort {
  getMultiStationRiskSummary(
    stationIds: string[],
    minRiskLevel?: RiskLevel,
  ): Promise<StationRiskSummaryDto[]>;
  getStationRiskHistory(
    stationId: string,
    fromTimestamp: string,
    toTimestamp: string,
  ): Promise<StationRiskHistoryDto>;
  getStationBaselines(stationId: string): Promise<StationBaselineProfileDto>;
  getRiskAssessmentById(
    assessmentId: string,
    includeDeepAnalysis?: boolean,
  ): Promise<RiskAssessmentDetailDto>;
  getDeepAnalysisResult(
    assessmentId: string,
  ): Promise<DeepAnalysisEnrichmentDto>;
  getRecurringPatterns(params: {
    stationId?: string;
    stationIds?: string[];
    fromTimestamp: string;
    toTimestamp: string;
    patternType?: ContaminationPatternType;
  }): Promise<RecurringPatternSummaryDto[]>;
}

export interface AnalyticsIncidentPort {
  listIncidents(input: ListIncidentsInput): Promise<IncidentRecordView[]>;
  getIncidentDetail(input: GetIncidentDetailInput): Promise<IncidentDetail>;
}

export interface PlanQueryRequestDto {
  questionText: string;
  district?: string;
  blockOrUlb?: string;
  fromTimestamp?: string;
  toTimestamp?: string;
  availableStations?: Array<{
    stationId: string;
    stationCode: string;
    name: string;
    district: string;
    isPrioritySite: boolean;
    prioritySiteType: PrioritySiteType;
  }>;
}

export interface PlanQueryResponseDto {
  ambiguous?: boolean;
  disambiguationOptions?: DisambiguationOption[];
  plan?: {
    queryIntent: QueryIntent;
    targetReadOperation: AllowlistedReadOperation;
    district?: string;
    blockOrUlb?: string;
    stationIds?: string[];
    incidentId?: string;
    isPrioritySite?: boolean;
    minRiskLevel?: RiskLevel;
    patternType?: ContaminationPatternType;
    parameterCodes?: WaterParameter[];
    fromTimestamp?: string;
    toTimestamp?: string;
  };
}

export interface AnalyticsLlmPort {
  planAnalyticsQuery?(
    payload: PlanQueryRequestDto,
  ): Promise<PlanQueryResponseDto>;
  synthesizeGroundedNarrative(
    payload: SynthesizeNarrativeRequestDto,
  ): Promise<SynthesizeNarrativeResponseDto>;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas (All 12 Operations)
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();
const dateInputSchema = z.coerce.date();
const nonEmptyTokenSchema = z.string().trim().min(1);

export const getRegionalRiskOverviewInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  sourceType: z.enum(WATER_SOURCE_TYPE_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  minRiskLevel: z.enum(RISK_LEVEL_VALUES).optional(),
  operationalStatus: z.enum(STATION_OPERATIONAL_STATUS_VALUES).optional(),
});
export type GetRegionalRiskOverviewInput = z.input<
  typeof getRegionalRiskOverviewInputSchema
>;

export const getStationHistoricalTimelineInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  stationId: uuidSchema,
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).min(1).optional(),
});
export type GetStationHistoricalTimelineInput = z.input<
  typeof getStationHistoricalTimelineInputSchema
>;

export const getRecurringContaminationPatternsInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  stationId: uuidSchema.optional(),
  isPrioritySite: z.boolean().optional(),
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  patternType: z.enum(CONTAMINATION_PATTERN_TYPE_VALUES).optional(),
});
export type GetRecurringContaminationPatternsInput = z.input<
  typeof getRecurringContaminationPatternsInputSchema
>;

export const getIncidentLogViewInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  stationId: uuidSchema.optional(),
  statusFilter: z.array(z.enum(INCIDENT_STATUS_VALUES)).min(1).optional(),
  verificationStatusFilter: z.enum(INCIDENT_VERIFICATION_STATUS_VALUES).optional(),
  riskLevelFilter: z.enum(RISK_LEVEL_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
});
export type GetIncidentLogViewInput = z.input<
  typeof getIncidentLogViewInputSchema
>;

export const getIncidentInspectionDetailInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  incidentId: uuidSchema,
});
export type GetIncidentInspectionDetailInput = z.input<
  typeof getIncidentInspectionDetailInputSchema
>;

export const exportStationMeasurementHistoryInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  stationIds: z.array(uuidSchema).min(1),
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).min(1).optional(),
  format: z.enum(EXPORT_FORMAT_VALUES),
  includeBisLimits: z.boolean().optional().default(true),
});
export type ExportStationMeasurementHistoryInput = z.input<
  typeof exportStationMeasurementHistoryInputSchema
>;

export const exportIncidentResolutionReportInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  stationIds: z.array(uuidSchema).min(1).optional(),
  statusFilter: z.array(z.enum(INCIDENT_STATUS_VALUES)).min(1).optional(),
  verificationStatusFilter: z.enum(INCIDENT_VERIFICATION_STATUS_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  format: z.enum(EXPORT_FORMAT_VALUES),
  includeTreatmentActions: z.boolean().optional().default(true),
  includeEscalations: z.boolean().optional().default(true),
});
export type ExportIncidentResolutionReportInput = z.input<
  typeof exportIncidentResolutionReportInputSchema
>;

export const listReportExportsInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  reportType: z.enum(REPORT_TYPE_VALUES).optional(),
  status: z.enum(EXPORT_STATUS_VALUES).optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
});
export type ListReportExportsInput = z.input<
  typeof listReportExportsInputSchema
>;

export const downloadReportExportInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  exportId: uuidSchema,
});
export type DownloadReportExportInput = z.input<
  typeof downloadReportExportInputSchema
>;

export const generateExecutiveBriefInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  briefType: z.enum(NARRATIVE_BRIEF_TYPE_VALUES),
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  stationIds: z.array(uuidSchema).min(1).optional(),
  incidentId: uuidSchema.optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
  isPrioritySite: z.boolean().optional(),
  preferDeterministic: z.boolean().optional().default(false),
});
export type GenerateExecutiveBriefInput = z.input<
  typeof generateExecutiveBriefInputSchema
>;

export const askAnalyticsQuestionInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  questionText: z.string().trim().min(1).max(1000),
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
  preferDeterministic: z.boolean().optional().default(false),
});
export type AskAnalyticsQuestionInput = z.input<
  typeof askAnalyticsQuestionInputSchema
>;

export const listNarrativeAuditLogsInputSchema = z.object({
  actorSessionToken: nonEmptyTokenSchema,
  auditType: z.enum(NARRATIVE_AUDIT_TYPE_VALUES).optional(),
  requestedByUserId: uuidSchema.optional(),
  generationMode: z.enum(NARRATIVE_GENERATION_MODE_VALUES).optional(),
  verificationStatus: z.enum(GROUNDING_VERIFICATION_STATUS_VALUES).optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
});
export type ListNarrativeAuditLogsInput = z.input<
  typeof listNarrativeAuditLogsInputSchema
>;

export {
  ANALYSIS_TIER_VALUES,
  CONTAMINATION_PATTERN_TYPE_VALUES,
  DATA_COMPLETENESS_STATUS_VALUES,
  DEEP_ANALYSIS_STATUS_VALUES,
  EXPORT_FORMAT_VALUES,
  EXPORT_STATUS_VALUES,
  GROUNDING_VERIFICATION_STATUS_VALUES,
  INCIDENT_STATUS_VALUES,
  INCIDENT_VERIFICATION_STATUS_VALUES,
  NARRATIVE_AUDIT_TYPE_VALUES,
  NARRATIVE_BRIEF_TYPE_VALUES,
  NARRATIVE_FALLBACK_REASON_VALUES,
  NARRATIVE_GENERATION_MODE_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  QUERY_INTENT_VALUES,
  REPORT_TYPE_VALUES,
  RISK_LEVEL_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  STATION_SAFETY_STATUS_VALUES,
  TREND_DIRECTION_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
};

export type {
  AnalysisTier,
  ContaminationPatternType,
  DataCompletenessStatus,
  DeepAnalysisStatus,
  ExportFormat,
  ExportStatus,
  GroundingVerificationStatus,
  IncidentStatus,
  IncidentVerificationStatus,
  NarrativeAuditType,
  NarrativeBriefType,
  NarrativeFallbackReason,
  NarrativeGenerationMode,
  PrioritySiteType,
  QueryIntent,
  ReportType,
  RiskLevel,
  StationOperationalStatus,
  StationSafetyStatus,
  TrendDirection,
  UserRole,
  WaterParameter,
  WaterSourceType,
};
