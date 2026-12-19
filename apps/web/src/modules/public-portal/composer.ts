import {
  BaselineMaturity,
  BisComplianceStatus,
  ContaminationPatternType,
  PublicConfidenceBand,
  PublicExportFormat,
  PublicLanguageCode,
  PublicSafetyBanner,
  PublicVerificationStatus,
  RiskLevel,
  TrendDirection,
  UpstreamSource,
  type WaterParameter,
} from "@/lib/enums";
import type {
  LocalizedSummaryDto,
  RiskAssessmentDetailDto,
  StationRiskHistoryDto,
  StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import type {
  LatestValidatedTelemetry,
  StationProfile,
  StationSummary,
  ValidatedReadingItem,
  ValidatedTelemetryHistory,
} from "@/modules/station-telemetry";
import type {
  LocalizedPublicText,
  PublicStationSafetyStatus,
  ResolvedPublicAdvisory,
} from "@/modules/incident-alert";
import type {
  PublicParameterReading,
  PublicParameterTrendSeries,
  PublicResolvedAdvisoryView,
  PublicRiskSummary,
  PublicRiskTimelinePoint,
  PublicStationCard,
  PublicStationOverview,
  PublicStationTrendView,
  TrendDataPoint,
} from "./types";

export const MODERATE_CONFIDENCE_THRESHOLD = 0.55;
export const HIGH_CONFIDENCE_THRESHOLD = 0.75;

const ELEVATED_RISK_LEVELS = new Set<RiskLevel>([
  RiskLevel.MODERATE,
  RiskLevel.HIGH,
  RiskLevel.CRITICAL,
]);

const WORSENING_TREND_DIRECTIONS = new Set<TrendDirection>([
  TrendDirection.WORSENING,
  TrendDirection.RAPIDLY_WORSENING,
]);

export type AnyLocalizedTextEntry = LocalizedSummaryDto | LocalizedPublicText;

export interface ForecastProjectionInput {
  riskLevel: RiskLevel;
  trendDirection: TrendDirection;
  confidenceScore: number;
  baselineMaturity: BaselineMaturity;
  predictedTimeToBreachMinutes?: number | null;
  projectedBreachParameter?: WaterParameter | null;
}

export interface ForecastProjectionResult {
  confidenceBand: PublicConfidenceBand;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
}

export interface LocalizedSummarySelection {
  summaryText: string | null;
  summaryLanguage: PublicLanguageCode;
  isFallbackLanguage: boolean;
}

function extractLocalizedEntryText(entry: AnyLocalizedTextEntry): string {
  if ("summaryText" in entry) {
    return entry.summaryText;
  }
  return entry.text;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Deterministic domain projection and public-boundary sanitization engine.
 * ZERO live LLM calls, ZERO internal diagnostics or operator playbooks.
 */
export class PublicViewComposer {
  /**
   * Classifies a validated reading against BIS IS 10500 acceptable and
   * permissible limits.
   */
  classifyBisCompliance(
    value: number,
    bisAcceptableMin: number | null | undefined,
    bisAcceptableMax: number | null | undefined,
    bisPermissibleMax: number | null | undefined,
  ): BisComplianceStatus {
    const hasMin = bisAcceptableMin !== null && bisAcceptableMin !== undefined;
    const hasAccMax =
      bisAcceptableMax !== null && bisAcceptableMax !== undefined;
    const hasPermMax =
      bisPermissibleMax !== null && bisPermissibleMax !== undefined;

    if (!hasMin && !hasAccMax && !hasPermMax) {
      return BisComplianceStatus.NO_BIS_LIMIT;
    }

    if (hasMin && value < bisAcceptableMin) {
      return BisComplianceStatus.EXCEEDS_PERMISSIBLE;
    }

    if (hasPermMax && value > bisPermissibleMax) {
      return BisComplianceStatus.EXCEEDS_PERMISSIBLE;
    }

    if (hasAccMax && value > bisAcceptableMax) {
      if (hasPermMax && value <= bisPermissibleMax) {
        return BisComplianceStatus.WITHIN_PERMISSIBLE;
      }
      return BisComplianceStatus.EXCEEDS_PERMISSIBLE;
    }

    return BisComplianceStatus.WITHIN_ACCEPTABLE;
  }

  /**
   * Deterministically maps `confidenceScore` and `baselineMaturity` to
   * `PublicConfidenceBand` and conditionally surfaces
   * `predictedTimeToBreachMinutes` and `projectedBreachParameter` ONLY when:
   *  - `riskLevel` ∈ {MODERATE, HIGH, CRITICAL}
   *  - `trendDirection` ∈ {WORSENING, RAPIDLY_WORSENING}
   *  - `confidenceBand !== "LOW_PROVISIONAL"`
   */
  projectPublicForecastMetrics(
    input: ForecastProjectionInput,
  ): ForecastProjectionResult {
    let confidenceBand: PublicConfidenceBand;
    if (
      input.baselineMaturity === BaselineMaturity.PROVISIONAL ||
      input.confidenceScore < MODERATE_CONFIDENCE_THRESHOLD
    ) {
      confidenceBand = PublicConfidenceBand.LOW_PROVISIONAL;
    } else if (
      input.baselineMaturity === BaselineMaturity.ESTABLISHED &&
      input.confidenceScore >= HIGH_CONFIDENCE_THRESHOLD
    ) {
      confidenceBand = PublicConfidenceBand.HIGH;
    } else {
      confidenceBand = PublicConfidenceBand.MODERATE;
    }

    const canExposeBreach =
      ELEVATED_RISK_LEVELS.has(input.riskLevel) &&
      WORSENING_TREND_DIRECTIONS.has(input.trendDirection) &&
      confidenceBand !== PublicConfidenceBand.LOW_PROVISIONAL &&
      input.predictedTimeToBreachMinutes !== null &&
      input.predictedTimeToBreachMinutes !== undefined &&
      Number.isFinite(input.predictedTimeToBreachMinutes);

    if (!canExposeBreach) {
      return {
        confidenceBand,
        predictedTimeToBreachMinutes: null,
        projectedBreachParameter: null,
      };
    }

    return {
      confidenceBand,
      predictedTimeToBreachMinutes: input.predictedTimeToBreachMinutes ?? null,
      projectedBreachParameter: input.projectedBreachParameter ?? null,
    };
  }

  /**
   * Deterministically selects a pre-validated (`templateValidated === true`)
   * regional-language summary for `preferredLanguage`, or falls back to `EN`
   * (`summaryLanguage = "EN"`, `isFallbackLanguage = preferredLanguage !== "EN"`).
   */
  selectValidatedLocalizedSummary(
    localizedSummaries: ReadonlyArray<AnyLocalizedTextEntry> | null | undefined,
    fallbackEnglishText: string | null | undefined,
    preferredLanguage: PublicLanguageCode,
  ): LocalizedSummarySelection {
    const entries = localizedSummaries ?? [];

    const matched = entries.find(
      (entry) =>
        entry.languageCode === preferredLanguage &&
        entry.templateValidated === true &&
        extractLocalizedEntryText(entry).trim().length > 0,
    );

    if (matched) {
      return {
        summaryText: extractLocalizedEntryText(matched),
        summaryLanguage: preferredLanguage,
        isFallbackLanguage: false,
      };
    }

    const validatedEn = entries.find(
      (entry) =>
        entry.languageCode === PublicLanguageCode.EN &&
        entry.templateValidated === true &&
        extractLocalizedEntryText(entry).trim().length > 0,
    );

    const englishText =
      (validatedEn ? extractLocalizedEntryText(validatedEn) : null) ??
      (fallbackEnglishText && fallbackEnglishText.trim().length > 0
        ? fallbackEnglishText
        : null);

    return {
      summaryText: englishText,
      summaryLanguage: PublicLanguageCode.EN,
      isFallbackLanguage: preferredLanguage !== PublicLanguageCode.EN,
    };
  }

  formatVerificationBadgeLabel(
    verificationStatus: PublicVerificationStatus,
  ): string {
    switch (verificationStatus) {
      case PublicVerificationStatus.LAB_CONFIRMED:
        return "Lab-Confirmed Contamination (BIS IS 10500)";
      case PublicVerificationStatus.AI_PREDICTED:
        return "AI-Predicted Warning (Pending Lab Verification)";
      case PublicVerificationStatus.NONE:
      default:
        return "No Active Advisory";
    }
  }

  /**
   * Computes top-level `PublicSafetyBanner` without ever showing a misleading
   * `SAFE` banner when public advisory status or readings are unavailable.
   */
  computeSafetyBanner(params: {
    verificationStatus: PublicVerificationStatus;
    riskLevel?: RiskLevel | null;
    readings?: ReadonlyArray<PublicParameterReading>;
    degradedSources: ReadonlyArray<UpstreamSource>;
  }): PublicSafetyBanner {
    if (params.verificationStatus === PublicVerificationStatus.LAB_CONFIRMED) {
      return PublicSafetyBanner.CONFIRMED_CONTAMINATION;
    }
    if (params.verificationStatus === PublicVerificationStatus.AI_PREDICTED) {
      return PublicSafetyBanner.ADVISORY_AI_PREDICTED;
    }
    if (
      params.degradedSources.includes(UpstreamSource.PUBLIC_STATUS) ||
      (params.readings !== undefined && params.readings.length === 0)
    ) {
      return PublicSafetyBanner.DATA_UNAVAILABLE;
    }
    const hasElevatedRisk =
      params.riskLevel !== null &&
      params.riskLevel !== undefined &&
      ELEVATED_RISK_LEVELS.has(params.riskLevel);
    const hasBisExceedance =
      params.readings?.some(
        (r) => r.bisComplianceStatus === BisComplianceStatus.EXCEEDS_PERMISSIBLE,
      ) ?? false;

    if (hasElevatedRisk || hasBisExceedance) {
      return PublicSafetyBanner.CAUTION_ELEVATED_RISK;
    }
    return PublicSafetyBanner.SAFE;
  }

  /**
   * Strict allow-list projection of `RiskAssessmentDetailDto` -> `PublicRiskSummary`.
   * Strips all System-2 diagnostics, internal model tags, and operator playbooks.
   */
  composePublicRiskSummary(
    assessment: RiskAssessmentDetailDto,
    preferredLanguage: PublicLanguageCode,
  ): PublicRiskSummary {
    const forecast = this.projectPublicForecastMetrics({
      riskLevel: assessment.riskLevel,
      trendDirection: assessment.trendDirection,
      confidenceScore: assessment.confidenceScore,
      baselineMaturity: assessment.baselineMaturity,
      predictedTimeToBreachMinutes: assessment.predictedTimeToBreachMinutes,
      projectedBreachParameter: assessment.projectedBreachParameter,
    });

    const localized = this.selectValidatedLocalizedSummary(
      assessment.localizedSummaries,
      assessment.plainLanguageExplanation,
      preferredLanguage,
    );

    return {
      assessmentId: assessment.assessmentId,
      riskLevel: assessment.riskLevel,
      riskScore: assessment.riskScore,
      trendDirection: assessment.trendDirection,
      baselineMaturity: assessment.baselineMaturity,
      confidenceScore: assessment.confidenceScore,
      confidenceBand: forecast.confidenceBand,
      predictedTimeToBreachMinutes: forecast.predictedTimeToBreachMinutes,
      projectedBreachParameter: forecast.projectedBreachParameter,
      detectedPatternType: assessment.detectedPatternType,
      plainLanguageExplanation:
        localized.summaryText ?? assessment.plainLanguageExplanation,
      summaryLanguage: localized.summaryLanguage,
      isFallbackLanguage: localized.isFallbackLanguage,
      evaluatedAt: toDate(assessment.evaluatedAt),
      telemetryTimestamp: toDate(assessment.telemetryTimestamp),
    };
  }

  composeParameterReading(item: ValidatedReadingItem): PublicParameterReading {
    return {
      parameterCode: item.parameterCode,
      value: item.value,
      unit: item.unit,
      recordedAt: toDate(item.recordedAt),
      bisAcceptableMin: item.bisAcceptableMin ?? null,
      bisAcceptableMax: item.bisAcceptableMax ?? null,
      bisPermissibleMax: item.bisPermissibleMax ?? null,
      bisComplianceStatus: this.classifyBisCompliance(
        item.value,
        item.bisAcceptableMin,
        item.bisAcceptableMax,
        item.bisPermissibleMax,
      ),
    };
  }

  composeStationOverview(params: {
    station: StationProfile;
    latestTelemetry: LatestValidatedTelemetry;
    riskAssessment: RiskAssessmentDetailDto | null;
    publicStatus: PublicStationSafetyStatus | null;
    preferredLanguage: PublicLanguageCode;
    degradedSources: UpstreamSource[];
    asOfTimestamp: Date;
  }): PublicStationOverview {
    const latestReadings = params.latestTelemetry.readings.map((item) =>
      this.composeParameterReading(item),
    );

    const riskPrediction = params.riskAssessment
      ? this.composePublicRiskSummary(
          params.riskAssessment,
          params.preferredLanguage,
        )
      : null;

    const verificationStatus: PublicVerificationStatus =
      params.publicStatus?.verificationStatus ?? PublicVerificationStatus.NONE;
    const verificationBadgeLabel =
      this.formatVerificationBadgeLabel(verificationStatus);

    // Select localized public guidance if available; otherwise use default EN guidance
    let publicGuidance: string | null = params.publicStatus?.publicGuidance ?? null;
    let summaryLanguage: PublicLanguageCode = PublicLanguageCode.EN;
    let isFallbackLanguage = params.preferredLanguage !== PublicLanguageCode.EN;

    if (riskPrediction) {
      summaryLanguage = riskPrediction.summaryLanguage;
      isFallbackLanguage = riskPrediction.isFallbackLanguage;
    } else if (params.publicStatus?.localizedPublicGuidance?.length) {
      const localizedGuidance = this.selectValidatedLocalizedSummary(
        params.publicStatus.localizedPublicGuidance,
        params.publicStatus.publicGuidance,
        params.preferredLanguage,
      );
      publicGuidance = localizedGuidance.summaryText;
      summaryLanguage = localizedGuidance.summaryLanguage;
      isFallbackLanguage = localizedGuidance.isFallbackLanguage;
    }

    if (params.publicStatus?.localizedPublicGuidance?.length) {
      const localizedGuidance = this.selectValidatedLocalizedSummary(
        params.publicStatus.localizedPublicGuidance,
        params.publicStatus.publicGuidance,
        params.preferredLanguage,
      );
      publicGuidance = localizedGuidance.summaryText;
    }

    const effectiveRiskLevel =
      riskPrediction?.riskLevel ?? params.publicStatus?.riskLevel ?? null;

    const safetyBanner = this.computeSafetyBanner({
      verificationStatus,
      riskLevel: effectiveRiskLevel,
      readings: latestReadings,
      degradedSources: params.degradedSources,
    });

    return {
      stationId: params.station.stationId,
      stationCode: params.station.stationCode,
      stationName: params.station.name,
      district: params.station.district,
      blockOrUlb: params.station.blockOrUlb,
      villageOrWard: params.station.villageOrWard,
      latitude: params.station.latitude,
      longitude: params.station.longitude,
      sourceType: params.station.sourceType,
      isPrioritySite: params.station.isPrioritySite,
      prioritySiteType: params.station.prioritySiteType,
      operationalStatus: params.station.operationalStatus,
      safetyBanner,
      verificationStatus,
      verificationBadgeLabel,
      publicGuidance,
      summaryLanguage,
      isFallbackLanguage,
      latestReadings,
      lastValidatedAt: params.latestTelemetry.lastValidatedAt
        ? toDate(params.latestTelemetry.lastValidatedAt)
        : null,
      riskPrediction,
      degradedSources: [...params.degradedSources],
      asOfTimestamp: params.asOfTimestamp,
    };
  }

  composeStationCard(params: {
    station: StationSummary;
    riskSummary: StationRiskSummaryDto | null;
    publicStatus: PublicStationSafetyStatus | null;
    preferredLanguage: PublicLanguageCode;
    degradedSources: UpstreamSource[];
  }): PublicStationCard {
    const verificationStatus: PublicVerificationStatus =
      params.publicStatus?.verificationStatus ?? PublicVerificationStatus.NONE;
    const verificationBadgeLabel =
      this.formatVerificationBadgeLabel(verificationStatus);

    const hasAssessment = Boolean(
      params.riskSummary &&
        params.riskSummary.hasAssessment &&
        params.riskSummary.riskLevel,
    );

    const riskLevel: RiskLevel | null =
      (hasAssessment ? params.riskSummary?.riskLevel : null) ??
      params.publicStatus?.riskLevel ??
      null;
    const trendDirection: TrendDirection | null = hasAssessment
      ? (params.riskSummary?.trendDirection ?? null)
      : null;

    let confidenceBand: PublicConfidenceBand | null = null;
    let predictedTimeToBreachMinutes: number | null = null;
    let projectedBreachParameter: WaterParameter | null = null;

    if (
      hasAssessment &&
      params.riskSummary?.riskLevel &&
      params.riskSummary?.trendDirection &&
      params.riskSummary.confidenceScore !== null &&
      params.riskSummary.confidenceScore !== undefined
    ) {
      const projection = this.projectPublicForecastMetrics({
        riskLevel: params.riskSummary.riskLevel,
        trendDirection: params.riskSummary.trendDirection,
        confidenceScore: params.riskSummary.confidenceScore,
        baselineMaturity:
          params.riskSummary.baselineMaturity ?? BaselineMaturity.ESTABLISHED,
        predictedTimeToBreachMinutes:
          params.riskSummary.predictedTimeToBreachMinutes,
        projectedBreachParameter: params.riskSummary.projectedBreachParameter,
      });
      confidenceBand = projection.confidenceBand;
      predictedTimeToBreachMinutes = projection.predictedTimeToBreachMinutes;
      projectedBreachParameter = projection.projectedBreachParameter;
    }

    const localized = this.selectValidatedLocalizedSummary(
      params.riskSummary?.localizedSummaries,
      params.riskSummary?.plainLanguageExplanation ??
        params.publicStatus?.publicGuidance ??
        null,
      params.preferredLanguage,
    );

    const safetyBanner = this.computeSafetyBanner({
      verificationStatus,
      riskLevel,
      degradedSources: params.degradedSources,
    });

    const timestamps: Date[] = [];
    if (params.station.lastSeenAt) {
      timestamps.push(toDate(params.station.lastSeenAt));
    }
    if (params.riskSummary?.evaluatedAt) {
      timestamps.push(toDate(params.riskSummary.evaluatedAt));
    }
    if (params.publicStatus?.lastUpdatedAt) {
      timestamps.push(toDate(params.publicStatus.lastUpdatedAt));
    }
    const lastUpdatedAt =
      timestamps.length > 0
        ? new Date(Math.max(...timestamps.map((d) => d.getTime())))
        : null;

    return {
      stationId: params.station.stationId,
      stationCode: params.station.stationCode,
      name: params.station.name,
      district: params.station.district,
      blockOrUlb: params.station.blockOrUlb,
      villageOrWard: params.station.villageOrWard,
      latitude: params.station.latitude,
      longitude: params.station.longitude,
      sourceType: params.station.sourceType,
      isPrioritySite: params.station.isPrioritySite,
      prioritySiteType: params.station.prioritySiteType,
      operationalStatus: params.station.operationalStatus,
      safetyBanner,
      verificationStatus,
      verificationBadgeLabel,
      riskLevel,
      trendDirection,
      confidenceBand,
      predictedTimeToBreachMinutes,
      projectedBreachParameter,
      summaryLanguage: localized.summaryLanguage,
      isFallbackLanguage: localized.isFallbackLanguage,
      localizedSummary: localized.summaryText,
      lastUpdatedAt,
    };
  }

  composeTrendSeries(params: {
    station: StationProfile;
    telemetryHistory: ValidatedTelemetryHistory;
    riskHistory: StationRiskHistoryDto | null;
    fromTimestamp: Date;
    toTimestamp: Date;
    degradedSources: UpstreamSource[];
    generatedAt: Date;
  }): PublicStationTrendView {
    const seriesMap = new Map<WaterParameter, PublicParameterTrendSeries>();

    for (const limit of params.telemetryHistory.parameterLimits) {
      seriesMap.set(limit.parameterCode, {
        parameterCode: limit.parameterCode,
        unit: limit.unit,
        bisAcceptableMin: limit.bisAcceptableMin ?? null,
        bisAcceptableMax: limit.bisAcceptableMax ?? null,
        bisPermissibleMax: limit.bisPermissibleMax ?? null,
        points: [],
      });
    }

    for (const reading of params.telemetryHistory.readings) {
      let series = seriesMap.get(reading.parameterCode);
      if (!series) {
        series = {
          parameterCode: reading.parameterCode,
          unit: reading.unit,
          bisAcceptableMin: reading.bisAcceptableMin ?? null,
          bisAcceptableMax: reading.bisAcceptableMax ?? null,
          bisPermissibleMax: reading.bisPermissibleMax ?? null,
          points: [],
        };
        seriesMap.set(reading.parameterCode, series);
      }

      const point: TrendDataPoint = {
        recordedAt: toDate(reading.recordedAt),
        value: reading.value,
        bisComplianceStatus: this.classifyBisCompliance(
          reading.value,
          reading.bisAcceptableMin ?? series.bisAcceptableMin,
          reading.bisAcceptableMax ?? series.bisAcceptableMax,
          reading.bisPermissibleMax ?? series.bisPermissibleMax,
        ),
      };
      series.points.push(point);
    }

    const parameterSeries = Array.from(seriesMap.values()).map((series) => ({
      ...series,
      points: series.points.sort(
        (a, b) => a.recordedAt.getTime() - b.recordedAt.getTime(),
      ),
    }));

    // Strict allow-list projection for riskTimeline (strips modelVersionTag, evaluationMode, etc.)
    const riskTimeline: PublicRiskTimelinePoint[] = (
      params.riskHistory?.assessments ?? []
    )
      .map((a) => ({
        evaluatedAt: toDate(a.evaluatedAt),
        telemetryTimestamp: toDate(a.telemetryTimestamp),
        riskLevel: a.riskLevel,
        riskScore: a.riskScore,
        trendDirection: a.trendDirection,
      }))
      .sort((a, b) => a.evaluatedAt.getTime() - b.evaluatedAt.getTime());

    return {
      stationId: params.station.stationId,
      stationCode: params.station.stationCode,
      stationName: params.station.name,
      fromTimestamp: params.fromTimestamp,
      toTimestamp: params.toTimestamp,
      parameterSeries,
      riskTimeline,
      degradedSources: [...params.degradedSources],
      generatedAt: params.generatedAt,
    };
  }

  composeResolvedAdvisory(
    advisory: ResolvedPublicAdvisory,
    preferredLanguage: PublicLanguageCode,
  ): PublicResolvedAdvisoryView {
    const localized = this.selectValidatedLocalizedSummary(
      advisory.localizedAdvisorySummaries,
      advisory.publicAdvisorySummary,
      preferredLanguage,
    );

    return {
      advisoryId: advisory.advisoryId,
      stationId: advisory.stationId,
      stationCode: advisory.stationCode,
      stationName: advisory.stationName,
      verificationStatus: advisory.verificationStatus,
      verificationBadgeLabel: this.formatVerificationBadgeLabel(
        advisory.verificationStatus,
      ),
      peakRiskLevel: advisory.peakRiskLevel,
      openedAt: toDate(advisory.openedAt),
      resolvedAt: toDate(advisory.resolvedAt),
      publicAdvisorySummary:
        localized.summaryText ?? advisory.publicAdvisorySummary,
      summaryLanguage: localized.summaryLanguage,
      isFallbackLanguage: localized.isFallbackLanguage,
      labReferenceNumber: advisory.labReferenceNumber ?? null,
    };
  }
}

// ---------------------------------------------------------------------------
// Open-Data Export Formatter (CSV & JSON)
// ---------------------------------------------------------------------------

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeFileSegment(segment: string): string {
  return segment.replace(/[^A-Za-z0-9_-]/g, "_");
}

export interface FormattedDatasetPayload {
  fileName: string;
  contentPayload: string;
  recordCount: number;
  provenanceSummary: string;
}

export class PublicDatasetFormatter {
  constructor(
    private readonly composer: PublicViewComposer = new PublicViewComposer(),
  ) {}

  formatValidatedMeasurements(params: {
    station: StationProfile;
    history: ValidatedTelemetryHistory;
    format: PublicExportFormat;
    generatedAt: Date;
  }): FormattedDatasetPayload {
    const { station, history, format, generatedAt } = params;
    const fromIso = history.fromTimestamp.toISOString();
    const toIso = history.toTimestamp.toISOString();

    const rows = history.readings
      .map((reading) => {
        const bisStatus = this.composer.classifyBisCompliance(
          reading.value,
          reading.bisAcceptableMin,
          reading.bisAcceptableMax,
          reading.bisPermissibleMax,
        );
        return {
          stationId: station.stationId,
          stationCode: station.stationCode,
          stationName: station.name,
          district: station.district,
          blockOrUlb: station.blockOrUlb,
          parameterCode: reading.parameterCode,
          value: reading.value,
          unit: reading.unit,
          recordedAt: toDate(reading.recordedAt).toISOString(),
          bisAcceptableMin: reading.bisAcceptableMin ?? null,
          bisAcceptableMax: reading.bisAcceptableMax ?? null,
          bisPermissibleMax: reading.bisPermissibleMax ?? null,
          bisComplianceStatus: bisStatus,
        };
      })
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));

    const provenanceSummary =
      `AquaSense Public Water Safety Open Data | Dataset: VALIDATED_MEASUREMENTS | ` +
      `Station: ${station.stationCode} (${station.name}) | ` +
      `Standard: BIS IS 10500:2012 | Window: ${fromIso} to ${toIso} | ` +
      `Quarantined/faulty sensor readings are strictly excluded. ` +
      `AI-Predicted warnings denote early predictive alerts pending lab confirmation; ` +
      `Lab-Confirmed denotes formal BIS IS 10500 laboratory verification.`;

    const ext = format === PublicExportFormat.CSV ? "csv" : "json";
    const fileName = `aquasense-${sanitizeFileSegment(station.stationCode)}-measurements.${ext}`;

    if (format === PublicExportFormat.JSON) {
      const payload = JSON.stringify(
        {
          provenance: {
            source: "AquaSense Public Water Safety Portal",
            datasetType: "VALIDATED_MEASUREMENTS",
            standard: "BIS IS 10500:2012",
            stationId: station.stationId,
            stationCode: station.stationCode,
            stationName: station.name,
            fromTimestamp: fromIso,
            toTimestamp: toIso,
            generatedAt: generatedAt.toISOString(),
            recordCount: rows.length,
            summary: provenanceSummary,
          },
          records: rows,
        },
        null,
        2,
      );
      return {
        fileName,
        contentPayload: payload,
        recordCount: rows.length,
        provenanceSummary,
      };
    }

    const headers = [
      "stationId",
      "stationCode",
      "stationName",
      "district",
      "blockOrUlb",
      "parameterCode",
      "value",
      "unit",
      "recordedAt",
      "bisAcceptableMin",
      "bisAcceptableMax",
      "bisPermissibleMax",
      "bisComplianceStatus",
    ];
    const lines = [
      `# ${provenanceSummary}`,
      headers.join(","),
      ...rows.map((row) =>
        [
          row.stationId,
          row.stationCode,
          row.stationName,
          row.district,
          row.blockOrUlb,
          row.parameterCode,
          row.value,
          row.unit,
          row.recordedAt,
          row.bisAcceptableMin,
          row.bisAcceptableMax,
          row.bisPermissibleMax,
          row.bisComplianceStatus,
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];

    return {
      fileName,
      contentPayload: lines.join("\n"),
      recordCount: rows.length,
      provenanceSummary,
    };
  }

  formatResolvedAdvisories(params: {
    advisories: ResolvedPublicAdvisory[];
    fromTimestamp: Date;
    toTimestamp: Date;
    format: PublicExportFormat;
    generatedAt: Date;
    stationCode?: string | null;
  }): FormattedDatasetPayload {
    const {
      advisories,
      fromTimestamp,
      toTimestamp,
      format,
      generatedAt,
      stationCode,
    } = params;
    const fromIso = fromTimestamp.toISOString();
    const toIso = toTimestamp.toISOString();

    const rows = [...advisories]
      .sort(
        (a, b) =>
          toDate(b.resolvedAt).getTime() - toDate(a.resolvedAt).getTime(),
      )
      .map((adv) => ({
        advisoryId: adv.advisoryId,
        stationId: adv.stationId,
        stationCode: adv.stationCode,
        stationName: adv.stationName,
        verificationStatus: adv.verificationStatus,
        verificationBadgeLabel: this.composer.formatVerificationBadgeLabel(
          adv.verificationStatus,
        ),
        peakRiskLevel: adv.peakRiskLevel,
        openedAt: toDate(adv.openedAt).toISOString(),
        resolvedAt: toDate(adv.resolvedAt).toISOString(),
        publicAdvisorySummary: adv.publicAdvisorySummary,
        labReferenceNumber: adv.labReferenceNumber ?? null,
      }));

    const scopeLabel = stationCode ? `Station: ${stationCode}` : "Scope: All Stations";
    const provenanceSummary =
      `AquaSense Public Water Safety Open Data | Dataset: RESOLVED_ADVISORIES | ` +
      `${scopeLabel} | Standard: BIS IS 10500:2012 | Window: ${fromIso} to ${toIso} | ` +
      `False alarms (CLOSED_FALSE_ALARM) and internal operational logs are strictly excluded. ` +
      `AI_PREDICTED indicates predictive advisories resolved without lab confirmation; ` +
      `LAB_CONFIRMED indicates BIS IS 10500 laboratory-confirmed events.`;

    const ext = format === PublicExportFormat.CSV ? "csv" : "json";
    const scopeSegment = stationCode ? sanitizeFileSegment(stationCode) : "all-stations";
    const fileName = `aquasense-${scopeSegment}-resolved-advisories.${ext}`;

    if (format === PublicExportFormat.JSON) {
      const payload = JSON.stringify(
        {
          provenance: {
            source: "AquaSense Public Water Safety Portal",
            datasetType: "RESOLVED_ADVISORIES",
            standard: "BIS IS 10500:2012",
            stationCode: stationCode ?? null,
            fromTimestamp: fromIso,
            toTimestamp: toIso,
            generatedAt: generatedAt.toISOString(),
            recordCount: rows.length,
            summary: provenanceSummary,
          },
          records: rows,
        },
        null,
        2,
      );
      return {
        fileName,
        contentPayload: payload,
        recordCount: rows.length,
        provenanceSummary,
      };
    }

    const headers = [
      "advisoryId",
      "stationId",
      "stationCode",
      "stationName",
      "verificationStatus",
      "verificationBadgeLabel",
      "peakRiskLevel",
      "openedAt",
      "resolvedAt",
      "publicAdvisorySummary",
      "labReferenceNumber",
    ];
    const lines = [
      `# ${provenanceSummary}`,
      headers.join(","),
      ...rows.map((row) =>
        [
          row.advisoryId,
          row.stationId,
          row.stationCode,
          row.stationName,
          row.verificationStatus,
          row.verificationBadgeLabel,
          row.peakRiskLevel,
          row.openedAt,
          row.resolvedAt,
          row.publicAdvisorySummary,
          row.labReferenceNumber,
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];

    return {
      fileName,
      contentPayload: lines.join("\n"),
      recordCount: rows.length,
      provenanceSummary,
    };
  }
}

export { ContaminationPatternType };
