import type {
  AnalysisTier,
  BaselineMaturity,
  ContaminationPatternType,
  DeepAnalysisStatus,
  DeviationDirection,
  DiurnalBucket,
  DriftStatus,
  EvaluationMode,
  ModelLifecycleStatus,
  ModelMaturityStage,
  ModelScope,
  NarrativeBriefType,
  PublicLanguageCode,
  QueryIntent,
  RecommendationPriority,
  RiskLevel,
  SeasonBucket,
  TrendDirection,
  WaterParameter,
} from "@/lib/enums";
import { AppError, type AppErrorCode } from "@/lib/errors";

// ---------------------------------------------------------------------------
// Shared Intelligence Sidecar DTOs
// ---------------------------------------------------------------------------

export interface ParameterDeviationDto {
  parameterCode: WaterParameter;
  observedValue: number;
  unit: string;
  baselineMin?: number | null;
  baselineMax?: number | null;
  bisAcceptableMin?: number | null;
  bisAcceptableMax?: number | null;
  bisPermissibleMax?: number | null;
  deviationScore: number;
  deviationDirection: DeviationDirection;
}

export interface RecommendedLabTestDto {
  testCode: string;
  testName: string;
  priority: RecommendationPriority;
  rationale: string;
}

export interface RecommendedActionDto {
  actionCategory: string;
  instruction: string;
  priority: RecommendationPriority;
}

export interface LocalizedSummaryDto {
  languageCode: PublicLanguageCode;
  summaryText: string;
  templateValidated: boolean;
}

export interface RootCauseHypothesisDto {
  hypothesisCode: string;
  description: string;
  supportingEvidence: string[];
  likelihoodScore: number;
}

export interface DeepAnalysisEnrichmentDto {
  enrichmentId: string;
  assessmentId: string;
  stationId: string;
  status: DeepAnalysisStatus;
  rootCauseHypotheses: RootCauseHypothesisDto[];
  correlatedStationIds: string[];
  regionalCorrelationSummary: string;
  enrichedExplanation: string;
  refinedSopGuidance: RecommendedActionDto[];
  analysisModelTag: string;
  requestedAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  failureReason?: string | null;
}

export interface RiskAssessmentDetailDto {
  assessmentId: string;
  stationId: string;
  stationCode: string;
  evaluatedAt: string;
  telemetryTimestamp: string;
  riskLevel: RiskLevel;
  riskScore: number;
  trendDirection: TrendDirection;
  baselineMaturity: BaselineMaturity;
  warningCriteriaMet: boolean;
  detectedPatternType: ContaminationPatternType;
  predictedTimeToBreachMinutes?: number | null;
  projectedBreachParameter?: WaterParameter | null;
  confidenceScore: number;
  modelVersionId?: string | null;
  modelVersionTag: string;
  evaluationMode: EvaluationMode;
  analysisTier: AnalysisTier;
  safetyFloorOverrideApplied: boolean;
  deepAnalysisStatus: DeepAnalysisStatus;
  plainLanguageExplanation: string;
  localizedSummaries?: LocalizedSummaryDto[];
  parameterDeviations: ParameterDeviationDto[];
  recommendedLabTests: RecommendedLabTestDto[];
  recommendedActions: RecommendedActionDto[];
  deepAnalysisEnrichment?: DeepAnalysisEnrichmentDto | null;
}

export interface StationRiskSummaryDto {
  stationId: string;
  hasAssessment: boolean;
  latestAssessmentId?: string | null;
  riskLevel?: RiskLevel | null;
  riskScore?: number | null;
  trendDirection?: TrendDirection | null;
  warningCriteriaMet: boolean;
  detectedPatternType?: ContaminationPatternType | null;
  predictedTimeToBreachMinutes?: number | null;
  projectedBreachParameter?: WaterParameter | null;
  confidenceScore?: number | null;
  evaluationMode?: EvaluationMode | null;
  safetyFloorOverrideApplied?: boolean;
  deepAnalysisStatus?: DeepAnalysisStatus | null;
  plainLanguageExplanation?: string | null;
  localizedSummaries?: LocalizedSummaryDto[];
  evaluatedAt?: string | null;
  telemetryTimestamp?: string | null;
  baselineMaturity?: BaselineMaturity | null;
}

