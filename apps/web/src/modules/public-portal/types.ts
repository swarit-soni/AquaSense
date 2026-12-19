import { z } from "zod";
import {
  BASELINE_MATURITY_VALUES,
  BIS_COMPLIANCE_STATUS_VALUES,
  CONTAMINATION_PATTERN_TYPE_VALUES,
  DOWNLOAD_ARTIFACT_STATUS_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  PUBLIC_CONFIDENCE_BAND_VALUES,
  PUBLIC_DATASET_TYPE_VALUES,
  PUBLIC_EXPORT_FORMAT_VALUES,
  PUBLIC_LANGUAGE_CODE_VALUES,
  PUBLIC_SAFETY_BANNER_VALUES,
  PUBLIC_VERIFICATION_STATUS_VALUES,
  RISK_LEVEL_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  TREND_DIRECTION_VALUES,
  UPSTREAM_SOURCE_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
  type BaselineMaturity,
  type BisComplianceStatus,
  type ContaminationPatternType,
  type DownloadArtifactStatus,
  type PrioritySiteType,
  type PublicConfidenceBand,
  type PublicDatasetType,
  type PublicExportFormat,
  type PublicLanguageCode,
  type PublicSafetyBanner,
  type PublicVerificationStatus,
  type RiskLevel,
  type StationOperationalStatus,
  type TrendDirection,
  type UpstreamSource,
  type WaterParameter,
  type WaterSourceType,
} from "@/lib/enums";
import type {
  RiskAssessmentDetailDto,
  StationRiskHistoryDto,
  StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import type {
  GetValidatedTelemetryHistoryInput,
  LatestValidatedTelemetry,
  ListStationsInput,
  StationProfile,
  StationSummary,
  ValidatedTelemetryHistory,
} from "@/modules/station-telemetry";
import type {
  ListResolvedPublicAdvisoriesInput,
  PublicStationSafetyStatus,
  ResolvedPublicAdvisory,
} from "@/modules/incident-alert";

// ---------------------------------------------------------------------------
// Outbound Ports (Strict 3-Neighbour Boundary — Zero Identity/LLM Coupling)
// ---------------------------------------------------------------------------

/**
 * Station & Telemetry Registry (`Validated Telemetry` interface ONLY).
 * Explicitly excludes `getInternalTelemetryView` and `getHardwareFaults`.
 */
export interface PublicTelemetryPort {
  listStations(input?: ListStationsInput): Promise<StationSummary[]>;
  getStationMetadata(stationId: string): Promise<StationProfile>;
  getLatestValidatedReadings(stationId: string): Promise<LatestValidatedTelemetry>;
  getValidatedTelemetryHistory(
    input: GetValidatedTelemetryHistoryInput,
  ): Promise<ValidatedTelemetryHistory>;
}

/**
 * Contamination Risk Intelligence (`Risk Predictions` interface ONLY).
 * Explicitly excludes System-2 deep analysis, model registry, and LLM endpoints.
 */
export interface PublicRiskPort {
  getLatestRiskAssessment(
    stationId: string,
    includeDeepAnalysis?: boolean,
  ): Promise<RiskAssessmentDetailDto>;
  getMultiStationRiskSummary(
    stationIds: string[],
    minRiskLevel?: RiskLevel,
  ): Promise<StationRiskSummaryDto[]>;
  getStationRiskHistory(
    stationId: string,
    fromTimestamp: string,
    toTimestamp: string,
  ): Promise<StationRiskHistoryDto>;
}

/**
 * Incident & Alert Management (`Public Status` interface ONLY).
 * Explicitly excludes `listIncidents` and `getIncidentDetail`.
 */
export interface PublicStatusPort {
  getPublicStationStatus(stationId: string): Promise<PublicStationSafetyStatus>;
  getMultiStationPublicStatus(
    stationIds: string[],
  ): Promise<PublicStationSafetyStatus[]>;
  listResolvedPublicAdvisories(
    input?: ListResolvedPublicAdvisoriesInput,
  ): Promise<ResolvedPublicAdvisory[]>;
}

// ---------------------------------------------------------------------------
// Projected Public View Models (LLD Section 4)
// ---------------------------------------------------------------------------

export interface PublicParameterReading {
  parameterCode: WaterParameter;
  value: number;
  unit: string;
  recordedAt: Date;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  bisComplianceStatus: BisComplianceStatus;
}

/**
 * Strictly sanitized citizen-safe projection of `RiskAssessmentDetailDto`.
 * Structurally omits `recommendedActions`, `recommendedLabTests`,
 * `modelVersionId`, `modelVersionTag`, `evaluationMode`, `analysisTier`,
 * `deepAnalysisStatus`, `safetyFloorOverrideApplied`, and all System-2
 * `deepAnalysisEnrichment` / `rootCauseHypotheses` / `correlatedStationIds`.
 */
export interface PublicRiskSummary {
  assessmentId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  trendDirection: TrendDirection;
  baselineMaturity: BaselineMaturity;
  confidenceScore: number;
  confidenceBand: PublicConfidenceBand;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  detectedPatternType: ContaminationPatternType;
  plainLanguageExplanation: string;
  summaryLanguage: PublicLanguageCode;
  isFallbackLanguage: boolean;
  evaluatedAt: Date;
  telemetryTimestamp: Date;
}

export interface PublicStationOverview {
  stationId: string;
  stationCode: string;
  stationName: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  latitude: number;
  longitude: number;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyBanner: PublicSafetyBanner;
  verificationStatus: PublicVerificationStatus;
  verificationBadgeLabel: string;
  publicGuidance: string | null;
  summaryLanguage: PublicLanguageCode;
  isFallbackLanguage: boolean;
  latestReadings: PublicParameterReading[];
  lastValidatedAt: Date | null;
  riskPrediction: PublicRiskSummary | null;
  degradedSources: UpstreamSource[];
  asOfTimestamp: Date;
}

export interface PublicStationCard {
  stationId: string;
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  latitude: number;
  longitude: number;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyBanner: PublicSafetyBanner;
  verificationStatus: PublicVerificationStatus;
  verificationBadgeLabel: string;
  riskLevel: RiskLevel | null;
  trendDirection: TrendDirection | null;
  confidenceBand: PublicConfidenceBand | null;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  summaryLanguage: PublicLanguageCode;
  isFallbackLanguage: boolean;
  localizedSummary: string | null;
  lastUpdatedAt: Date | null;
}

export interface PublicStationSearchResult {
  stations: PublicStationCard[];
  totalCount: number;
  degradedSources: UpstreamSource[];
  generatedAt: Date;
}

export interface TrendDataPoint {
  recordedAt: Date;
  value: number;
  bisComplianceStatus: BisComplianceStatus;
}

export interface PublicParameterTrendSeries {
  parameterCode: WaterParameter;
  unit: string;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  points: TrendDataPoint[];
}

export interface PublicRiskTimelinePoint {
  evaluatedAt: Date;
  telemetryTimestamp: Date;
  riskLevel: RiskLevel;
  riskScore: number;
  trendDirection: TrendDirection;
}

export interface PublicStationTrendView {
  stationId: string;
  stationCode: string;
  stationName: string;
  fromTimestamp: Date;
  toTimestamp: Date;
  parameterSeries: PublicParameterTrendSeries[];
  riskTimeline: PublicRiskTimelinePoint[];
  degradedSources: UpstreamSource[];
  generatedAt: Date;
}

export interface PublicResolvedAdvisoryView {
  advisoryId: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  verificationStatus: "AI_PREDICTED" | "LAB_CONFIRMED";
  verificationBadgeLabel: string;
  peakRiskLevel: RiskLevel;
  openedAt: Date;
  resolvedAt: Date;
  publicAdvisorySummary: string;
  summaryLanguage: PublicLanguageCode;
  isFallbackLanguage: boolean;
  labReferenceNumber: string | null;
}

export interface PublicAdvisoryListResult {
  advisories: PublicResolvedAdvisoryView[];
  totalCount: number;
  generatedAt: Date;
}

// ---------------------------------------------------------------------------
// Owned Persistence Records (LLD Section 4.1 & 4.2)
// ---------------------------------------------------------------------------

export interface CachedStationSnapshot {
  stationId: string;
  summaryLanguage: PublicLanguageCode;
  overviewPayload: PublicStationOverview;
  cachedAt: Date;
  expiresAt: Date;
}

export interface PublicDownloadRecord {
  id: string;
  queryFingerprint: string;
  datasetType: PublicDatasetType;
  format: PublicExportFormat;
  stationId: string | null;
  stationCode: string | null;
  fromTimestamp: Date;
  toTimestamp: Date;
  parameterCodes: WaterParameter[] | null;
  recordCount: number;
  fileName: string;
  contentPayload: string;
  provenanceSummary: string;
  status: DownloadArtifactStatus;
  createdAt: Date;
  expiresAt: Date;
}

export interface PublicDownloadSummary {
  downloadId: string;
  datasetType: PublicDatasetType;
  format: PublicExportFormat;
  stationId: string | null;
  fromTimestamp: Date;
  toTimestamp: Date;
  recordCount: number;
  status: DownloadArtifactStatus;
  expiresAt: Date;
  createdAt: Date;
}

export interface PublicDownloadArtifact {
  downloadId: string;
  datasetType: PublicDatasetType;
  format: PublicExportFormat;
  fileName: string;
  contentPayload: string;
  recordCount: number;
  provenanceSummary: string;
  expiresAt: Date;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas (LLD Section 3)
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();
const dateInputSchema = z.coerce.date();

export const searchPublicStationsInputSchema = z.object({
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  searchQuery: z.string().trim().min(1).max(200).optional(),
  sourceType: z.enum(WATER_SOURCE_TYPE_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  riskLevelFilter: z.enum(RISK_LEVEL_VALUES).optional(),
  verificationStatusFilter: z.enum(PUBLIC_VERIFICATION_STATUS_VALUES).optional(),
  preferredLanguage: z.enum(PUBLIC_LANGUAGE_CODE_VALUES).default("EN"),
});
export type SearchPublicStationsInput = z.input<
  typeof searchPublicStationsInputSchema
>;
export type ParsedSearchPublicStationsInput = z.infer<
  typeof searchPublicStationsInputSchema
>;

export const getPublicStationOverviewInputSchema = z.object({
  stationId: uuidSchema,
  preferredLanguage: z.enum(PUBLIC_LANGUAGE_CODE_VALUES).default("EN"),
});
export type GetPublicStationOverviewInput = z.input<
  typeof getPublicStationOverviewInputSchema
>;
export type ParsedGetPublicStationOverviewInput = z.infer<
  typeof getPublicStationOverviewInputSchema
>;

export const getPublicStationTrendsInputSchema = z.object({
  stationId: uuidSchema,
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).min(1).optional(),
});
export type GetPublicStationTrendsInput = z.input<
  typeof getPublicStationTrendsInputSchema
>;
export type ParsedGetPublicStationTrendsInput = z.infer<
  typeof getPublicStationTrendsInputSchema
>;

export const listPublicResolvedAdvisoriesInputSchema = z.object({
  stationId: uuidSchema.optional(),
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
  preferredLanguage: z.enum(PUBLIC_LANGUAGE_CODE_VALUES).default("EN"),
});
export type ListPublicResolvedAdvisoriesInput = z.input<
  typeof listPublicResolvedAdvisoriesInputSchema
>;
export type ParsedListPublicResolvedAdvisoriesInput = z.infer<
  typeof listPublicResolvedAdvisoriesInputSchema
>;

export const requestPublicDatasetDownloadInputSchema = z.object({
  datasetType: z.enum(PUBLIC_DATASET_TYPE_VALUES),
  format: z.enum(PUBLIC_EXPORT_FORMAT_VALUES),
  stationId: uuidSchema.optional(),
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).min(1).optional(),
});
export type RequestPublicDatasetDownloadInput = z.input<
  typeof requestPublicDatasetDownloadInputSchema
>;
export type ParsedRequestPublicDatasetDownloadInput = z.infer<
  typeof requestPublicDatasetDownloadInputSchema
>;

export const getPublicDownloadArtifactInputSchema = z.object({
  downloadId: uuidSchema,
});
export type GetPublicDownloadArtifactInput = z.input<
  typeof getPublicDownloadArtifactInputSchema
>;

export type {
  BaselineMaturity,
  BisComplianceStatus,
  ContaminationPatternType,
  DownloadArtifactStatus,
  PrioritySiteType,
  PublicConfidenceBand,
  PublicDatasetType,
  PublicExportFormat,
  PublicLanguageCode,
  PublicSafetyBanner,
  PublicVerificationStatus,
  RiskLevel,
  StationOperationalStatus,
  TrendDirection,
  UpstreamSource,
  WaterParameter,
  WaterSourceType,
};

export {
  BASELINE_MATURITY_VALUES,
  BIS_COMPLIANCE_STATUS_VALUES,
  CONTAMINATION_PATTERN_TYPE_VALUES,
  DOWNLOAD_ARTIFACT_STATUS_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  PUBLIC_CONFIDENCE_BAND_VALUES,
  PUBLIC_DATASET_TYPE_VALUES,
  PUBLIC_EXPORT_FORMAT_VALUES,
  PUBLIC_LANGUAGE_CODE_VALUES,
  PUBLIC_SAFETY_BANNER_VALUES,
  PUBLIC_VERIFICATION_STATUS_VALUES,
  RISK_LEVEL_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  TREND_DIRECTION_VALUES,
  UPSTREAM_SOURCE_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
};
