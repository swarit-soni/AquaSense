import { z } from "zod";
import { AppError } from "@/lib/errors";
import { OverviewAggregator } from "./aggregator";
import { ReportFormatter } from "./exporter";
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
  InMemoryNarrativeAuditRepository,
  InMemoryReportExportRepository,
  createEmptyAnalyticsStore,
  getGlobalAnalyticsStore,
  resetAnalyticsStore,
  type AnalyticsStoreState,
  type INarrativeAuditRepository,
  type IReportExportRepository,
  type NarrativeAuditFilterCriteria,
  type ReportExportFilterCriteria,
} from "./repository";
import {
  NarrativeSynthesisService,
  RegionalAnalyticsService,
  ReportExportService,
  createDefaultIdentityPort,
  createDefaultIncidentPort,
  createDefaultLlmPort,
  createDefaultRiskPort,
  createDefaultStationPort,
} from "./service";
import {
  askAnalyticsQuestionInputSchema,
  downloadReportExportInputSchema,
  exportIncidentResolutionReportInputSchema,
  exportStationMeasurementHistoryInputSchema,
  generateExecutiveBriefInputSchema,
  getIncidentInspectionDetailInputSchema,
  getIncidentLogViewInputSchema,
  getRecurringContaminationPatternsInputSchema,
  getRegionalRiskOverviewInputSchema,
  getStationHistoricalTimelineInputSchema,
  listNarrativeAuditLogsInputSchema,
  listReportExportsInputSchema,
  type AnalyticsIdentityPort,
  type AnalyticsIncidentPort,
  type AnalyticsLlmPort,
  type AnalyticsQaResponse,
  type AnalyticsRiskPort,
  type AnalyticsStationPort,
  type AskAnalyticsQuestionInput,
  type DownloadReportExportInput,
  type ExportIncidentResolutionReportInput,
  type ExportStationMeasurementHistoryInput,
  type GenerateExecutiveBriefInput,
  type GetIncidentInspectionDetailInput,
  type GetIncidentLogViewInput,
  type GetRecurringContaminationPatternsInput,
  type GetRegionalRiskOverviewInput,
  type GetStationHistoricalTimelineInput,
  type GroundedNarrativeBrief,
  type IncidentInspectionDetail,
  type IncidentLogView,
  type ListNarrativeAuditLogsInput,
  type ListReportExportsInput,
  type NarrativeAuditSummary,
  type RecurringPatternsReport,
  type RegionalRiskOverview,
  type ReportExportDownload,
  type ReportExportResult,
  type ReportExportSummary,
  type StationHistoricalTimeline,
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

export interface AnalyticsReportingControllerDependencies {
  identityPort?: AnalyticsIdentityPort;
  stationPort?: AnalyticsStationPort;
  riskPort?: AnalyticsRiskPort;
  incidentPort?: AnalyticsIncidentPort;
  llmPort?: AnalyticsLlmPort;
  exportRepository?: IReportExportRepository;
  narrativeAuditRepository?: INarrativeAuditRepository;
  aggregator?: OverviewAggregator;
  reportFormatter?: ReportFormatter;
  guardrailValidator?: NarrativeGuardrailValidator;
  queryPlanner?: StructuredQueryPlanner;
  verificationEngine?: GroundingVerificationEngine;
  deterministicFormatter?: DeterministicNarrativeFormatter;
}

export class AnalyticsReportingController {
  private readonly regionalAnalyticsService: RegionalAnalyticsService;
  private readonly reportExportService: ReportExportService;
  private readonly narrativeSynthesisService: NarrativeSynthesisService;

  constructor(deps: AnalyticsReportingControllerDependencies = {}) {
    const identityPort = deps.identityPort ?? createDefaultIdentityPort();
    const stationPort = deps.stationPort ?? createDefaultStationPort();
    const riskPort = deps.riskPort ?? createDefaultRiskPort();
    const incidentPort = deps.incidentPort ?? createDefaultIncidentPort();
    const llmPort = deps.llmPort ?? createDefaultLlmPort();

    this.regionalAnalyticsService = new RegionalAnalyticsService({
      identityPort,
      stationPort,
      riskPort,
      incidentPort,
      aggregator: deps.aggregator,
    });

    this.reportExportService = new ReportExportService({
      identityPort,
      stationPort,
      incidentPort,
      repository: deps.exportRepository,
      formatter: deps.reportFormatter,
    });

    this.narrativeSynthesisService = new NarrativeSynthesisService({
      identityPort,
      stationPort,
      regionalAnalyticsService: this.regionalAnalyticsService,
      llmPort,
      guardrailValidator: deps.guardrailValidator,
      queryPlanner: deps.queryPlanner,
      verificationEngine: deps.verificationEngine,
      deterministicFormatter: deps.deterministicFormatter,
      auditRepository: deps.narrativeAuditRepository,
    });
  }

  // ---- 9 Deterministic Analytics & Export Operations ----------------------

  async getRegionalRiskOverview(
    input: GetRegionalRiskOverviewInput,
    now?: Date,
  ): Promise<RegionalRiskOverview> {
    const data = parseInput(getRegionalRiskOverviewInputSchema, input);
    return this.regionalAnalyticsService.buildRegionalOverview(data, now);
  }

  async getStationHistoricalTimeline(
    input: GetStationHistoricalTimelineInput,
  ): Promise<StationHistoricalTimeline> {
    const data = parseInput(getStationHistoricalTimelineInputSchema, input);
    return this.regionalAnalyticsService.buildStationTimeline(data);
  }

  async getRecurringContaminationPatterns(
    input: GetRecurringContaminationPatternsInput,
  ): Promise<RecurringPatternsReport> {
    const data = parseInput(
      getRecurringContaminationPatternsInputSchema,
      input,
    );
    return this.regionalAnalyticsService.buildRecurringPatternsView(data);
  }

  async getIncidentLogView(
    input: GetIncidentLogViewInput,
  ): Promise<IncidentLogView> {
    const data = parseInput(getIncidentLogViewInputSchema, input);
    return this.regionalAnalyticsService.buildIncidentLogView(data);
  }

  async getIncidentInspectionDetail(
    input: GetIncidentInspectionDetailInput,
  ): Promise<IncidentInspectionDetail> {
    const data = parseInput(getIncidentInspectionDetailInputSchema, input);
    return this.regionalAnalyticsService.buildIncidentInspectionDetail(data);
  }

  async exportStationMeasurementHistory(
    input: ExportStationMeasurementHistoryInput,
    now?: Date,
  ): Promise<ReportExportResult> {
    const data = parseInput(exportStationMeasurementHistoryInputSchema, input);
    return this.reportExportService.generateMeasurementHistoryExport(data, now);
  }

  async exportIncidentResolutionReport(
    input: ExportIncidentResolutionReportInput,
    now?: Date,
  ): Promise<ReportExportResult> {
    const data = parseInput(exportIncidentResolutionReportInputSchema, input);
    return this.reportExportService.generateIncidentResolutionExport(data, now);
  }

  async listReportExports(
    input: ListReportExportsInput,
  ): Promise<ReportExportSummary[]> {
    const data = parseInput(listReportExportsInputSchema, input);
    return this.reportExportService.fetchExportHistory(data);
  }

  async downloadReportExport(
    input: DownloadReportExportInput,
    now?: Date,
  ): Promise<ReportExportDownload> {
    const data = parseInput(downloadReportExportInputSchema, input);
    return this.reportExportService.fetchExportArtifact(data, now);
  }

  // ---- 3 Grounded LLM Narrative & Audit Operations ------------------------

  async generateExecutiveBrief(
    input: GenerateExecutiveBriefInput,
    now?: Date,
  ): Promise<GroundedNarrativeBrief> {
    const data = parseInput(generateExecutiveBriefInputSchema, input);
    return this.narrativeSynthesisService.synthesizeExecutiveBrief(data, now);
  }

  async askAnalyticsQuestion(
    input: AskAnalyticsQuestionInput,
    now?: Date,
  ): Promise<AnalyticsQaResponse> {
    const data = parseInput(askAnalyticsQuestionInputSchema, input);
    return this.narrativeSynthesisService.answerAnalyticsQuestion(data, now);
  }

  async listNarrativeAuditLogs(
    input: ListNarrativeAuditLogsInput,
  ): Promise<NarrativeAuditSummary[]> {
    const data = parseInput(listNarrativeAuditLogsInputSchema, input);
    return this.narrativeSynthesisService.fetchNarrativeAuditLogs(data);
  }
}

const defaultController = new AnalyticsReportingController();

export const getRegionalRiskOverview = (
  input: GetRegionalRiskOverviewInput,
  now?: Date,
): Promise<RegionalRiskOverview> =>
  defaultController.getRegionalRiskOverview(input, now);

export const getStationHistoricalTimeline = (
  input: GetStationHistoricalTimelineInput,
): Promise<StationHistoricalTimeline> =>
  defaultController.getStationHistoricalTimeline(input);

export const getRecurringContaminationPatterns = (
  input: GetRecurringContaminationPatternsInput,
): Promise<RecurringPatternsReport> =>
  defaultController.getRecurringContaminationPatterns(input);

export const getIncidentLogView = (
  input: GetIncidentLogViewInput,
): Promise<IncidentLogView> => defaultController.getIncidentLogView(input);

export const getIncidentInspectionDetail = (
  input: GetIncidentInspectionDetailInput,
): Promise<IncidentInspectionDetail> =>
  defaultController.getIncidentInspectionDetail(input);

export const exportStationMeasurementHistory = (
  input: ExportStationMeasurementHistoryInput,
  now?: Date,
): Promise<ReportExportResult> =>
  defaultController.exportStationMeasurementHistory(input, now);

export const exportIncidentResolutionReport = (
  input: ExportIncidentResolutionReportInput,
  now?: Date,
): Promise<ReportExportResult> =>
  defaultController.exportIncidentResolutionReport(input, now);

export const listReportExports = (
  input: ListReportExportsInput,
): Promise<ReportExportSummary[]> =>
  defaultController.listReportExports(input);

export const downloadReportExport = (
  input: DownloadReportExportInput,
  now?: Date,
): Promise<ReportExportDownload> =>
  defaultController.downloadReportExport(input, now);

export const generateExecutiveBrief = (
  input: GenerateExecutiveBriefInput,
  now?: Date,
): Promise<GroundedNarrativeBrief> =>
  defaultController.generateExecutiveBrief(input, now);

export const askAnalyticsQuestion = (
  input: AskAnalyticsQuestionInput,
  now?: Date,
): Promise<AnalyticsQaResponse> =>
  defaultController.askAnalyticsQuestion(input, now);

export const listNarrativeAuditLogs = (
  input: ListNarrativeAuditLogsInput,
): Promise<NarrativeAuditSummary[]> =>
  defaultController.listNarrativeAuditLogs(input);

export { OverviewAggregator } from "./aggregator";
export {
  ReportFormatter,
  type FormattedReportArtifact,
  type MeasurementHistoryExportDataset,
} from "./exporter";
export {
  GroundingVerificationEngine,
  NarrativeGuardrailValidator,
  StructuredQueryPlanner,
  type GroundingVerificationResult,
  type QueryPlanOutcome,
  type QuestionScreeningResult,
  type UntrustedTextSanitizationResult,
} from "./guardrails";
export {
  DeterministicNarrativeFormatter,
  MANDATORY_NARRATIVE_DISCLAIMER,
  type DeterministicBriefOutput,
  type DeterministicQaOutput,
} from "./narrative";
export {
  InMemoryNarrativeAuditRepository,
  InMemoryReportExportRepository,
  createEmptyAnalyticsStore,
  getGlobalAnalyticsStore,
  resetAnalyticsStore,
  type AnalyticsStoreState,
  type INarrativeAuditRepository,
  type IReportExportRepository,
  type NarrativeAuditFilterCriteria,
  type ReportExportFilterCriteria,
} from "./repository";
export {
  NarrativeSynthesisService,
  RegionalAnalyticsService,
  ReportExportService,
  createDefaultIdentityPort,
  createDefaultIncidentPort,
  createDefaultLlmPort,
  createDefaultRiskPort,
  createDefaultStationPort,
  type NarrativeSynthesisServiceDependencies,
  type RegionalAnalyticsServiceDependencies,
  type ReportExportServiceDependencies,
} from "./service";
export * from "./types";