export interface RiskAssessmentSummaryDto {
  assessmentId: string;
  evaluatedAt: string;
  telemetryTimestamp: string;
  riskLevel: RiskLevel;
  riskScore: number;
  trendDirection: TrendDirection;
  warningCriteriaMet: boolean;
  detectedPatternType: ContaminationPatternType;
  predictedTimeToBreachMinutes?: number | null;
  projectedBreachParameter?: WaterParameter | null;
  confidenceScore: number;
  modelVersionTag: string;
  evaluationMode: EvaluationMode;
  safetyFloorOverrideApplied: boolean;
  deepAnalysisStatus: DeepAnalysisStatus;
}

export interface StationRiskHistoryDto {
  stationId: string;
  fromTimestamp: string;
  toTimestamp: string;
  assessments: RiskAssessmentSummaryDto[];
}

export interface ParameterBaselineSummaryDto {
  parameterCode: WaterParameter;
  unit: string;
  normalMean: number;
  normalStdDev: number;
  normalMin: number;
  normalMax: number;
  sampleCount: number;
  maturityStatus: BaselineMaturity;
  windowStart: string;
  windowEnd: string;
}

export interface SeasonalBaselineBucketSummaryDto
  extends ParameterBaselineSummaryDto {
  bucketId: string;
  seasonBucket: SeasonBucket;
  diurnalBucket: DiurnalBucket;
}

export interface StationBaselineProfileDto {
  stationId: string;
  computedAt: string;
  overallMaturity: BaselineMaturity;
  baselines: ParameterBaselineSummaryDto[];
  seasonalBuckets: SeasonalBaselineBucketSummaryDto[];
}

export interface RecurringPatternSummaryDto {
  patternId: string;
  stationId: string;
  patternType: ContaminationPatternType;
  affectedParameters: WaterParameter[];
  occurrenceCount: number;
  peakRiskLevel: RiskLevel;
  typicalTimeWindow: string;
  firstObservedAt: string;
  lastObservedAt: string;
  summaryDescription: string;
}

export interface ModelVersionSummaryDto {
  modelVersionId: string;
  modelVersionTag: string;
  scope: ModelScope;
  scopeKey: string;
  maturityStage: ModelMaturityStage;
  lifecycleStatus: ModelLifecycleStatus;
  driftStatus: DriftStatus;
  labeledSampleCount: number;
  falseAlarmRate?: number | null;
  confirmedDetectionRecall?: number | null;
  brierCalibrationScore?: number | null;
  shadowEvaluationsCount: number;
  promotionGatePassed: boolean;
  activatedAt?: string | null;
  lastEvaluatedAt?: string | null;
}

export interface ModelRegistryOverviewDto {
  asOfTimestamp: string;
  models: ModelVersionSummaryDto[];
}

export interface CalibrationSyncSummaryDto {
  syncedAt: string;
  outcomesFetched: number;
  matchedCount: number;
  acceptedCount: number;
  excludedLagCount: number;
  quarantinedCount: number;
  unmatchedCount: number;
  driftAlertsRaised: string[];
  newWatermark?: string | null;
}

export interface SynthesizeNarrativeRequestDto {
  briefType?: NarrativeBriefType;
  questionText?: string;
  queryIntent?: QueryIntent;
  evidenceBundle: Record<string, unknown>;
}

export interface SynthesizeNarrativeResponseDto {
  title: string;
  summaryText: string;
  claims: Array<{
    claimId: string;
    statementText: string;
    citationIds: string[];
  }>;
  providerModel?: string;
}

export interface IntelligenceHealthDto {
  status: string;
  service: string;
  version?: string;
}

// ---------------------------------------------------------------------------
// Client Configuration & Implementation
// ---------------------------------------------------------------------------

