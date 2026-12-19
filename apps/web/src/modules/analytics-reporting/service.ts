import { randomUUID } from "node:crypto";
import {
  ActionType,
  DataCompletenessStatus,
  DeepAnalysisStatus,
  ExportStatus,
  GroundingVerificationStatus,
  IncidentStatus,
  NarrativeAuditType,
  NarrativeBriefType,
  NarrativeFallbackReason,
  NarrativeGenerationMode,
  ReportType,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError } from "@/lib/errors";
import { uploadExportArtifactToSupabaseStorage } from "@/lib/supabase";
import {
  intelligenceClient,
  type RiskAssessmentDetailDto,
  type StationBaselineProfileDto,
  type StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import {
  authorizeAction,
  type AuthorizationResult,
} from "@/modules/identity-access";
import {
  getIncidentDetail,
  listIncidents,
  type IncidentRecordView,
} from "@/modules/incident-alert";
import {
  getStationMetadata,
  getValidatedTelemetryHistory,
  listStations,
  type StationSummary,
} from "@/modules/station-telemetry";
import { OverviewAggregator } from "./aggregator";
import {
  ReportFormatter,
  type MeasurementHistoryExportDataset,
} from "./exporter";
import {
  GroundingVerificationEngine,
  NarrativeGuardrailValidator,
  StructuredQueryPlanner,
} from "./guardrails";
import {
  DeterministicNarrativeFormatter,
  MANDATORY_NARRATIVE_DISCLAIMER,
} from "./narrative";
import {
  DrizzleNarrativeAuditRepository,
  DrizzleReportExportRepository,
} from "./drizzle-repository";
import {
  InMemoryNarrativeAuditRepository,
  InMemoryReportExportRepository,
  type INarrativeAuditRepository,
  type IReportExportRepository,
} from "./repository";
import type {
  AnalyticsIdentityPort,
  AnalyticsIncidentPort,
  AnalyticsLlmPort,
  AnalyticsQaResponse,
  AnalyticsQueryPlan,
  AnalyticsRiskPort,
  AnalyticsStationPort,
  AskAnalyticsQuestionInput,
  DownloadReportExportInput,
  EvidenceCitation,
  ExportIncidentResolutionReportInput,
  ExportStationMeasurementHistoryInput,
  GenerateExecutiveBriefInput,
  GetIncidentInspectionDetailInput,
  GetIncidentLogViewInput,
  GetRecurringContaminationPatternsInput,
  GetRegionalRiskOverviewInput,
  GetStationHistoricalTimelineInput,
  GroundedClaim,
  GroundedEvidenceBundle,
  GroundedNarrativeBrief,
  IncidentInspectionDetail,
  IncidentLogView,
  ListNarrativeAuditLogsInput,
  ListReportExportsInput,
  NarrativeAuditRecord,
  NarrativeAuditSummary,
  PlanQueryRequestDto,
  PlanQueryResponseDto,
  RecurringPatternsReport,
  RegionalRiskOverview,
  ReportExportArtifact,
  ReportExportDownload,
  ReportExportJob,
  ReportExportResult,
  ReportExportSummary,
  StationHistoricalTimeline,
} from "./types";

const MAX_EXPORT_STATIONS = 50;
const MAX_EXPORT_TELEMETRY_RECORDS = 50_000;
const MAX_EXPORT_INCIDENT_RECORDS = 5_000;
const MAX_EXPORT_WINDOW_MS = 365 * 24 * 60 * 60 * 1000;
const EXPORT_EXPIRY_MS = 24 * 60 * 60 * 1000;

const ACTIVE_INCIDENT_STATUS_FILTER: IncidentStatus[] = [
  IncidentStatus.OPEN,
  IncidentStatus.ACKNOWLEDGED,
  IncidentStatus.IN_PROGRESS,
];

const AUTH_ERROR_CODES = new Set<string>([
  "SESSION_NOT_FOUND",
  "SESSION_EXPIRED",
  "SESSION_REVOKED",
  "ACCOUNT_DISABLED",
  "FORBIDDEN_ROLE",
  "IDENTITY_SERVICE_UNAVAILABLE",
]);

// ---------------------------------------------------------------------------
// Default Upstream Adapters
// ---------------------------------------------------------------------------

export function createDefaultIdentityPort(): AnalyticsIdentityPort {
  return {
    authorizeAction: (input) => authorizeAction(input),
  };
}

export function createDefaultStationPort(): AnalyticsStationPort {
  return {
    listStations: (input) => listStations(input),
    getStationMetadata: (stationId) => getStationMetadata(stationId),
    getValidatedTelemetryHistory: (input) =>
      getValidatedTelemetryHistory(input),
  };
}

export function createDefaultRiskPort(): AnalyticsRiskPort {
  return {
    getMultiStationRiskSummary: (stationIds, minRiskLevel) =>
      intelligenceClient.getMultiStationRiskSummary(stationIds, minRiskLevel),
    getStationRiskHistory: (stationId, fromTimestamp, toTimestamp) =>
      intelligenceClient.getStationRiskHistory(
        stationId,
        fromTimestamp,
        toTimestamp,
      ),
    getStationBaselines: (stationId) =>
      intelligenceClient.getStationBaselines(stationId),
    getRiskAssessmentById: (assessmentId, includeDeepAnalysis) =>
      intelligenceClient.getRiskAssessmentById(
        assessmentId,
        includeDeepAnalysis,
      ),
    getDeepAnalysisResult: (assessmentId) =>
      intelligenceClient.getDeepAnalysisResult(assessmentId),
    getRecurringPatterns: (params) =>
      intelligenceClient.getRecurringPatterns(params),
  };
}

export function createDefaultIncidentPort(): AnalyticsIncidentPort {
  return {
    listIncidents: (input) => listIncidents(input),
    getIncidentDetail: (input) => getIncidentDetail(input),
  };
}

export function createDefaultLlmPort(): AnalyticsLlmPort {
  const baseUrl = (
    process.env.INTELLIGENCE_SERVICE_URL ?? "http://localhost:8000"
  ).replace(/\/+$/, "");
  const secret = process.env.INTERNAL_SERVICE_SECRET;

  return {
    async planAnalyticsQuery(
      payload: PlanQueryRequestDto,
    ): Promise<PlanQueryResponseDto> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3_000);
      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Accept: "application/json",
        };
        if (secret) {
          headers["X-Internal-Service-Key"] = secret;
        }
        const res = await fetch(`${baseUrl}/api/v1/llm/plan-query`, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Planner HTTP ${res.status}`);
        }
        return (await res.json()) as PlanQueryResponseDto;
      } finally {
        clearTimeout(timer);
      }
    },
    synthesizeGroundedNarrative: (payload) =>
      intelligenceClient.synthesizeGroundedNarrative(payload),
  };
}

// ---------------------------------------------------------------------------
// Shared Authorization & Validation Helpers
// ---------------------------------------------------------------------------

async function authorizeAnalyticsActor(
  identityPort: AnalyticsIdentityPort,
  actorSessionToken: string,
): Promise<AuthorizationResult> {
  try {
    return await identityPort.authorizeAction({
      sessionToken: actorSessionToken,
      action: ActionType.VIEW_ANALYTICS_AND_EXPORT,
    });
  } catch (err) {
    if (isAppError(err) && AUTH_ERROR_CODES.has(err.code)) {
      throw err;
    }
    throw new AppError(
      "IDENTITY_SERVICE_UNAVAILABLE",
      "Identity & Access Control service is temporarily unavailable.",
      503,
    );
  }
}

function assertValidTimeRange(
  fromTimestamp?: Date,
  toTimestamp?: Date,
  maxWindowMs?: number,
): void {
  if (fromTimestamp && toTimestamp) {
    const diff = toTimestamp.getTime() - fromTimestamp.getTime();
    if (diff < 0) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }
    if (maxWindowMs !== undefined && diff > maxWindowMs) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "Requested date range exceeds maximum allowed window.",
        400,
      );
    }
  }
}

function wrapStationError(err: unknown): never {
  if (isAppError(err)) {
    if (
      err.code === "STATION_NOT_FOUND" ||
      err.code === "INVALID_INPUT" ||
      err.code === "INVALID_TIME_RANGE"
    ) {
      throw err;
    }
  }
  throw new AppError(
    "TELEMETRY_SERVICE_UNAVAILABLE",
    err instanceof Error
      ? `Station & Telemetry Registry unavailable: ${err.message}`
      : "Station & Telemetry Registry unavailable.",
    503,
  );
}

function wrapRiskError(err: unknown): never {
  if (isAppError(err) && err.code === "RISK_SERVICE_UNAVAILABLE") {
    throw err;
  }
  throw new AppError(
    "RISK_SERVICE_UNAVAILABLE",
    err instanceof Error
      ? `Contamination Risk Intelligence unavailable: ${err.message}`
      : "Contamination Risk Intelligence unavailable.",
    503,
  );
}

function wrapIncidentError(err: unknown): never {
  if (isAppError(err)) {
    if (AUTH_ERROR_CODES.has(err.code) || err.code === "INCIDENT_NOT_FOUND") {
      throw err;
    }
  }
  throw new AppError(
    "INCIDENT_SERVICE_UNAVAILABLE",
    err instanceof Error
      ? `Incident & Alert Management unavailable: ${err.message}`
      : "Incident & Alert Management unavailable.",
    503,
  );
}

// ---------------------------------------------------------------------------
// 1. RegionalAnalyticsService
// ---------------------------------------------------------------------------

export interface RegionalAnalyticsServiceDependencies {
  identityPort?: AnalyticsIdentityPort;
  stationPort?: AnalyticsStationPort;
  riskPort?: AnalyticsRiskPort;
  incidentPort?: AnalyticsIncidentPort;
  aggregator?: OverviewAggregator;
}

export class RegionalAnalyticsService {
  private readonly identityPort: AnalyticsIdentityPort;
  private readonly stationPort: AnalyticsStationPort;
  private readonly riskPort: AnalyticsRiskPort;
  private readonly incidentPort: AnalyticsIncidentPort;
  private readonly aggregator: OverviewAggregator;

  constructor(deps: RegionalAnalyticsServiceDependencies = {}) {
    this.identityPort = deps.identityPort ?? createDefaultIdentityPort();
    this.stationPort = deps.stationPort ?? createDefaultStationPort();
    this.riskPort = deps.riskPort ?? createDefaultRiskPort();
    this.incidentPort = deps.incidentPort ?? createDefaultIncidentPort();
    this.aggregator = deps.aggregator ?? new OverviewAggregator();
  }

  async buildRegionalOverview(
    input: GetRegionalRiskOverviewInput,
    now: Date = new Date(),
  ): Promise<RegionalRiskOverview> {
    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    let stations: StationSummary[];
    try {
      stations = await this.stationPort.listStations({
        district: input.district,
        blockOrUlb: input.blockOrUlb,
        sourceType: input.sourceType,
        isPrioritySite: input.isPrioritySite,
        operationalStatus: input.operationalStatus,
      });
    } catch (err) {
      wrapStationError(err);
    }

    if (stations.length === 0) {
      return {
        generatedAt: now,
        totals: this.aggregator.computeRegionalCounts([]),
        stations: [],
        dataCompleteness: DataCompletenessStatus.COMPLETE,
      };
    }

    const stationIds = stations.map((s) => s.stationId);
    let riskSummaries: StationRiskSummaryDto[] = [];
    let riskUnavailable = false;
    let dataCompleteness: DataCompletenessStatus =
      DataCompletenessStatus.COMPLETE;

    try {
      riskSummaries = await this.riskPort.getMultiStationRiskSummary(
        stationIds,
        input.minRiskLevel,
      );
    } catch (err) {
      if (input.minRiskLevel) {
        wrapRiskError(err);
      }
      riskUnavailable = true;
      dataCompleteness = DataCompletenessStatus.PARTIAL_RISK_UNAVAILABLE;
    }

    let workingStations = stations;
    if (input.minRiskLevel) {
      const matchedRiskIds = new Set(riskSummaries.map((r) => r.stationId));
      workingStations = stations.filter((s) => matchedRiskIds.has(s.stationId));
    }

    if (workingStations.length === 0) {
      return {
        generatedAt: now,
        totals: this.aggregator.computeRegionalCounts([]),
        stations: [],
        dataCompleteness,
      };
    }

    const workingStationIds = workingStations.map((s) => s.stationId);
    let activeIncidents: IncidentRecordView[] = [];
    try {
      activeIncidents = await this.incidentPort.listIncidents({
        actorSessionToken: input.actorSessionToken,
        stationIds: workingStationIds,
        statusFilter: ACTIVE_INCIDENT_STATUS_FILTER,
      });
    } catch (err) {
      if (isAppError(err) && AUTH_ERROR_CODES.has(err.code)) {
        throw err;
      }
      if (riskUnavailable) {
        wrapIncidentError(err);
      }
      dataCompleteness = DataCompletenessStatus.PARTIAL_INCIDENTS_UNAVAILABLE;
    }

    const rows = this.aggregator.composeStationOverviewRows(
      workingStations,
      riskSummaries,
      activeIncidents,
    );
    const totals = this.aggregator.computeRegionalCounts(rows);

    return {
      generatedAt: now,
      totals,
      stations: rows,
      dataCompleteness,
    };
  }

  async buildStationTimeline(
    input: GetStationHistoricalTimelineInput,
  ): Promise<StationHistoricalTimeline> {
    const fromTimestamp = new Date(input.fromTimestamp);
    const toTimestamp = new Date(input.toTimestamp);
    assertValidTimeRange(fromTimestamp, toTimestamp);

    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    let stationProfile;
    let telemetryHistory;
    try {
      stationProfile = await this.stationPort.getStationMetadata(
        input.stationId,
      );
      telemetryHistory = await this.stationPort.getValidatedTelemetryHistory({
        stationId: input.stationId,
        fromTimestamp,
        toTimestamp,
        parameterCodes: input.parameterCodes,
      });
    } catch (err) {
      wrapStationError(err);
    }

    let riskHistory;
    try {
      riskHistory = await this.riskPort.getStationRiskHistory(
        input.stationId,
        fromTimestamp.toISOString(),
        toTimestamp.toISOString(),
      );
    } catch (err) {
      wrapRiskError(err);
    }

    let baselines: StationBaselineProfileDto | null = null;
    let dataCompleteness: DataCompletenessStatus =
      DataCompletenessStatus.COMPLETE;
    try {
      baselines = await this.riskPort.getStationBaselines(input.stationId);
    } catch (err) {
      if (isAppError(err) && err.code === "BASELINE_NOT_FOUND") {
        baselines = null;
        dataCompleteness = DataCompletenessStatus.PARTIAL_BASELINES_UNAVAILABLE;
      } else {
        baselines = null;
        dataCompleteness = DataCompletenessStatus.PARTIAL_BASELINES_UNAVAILABLE;
      }
    }

    let incidents: IncidentRecordView[];
    try {
      incidents = await this.incidentPort.listIncidents({
        actorSessionToken: input.actorSessionToken,
        stationId: input.stationId,
        fromTimestamp,
        toTimestamp,
      });
    } catch (err) {
      wrapIncidentError(err);
    }

    return {
      stationProfile,
      fromTimestamp,
      toTimestamp,
      baselines,
      parameterLimits: telemetryHistory.parameterLimits,
      telemetryReadings: telemetryHistory.readings,
      riskHistory: riskHistory.assessments,
      incidents,
      dataCompleteness,
    };
  }

  async buildRecurringPatternsView(
    input: GetRecurringContaminationPatternsInput,
  ): Promise<RecurringPatternsReport> {
    const fromTimestamp = new Date(input.fromTimestamp);
    const toTimestamp = new Date(input.toTimestamp);
    assertValidTimeRange(fromTimestamp, toTimestamp);

    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    const stationMap = new Map<string, StationSummary>();
    let targetStationIds: string[] | undefined;

    try {
      if (input.stationId) {
        const profile = await this.stationPort.getStationMetadata(
          input.stationId,
        );
        stationMap.set(profile.stationId, profile);
        targetStationIds = [profile.stationId];
      } else {
        const stations = await this.stationPort.listStations({
          district: input.district,
          blockOrUlb: input.blockOrUlb,
          isPrioritySite: input.isPrioritySite,
        });
        for (const s of stations) {
          stationMap.set(s.stationId, s);
        }
        targetStationIds = stations.map((s) => s.stationId);
      }
    } catch (err) {
      wrapStationError(err);
    }

    if (targetStationIds && targetStationIds.length === 0) {
      return {
        fromTimestamp,
        toTimestamp,
        totalPatterns: 0,
        patterns: [],
      };
    }

    let patterns;
    try {
      patterns = await this.riskPort.getRecurringPatterns({
        stationId: input.stationId,
        stationIds: input.stationId ? undefined : targetStationIds,
        fromTimestamp: fromTimestamp.toISOString(),
        toTimestamp: toTimestamp.toISOString(),
        patternType: input.patternType,
      });
    } catch (err) {
      wrapRiskError(err);
    }

    const enriched = this.aggregator.enrichRecurringPatterns(
      patterns,
      stationMap,
    );
    return {
      fromTimestamp,
      toTimestamp,
      totalPatterns: enriched.length,
      patterns: enriched,
    };
  }

  async buildIncidentLogView(
    input: GetIncidentLogViewInput,
  ): Promise<IncidentLogView> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;
    assertValidTimeRange(fromTimestamp, toTimestamp);

    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    let stations: StationSummary[];
    try {
      stations = await this.stationPort.listStations({
        district: input.district,
        blockOrUlb: input.blockOrUlb,
        isPrioritySite: input.isPrioritySite,
      });
    } catch (err) {
      wrapStationError(err);
    }

    const stationMap = new Map<string, StationSummary>();
    for (const s of stations) {
      stationMap.set(s.stationId, s);
    }

    let scopedStationIds: string[] | undefined;
    if (input.stationId) {
      scopedStationIds = [input.stationId];
    } else if (input.district || input.blockOrUlb) {
      scopedStationIds = stations.map((s) => s.stationId);
      if (scopedStationIds.length === 0) {
        return { totalCount: 0, incidents: [] };
      }
    }

    let incidents: IncidentRecordView[];
    try {
      incidents = await this.incidentPort.listIncidents({
        actorSessionToken: input.actorSessionToken,
        stationId: input.stationId,
        stationIds: input.stationId ? undefined : scopedStationIds,
        statusFilter: input.statusFilter,
        verificationStatusFilter: input.verificationStatusFilter,
        riskLevelFilter: input.riskLevelFilter,
        isPrioritySite: input.isPrioritySite,
        fromTimestamp,
        toTimestamp,
      });
    } catch (err) {
      wrapIncidentError(err);
    }

    const enriched = this.aggregator.enrichIncidentRows(incidents, stationMap);
    return {
      totalCount: enriched.length,
      incidents: enriched,
    };
  }

  async buildIncidentInspectionDetail(
    input: GetIncidentInspectionDetailInput,
  ): Promise<IncidentInspectionDetail> {
    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    let incidentDetail;
    try {
      incidentDetail = await this.incidentPort.getIncidentDetail({
        actorSessionToken: input.actorSessionToken,
        incidentId: input.incidentId,
      });
    } catch (err) {
      wrapIncidentError(err);
    }

    let stationProfile;
    try {
      stationProfile = await this.stationPort.getStationMetadata(
        incidentDetail.stationId,
      );
    } catch (err) {
      wrapStationError(err);
    }

    let triggerRiskAssessment: RiskAssessmentDetailDto | null = null;
    let latestRiskAssessment: RiskAssessmentDetailDto | null = null;
    let dataCompleteness: DataCompletenessStatus =
      DataCompletenessStatus.COMPLETE;

    try {
      triggerRiskAssessment = await this.riskPort.getRiskAssessmentById(
        incidentDetail.triggerRiskAssessmentId,
        true,
      );
      if (
        incidentDetail.latestRiskAssessmentId ===
        incidentDetail.triggerRiskAssessmentId
      ) {
        latestRiskAssessment = triggerRiskAssessment;
      } else {
        latestRiskAssessment = await this.riskPort.getRiskAssessmentById(
          incidentDetail.latestRiskAssessmentId,
          true,
        );
      }

      if (
        latestRiskAssessment &&
        latestRiskAssessment.deepAnalysisStatus ===
          DeepAnalysisStatus.COMPLETED &&
        !latestRiskAssessment.deepAnalysisEnrichment
      ) {
        try {
          latestRiskAssessment = {
            ...latestRiskAssessment,
            deepAnalysisEnrichment: await this.riskPort.getDeepAnalysisResult(
              latestRiskAssessment.assessmentId,
            ),
          };
        } catch {
          // Deep analysis enrichment fetch is best-effort
        }
      }
    } catch {
      dataCompleteness = DataCompletenessStatus.PARTIAL_RISK_UNAVAILABLE;
    }

    return {
      incidentDetail,
      stationProfile,
      triggerRiskAssessment,
      latestRiskAssessment,
      dataCompleteness,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. ReportExportService (100% Deterministic — Never Calls LLM)
// ---------------------------------------------------------------------------

export interface ReportExportServiceDependencies {
  identityPort?: AnalyticsIdentityPort;
  stationPort?: AnalyticsStationPort;
  incidentPort?: AnalyticsIncidentPort;
  repository?: IReportExportRepository;
  formatter?: ReportFormatter;
}

export class ReportExportService {
  private readonly identityPort: AnalyticsIdentityPort;
  private readonly stationPort: AnalyticsStationPort;
  private readonly incidentPort: AnalyticsIncidentPort;
  private readonly repository: IReportExportRepository;
  private readonly formatter: ReportFormatter;

  constructor(deps: ReportExportServiceDependencies = {}) {
    this.identityPort = deps.identityPort ?? createDefaultIdentityPort();
    this.stationPort = deps.stationPort ?? createDefaultStationPort();
    this.incidentPort = deps.incidentPort ?? createDefaultIncidentPort();
    this.repository =
      deps.repository ??
      (isDatabaseConfigured()
        ? new DrizzleReportExportRepository()
        : new InMemoryReportExportRepository());
    this.formatter = deps.formatter ?? new ReportFormatter();
  }

  async generateMeasurementHistoryExport(
    input: ExportStationMeasurementHistoryInput,
    now: Date = new Date(),
  ): Promise<ReportExportResult> {
    const fromTimestamp = new Date(input.fromTimestamp);
    const toTimestamp = new Date(input.toTimestamp);
    assertValidTimeRange(fromTimestamp, toTimestamp, MAX_EXPORT_WINDOW_MS);

    const auth = await authorizeAnalyticsActor(
      this.identityPort,
      input.actorSessionToken,
    );

    const uniqueStationIds = Array.from(new Set(input.stationIds));
    if (uniqueStationIds.length > MAX_EXPORT_STATIONS) {
      throw new AppError(
        "EXPORT_SCOPE_TOO_LARGE",
        `Measurement history export supports at most ${MAX_EXPORT_STATIONS} stations per request.`,
        400,
      );
    }

    const job: ReportExportJob = {
      id: randomUUID(),
      reportType: ReportType.STATION_MEASUREMENT_HISTORY,
      format: input.format,
      status: ExportStatus.PENDING,
      requestedByUserId: auth.userId,
      requestedByRole: auth.role,
      districtFilter: null,
      blockOrUlbFilter: null,
      stationIds: uniqueStationIds,
      parameterCodes: input.parameterCodes ?? null,
      incidentStatusFilters: null,
      verificationStatusFilter: null,
      fromTimestamp,
      toTimestamp,
      recordCount: 0,
      failureReason: null,
      requestedAt: now,
      completedAt: null,
      expiresAt: null,
    };
    await this.repository.saveExportJob(job);

    try {
      const datasets: MeasurementHistoryExportDataset[] = [];
      let totalRecords = 0;

      for (const stationId of uniqueStationIds) {
        let station;
        let history;
        try {
          station = await this.stationPort.getStationMetadata(stationId);
          history = await this.stationPort.getValidatedTelemetryHistory({
            stationId,
            fromTimestamp,
            toTimestamp,
            parameterCodes: input.parameterCodes,
          });
        } catch (err) {
          wrapStationError(err);
        }

        totalRecords += history.readings.length;
        if (totalRecords > MAX_EXPORT_TELEMETRY_RECORDS) {
          throw new AppError(
            "EXPORT_SCOPE_TOO_LARGE",
            `Export exceeds maximum of ${MAX_EXPORT_TELEMETRY_RECORDS} telemetry readings.`,
            400,
          );
        }

        datasets.push({
          station,
          parameterLimits: history.parameterLimits,
          readings: history.readings,
        });
      }

      if (totalRecords === 0) {
        throw new AppError(
          "NO_DATA_TO_EXPORT",
          "No validated telemetry readings found for the requested stations and date range.",
          404,
        );
      }

      const generatedAt = new Date(now.getTime());
      const formatted = this.formatter.formatMeasurementHistory({
        datasets,
        fromTimestamp,
        toTimestamp,
        format: input.format,
        includeBisLimits: input.includeBisLimits ?? true,
        generatedAt,
        requestedByUserId: auth.userId,
      });

      const expiresAt = new Date(generatedAt.getTime() + EXPORT_EXPIRY_MS);
      const contentType =
        input.format === "CSV"
          ? "text/csv; charset=utf-8"
          : input.format === "PDF"
            ? "application/pdf"
            : "application/json; charset=utf-8";
      const uploadedRef = await uploadExportArtifactToSupabaseStorage({
        objectPath: `exports/${job.id}/${formatted.fileName}`,
        content: formatted.payloadContent,
        contentType,
      });
      const artifact: ReportExportArtifact = {
        id: randomUUID(),
        exportJobId: job.id,
        fileName: formatted.fileName,
        format: input.format,
        contentChecksum: formatted.contentChecksum,
        sizeBytes: formatted.sizeBytes,
        storageReference:
          uploadedRef ?? `memory://exports/${job.id}/${formatted.fileName}`,
        payloadContent: formatted.payloadContent,
        createdAt: generatedAt,
      };
      await this.repository.saveArtifact(artifact);

      job.status = ExportStatus.COMPLETED;
      job.recordCount = formatted.recordCount;
      job.completedAt = generatedAt;
      job.expiresAt = expiresAt;
      await this.repository.updateExportJob(job);

      return {
        exportId: job.id,
        reportType: job.reportType,
        format: job.format,
        status: job.status,
        recordCount: job.recordCount,
        fileName: artifact.fileName,
        contentChecksum: artifact.contentChecksum,
        generatedAt,
        expiresAt,
      };
    } catch (err) {
      job.status = ExportStatus.FAILED;
      job.failureReason =
        err instanceof Error ? err.message : "Export generation failed.";
      await this.repository.updateExportJob(job);

      if (isAppError(err)) {
        throw err;
      }
      throw new AppError(
        "EXPORT_GENERATION_FAILED",
        err instanceof Error ? err.message : "Export generation failed.",
        500,
      );
    }
  }

  async generateIncidentResolutionExport(
    input: ExportIncidentResolutionReportInput,
    now: Date = new Date(),
  ): Promise<ReportExportResult> {
    const fromTimestamp = new Date(input.fromTimestamp);
    const toTimestamp = new Date(input.toTimestamp);
    assertValidTimeRange(fromTimestamp, toTimestamp, MAX_EXPORT_WINDOW_MS);

    const auth = await authorizeAnalyticsActor(
      this.identityPort,
      input.actorSessionToken,
    );

    if (input.stationIds && input.stationIds.length > MAX_EXPORT_STATIONS) {
      throw new AppError(
        "EXPORT_SCOPE_TOO_LARGE",
        `Incident export supports at most ${MAX_EXPORT_STATIONS} explicit stations per request.`,
        400,
      );
    }

    const job: ReportExportJob = {
      id: randomUUID(),
      reportType: ReportType.INCIDENT_RESOLUTION_REPORT,
      format: input.format,
      status: ExportStatus.PENDING,
      requestedByUserId: auth.userId,
      requestedByRole: auth.role,
      districtFilter: input.district ?? null,
      blockOrUlbFilter: input.blockOrUlb ?? null,
      stationIds: input.stationIds ? Array.from(new Set(input.stationIds)) : [],
      parameterCodes: null,
      incidentStatusFilters: input.statusFilter ?? null,
      verificationStatusFilter: input.verificationStatusFilter ?? null,
      fromTimestamp,
      toTimestamp,
      recordCount: 0,
      failureReason: null,
      requestedAt: now,
      completedAt: null,
      expiresAt: null,
    };
    await this.repository.saveExportJob(job);

    try {
      let stations: StationSummary[];
      try {
        stations = await this.stationPort.listStations({
          district: input.district,
          blockOrUlb: input.blockOrUlb,
          isPrioritySite: input.isPrioritySite,
        });
      } catch (err) {
        wrapStationError(err);
      }

      const stationMap = new Map<string, StationSummary>();
      for (const s of stations) {
        stationMap.set(s.stationId, s);
      }

      let scopedStationIds = input.stationIds;
      if (!scopedStationIds && (input.district || input.blockOrUlb)) {
        scopedStationIds = stations.map((s) => s.stationId);
        if (scopedStationIds.length === 0) {
          throw new AppError(
            "NO_DATA_TO_EXPORT",
            "No stations matched the requested district or block/ULB filter.",
            404,
          );
        }
      }

      let incidentSummaries: IncidentRecordView[];
      try {
        incidentSummaries = await this.incidentPort.listIncidents({
          actorSessionToken: input.actorSessionToken,
          stationIds: scopedStationIds,
          statusFilter: input.statusFilter,
          verificationStatusFilter: input.verificationStatusFilter,
          isPrioritySite: input.isPrioritySite,
          fromTimestamp,
          toTimestamp,
        });
      } catch (err) {
        wrapIncidentError(err);
      }

      if (incidentSummaries.length > MAX_EXPORT_INCIDENT_RECORDS) {
        throw new AppError(
          "EXPORT_SCOPE_TOO_LARGE",
          `Export exceeds maximum of ${MAX_EXPORT_INCIDENT_RECORDS} incident records.`,
          400,
        );
      }

      if (incidentSummaries.length === 0) {
        throw new AppError(
          "NO_DATA_TO_EXPORT",
          "No contamination incidents found for the requested filters and date range.",
          404,
        );
      }

      const detailedIncidents = [];
      const resolvedStationIds = new Set<string>();
      for (const summary of incidentSummaries) {
        let detail;
        try {
          detail = await this.incidentPort.getIncidentDetail({
            actorSessionToken: input.actorSessionToken,
            incidentId: summary.incidentId,
          });
        } catch (err) {
          wrapIncidentError(err);
        }
        resolvedStationIds.add(detail.stationId);
        const station = stationMap.get(detail.stationId);
        detailedIncidents.push({
          detail,
          district: station?.district ?? null,
          blockOrUlb: station?.blockOrUlb ?? null,
          sourceType: station?.sourceType ?? null,
        });
      }

      const generatedAt = new Date(now.getTime());
      const formatted = this.formatter.formatIncidentResolutionReport({
        incidents: detailedIncidents,
        fromTimestamp,
        toTimestamp,
        format: input.format,
        includeTreatmentActions: input.includeTreatmentActions ?? true,
        includeEscalations: input.includeEscalations ?? true,
        generatedAt,
        requestedByUserId: auth.userId,
      });

      const expiresAt = new Date(generatedAt.getTime() + EXPORT_EXPIRY_MS);
      const contentType =
        input.format === "CSV"
          ? "text/csv; charset=utf-8"
          : input.format === "PDF"
            ? "application/pdf"
            : "application/json; charset=utf-8";
      const uploadedRef = await uploadExportArtifactToSupabaseStorage({
        objectPath: `exports/${job.id}/${formatted.fileName}`,
        content: formatted.payloadContent,
        contentType,
      });
      const artifact: ReportExportArtifact = {
        id: randomUUID(),
        exportJobId: job.id,
        fileName: formatted.fileName,
        format: input.format,
        contentChecksum: formatted.contentChecksum,
        sizeBytes: formatted.sizeBytes,
        storageReference:
          uploadedRef ?? `memory://exports/${job.id}/${formatted.fileName}`,
        payloadContent: formatted.payloadContent,
        createdAt: generatedAt,
      };
      await this.repository.saveArtifact(artifact);

      job.stationIds = Array.from(resolvedStationIds);
      job.status = ExportStatus.COMPLETED;
      job.recordCount = formatted.recordCount;
      job.completedAt = generatedAt;
      job.expiresAt = expiresAt;
      await this.repository.updateExportJob(job);

      return {
        exportId: job.id,
        reportType: job.reportType,
        format: job.format,
        status: job.status,
        recordCount: job.recordCount,
        fileName: artifact.fileName,
        contentChecksum: artifact.contentChecksum,
        generatedAt,
        expiresAt,
      };
    } catch (err) {
      job.status = ExportStatus.FAILED;
      job.failureReason =
        err instanceof Error ? err.message : "Export generation failed.";
      await this.repository.updateExportJob(job);

      if (isAppError(err)) {
        throw err;
      }
      throw new AppError(
        "EXPORT_GENERATION_FAILED",
        err instanceof Error ? err.message : "Export generation failed.",
        500,
      );
    }
  }

  async fetchExportHistory(
    input: ListReportExportsInput,
  ): Promise<ReportExportSummary[]> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;
    assertValidTimeRange(fromTimestamp, toTimestamp);

    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    const jobs = await this.repository.findExportJobs({
      reportType: input.reportType,
      status: input.status,
      fromTimestamp,
      toTimestamp,
    });

    const summaries: ReportExportSummary[] = [];
    for (const job of jobs) {
      const artifact = await this.repository.findArtifactByExportJobId(job.id);
      summaries.push({
        exportId: job.id,
        reportType: job.reportType,
        format: job.format,
        status: job.status,
        requestedByUserId: job.requestedByUserId,
        districtFilter: job.districtFilter,
        blockOrUlbFilter: job.blockOrUlbFilter,
        stationIds: job.stationIds,
        fromTimestamp: job.fromTimestamp,
        toTimestamp: job.toTimestamp,
        recordCount: job.recordCount,
        fileName: artifact?.fileName ?? null,
        requestedAt: job.requestedAt,
        completedAt: job.completedAt,
        expiresAt: job.expiresAt,
      });
    }
    return summaries;
  }

  async fetchExportArtifact(
    input: DownloadReportExportInput,
    now: Date = new Date(),
  ): Promise<ReportExportDownload> {
    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    const job = await this.repository.findExportJobById(input.exportId);
    if (!job) {
      throw new AppError(
        "EXPORT_NOT_FOUND",
        `Report export '${input.exportId}' was not found.`,
        404,
      );
    }

    if (job.status === ExportStatus.EXPIRED) {
      throw new AppError(
        "EXPORT_EXPIRED",
        `Report export '${input.exportId}' has expired.`,
        410,
      );
    }

    if (job.status !== ExportStatus.COMPLETED) {
      throw new AppError(
        "EXPORT_NOT_READY",
        `Report export '${input.exportId}' is in status ${job.status}.`,
        409,
      );
    }

    if (job.expiresAt && now.getTime() > job.expiresAt.getTime()) {
      job.status = ExportStatus.EXPIRED;
      await this.repository.updateExportJob(job);
      throw new AppError(
        "EXPORT_EXPIRED",
        `Report export '${input.exportId}' has expired.`,
        410,
      );
    }

    const artifact = await this.repository.findArtifactByExportJobId(job.id);
    if (!artifact) {
      throw new AppError(
        "EXPORT_NOT_READY",
        `Artifact for export '${input.exportId}' is unavailable.`,
        409,
      );
    }

    return {
      exportId: job.id,
      reportType: job.reportType,
      format: artifact.format,
      fileName: artifact.fileName,
      contentChecksum: artifact.contentChecksum,
      recordCount: job.recordCount,
      generatedAt: artifact.createdAt,
      payloadContent: artifact.payloadContent,
    };
  }
}

