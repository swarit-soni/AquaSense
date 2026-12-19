import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  PublicDownloadService,
  PublicStationQueryService,
  type PublicPortalServiceDependencies,
} from "./service";
import {
  getPublicDownloadArtifactInputSchema,
  getPublicStationOverviewInputSchema,
  getPublicStationTrendsInputSchema,
  listPublicResolvedAdvisoriesInputSchema,
  requestPublicDatasetDownloadInputSchema,
  searchPublicStationsInputSchema,
  type GetPublicDownloadArtifactInput,
  type GetPublicStationOverviewInput,
  type GetPublicStationTrendsInput,
  type ListPublicResolvedAdvisoriesInput,
  type PublicAdvisoryListResult,
  type PublicDownloadArtifact,
  type PublicDownloadSummary,
  type PublicStationOverview,
  type PublicStationSearchResult,
  type PublicStationTrendView,
  type RequestPublicDatasetDownloadInput,
  type SearchPublicStationsInput,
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

/**
 * Login-free front desk for all Public Water Safety Portal operations.
 * ZERO authentication, ZERO Identity & Access Control coupling, ZERO LLM calls.
 */
export class PublicPortalController {
  private readonly queryService: PublicStationQueryService;
  private readonly downloadService: PublicDownloadService;

  constructor(deps: PublicPortalServiceDependencies = {}) {
    this.queryService = new PublicStationQueryService(deps);
    this.downloadService = new PublicDownloadService(deps);
  }

  async searchPublicStations(
    input: SearchPublicStationsInput = {},
    now?: Date,
  ): Promise<PublicStationSearchResult> {
    const data = parseInput(searchPublicStationsInputSchema, input);
    return this.queryService.executeStationSearch(data, now);
  }

  async getPublicStationOverview(
    input: GetPublicStationOverviewInput | string,
    now?: Date,
  ): Promise<PublicStationOverview> {
    const raw = typeof input === "string" ? { stationId: input } : input;
    const data = parseInput(getPublicStationOverviewInputSchema, raw);
    return this.queryService.assembleStationOverview(data, now);
  }

  async getPublicStationTrends(
    input: GetPublicStationTrendsInput,
    now?: Date,
  ): Promise<PublicStationTrendView> {
    const data = parseInput(getPublicStationTrendsInputSchema, input);
    return this.queryService.assembleStationTrends(data, now);
  }

  async listPublicResolvedAdvisories(
    input: ListPublicResolvedAdvisoriesInput = {},
    now?: Date,
  ): Promise<PublicAdvisoryListResult> {
    const data = parseInput(listPublicResolvedAdvisoriesInputSchema, input);
    return this.queryService.fetchResolvedAdvisories(data, now);
  }

  async requestPublicDatasetDownload(
    input: RequestPublicDatasetDownloadInput,
    now?: Date,
  ): Promise<PublicDownloadSummary> {
    const data = parseInput(requestPublicDatasetDownloadInputSchema, input);
    return this.downloadService.requestDatasetDownload(data, now);
  }

  async getPublicDownloadArtifact(
    input: GetPublicDownloadArtifactInput | string,
    now?: Date,
  ): Promise<PublicDownloadArtifact> {
    const raw = typeof input === "string" ? { downloadId: input } : input;
    const data = parseInput(getPublicDownloadArtifactInputSchema, raw);
    return this.downloadService.retrieveDownloadRecord(data.downloadId, now);
  }
}

const defaultController = new PublicPortalController();

export const searchPublicStations = (
  input?: SearchPublicStationsInput,
  now?: Date,
): Promise<PublicStationSearchResult> =>
  defaultController.searchPublicStations(input, now);

export const getPublicStationOverview = (
  input: GetPublicStationOverviewInput | string,
  now?: Date,
): Promise<PublicStationOverview> =>
  defaultController.getPublicStationOverview(input, now);

export const getPublicStationTrends = (
  input: GetPublicStationTrendsInput,
  now?: Date,
): Promise<PublicStationTrendView> =>
  defaultController.getPublicStationTrends(input, now);

export const listPublicResolvedAdvisories = (
  input?: ListPublicResolvedAdvisoriesInput,
  now?: Date,
): Promise<PublicAdvisoryListResult> =>
  defaultController.listPublicResolvedAdvisories(input, now);

export const requestPublicDatasetDownload = (
  input: RequestPublicDatasetDownloadInput,
  now?: Date,
): Promise<PublicDownloadSummary> =>
  defaultController.requestPublicDatasetDownload(input, now);

export const getPublicDownloadArtifact = (
  input: GetPublicDownloadArtifactInput | string,
  now?: Date,
): Promise<PublicDownloadArtifact> =>
  defaultController.getPublicDownloadArtifact(input, now);

export {
  DEFAULT_CACHE_TTL_MS,
  DEFAULT_DOWNLOAD_TTL_MS,
  DEFAULT_STALE_FALLBACK_WINDOW_MS,
  PublicDownloadRepository,
  PublicReadCacheRepository,
  createEmptyPublicPortalStore,
  getGlobalPublicPortalStore,
  makeSnapshotCacheKey,
  resetPublicPortalStore,
  type IPublicDownloadRepository,
  type IPublicReadCacheRepository,
  type PublicPortalStoreState,
} from "./cache";
export {
  HIGH_CONFIDENCE_THRESHOLD,
  MODERATE_CONFIDENCE_THRESHOLD,
  PublicDatasetFormatter,
  PublicViewComposer,
  type AnyLocalizedTextEntry,
  type ForecastProjectionInput,
  type ForecastProjectionResult,
  type FormattedDatasetPayload,
  type LocalizedSummarySelection,
} from "./composer";
export {
  MAX_ADVISORY_EXPORT_WINDOW_DAYS,
  MAX_MEASUREMENT_EXPORT_WINDOW_DAYS,
  PublicDownloadService,
  PublicStationQueryService,
  computeExportQueryFingerprint,
  createDefaultRiskPort,
  createDefaultStatusPort,
  createDefaultTelemetryPort,
  type PublicPortalServiceDependencies,
} from "./service";
export * from "./types";
