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
  timestamp?: string;
  geminiConfigured?: boolean;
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
/** Cross-region System-1 timeout budget (configurable via INTELLIGENCE_SYSTEM1_TIMEOUT_MS). */
export const DEFAULT_SYSTEM1_TIMEOUT_MS = Number(
  process.env.INTELLIGENCE_SYSTEM1_TIMEOUT_MS ?? 4_000,
);
const DEFAULT_STANDARD_TIMEOUT_MS = Number(
  process.env.INTELLIGENCE_TIMEOUT_MS ?? 8_000,
);

export class IntelligenceClient {
  private readonly baseUrl: string;
  private readonly internalAuthSecret?: string;
  private readonly system1TimeoutMs: number;
  private readonly defaultTimeoutMs: number;

  private get localStore(): {
    latestByStation: Map<string, RiskAssessmentDetailDto>;
    byId: Map<string, RiskAssessmentDetailDto>;
    historyByStation: Map<string, RiskAssessmentDetailDto[]>;
  } {
    const g = globalThis as unknown as {
      __aquasenseLocalRiskStore?: {
        latestByStation: Map<string, RiskAssessmentDetailDto>;
        byId: Map<string, RiskAssessmentDetailDto>;
        historyByStation: Map<string, RiskAssessmentDetailDto[]>;
      };
    };
    if (!g.__aquasenseLocalRiskStore) {
      g.__aquasenseLocalRiskStore = {
        latestByStation: new Map(),
        byId: new Map(),
        historyByStation: new Map(),
      };
    }
    return g.__aquasenseLocalRiskStore;
  }

  recordLocalRiskAssessment(assessment: RiskAssessmentDetailDto): void {
    this.localStore.latestByStation.set(assessment.stationId, assessment);
    this.localStore.byId.set(assessment.assessmentId, assessment);
    const hist = this.localStore.historyByStation.get(assessment.stationId) ?? [];
    hist.push(assessment);
    this.localStore.historyByStation.set(assessment.stationId, hist.slice(-50));
  }