// ---------------------------------------------------------------------------
// 3. NarrativeSynthesisService (Grounded LLM + Safety Pipeline)
// ---------------------------------------------------------------------------

export interface NarrativeSynthesisServiceDependencies {
  identityPort?: AnalyticsIdentityPort;
  stationPort?: AnalyticsStationPort;
  regionalAnalyticsService?: RegionalAnalyticsService;
  llmPort?: AnalyticsLlmPort;
  guardrailValidator?: NarrativeGuardrailValidator;
  queryPlanner?: StructuredQueryPlanner;
  verificationEngine?: GroundingVerificationEngine;
  deterministicFormatter?: DeterministicNarrativeFormatter;
  auditRepository?: INarrativeAuditRepository;
}

export class NarrativeSynthesisService {
  private readonly identityPort: AnalyticsIdentityPort;
  private readonly stationPort: AnalyticsStationPort;
  private readonly regionalAnalyticsService: RegionalAnalyticsService;
  private readonly llmPort: AnalyticsLlmPort;
  private readonly guardrailValidator: NarrativeGuardrailValidator;
  private readonly queryPlanner: StructuredQueryPlanner;
  private readonly verificationEngine: GroundingVerificationEngine;
  private readonly deterministicFormatter: DeterministicNarrativeFormatter;
  private readonly auditRepository: INarrativeAuditRepository;