export interface IntelligenceClientConfig {
  baseUrl?: string;
  internalAuthSecret?: string;
  system1TimeoutMs?: number;
  defaultTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const DEFAULT_INTELLIGENCE_URL = "http://localhost:8000";
/** Strictly under 2s for System-1 fast-path calls. */
export const DEFAULT_SYSTEM1_TIMEOUT_MS = 1_800;
const DEFAULT_STANDARD_TIMEOUT_MS = 5_000;

export class IntelligenceClient {
  private readonly baseUrl: string;
  private readonly internalAuthSecret?: string;
  private readonly system1TimeoutMs: number;
  private readonly defaultTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(config: IntelligenceClientConfig = {}) {
    this.baseUrl = (
      config.baseUrl ??
      process.env.INTELLIGENCE_SERVICE_URL ??
      DEFAULT_INTELLIGENCE_URL
    ).replace(/\/+$/, "");
    this.internalAuthSecret =
      config.internalAuthSecret ?? process.env.INTERNAL_SERVICE_SECRET;
    this.system1TimeoutMs =
      config.system1TimeoutMs ?? DEFAULT_SYSTEM1_TIMEOUT_MS;
    this.defaultTimeoutMs =
      config.defaultTimeoutMs ?? DEFAULT_STANDARD_TIMEOUT_MS;
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  private async request<T>(
    path: string,
    options: {
      method?: "GET" | "POST";
      body?: unknown;
      timeoutMs?: number;
    } = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (this.internalAuthSecret) {
      headers["X-Internal-Service-Key"] = this.internalAuthSecret;
    }

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      if (!response.ok) {
        let errorCode: AppErrorCode = "RISK_SERVICE_UNAVAILABLE";
        let errorMessage = `Intelligence service responded with HTTP ${response.status}`;
        let details: Record<string, unknown> | undefined;

        try {
          const payload = (await response.json()) as {
            error?: { code?: string; message?: string; details?: Record<string, unknown> };
            detail?: string | { code?: string; message?: string };
          };
          if (payload.error?.code) {
            errorCode = payload.error.code as AppErrorCode;
            errorMessage = payload.error.message ?? errorMessage;
            details = payload.error.details;
          } else if (
            payload.detail &&
            typeof payload.detail === "object" &&
            payload.detail.code
          ) {
            errorCode = payload.detail.code as AppErrorCode;
            errorMessage = payload.detail.message ?? errorMessage;
          } else if (typeof payload.detail === "string") {
            errorMessage = payload.detail;
          }
        } catch {
          // Non-JSON error body; keep fallback message
        }

        throw new AppError(errorCode, errorMessage, response.status, details);
      }

      return (await response.json()) as T;
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(
          "RISK_SERVICE_UNAVAILABLE",
          `Intelligence service request timed out after ${timeoutMs}ms (${path})`,
          504,
        );
      }
      throw new AppError(
        "RISK_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Intelligence service unreachable: ${err.message}`
          : "Intelligence service unreachable",
        503,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- Health -------------------------------------------------------------

  async health(): Promise<IntelligenceHealthDto> {
    return this.request<IntelligenceHealthDto>("/health", {
      timeoutMs: this.system1TimeoutMs,
    });
  }

  // ---- System-1 Fast Path (< 2s timeout) ----------------------------------

  async evaluateStationRisk(
    stationId: string,
    payload?: {
      evaluatedAt?: string;
      stationMetadata?: Record<string, unknown>;
      latestReadings?: unknown[];
      recentReadings?: unknown[];
    },
  ): Promise<RiskAssessmentDetailDto> {
    return this.request<RiskAssessmentDetailDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/evaluate`,
      {
        method: "POST",
        body: payload ?? {},
        timeoutMs: this.system1TimeoutMs,
      },
    );
  }

  async getLatestRiskAssessment(
    stationId: string,
    includeDeepAnalysis = true,
  ): Promise<RiskAssessmentDetailDto> {
    const qs = `?include_deep_analysis=${includeDeepAnalysis ? "true" : "false"}`;
    return this.request<RiskAssessmentDetailDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/risk/latest${qs}`,
      { timeoutMs: this.system1TimeoutMs },
    );
  }

  async getRiskAssessmentById(
    assessmentId: string,
    includeDeepAnalysis = true,
  ): Promise<RiskAssessmentDetailDto> {
    const qs = `?include_deep_analysis=${includeDeepAnalysis ? "true" : "false"}`;
    return this.request<RiskAssessmentDetailDto>(
      `/api/v1/cri/assessments/${encodeURIComponent(assessmentId)}${qs}`,
      { timeoutMs: this.system1TimeoutMs },
    );
  }

  async getMultiStationRiskSummary(
    stationIds: string[],
    minRiskLevel?: RiskLevel,
  ): Promise<StationRiskSummaryDto[]> {
    return this.request<StationRiskSummaryDto[]>(
      "/api/v1/cri/stations/risk/summary",
      {
        method: "POST",
        body: { stationIds, ...(minRiskLevel ? { minRiskLevel } : {}) },
        timeoutMs: this.system1TimeoutMs,
      },
    );
  }

  async getStationRiskHistory(
    stationId: string,
    fromTimestamp: string,
    toTimestamp: string,
  ): Promise<StationRiskHistoryDto> {
    const params = new URLSearchParams({
      from_timestamp: fromTimestamp,
      to_timestamp: toTimestamp,
    });
    return this.request<StationRiskHistoryDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/risk/history?${params.toString()}`,
    );
  }

  // ---- Baselines & Recurring Patterns -------------------------------------

  async getStationBaselines(
    stationId: string,
  ): Promise<StationBaselineProfileDto> {
    return this.request<StationBaselineProfileDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/baselines`,
    );
  }