  resetLocalRiskAssessments(): void {
    this.localStore.latestByStation.clear();
    this.localStore.byId.clear();
    this.localStore.historyByStation.clear();
  }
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
            errorCode?: string;
            message?: string;
            details?: Record<string, unknown>;
            error?: { code?: string; message?: string; details?: Record<string, unknown> };
            detail?: string | { code?: string; message?: string };
          };
          if (payload.errorCode) {
            errorCode = payload.errorCode as AppErrorCode;
            errorMessage = payload.message ?? errorMessage;
            details = payload.details;
          } else if (payload.error?.code) {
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
      telemetryTimestamp?: string;
      stationProfile?: Record<string, unknown>;
      stationMetadata?: Record<string, unknown>;
      latestReadings?: unknown[];
      recentHistory?: unknown[];
      recentReadings?: unknown[];
    },
  ): Promise<RiskAssessmentDetailDto> {
    const body: Record<string, unknown> = { stationId };
    if (payload?.evaluatedAt) body.evaluatedAt = payload.evaluatedAt;
    if (payload?.telemetryTimestamp) body.telemetryTimestamp = payload.telemetryTimestamp;
    const stationProfile = payload?.stationProfile ?? payload?.stationMetadata;
    if (stationProfile) body.stationProfile = stationProfile;
    if (payload?.latestReadings) body.latestReadings = payload.latestReadings;
    const recentHistory = payload?.recentHistory ?? payload?.recentReadings;
    if (recentHistory) body.recentHistory = recentHistory;

    return this.request<RiskAssessmentDetailDto>("/api/v1/cri/evaluate", {
      method: "POST",
      body,
      timeoutMs: this.system1TimeoutMs,
    });
  }

  async getLatestRiskAssessment(
    stationId: string,
    includeDeepAnalysis = true,
  ): Promise<RiskAssessmentDetailDto> {
    const qs = `?includeDeepAnalysis=${includeDeepAnalysis ? "true" : "false"}`;
    try {
      return await this.request<RiskAssessmentDetailDto>(
        `/api/v1/cri/stations/${encodeURIComponent(stationId)}/latest${qs}`,
        { timeoutMs: this.system1TimeoutMs },
      );
    } catch (err) {
      const cached = this.localStore.latestByStation.get(stationId);
      if (cached) {
        return cached;
      }
      throw err;
    }
  }

  async getRiskAssessmentById(
    assessmentId: string,
    includeDeepAnalysis = true,
  ): Promise<RiskAssessmentDetailDto> {
    const qs = `?includeDeepAnalysis=${includeDeepAnalysis ? "true" : "false"}`;
    try {
      return await this.request<RiskAssessmentDetailDto>(
        `/api/v1/cri/assessments/${encodeURIComponent(assessmentId)}${qs}`,
        { timeoutMs: this.system1TimeoutMs },
      );
    } catch (err) {
      const cached = this.localStore.byId.get(assessmentId);
      if (cached) {
        return cached;
      }
      throw err;
    }
  }

  async getMultiStationRiskSummary(
    stationIds: string[],
    minRiskLevel?: RiskLevel,
  ): Promise<StationRiskSummaryDto[]> {
    if (stationIds.length === 0) {
      return [];
    }
    const riskOrder: Record<string, number> = {
      LOW: 0,
      MODERATE: 1,
      HIGH: 2,
      CRITICAL: 3,
    };
    const minRank = minRiskLevel ? (riskOrder[minRiskLevel] ?? 0) : 0;

    try {
      const remoteSummaries = await this.request<StationRiskSummaryDto[]>(
        "/api/v1/cri/stations/summary",
        {
          method: "POST",
          body: { stationIds, ...(minRiskLevel ? { minRiskLevel } : {}) },
          timeoutMs: this.system1TimeoutMs,
        },
      );
      // If Render's ephemeral in-memory store restarted and has no assessment yet for
      // a station that we already evaluated locally, enrich from localStore so dashboards
      // stay continuous until the next evaluation cycle.
      if (this.localStore.latestByStation.size === 0) {
        return remoteSummaries;
      }
      return remoteSummaries.map((item) => {
        if (item.hasAssessment) {
          return item;
        }
        const cached = this.localStore.latestByStation.get(item.stationId);
        if (!cached || (riskOrder[cached.riskLevel] ?? 0) < minRank) {
          return item;
        }
        return {
          stationId: item.stationId,
          hasAssessment: true,
          latestAssessmentId: cached.assessmentId,
          riskLevel: cached.riskLevel,
          riskScore: cached.riskScore,
          trendDirection: cached.trendDirection,
          warningCriteriaMet: cached.warningCriteriaMet,
          detectedPatternType: cached.detectedPatternType,
          predictedTimeToBreachMinutes: cached.predictedTimeToBreachMinutes,
          projectedBreachParameter: cached.projectedBreachParameter,
          confidenceScore: cached.confidenceScore,
          evaluationMode: cached.evaluationMode,
          safetyFloorOverrideApplied: cached.safetyFloorOverrideApplied,
          deepAnalysisStatus: cached.deepAnalysisStatus,
          plainLanguageExplanation: cached.plainLanguageExplanation,
          localizedSummaries: cached.localizedSummaries,
          evaluatedAt: cached.evaluatedAt,
          telemetryTimestamp: cached.telemetryTimestamp,
          baselineMaturity: cached.baselineMaturity,
        };
      });
    } catch (err) {
      if (this.localStore.latestByStation.size === 0) {
        throw err;
      }
      const summaries: StationRiskSummaryDto[] = [];
      for (const sid of stationIds) {
        const a = this.localStore.latestByStation.get(sid);
        if (!a) {
          if (!minRiskLevel) {
            summaries.push({
              stationId: sid,
              hasAssessment: false,
              warningCriteriaMet: false,
            });
          }
          continue;
        }
        if ((riskOrder[a.riskLevel] ?? 0) < minRank) {
          continue;
        }
        summaries.push({
          stationId: sid,
          hasAssessment: true,
          latestAssessmentId: a.assessmentId,
          riskLevel: a.riskLevel,
          riskScore: a.riskScore,
          trendDirection: a.trendDirection,
          warningCriteriaMet: a.warningCriteriaMet,
          detectedPatternType: a.detectedPatternType,
          predictedTimeToBreachMinutes: a.predictedTimeToBreachMinutes,
          projectedBreachParameter: a.projectedBreachParameter,
          confidenceScore: a.confidenceScore,
          evaluationMode: a.evaluationMode,
          safetyFloorOverrideApplied: a.safetyFloorOverrideApplied,
          deepAnalysisStatus: a.deepAnalysisStatus,
          plainLanguageExplanation: a.plainLanguageExplanation,
          localizedSummaries: a.localizedSummaries,
          evaluatedAt: a.evaluatedAt,
          telemetryTimestamp: a.telemetryTimestamp,
          baselineMaturity: a.baselineMaturity,
        });
      }
      return summaries;
    }
  }

  async getStationRiskHistory(
    stationId: string,
    fromTimestamp: string,
    toTimestamp: string,
  ): Promise<StationRiskHistoryDto> {
    const params = new URLSearchParams({
      fromTimestamp,
      toTimestamp,
    });
    try {
      return await this.request<StationRiskHistoryDto>(
        `/api/v1/cri/stations/${encodeURIComponent(stationId)}/history?${params.toString()}`,
      );
    } catch (err) {
      const cached = this.localStore.historyByStation.get(stationId);
      if (cached && cached.length > 0) {
        return {
          stationId,
          fromTimestamp,
          toTimestamp,
          assessments: cached.map((a) => ({
            assessmentId: a.assessmentId,
            evaluatedAt: a.evaluatedAt,
            telemetryTimestamp: a.telemetryTimestamp,
            riskLevel: a.riskLevel,
            riskScore: a.riskScore,
            trendDirection: a.trendDirection,
            warningCriteriaMet: a.warningCriteriaMet,
            detectedPatternType: a.detectedPatternType,
            predictedTimeToBreachMinutes: a.predictedTimeToBreachMinutes,
            projectedBreachParameter: a.projectedBreachParameter,
            confidenceScore: a.confidenceScore,
            modelVersionTag: a.modelVersionTag,
            evaluationMode: a.evaluationMode,
            safetyFloorOverrideApplied: a.safetyFloorOverrideApplied,
            deepAnalysisStatus: a.deepAnalysisStatus,
          })),
        };
      }
      throw err;
    }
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
    payload?: {
      lookbackDays?: number;
      asOfTimestamp?: string;
      readings?: unknown[];
      historicalReadings?: unknown[];
    },
  ): Promise<StationBaselineProfileDto> {
    const body: Record<string, unknown> = { stationId };
    if (payload?.lookbackDays !== undefined) body.lookbackDays = payload.lookbackDays;
    if (payload?.asOfTimestamp) body.asOfTimestamp = payload.asOfTimestamp;
    const historicalReadings = payload?.historicalReadings ?? payload?.readings;
    if (historicalReadings) body.historicalReadings = historicalReadings;

    return this.request<StationBaselineProfileDto>(
      `/api/v1/cri/stations/${encodeURIComponent(stationId)}/baselines/recompute`,
      {
        method: "POST",
        body,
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
    const qs = new URLSearchParams({
      fromTimestamp: params.fromTimestamp,
      toTimestamp: params.toTimestamp,
    });
    if (params.stationId) {
      qs.set("stationId", params.stationId);
    }
    if (params.stationIds && params.stationIds.length > 0) {
      for (const sid of params.stationIds) {
        qs.append("stationIds", sid);
      }
    }
    if (params.patternType) {
      qs.set("patternType", params.patternType);
    }
    return this.request<RecurringPatternSummaryDto[]>(
      `/api/v1/cri/patterns?${qs.toString()}`,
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
        body: { assessmentId, ...(reason ? { reason } : {}) },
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
      "/api/v1/llm/synthesize-narrative",
      {
        method: "POST",
        body: payload,
        timeoutMs: 10_000,
      },
    );
  }
}

export const intelligenceClient = new IntelligenceClient();