  constructor(deps: NarrativeSynthesisServiceDependencies = {}) {
    this.identityPort = deps.identityPort ?? createDefaultIdentityPort();
    this.stationPort = deps.stationPort ?? createDefaultStationPort();
    this.regionalAnalyticsService =
      deps.regionalAnalyticsService ??
      new RegionalAnalyticsService({
        identityPort: this.identityPort,
        stationPort: this.stationPort,
      });
    this.llmPort = deps.llmPort ?? createDefaultLlmPort();
    this.guardrailValidator =
      deps.guardrailValidator ?? new NarrativeGuardrailValidator();
    this.queryPlanner =
      deps.queryPlanner ?? new StructuredQueryPlanner(this.llmPort);
    this.verificationEngine =
      deps.verificationEngine ?? new GroundingVerificationEngine();
    this.deterministicFormatter =
      deps.deterministicFormatter ?? new DeterministicNarrativeFormatter();
    this.auditRepository =
      deps.auditRepository ??
      (isDatabaseConfigured()
        ? new DrizzleNarrativeAuditRepository()
        : new InMemoryNarrativeAuditRepository());
  }

  assembleEvidenceBundle(params: {
    scopeSummary: string;
    regionalOverview?: RegionalRiskOverview;
    stationTimeline?: StationHistoricalTimeline;
    recurringPatterns?: RecurringPatternsReport;
    incidentLog?: IncidentLogView;
    incidentDetail?: IncidentInspectionDetail;
  }): GroundedEvidenceBundle {
    const citations: EvidenceCitation[] = [];
    const stationIds = new Set<string>();
    const stationCodes = new Set<string>();
    const incidentIds = new Set<string>();
    const allowedNumbers = new Set<number>();
    const sanitizedNotes: string[] = [];
    let indirectInjectionDetected = false;
    let severelyUnsafeEvidence = false;
    let recordCount = 0;
    let dataCompleteness: DataCompletenessStatus =
      DataCompletenessStatus.COMPLETE;

    const processUntrustedNote = (rawNote: string | null | undefined) => {
      if (!rawNote) return;
      const sanitized =
        this.guardrailValidator.sanitizeUntrustedEvidenceText(rawNote);
      if (sanitized.injectionDetected) {
        indirectInjectionDetected = true;
      }
      if (sanitized.severelyUnsafe) {
        severelyUnsafeEvidence = true;
      }
      if (sanitized.sanitizedText) {
        sanitizedNotes.push(sanitized.sanitizedText);
      }
    };

    if (params.regionalOverview) {
      const ov = params.regionalOverview;
      dataCompleteness = ov.dataCompleteness;
      recordCount += ov.stations.length;
      allowedNumbers.add(ov.totals.totalStations);
      allowedNumbers.add(ov.totals.prioritySiteCount);
      allowedNumbers.add(ov.totals.criticalCount);
      allowedNumbers.add(ov.totals.warningCount);
      allowedNumbers.add(ov.totals.watchCount);
      allowedNumbers.add(ov.totals.safeCount);
      allowedNumbers.add(ov.totals.noDataCount);
      allowedNumbers.add(ov.totals.activeIncidentCount);
      allowedNumbers.add(ov.totals.labConfirmedActiveCount);

      ov.stations.forEach((row) => {
        stationIds.add(row.stationId);
        stationCodes.add(row.stationCode);
        if (row.activeIncidentId) {
          incidentIds.add(row.activeIncidentId);
        }
        if (row.riskScore !== null) allowedNumbers.add(row.riskScore);
        if (row.confidenceScore !== null)
          allowedNumbers.add(row.confidenceScore);
        if (row.predictedTimeToBreachMinutes !== null)
          allowedNumbers.add(row.predictedTimeToBreachMinutes);

        citations.push({
          citationId: `E${citations.length + 1}`,
          sourceComponent: "STATION_TELEMETRY_REGISTRY",
          entityType: "STATION_OVERVIEW",
          entityId: row.stationId,
          stationCode: row.stationCode,
          observedAt: row.lastEvaluatedAt ?? row.lastSeenAt,
          excerptLabel: `Status ${row.safetyStatus}, Risk ${row.riskLevel ?? "NONE"}${row.riskScore !== null ? ` (score ${row.riskScore})` : ""}${row.predictedTimeToBreachMinutes !== null ? `, TTB ${row.predictedTimeToBreachMinutes} min` : ""}`,
        });
      });
    }

    if (params.stationTimeline) {
      const tl = params.stationTimeline;
      dataCompleteness = tl.dataCompleteness;
      stationIds.add(tl.stationProfile.stationId);
      stationCodes.add(tl.stationProfile.stationCode);
      recordCount +=
        tl.telemetryReadings.length + tl.riskHistory.length + tl.incidents.length;

      citations.push({
        citationId: `E${citations.length + 1}`,
        sourceComponent: "STATION_TELEMETRY_REGISTRY",
        entityType: "TELEMETRY_READING",
        entityId: tl.stationProfile.stationId,
        stationCode: tl.stationProfile.stationCode,
        observedAt: tl.telemetryReadings[0]?.recordedAt ?? tl.toTimestamp,
        excerptLabel: `${tl.telemetryReadings.length} validated reading(s), ${tl.riskHistory.length} risk assessment(s)`,
      });

      for (const risk of tl.riskHistory.slice(0, 10)) {
        allowedNumbers.add(risk.riskScore);
        allowedNumbers.add(risk.confidenceScore);
        citations.push({
          citationId: `E${citations.length + 1}`,
          sourceComponent: "CONTAMINATION_RISK_INTELLIGENCE",
          entityType: "RISK_ASSESSMENT",
          entityId: risk.assessmentId,
          stationCode: tl.stationProfile.stationCode,
          observedAt: new Date(risk.evaluatedAt),
          excerptLabel: `Risk ${risk.riskLevel} (score ${risk.riskScore}, confidence ${risk.confidenceScore})`,
        });
      }

      for (const inc of tl.incidents) {
        incidentIds.add(inc.incidentId);
        processUntrustedNote(inc.resolutionSummary);
      }
    }

    if (params.recurringPatterns) {
      const rp = params.recurringPatterns;
      recordCount += rp.patterns.length;
      allowedNumbers.add(rp.totalPatterns);

      for (const p of rp.patterns) {
        stationIds.add(p.stationId);
        stationCodes.add(p.stationCode);
        allowedNumbers.add(p.occurrenceCount);
        citations.push({
          citationId: `E${citations.length + 1}`,
          sourceComponent: "CONTAMINATION_RISK_INTELLIGENCE",
          entityType: "RECURRING_PATTERN",
          entityId: p.patternId,
          stationCode: p.stationCode,
          observedAt: new Date(p.lastObservedAt),
          excerptLabel: `${p.patternType} (${p.occurrenceCount}x, peak ${p.peakRiskLevel})`,
        });
      }
    }

    if (params.incidentLog) {
      const log = params.incidentLog;
      recordCount += log.incidents.length;
      allowedNumbers.add(log.totalCount);

      for (const inc of log.incidents) {
        stationIds.add(inc.stationId);
        stationCodes.add(inc.stationCode);
        incidentIds.add(inc.incidentId);
        allowedNumbers.add(inc.confidenceScore);
        processUntrustedNote(inc.resolutionSummary);
        citations.push({
          citationId: `E${citations.length + 1}`,
          sourceComponent: "INCIDENT_ALERT_MANAGEMENT",
          entityType: "INCIDENT_RECORD",
          entityId: inc.incidentId,
          stationCode: inc.stationCode,
          observedAt: inc.openedAt,
          excerptLabel: `Incident ${inc.status} (${inc.verificationStatus}, risk ${inc.riskLevel})`,
        });
      }
    }

    if (params.incidentDetail) {
      const { incidentDetail: inc, stationProfile, latestRiskAssessment } =
        params.incidentDetail;
      dataCompleteness = params.incidentDetail.dataCompleteness;
      recordCount += 1;
      stationIds.add(stationProfile.stationId);
      stationCodes.add(stationProfile.stationCode);
      incidentIds.add(inc.incidentId);
      allowedNumbers.add(inc.confidenceScore);
      allowedNumbers.add(inc.treatmentActions.length);
      allowedNumbers.add(inc.escalations.length);

      processUntrustedNote(inc.acknowledgementNote);
      processUntrustedNote(inc.labSummaryNotes);
      processUntrustedNote(inc.resolutionSummary);
      for (const action of inc.treatmentActions) {
        processUntrustedNote(action.actionDescription);
      }

      citations.push({
        citationId: `E${citations.length + 1}`,
        sourceComponent: "INCIDENT_ALERT_MANAGEMENT",
        entityType: "INCIDENT_RECORD",
        entityId: inc.incidentId,
        stationCode: stationProfile.stationCode,
        observedAt: inc.openedAt,
        excerptLabel: `Incident ${inc.status} (${inc.verificationStatus}, peak ${inc.peakRiskLevel})`,
      });

      if (latestRiskAssessment) {
        allowedNumbers.add(latestRiskAssessment.riskScore);
        citations.push({
          citationId: `E${citations.length + 1}`,
          sourceComponent: "CONTAMINATION_RISK_INTELLIGENCE",
          entityType: "RISK_ASSESSMENT",
          entityId: latestRiskAssessment.assessmentId,
          stationCode: stationProfile.stationCode,
          observedAt: new Date(latestRiskAssessment.evaluatedAt),
          excerptLabel: `Risk ${latestRiskAssessment.riskLevel} (score ${latestRiskAssessment.riskScore})`,
        });
        if (latestRiskAssessment.deepAnalysisEnrichment) {
          citations.push({
            citationId: `E${citations.length + 1}`,
            sourceComponent: "CONTAMINATION_RISK_INTELLIGENCE",
            entityType: "DEEP_ANALYSIS_ENRICHMENT",
            entityId: latestRiskAssessment.deepAnalysisEnrichment.enrichmentId,
            stationCode: stationProfile.stationCode,
            observedAt: latestRiskAssessment.deepAnalysisEnrichment.completedAt
              ? new Date(latestRiskAssessment.deepAnalysisEnrichment.completedAt)
              : null,
            excerptLabel: `System-2 Deep Analysis (${latestRiskAssessment.deepAnalysisEnrichment.status})`,
          });
        }
      }
    }

    return {
      bundleId: randomUUID(),
      scopeSummary: params.scopeSummary,
      dataCompleteness,
      recordCount,
      stationIds: Array.from(stationIds),
      stationCodes: Array.from(stationCodes),
      incidentIds: Array.from(incidentIds),
      allowedNumbers: Array.from(allowedNumbers),
      citations,
      indirectInjectionDetected,
      severelyUnsafeEvidence,
      regionalOverview: params.regionalOverview,
      stationTimeline: params.stationTimeline,
      recurringPatterns: params.recurringPatterns,
      incidentLog: params.incidentLog,
      incidentDetail: params.incidentDetail,
      sanitizedNotes,
    };
  }