  async recomputeStationBaseline(
    stationId: string,
    payload?: { lookbackDays?: number; asOfTimestamp?: string; readings?: unknown[] },
  ): Promise<StationBaselineProfileDto> {
    return this.request<StationBaselineProfileDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/baselines/recompute`,
      {
        method: "POST",
        body: payload ?? {},
      },
    );
  }

  async getRecurringPatterns(params: {
    stationId?: string;
    stationIds?: string[];
    fromTimestamp: string;
    toTimestamp: string;
    patternType?: ContaminationPatternType;
  }): Promise<RecurringPatternSummaryDto[]> {
    return this.request<RecurringPatternSummaryDto[]>(
      "/api/v1/cri/patterns/recurring",
      {
        method: "POST",
        body: params,
      },
    );
  }

  // ---- System-2 Deep Analysis ---------------------------------------------

  async requestDeepAnalysis(
    assessmentId: string,
    reason?: string,
  ): Promise<{
    assessmentId: string;
    enrichmentId?: string | null;
    deepAnalysisStatus: DeepAnalysisStatus;
    requestedAt: string;
  }> {
    return this.request(
      `/api/v1/cri/assessments/${encodeURIComponent(assessmentId)}/deep-analysis`,
      {
        method: "POST",
        body: reason ? { reason } : {},
      },
    );
  }

  async getDeepAnalysisResult(
    assessmentId: string,
  ): Promise<DeepAnalysisEnrichmentDto> {
    return this.request<DeepAnalysisEnrichmentDto>(
      `/api/v1/cri/assessments/${encodeURIComponent(assessmentId)}/deep-analysis`,
    );
  }

  // ---- Calibration & Model Registry ---------------------------------------

  async syncCalibrationFeedback(payload?: {
    sinceTimestamp?: string;
    maxRecords?: number;
    outcomes?: unknown[];
  }): Promise<CalibrationSyncSummaryDto> {
    return this.request<CalibrationSyncSummaryDto>(
      "/api/v1/cri/calibration/sync",
      {
        method: "POST",
        body: payload ?? {},
      },
    );
  }

  async getModelRegistryStatus(): Promise<ModelRegistryOverviewDto> {
    return this.request<ModelRegistryOverviewDto>("/api/v1/cri/models");
  }

  // ---- Grounded LLM Synthesis (Analytics & Reporting Only) ----------------

  async synthesizeGroundedNarrative(
    payload: SynthesizeNarrativeRequestDto,
  ): Promise<SynthesizeNarrativeResponseDto> {
    return this.request<SynthesizeNarrativeResponseDto>(
      "/api/v1/llm/synthesize",
      {
        method: "POST",
        body: payload,
        timeoutMs: 8_000,
      },
    );
  }
}

export const intelligenceClient = new IntelligenceClient();
