import { createHash, randomUUID } from "node:crypto";
import {
  DownloadArtifactStatus,
  PublicDatasetType,
  PublicLanguageCode,
  UpstreamSource,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError } from "@/lib/errors";
import {
  intelligenceClient,
  type RiskAssessmentDetailDto,
  type StationRiskHistoryDto,
  type StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import {
  getMultiStationPublicStatus as defaultGetMultiStationPublicStatus,
  getPublicStationStatus as defaultGetPublicStationStatus,
  listResolvedPublicAdvisories as defaultListResolvedPublicAdvisories,
  type PublicStationSafetyStatus,
  type ResolvedPublicAdvisory,
} from "@/modules/incident-alert";
import {
  getLatestValidatedReadings as defaultGetLatestValidatedReadings,
  getStationMetadata as defaultGetStationMetadata,
  getValidatedTelemetryHistory as defaultGetValidatedTelemetryHistory,
  listStations as defaultListStations,
  type LatestValidatedTelemetry,
  type StationProfile,
  type StationSummary,
  type ValidatedTelemetryHistory,
} from "@/modules/station-telemetry";
import {
  DEFAULT_DOWNLOAD_TTL_MS,
  PublicDownloadRepository,
  PublicReadCacheRepository,
  type IPublicDownloadRepository,
  type IPublicReadCacheRepository,
} from "./cache";
import { DrizzlePublicDownloadRepository } from "./drizzle-repository";
import { PublicDatasetFormatter, PublicViewComposer } from "./composer";
import type {
  ParsedGetPublicStationOverviewInput,
  ParsedGetPublicStationTrendsInput,
  ParsedListPublicResolvedAdvisoriesInput,
  ParsedRequestPublicDatasetDownloadInput,
  ParsedSearchPublicStationsInput,
  PublicAdvisoryListResult,
  PublicDownloadArtifact,
  PublicDownloadRecord,
  PublicDownloadSummary,
  PublicRiskPort,
  PublicStationOverview,
  PublicStationSearchResult,
  PublicStationTrendView,
  PublicStatusPort,
  PublicTelemetryPort,
} from "./types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MAX_MEASUREMENT_EXPORT_WINDOW_DAYS = 90;
export const MAX_ADVISORY_EXPORT_WINDOW_DAYS = 365;

export function createDefaultTelemetryPort(): PublicTelemetryPort {
  return {
    listStations: (input) => defaultListStations(input),
    getStationMetadata: (stationId) => defaultGetStationMetadata(stationId),
    getLatestValidatedReadings: (stationId) =>
      defaultGetLatestValidatedReadings(stationId),
    getValidatedTelemetryHistory: (input) =>
      defaultGetValidatedTelemetryHistory(input),
  };
}

export function createDefaultRiskPort(): PublicRiskPort {
  return {
    getLatestRiskAssessment: (stationId, includeDeepAnalysis = false) =>
      intelligenceClient.getLatestRiskAssessment(
        stationId,
        includeDeepAnalysis,
      ),
    getMultiStationRiskSummary: (stationIds, minRiskLevel) =>
      intelligenceClient.getMultiStationRiskSummary(stationIds, minRiskLevel),
    getStationRiskHistory: (stationId, fromTimestamp, toTimestamp) =>
      intelligenceClient.getStationRiskHistory(
        stationId,
        fromTimestamp,
        toTimestamp,
      ),
  };
}

export function createDefaultStatusPort(): PublicStatusPort {
  return {
    getPublicStationStatus: (stationId) =>
      defaultGetPublicStationStatus(stationId),
    getMultiStationPublicStatus: (stationIds) =>
      defaultGetMultiStationPublicStatus(stationIds),
    listResolvedPublicAdvisories: (input) =>
      defaultListResolvedPublicAdvisories(input),
  };
}

export interface PublicPortalServiceDependencies {
  telemetryPort?: PublicTelemetryPort;
  riskPort?: PublicRiskPort;
  statusPort?: PublicStatusPort;
  cacheRepository?: IPublicReadCacheRepository;
  downloadRepository?: IPublicDownloadRepository;
  composer?: PublicViewComposer;
  formatter?: PublicDatasetFormatter;
  downloadTtlMs?: number;
}

/**
 * Core login-free read orchestrator for station search, live station safety
 * overviews, historical trend exploration, and resolved advisory browsing.
 */
export class PublicStationQueryService {
  private readonly telemetryPort: PublicTelemetryPort;
  private readonly riskPort: PublicRiskPort;
  private readonly statusPort: PublicStatusPort;
  private readonly cacheRepository: IPublicReadCacheRepository;
  private readonly composer: PublicViewComposer;

  constructor(deps: PublicPortalServiceDependencies = {}) {
    this.telemetryPort = deps.telemetryPort ?? createDefaultTelemetryPort();
    this.riskPort = deps.riskPort ?? createDefaultRiskPort();
    this.statusPort = deps.statusPort ?? createDefaultStatusPort();
    this.cacheRepository =
      deps.cacheRepository ?? new PublicReadCacheRepository();
    this.composer = deps.composer ?? new PublicViewComposer();
  }

  async executeStationSearch(
    input: ParsedSearchPublicStationsInput,
    now: Date = new Date(),
  ): Promise<PublicStationSearchResult> {
    let stations: StationSummary[];
    try {
      stations = await this.telemetryPort.listStations({
        district: input.district,
        blockOrUlb: input.blockOrUlb,
        searchQuery: input.searchQuery,
        sourceType: input.sourceType,
        isPrioritySite: input.isPrioritySite,
      });
    } catch (err) {
      if (isAppError(err) && err.code === "INVALID_INPUT") {
        throw err;
      }
      throw new AppError(
        "TELEMETRY_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Station telemetry service unavailable: ${err.message}`
          : "Station telemetry service unavailable.",
        503,
      );
    }

    const degradedSources: UpstreamSource[] = [];
    if (stations.length === 0) {
      return {
        stations: [],
        totalCount: 0,
        degradedSources,
        generatedAt: now,
      };
    }

    const stationIds = stations.map((s) => s.stationId);

    const [riskResult, statusResult] = await Promise.allSettled([
      this.riskPort.getMultiStationRiskSummary(stationIds),
      this.statusPort.getMultiStationPublicStatus(stationIds),
    ]);

    const riskByStationId = new Map<string, StationRiskSummaryDto>();
    if (riskResult.status === "fulfilled") {
      for (const summary of riskResult.value) {
        riskByStationId.set(summary.stationId, summary);
      }
    } else {
      degradedSources.push(UpstreamSource.RISK_INTELLIGENCE);
    }

    const statusByStationId = new Map<string, PublicStationSafetyStatus>();
    if (statusResult.status === "fulfilled") {
      for (const status of statusResult.value) {
        statusByStationId.set(status.stationId, status);
      }
    } else {
      degradedSources.push(UpstreamSource.PUBLIC_STATUS);
    }

    let cards = stations.map((station) =>
      this.composer.composeStationCard({
        station,
        riskSummary: riskByStationId.get(station.stationId) ?? null,
        publicStatus: statusByStationId.get(station.stationId) ?? null,
        preferredLanguage: input.preferredLanguage,
        degradedSources,
      }),
    );

    if (input.riskLevelFilter) {
      cards = cards.filter((c) => c.riskLevel === input.riskLevelFilter);
    }
    if (input.verificationStatusFilter) {
      cards = cards.filter(
        (c) => c.verificationStatus === input.verificationStatusFilter,
      );
    }

    return {
      stations: cards,
      totalCount: cards.length,
      degradedSources,
      generatedAt: now,
    };
  }

  async assembleStationOverview(
    input: ParsedGetPublicStationOverviewInput,
    now: Date = new Date(),
  ): Promise<PublicStationOverview> {
    const { stationId, preferredLanguage } = input;

    // 1. Check fresh language-partitioned cache
    const cached = this.cacheRepository.getSnapshot(
      stationId,
      preferredLanguage,
      now,
    );
    if (cached) {
      return cached.overviewPayload;
    }

    // 2. Fetch station metadata + latest validated readings
    let station: StationProfile;
    let latestTelemetry: LatestValidatedTelemetry;
    try {
      [station, latestTelemetry] = await Promise.all([
        this.telemetryPort.getStationMetadata(stationId),
        this.telemetryPort.getLatestValidatedReadings(stationId),
      ]);
    } catch (err) {
      if (isAppError(err) && err.code === "STATION_NOT_FOUND") {
        throw err;
      }

      // Attempt stale cache fallback for (stationId, preferredLanguage) then (stationId, EN)
      const stalePreferred = this.cacheRepository.getStaleSnapshot(
        stationId,
        preferredLanguage,
        now,
      );
      if (stalePreferred) {
        const degraded = stalePreferred.overviewPayload.degradedSources.includes(
          UpstreamSource.STATION_TELEMETRY,
        )
          ? [...stalePreferred.overviewPayload.degradedSources]
          : [
              ...stalePreferred.overviewPayload.degradedSources,
              UpstreamSource.STATION_TELEMETRY,
            ];
        return {
          ...stalePreferred.overviewPayload,
          degradedSources: degraded,
        };
      }

      if (preferredLanguage !== PublicLanguageCode.EN) {
        const staleEn = this.cacheRepository.getStaleSnapshot(
          stationId,
          PublicLanguageCode.EN,
          now,
        );
        if (staleEn) {
          const degraded = staleEn.overviewPayload.degradedSources.includes(
            UpstreamSource.STATION_TELEMETRY,
          )
            ? [...staleEn.overviewPayload.degradedSources]
            : [
                ...staleEn.overviewPayload.degradedSources,
                UpstreamSource.STATION_TELEMETRY,
              ];
          return {
            ...staleEn.overviewPayload,
            summaryLanguage: PublicLanguageCode.EN,
            isFallbackLanguage: true,
            degradedSources: degraded,
          };
        }
      }

      throw new AppError(
        "TELEMETRY_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Station telemetry service unavailable: ${err.message}`
          : "Station telemetry service unavailable.",
        503,
      );
    }

    // 3. Fetch latest risk assessment (ALWAYS includeDeepAnalysis = false!) & public status in parallel
    const degradedSources: UpstreamSource[] = [];
    const [riskResult, statusResult] = await Promise.allSettled([
      this.riskPort.getLatestRiskAssessment(stationId, false),
      this.statusPort.getPublicStationStatus(stationId),
    ]);

    let riskAssessment: RiskAssessmentDetailDto | null = null;
    if (riskResult.status === "fulfilled") {
      riskAssessment = riskResult.value;
    } else if (
      isAppError(riskResult.reason) &&
      riskResult.reason.code === "RISK_ASSESSMENT_NOT_FOUND"
    ) {
      // Newly registered station with no assessment yet: not degraded
      riskAssessment = null;
    } else {
      riskAssessment = null;
      degradedSources.push(UpstreamSource.RISK_INTELLIGENCE);
    }

    let publicStatus: PublicStationSafetyStatus | null = null;
    if (statusResult.status === "fulfilled") {
      publicStatus = statusResult.value;
    } else {
      publicStatus = null;
      degradedSources.push(UpstreamSource.PUBLIC_STATUS);
    }

    // 4. Compose citizen-safe overview
    const overview = this.composer.composeStationOverview({
      station,
      latestTelemetry,
      riskAssessment,
      publicStatus,
      preferredLanguage,
      degradedSources,
      asOfTimestamp: now,
    });

    // 5. Cache only when all three upstream sources are healthy
    if (degradedSources.length === 0) {
      this.cacheRepository.putSnapshot(
        stationId,
        preferredLanguage,
        overview,
        now,
      );
    }

    return overview;
  }

  async assembleStationTrends(
    input: ParsedGetPublicStationTrendsInput,
    now: Date = new Date(),
  ): Promise<PublicStationTrendView> {
    if (input.fromTimestamp.getTime() > input.toTimestamp.getTime()) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }

    let station: StationProfile;
    let telemetryHistory: ValidatedTelemetryHistory;
    try {
      [station, telemetryHistory] = await Promise.all([
        this.telemetryPort.getStationMetadata(input.stationId),
        this.telemetryPort.getValidatedTelemetryHistory({
          stationId: input.stationId,
          fromTimestamp: input.fromTimestamp,
          toTimestamp: input.toTimestamp,
          parameterCodes: input.parameterCodes,
        }),
      ]);
    } catch (err) {
      if (
        isAppError(err) &&
        (err.code === "STATION_NOT_FOUND" ||
          err.code === "INVALID_TIME_RANGE" ||
          err.code === "INVALID_INPUT")
      ) {
        throw err;
      }
      throw new AppError(
        "TELEMETRY_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Station telemetry service unavailable: ${err.message}`
          : "Station telemetry service unavailable.",
        503,
      );
    }

    const degradedSources: UpstreamSource[] = [];
    let riskHistory: StationRiskHistoryDto | null = null;
    try {
      riskHistory = await this.riskPort.getStationRiskHistory(
        input.stationId,
        input.fromTimestamp.toISOString(),
        input.toTimestamp.toISOString(),
      );
    } catch (err) {
      if (isAppError(err) && err.code === "RISK_ASSESSMENT_NOT_FOUND") {
        riskHistory = null;
      } else {
        riskHistory = null;
        degradedSources.push(UpstreamSource.RISK_INTELLIGENCE);
      }
    }

    return this.composer.composeTrendSeries({
      station,
      telemetryHistory,
      riskHistory,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      degradedSources,
      generatedAt: now,
    });
  }

  async fetchResolvedAdvisories(
    input: ParsedListPublicResolvedAdvisoriesInput,
    now: Date = new Date(),
  ): Promise<PublicAdvisoryListResult> {
    if (
      input.fromTimestamp &&
      input.toTimestamp &&
      input.fromTimestamp.getTime() > input.toTimestamp.getTime()
    ) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }

    let rawAdvisories: ResolvedPublicAdvisory[];
    try {
      rawAdvisories = await this.statusPort.listResolvedPublicAdvisories({
        stationId: input.stationId,
        fromTimestamp: input.fromTimestamp,
        toTimestamp: input.toTimestamp,
      });
    } catch (err) {
      if (
        isAppError(err) &&
        (err.code === "INVALID_TIME_RANGE" || err.code === "INVALID_INPUT")
      ) {
        throw err;
      }
      throw new AppError(
        "PUBLIC_STATUS_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Public advisory status service unavailable: ${err.message}`
          : "Public advisory status service unavailable.",
        503,
      );
    }

    const advisories = rawAdvisories
      .map((adv) =>
        this.composer.composeResolvedAdvisory(adv, input.preferredLanguage),
      )
      .sort((a, b) => b.resolvedAt.getTime() - a.resolvedAt.getTime());

    return {
      advisories,
      totalCount: advisories.length,
      generatedAt: now,
    };
  }
}