  private classifyLlmError(err: unknown): NarrativeFallbackReason {
    if (isAppError(err)) {
      if (err.code === "SAFETY_POLICY_BLOCKED") {
        return NarrativeFallbackReason.SAFETY_POLICY_BLOCKED;
      }
      if (err.statusCode === 504 || /timed\s*out/i.test(err.message)) {
        return NarrativeFallbackReason.LLM_TIMEOUT;
      }
    }
    if (
      err instanceof Error &&
      (err.name === "AbortError" || /timed\s*out|timeout/i.test(err.message))
    ) {
      return NarrativeFallbackReason.LLM_TIMEOUT;
    }
    return NarrativeFallbackReason.LLM_UNAVAILABLE;
  }

  async synthesizeExecutiveBrief(
    input: GenerateExecutiveBriefInput,
    now: Date = new Date(),
  ): Promise<GroundedNarrativeBrief> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;
    assertValidTimeRange(fromTimestamp, toTimestamp);

    if (
      input.briefType === NarrativeBriefType.INCIDENT_REGULATORY_BRIEF &&
      !input.incidentId
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "incidentId is required when briefType is INCIDENT_REGULATORY_BRIEF.",
        400,
      );
    }

    // 1. Authorize BEFORE any data retrieval or synthesis
    const auth = await authorizeAnalyticsActor(
      this.identityPort,
      input.actorSessionToken,
    );

    // 2. Retrieve authoritative structured data via RegionalAnalyticsService
    let evidence: GroundedEvidenceBundle;
    const scopeSummary =
      input.district ??
      input.blockOrUlb ??
      (input.incidentId ? `Incident ${input.incidentId.slice(0, 8)}` : "All Monitored Regions");

    if (input.briefType === NarrativeBriefType.REGIONAL_EXECUTIVE_BRIEF) {
      const overview = await this.regionalAnalyticsService.buildRegionalOverview(
        {
          actorSessionToken: input.actorSessionToken,
          district: input.district,
          blockOrUlb: input.blockOrUlb,
          isPrioritySite: input.isPrioritySite,
        },
        now,
      );
      const filteredOverview =
        input.stationIds && input.stationIds.length > 0
          ? {
              ...overview,
              stations: overview.stations.filter((s) =>
                input.stationIds!.includes(s.stationId),
              ),
            }
          : overview;
      evidence = this.assembleEvidenceBundle({
        scopeSummary,
        regionalOverview: filteredOverview,
      });
    } else if (input.briefType === NarrativeBriefType.RECURRING_PATTERNS_BRIEF) {
      const defaultFrom =
        fromTimestamp ?? new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      const defaultTo = toTimestamp ?? now;
      const report =
        await this.regionalAnalyticsService.buildRecurringPatternsView({
          actorSessionToken: input.actorSessionToken,
          district: input.district,
          blockOrUlb: input.blockOrUlb,
          stationId:
            input.stationIds && input.stationIds.length === 1
              ? input.stationIds[0]
              : undefined,
          isPrioritySite: input.isPrioritySite,
          fromTimestamp: defaultFrom,
          toTimestamp: defaultTo,
        });
      evidence = this.assembleEvidenceBundle({
        scopeSummary,
        recurringPatterns: report,
      });
    } else {
      const detail =
        await this.regionalAnalyticsService.buildIncidentInspectionDetail({
          actorSessionToken: input.actorSessionToken,
          incidentId: input.incidentId!,
        });
      evidence = this.assembleEvidenceBundle({
        scopeSummary,
        incidentDetail: detail,
      });
    }

    if (evidence.recordCount === 0) {
      await this.auditRepository.saveNarrativeAudit({
        id: randomUUID(),
        auditType: NarrativeAuditType.EXECUTIVE_BRIEF,
        briefType: input.briefType,
        requestedByUserId: auth.userId,
        requestedByRole: auth.role,
        sanitizedPromptText: null,
        queryIntent: null,
        executedQueryPlanSummary: `briefType=${input.briefType}`,
        districtFilter: input.district ?? null,
        blockOrUlbFilter: input.blockOrUlb ?? null,
        stationIds: input.stationIds ?? [],
        incidentId: input.incidentId ?? null,
        fromTimestamp: fromTimestamp ?? null,
        toTimestamp: toTimestamp ?? null,
        generationMode: NarrativeGenerationMode.DETERMINISTIC_FALLBACK,
        verificationStatus:
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC,
        fallbackReason: null,
        guardrailOutcome: "NO_DATA_AVAILABLE",
        citationCount: 0,
        evidenceRecordCount: 0,
        createdAt: now,
      });
      throw new AppError(
        "NO_DATA_AVAILABLE",
        "No matching structured records were found for the requested executive brief scope.",
        404,
      );
    }

    // 3. Synthesize or fall back deterministically
    let title = "";
    let executiveSummary = "";
    let claims: GroundedClaim[] = [];
    let generationMode: NarrativeGenerationMode;
    let verificationStatus: GroundingVerificationStatus;
    let fallbackReason: NarrativeFallbackReason | null = null;
    const guardrailOutcome = evidence.indirectInjectionDetected
      ? "INDIRECT_INJECTION_SANITIZED"
      : "ALLOWED";

    if (input.preferDeterministic) {
      const det =
        this.deterministicFormatter.formatExecutiveBriefDeterministically(
          input.briefType,
          evidence,
        );
      title = det.title;
      executiveSummary = det.executiveSummary;
      claims = det.claims;
      generationMode = NarrativeGenerationMode.DETERMINISTIC_REQUESTED;
      verificationStatus =
        GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
      fallbackReason = NarrativeFallbackReason.CALLER_PREFERS_DETERMINISTIC;
    } else if (evidence.severelyUnsafeEvidence) {
      const det =
        this.deterministicFormatter.formatExecutiveBriefDeterministically(
          input.briefType,
          evidence,
        );
      title = det.title;
      executiveSummary = det.executiveSummary;
      claims = det.claims;
      generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
      verificationStatus =
        GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
      fallbackReason = NarrativeFallbackReason.SAFETY_POLICY_BLOCKED;
    } else {
      try {
        const candidate = await this.llmPort.synthesizeGroundedNarrative({
          briefType: input.briefType,
          evidenceBundle: {
            scopeSummary: evidence.scopeSummary,
            dataCompleteness: evidence.dataCompleteness,
            stationCodes: evidence.stationCodes,
            citations: evidence.citations,
            sanitizedNotes: evidence.sanitizedNotes,
          },
        });
        const verification = this.verificationEngine.verifyNarrativeGrounding(
          candidate,
          evidence,
        );

        if (verification.verified) {
          title =
            candidate.title ||
            `AquaSense Executive Brief (${input.briefType})`;
          executiveSummary = candidate.summaryText;
          claims = candidate.claims.map((c) => ({
            claimId: c.claimId,
            statementText: c.statementText,
            citationIds: c.citationIds,
            numericValuesVerified: true,
          }));
          generationMode = NarrativeGenerationMode.GROUNDED_LLM;
          verificationStatus = GroundingVerificationStatus.VERIFIED;
          fallbackReason = null;
        } else {
          const det =
            this.deterministicFormatter.formatExecutiveBriefDeterministically(
              input.briefType,
              evidence,
            );
          title = det.title;
          executiveSummary = det.executiveSummary;
          claims = det.claims;
          generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
          verificationStatus =
            GroundingVerificationStatus.FAILED_FALLBACK_APPLIED;
          fallbackReason =
            verification.fallbackReason ??
            NarrativeFallbackReason.GROUNDING_VERIFICATION_FAILED;
        }
      } catch (err) {
        const det =
          this.deterministicFormatter.formatExecutiveBriefDeterministically(
            input.briefType,
            evidence,
          );
        title = det.title;
        executiveSummary = det.executiveSummary;
        claims = det.claims;
        generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
        verificationStatus =
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
        fallbackReason = this.classifyLlmError(err);
      }
    }

    const auditRecord: NarrativeAuditRecord = {
      id: randomUUID(),
      auditType: NarrativeAuditType.EXECUTIVE_BRIEF,
      briefType: input.briefType,
      requestedByUserId: auth.userId,
      requestedByRole: auth.role,
      sanitizedPromptText: null,
      queryIntent: null,
      executedQueryPlanSummary: `briefType=${input.briefType};scope=${evidence.scopeSummary}`,
      districtFilter: input.district ?? null,
      blockOrUlbFilter: input.blockOrUlb ?? null,
      stationIds: evidence.stationIds,
      incidentId: input.incidentId ?? null,
      fromTimestamp: fromTimestamp ?? null,
      toTimestamp: toTimestamp ?? null,
      generationMode,
      verificationStatus,
      fallbackReason,
      guardrailOutcome,
      citationCount: evidence.citations.length,
      evidenceRecordCount: evidence.recordCount,
      createdAt: now,
    };
    await this.auditRepository.saveNarrativeAudit(auditRecord);

    return {
      auditId: auditRecord.id,
      briefType: input.briefType,
      title,
      executiveSummary,
      claims,
      citations: evidence.citations,
      dataCompleteness: evidence.dataCompleteness,
      generationMode,
      verificationStatus,
      fallbackReason,
      disclaimer: MANDATORY_NARRATIVE_DISCLAIMER,
      generatedAt: now,
    };
  }

  async answerAnalyticsQuestion(
    input: AskAnalyticsQuestionInput,
    now: Date = new Date(),
  ): Promise<AnalyticsQaResponse> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;
    assertValidTimeRange(fromTimestamp, toTimestamp);

    // 1. RBAC BEFORE planning, screening, retrieval, or LLM synthesis
    const auth = await authorizeAnalyticsActor(
      this.identityPort,
      input.actorSessionToken,
    );

    // 2. Screen input via NarrativeGuardrailValidator
    const screening = this.guardrailValidator.screenUserQuestion(
      input.questionText,
    );
    if (!screening.allowed) {
      await this.auditRepository.saveNarrativeAudit({
        id: randomUUID(),
        auditType: NarrativeAuditType.ANALYTICS_QA,
        briefType: null,
        requestedByUserId: auth.userId,
        requestedByRole: auth.role,
        sanitizedPromptText: screening.sanitizedQuestion,
        queryIntent: null,
        executedQueryPlanSummary: null,
        districtFilter: input.district ?? null,
        blockOrUlbFilter: input.blockOrUlb ?? null,
        stationIds: [],
        incidentId: null,
        fromTimestamp: fromTimestamp ?? null,
        toTimestamp: toTimestamp ?? null,
        generationMode: NarrativeGenerationMode.DETERMINISTIC_FALLBACK,
        verificationStatus:
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC,
        fallbackReason: NarrativeFallbackReason.SAFETY_POLICY_BLOCKED,
        guardrailOutcome: screening.errorCode,
        citationCount: 0,
        evidenceRecordCount: 0,
        createdAt: now,
      });

      throw new AppError(screening.errorCode, screening.reason, 400);
    }

    // 3. Load station directory for planner entity resolution
    let availableStations: StationSummary[] = [];
    try {
      availableStations = await this.stationPort.listStations({
        district: input.district,
        blockOrUlb: input.blockOrUlb,
      });
    } catch (err) {
      wrapStationError(err);
    }

    // 4. Plan allowlisted read-only query
    const planOutcome = await this.queryPlanner.planAnalyticsQuery({
      sanitizedQuestion: screening.sanitizedQuestion,
      district: input.district,
      blockOrUlb: input.blockOrUlb,
      fromTimestamp,
      toTimestamp,
      availableStations,
      now,
    });

    if (planOutcome.status === "AMBIGUOUS") {
      await this.auditRepository.saveNarrativeAudit({
        id: randomUUID(),
        auditType: NarrativeAuditType.ANALYTICS_QA,
        briefType: null,
        requestedByUserId: auth.userId,
        requestedByRole: auth.role,
        sanitizedPromptText: screening.sanitizedQuestion,
        queryIntent: null,
        executedQueryPlanSummary: null,
        districtFilter: input.district ?? null,
        blockOrUlbFilter: input.blockOrUlb ?? null,
        stationIds: [],
        incidentId: null,
        fromTimestamp: fromTimestamp ?? null,
        toTimestamp: toTimestamp ?? null,
        generationMode: NarrativeGenerationMode.DETERMINISTIC_FALLBACK,
        verificationStatus:
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC,
        fallbackReason: null,
        guardrailOutcome: "QUERY_AMBIGUOUS",
        citationCount: 0,
        evidenceRecordCount: 0,
        createdAt: now,
      });

      throw new AppError(
        "QUERY_AMBIGUOUS",
        "Question is ambiguous and maps to multiple possible analytical scopes. Please select one of the disambiguation options.",
        400,
        { disambiguationOptions: planOutcome.disambiguationOptions },
      );
    }

    const plan = planOutcome.plan;
    this.guardrailValidator.validateQueryPlanScope(plan);

    // 5. Execute allowlisted read operation on RegionalAnalyticsService
    const evidence = await this.executeQueryPlan(
      input.actorSessionToken,
      plan,
      now,
    );

    if (evidence.recordCount === 0) {
      await this.auditRepository.saveNarrativeAudit({
        id: randomUUID(),
        auditType: NarrativeAuditType.ANALYTICS_QA,
        briefType: null,
        requestedByUserId: auth.userId,
        requestedByRole: auth.role,
        sanitizedPromptText: screening.sanitizedQuestion,
        queryIntent: plan.queryIntent,
        executedQueryPlanSummary: `${plan.targetReadOperation}(intent=${plan.queryIntent})`,
        districtFilter: plan.district ?? null,
        blockOrUlbFilter: plan.blockOrUlb ?? null,
        stationIds: plan.stationIds ?? [],
        incidentId: plan.incidentId ?? null,
        fromTimestamp: plan.fromTimestamp ?? null,
        toTimestamp: plan.toTimestamp ?? null,
        generationMode: NarrativeGenerationMode.DETERMINISTIC_FALLBACK,
        verificationStatus:
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC,
        fallbackReason: null,
        guardrailOutcome: "NO_DATA_AVAILABLE",
        citationCount: 0,
        evidenceRecordCount: 0,
        createdAt: now,
      });

      throw new AppError(
        "NO_DATA_AVAILABLE",
        "No matching structured data was found for the planned analytics query.",
        404,
      );
    }

    // 6. Synthesize grounded answer or fall back deterministically
    let answerSummary = "";
    let claims: GroundedClaim[] = [];
    let generationMode: NarrativeGenerationMode;
    let verificationStatus: GroundingVerificationStatus;
    let fallbackReason: NarrativeFallbackReason | null = null;
    const guardrailOutcome = evidence.indirectInjectionDetected
      ? "INDIRECT_INJECTION_SANITIZED"
      : "ALLOWED";

    if (input.preferDeterministic) {
      const det = this.deterministicFormatter.formatQaAnswerDeterministically(
        screening.sanitizedQuestion,
        plan,
        evidence,
      );
      answerSummary = det.answerSummary;
      claims = det.claims;
      generationMode = NarrativeGenerationMode.DETERMINISTIC_REQUESTED;
      verificationStatus =
        GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
      fallbackReason = NarrativeFallbackReason.CALLER_PREFERS_DETERMINISTIC;
    } else if (evidence.severelyUnsafeEvidence) {
      const det = this.deterministicFormatter.formatQaAnswerDeterministically(
        screening.sanitizedQuestion,
        plan,
        evidence,
      );
      answerSummary = det.answerSummary;
      claims = det.claims;
      generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
      verificationStatus =
        GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
      fallbackReason = NarrativeFallbackReason.SAFETY_POLICY_BLOCKED;
    } else {
      try {
        const candidate = await this.llmPort.synthesizeGroundedNarrative({
          questionText: screening.sanitizedQuestion,
          queryIntent: plan.queryIntent,
          evidenceBundle: {
            scopeSummary: evidence.scopeSummary,
            dataCompleteness: evidence.dataCompleteness,
            stationCodes: evidence.stationCodes,
            citations: evidence.citations,
            sanitizedNotes: evidence.sanitizedNotes,
          },
        });
        const verification = this.verificationEngine.verifyNarrativeGrounding(
          candidate,
          evidence,
        );

        if (verification.verified) {
          answerSummary = candidate.summaryText;
          claims = candidate.claims.map((c) => ({
            claimId: c.claimId,
            statementText: c.statementText,
            citationIds: c.citationIds,
            numericValuesVerified: true,
          }));
          generationMode = NarrativeGenerationMode.GROUNDED_LLM;
          verificationStatus = GroundingVerificationStatus.VERIFIED;
          fallbackReason = null;
        } else {
          const det =
            this.deterministicFormatter.formatQaAnswerDeterministically(
              screening.sanitizedQuestion,
              plan,
              evidence,
            );
          answerSummary = det.answerSummary;
          claims = det.claims;
          generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
          verificationStatus =
            GroundingVerificationStatus.FAILED_FALLBACK_APPLIED;
          fallbackReason =
            verification.fallbackReason ??
            NarrativeFallbackReason.GROUNDING_VERIFICATION_FAILED;
        }
      } catch (err) {
        const det = this.deterministicFormatter.formatQaAnswerDeterministically(
          screening.sanitizedQuestion,
          plan,
          evidence,
        );
        answerSummary = det.answerSummary;
        claims = det.claims;
        generationMode = NarrativeGenerationMode.DETERMINISTIC_FALLBACK;
        verificationStatus =
          GroundingVerificationStatus.NOT_APPLICABLE_DETERMINISTIC;
        fallbackReason = this.classifyLlmError(err);
      }
    }

    const auditRecord: NarrativeAuditRecord = {
      id: randomUUID(),
      auditType: NarrativeAuditType.ANALYTICS_QA,
      briefType: null,
      requestedByUserId: auth.userId,
      requestedByRole: auth.role,
      sanitizedPromptText: screening.sanitizedQuestion,
      queryIntent: plan.queryIntent,
      executedQueryPlanSummary: `${plan.targetReadOperation}(intent=${plan.queryIntent})`,
      districtFilter: plan.district ?? null,
      blockOrUlbFilter: plan.blockOrUlb ?? null,
      stationIds: evidence.stationIds,
      incidentId: plan.incidentId ?? null,
      fromTimestamp: plan.fromTimestamp ?? null,
      toTimestamp: plan.toTimestamp ?? null,
      generationMode,
      verificationStatus,
      fallbackReason,
      guardrailOutcome,
      citationCount: evidence.citations.length,
      evidenceRecordCount: evidence.recordCount,
      createdAt: now,
    };
    await this.auditRepository.saveNarrativeAudit(auditRecord);

    return {
      auditId: auditRecord.id,
      questionText: screening.sanitizedQuestion,
      executedQueryPlan: plan,
      answerSummary,
      claims,
      citations: evidence.citations,
      dataCompleteness: evidence.dataCompleteness,
      generationMode,
      verificationStatus,
      fallbackReason,
      disclaimer: MANDATORY_NARRATIVE_DISCLAIMER,
      answeredAt: now,
    };
  }

  private async executeQueryPlan(
    actorSessionToken: string,
    plan: AnalyticsQueryPlan,
    now: Date,
  ): Promise<GroundedEvidenceBundle> {
    const scopeSummary =
      plan.district ?? plan.blockOrUlb ?? "Monitored Water Sources";

    switch (plan.targetReadOperation) {
      case "buildRegionalOverview": {
        const overview =
          await this.regionalAnalyticsService.buildRegionalOverview(
            {
              actorSessionToken,
              district: plan.district,
              blockOrUlb: plan.blockOrUlb,
              isPrioritySite: plan.isPrioritySite,
              minRiskLevel: plan.minRiskLevel,
            },
            now,
          );
        const filtered =
          plan.stationIds && plan.stationIds.length > 0
            ? {
                ...overview,
                stations: overview.stations.filter((s) =>
                  plan.stationIds!.includes(s.stationId),
                ),
              }
            : overview;
        return this.assembleEvidenceBundle({
          scopeSummary,
          regionalOverview: filtered,
        });
      }

      case "buildStationTimeline": {
        const stationId = plan.stationIds?.[0];
        if (!stationId) {
          throw new AppError(
            "INVALID_INPUT",
            "Station timeline plan requires a resolved stationId.",
            400,
          );
        }
        const fromTimestamp =
          plan.fromTimestamp ??
          new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const toTimestamp = plan.toTimestamp ?? now;
        const timeline =
          await this.regionalAnalyticsService.buildStationTimeline({
            actorSessionToken,
            stationId,
            fromTimestamp,
            toTimestamp,
            parameterCodes: plan.parameterCodes,
          });
        return this.assembleEvidenceBundle({
          scopeSummary: timeline.stationProfile.stationCode,
          stationTimeline: timeline,
        });
      }

      case "buildRecurringPatternsView": {
        const fromTimestamp =
          plan.fromTimestamp ??
          new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const toTimestamp = plan.toTimestamp ?? now;
        const report =
          await this.regionalAnalyticsService.buildRecurringPatternsView({
            actorSessionToken,
            district: plan.district,
            blockOrUlb: plan.blockOrUlb,
            stationId:
              plan.stationIds && plan.stationIds.length === 1
                ? plan.stationIds[0]
                : undefined,
            isPrioritySite: plan.isPrioritySite,
            fromTimestamp,
            toTimestamp,
            patternType: plan.patternType,
          });
        return this.assembleEvidenceBundle({
          scopeSummary,
          recurringPatterns: report,
        });
      }

      case "buildIncidentLogView": {
        const log = await this.regionalAnalyticsService.buildIncidentLogView({
          actorSessionToken,
          district: plan.district,
          blockOrUlb: plan.blockOrUlb,
          stationId:
            plan.stationIds && plan.stationIds.length === 1
              ? plan.stationIds[0]
              : undefined,
          riskLevelFilter: plan.minRiskLevel,
          isPrioritySite: plan.isPrioritySite,
          fromTimestamp: plan.fromTimestamp,
          toTimestamp: plan.toTimestamp,
        });
        return this.assembleEvidenceBundle({
          scopeSummary,
          incidentLog: log,
        });
      }

      case "buildIncidentInspectionDetail": {
        if (!plan.incidentId) {
          throw new AppError(
            "INVALID_INPUT",
            "Incident inspection plan requires incidentId.",
            400,
          );
        }
        const detail =
          await this.regionalAnalyticsService.buildIncidentInspectionDetail({
            actorSessionToken,
            incidentId: plan.incidentId,
          });
        return this.assembleEvidenceBundle({
          scopeSummary: `Incident ${plan.incidentId.slice(0, 8)}`,
          incidentDetail: detail,
        });
      }
    }
  }

  async fetchNarrativeAuditLogs(
    input: ListNarrativeAuditLogsInput,
  ): Promise<NarrativeAuditSummary[]> {
    const fromTimestamp = input.fromTimestamp
      ? new Date(input.fromTimestamp)
      : undefined;
    const toTimestamp = input.toTimestamp
      ? new Date(input.toTimestamp)
      : undefined;
    assertValidTimeRange(fromTimestamp, toTimestamp);

    await authorizeAnalyticsActor(this.identityPort, input.actorSessionToken);

    const records = await this.auditRepository.findNarrativeAudits({
      auditType: input.auditType,
      requestedByUserId: input.requestedByUserId,
      generationMode: input.generationMode,
      verificationStatus: input.verificationStatus,
      fromTimestamp,
      toTimestamp,
    });

    return records.map((r) => ({
      auditId: r.id,
      auditType: r.auditType,
      briefType: r.briefType,
      requestedByUserId: r.requestedByUserId,
      requestedByRole: r.requestedByRole,
      queryIntent: r.queryIntent,
      districtFilter: r.districtFilter,
      blockOrUlbFilter: r.blockOrUlbFilter,
      stationIds: r.stationIds,
      fromTimestamp: r.fromTimestamp,
      toTimestamp: r.toTimestamp,
      generationMode: r.generationMode,
      verificationStatus: r.verificationStatus,
      fallbackReason: r.fallbackReason,
      guardrailOutcome: r.guardrailOutcome,
      citationCount: r.citationCount,
      createdAt: r.createdAt,
    }));
  }
}