// ---------------------------------------------------------------------------
// Public Open-Data Download Service
// ---------------------------------------------------------------------------

export function computeExportQueryFingerprint(
  input: ParsedRequestPublicDatasetDownloadInput,
): string {
  const sortedParams = input.parameterCodes
    ? [...input.parameterCodes].sort().join(",")
    : "";
  const canonical = [
    input.datasetType,
    input.format,
    input.stationId ?? "ALL",
    input.fromTimestamp.toISOString(),
    input.toTimestamp.toISOString(),
    sortedParams,
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

function toDownloadSummary(record: PublicDownloadRecord): PublicDownloadSummary {
  return {
    downloadId: record.id,
    datasetType: record.datasetType,
    format: record.format,
    stationId: record.stationId,
    fromTimestamp: record.fromTimestamp,
    toTimestamp: record.toTimestamp,
    recordCount: record.recordCount,
    status: record.status,
    expiresAt: record.expiresAt,
    createdAt: record.createdAt,
  };
}

export class PublicDownloadService {
  private readonly telemetryPort: PublicTelemetryPort;
  private readonly statusPort: PublicStatusPort;
  private readonly downloadRepository: IPublicDownloadRepository;
  private readonly formatter: PublicDatasetFormatter;
  private readonly downloadTtlMs: number;

  constructor(deps: PublicPortalServiceDependencies = {}) {
    this.telemetryPort = deps.telemetryPort ?? createDefaultTelemetryPort();
    this.statusPort = deps.statusPort ?? createDefaultStatusPort();
    this.downloadRepository =
      deps.downloadRepository ??
      (isDatabaseConfigured()
        ? new DrizzlePublicDownloadRepository()
        : new PublicDownloadRepository());
    this.formatter =
      deps.formatter ?? new PublicDatasetFormatter(deps.composer);
    this.downloadTtlMs = deps.downloadTtlMs ?? DEFAULT_DOWNLOAD_TTL_MS;
  }

  async requestDatasetDownload(
    input: ParsedRequestPublicDatasetDownloadInput,
    now: Date = new Date(),
  ): Promise<PublicDownloadSummary> {
    if (input.fromTimestamp.getTime() > input.toTimestamp.getTime()) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }

    if (
      input.datasetType === PublicDatasetType.VALIDATED_MEASUREMENTS &&
      !input.stationId
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "stationId is required when datasetType is VALIDATED_MEASUREMENTS.",
        400,
      );
    }

    if (
      input.datasetType === PublicDatasetType.RESOLVED_ADVISORIES &&
      input.parameterCodes &&
      input.parameterCodes.length > 0
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "parameterCodes is only valid when datasetType is VALIDATED_MEASUREMENTS.",
        400,
      );
    }

    const windowMs =
      input.toTimestamp.getTime() - input.fromTimestamp.getTime();
    const maxDays =
      input.datasetType === PublicDatasetType.VALIDATED_MEASUREMENTS
        ? MAX_MEASUREMENT_EXPORT_WINDOW_DAYS
        : MAX_ADVISORY_EXPORT_WINDOW_DAYS;
    if (windowMs > maxDays * MS_PER_DAY) {
      throw new AppError(
        "EXPORT_WINDOW_TOO_LARGE",
        `Export time window cannot exceed ${maxDays} days for ${input.datasetType}.`,
        400,
      );
    }

    const queryFingerprint = computeExportQueryFingerprint(input);
    const existing = await this.downloadRepository.findActiveByFingerprint(
      queryFingerprint,
      now,
    );
    if (existing) {
      return toDownloadSummary(existing);
    }

    if (input.datasetType === PublicDatasetType.VALIDATED_MEASUREMENTS) {
      return this.generateMeasurementDataset(input, queryFingerprint, now);
    }
    return this.generateAdvisoryDataset(input, queryFingerprint, now);
  }

  private async generateMeasurementDataset(
    input: ParsedRequestPublicDatasetDownloadInput,
    queryFingerprint: string,
    now: Date,
  ): Promise<PublicDownloadSummary> {
    const stationId = input.stationId!;
    let station: StationProfile;
    let history: ValidatedTelemetryHistory;

    try {
      [station, history] = await Promise.all([
        this.telemetryPort.getStationMetadata(stationId),
        this.telemetryPort.getValidatedTelemetryHistory({
          stationId,
          fromTimestamp: input.fromTimestamp,
          toTimestamp: input.toTimestamp,
          parameterCodes: input.parameterCodes,
        }),
      ]);
    } catch (err) {
      if (
        isAppError(err) &&
        (err.code === "STATION_NOT_FOUND" ||
          err.code === "INVALID_TIME_RANGE" ||
          err.code === "INVALID_INPUT")
      ) {
        throw err;
      }
      throw new AppError(
        "TELEMETRY_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Station telemetry service unavailable: ${err.message}`
          : "Station telemetry service unavailable.",
        503,
      );
    }

    if (history.readings.length === 0) {
      throw new AppError(
        "NO_DATA_FOR_EXPORT",
        "No validated readings found for the requested station and time range.",
        404,
      );
    }

    const formatted = this.formatter.formatValidatedMeasurements({
      station,
      history,
      format: input.format,
      generatedAt: now,
    });

    const record: PublicDownloadRecord = {
      id: randomUUID(),
      queryFingerprint,
      datasetType: input.datasetType,
      format: input.format,
      stationId: station.stationId,
      stationCode: station.stationCode,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      parameterCodes: input.parameterCodes ?? null,
      recordCount: formatted.recordCount,
      fileName: formatted.fileName,
      contentPayload: formatted.contentPayload,
      provenanceSummary: formatted.provenanceSummary,
      status: DownloadArtifactStatus.READY,
      createdAt: new Date(now.getTime()),
      expiresAt: new Date(now.getTime() + this.downloadTtlMs),
    };

    await this.downloadRepository.saveDownloadRecord(record);
    return toDownloadSummary(record);
  }

  private async generateAdvisoryDataset(
    input: ParsedRequestPublicDatasetDownloadInput,
    queryFingerprint: string,
    now: Date,
  ): Promise<PublicDownloadSummary> {
    let advisories: ResolvedPublicAdvisory[];
    try {
      advisories = await this.statusPort.listResolvedPublicAdvisories({
        stationId: input.stationId,
        fromTimestamp: input.fromTimestamp,
        toTimestamp: input.toTimestamp,
      });
    } catch (err) {
      if (
        isAppError(err) &&
        (err.code === "INVALID_TIME_RANGE" || err.code === "INVALID_INPUT")
      ) {
        throw err;
      }
      throw new AppError(
        "PUBLIC_STATUS_SERVICE_UNAVAILABLE",
        err instanceof Error
          ? `Public advisory status service unavailable: ${err.message}`
          : "Public advisory status service unavailable.",
        503,
      );
    }

    if (advisories.length === 0) {
      throw new AppError(
        "NO_DATA_FOR_EXPORT",
        "No resolved public advisories found for the requested scope and time range.",
        404,
      );
    }

    const stationCode = input.stationId
      ? (advisories[0]?.stationCode ?? null)
      : null;

    const formatted = this.formatter.formatResolvedAdvisories({
      advisories,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      format: input.format,
      generatedAt: now,
      stationCode,
    });

    const record: PublicDownloadRecord = {
      id: randomUUID(),
      queryFingerprint,
      datasetType: input.datasetType,
      format: input.format,
      stationId: input.stationId ?? null,
      stationCode,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      parameterCodes: null,
      recordCount: formatted.recordCount,
      fileName: formatted.fileName,
      contentPayload: formatted.contentPayload,
      provenanceSummary: formatted.provenanceSummary,
      status: DownloadArtifactStatus.READY,
      createdAt: new Date(now.getTime()),
      expiresAt: new Date(now.getTime() + this.downloadTtlMs),
    };

    await this.downloadRepository.saveDownloadRecord(record);
    return toDownloadSummary(record);
  }

  async retrieveDownloadRecord(
    downloadId: string,
    now: Date = new Date(),
  ): Promise<PublicDownloadArtifact> {
    const record = await this.downloadRepository.findById(downloadId);
    if (!record) {
      throw new AppError(
        "DOWNLOAD_NOT_FOUND",
        `Public download artifact '${downloadId}' was not found.`,
        404,
      );
    }

    if (
      record.status === DownloadArtifactStatus.EXPIRED ||
      now.getTime() >= record.expiresAt.getTime()
    ) {
      await this.downloadRepository.markExpired(downloadId);
      throw new AppError(
        "DOWNLOAD_EXPIRED",
        `Public download artifact '${downloadId}' has expired.`,
        410,
      );
    }

    return {
      downloadId: record.id,
      datasetType: record.datasetType,
      format: record.format,
      fileName: record.fileName,
      contentPayload: record.contentPayload,
      recordCount: record.recordCount,
      provenanceSummary: record.provenanceSummary,
      expiresAt: record.expiresAt,
    };
  }
}
