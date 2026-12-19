import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AnalysisTier,
  BaselineMaturity,
  BisComplianceStatus,
  ContaminationPatternType,
  DeepAnalysisStatus,
  EvaluationMode,
  PrioritySiteType,
  PublicConfidenceBand,
  PublicDatasetType,
  PublicExportFormat,
  PublicLanguageCode,
  PublicSafetyBanner,
  PublicVerificationStatus,
  RecommendationPriority,
  RiskLevel,
  StationOperationalStatus,
  TrendDirection,
  UpstreamSource,
  WaterParameter,
  WaterSourceType,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  RiskAssessmentDetailDto,
  StationRiskHistoryDto,
  StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import type {
  PublicStationSafetyStatus,
  ResolvedPublicAdvisory,
} from "@/modules/incident-alert";
import type {
  LatestValidatedTelemetry,
  StationProfile,
  StationSummary,
  ValidatedTelemetryHistory,
} from "@/modules/station-telemetry";
import {
  PublicPortalController,
  PublicReadCacheRepository,
  PublicViewComposer,
  resetPublicPortalStore,
  type PublicRiskPort,
  type PublicStatusPort,
  type PublicTelemetryPort,
} from "../index";

const STATION_A_ID = "11111111-1111-4111-8111-111111111111";
const STATION_B_ID = "22222222-2222-4222-8222-222222222222";
const STATION_C_ID = "33333333-3333-4333-8333-333333333333";
const ASSESSMENT_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADVISORY_1_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ADVISORY_2_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const NOW = new Date("2026-07-15T10:00:00.000Z");

function makeStationProfile(
  overrides: Partial<StationProfile> = {},
): StationProfile {
  return {
    stationId: STATION_A_ID,
    stationCode: "WQMS-KA-BLR-014",
    name: "Jayanagar Primary School Overhead Tank",
    district: "Bengaluru Urban",
    blockOrUlb: "BBMP South",
    villageOrWard: "Ward 153",
    latitude: 12.925,
    longitude: 77.5938,
    sourceType: WaterSourceType.OVERHEAD_TANK,
    isPrioritySite: true,
    prioritySiteType: PrioritySiteType.SCHOOL,
    operationalStatus: StationOperationalStatus.ACTIVE,
    lastSeenAt: new Date("2026-07-15T09:55:00.000Z"),
    expectedReportingIntervalMinutes: 15,
    parameterLimits: [
      {
        parameterCode: WaterParameter.PH,
        unit: "pH",
        bisAcceptableMin: 6.5,
        bisAcceptableMax: 8.5,
        bisPermissibleMax: null,
        physicalMin: 0,
        physicalMax: 14,
        flatlineWindowCount: 4,
      },
      {
        parameterCode: WaterParameter.TURBIDITY,
        unit: "NTU",
        bisAcceptableMin: null,
        bisAcceptableMax: 1,
        bisPermissibleMax: 5,
        physicalMin: 0,
        physicalMax: 1000,
        flatlineWindowCount: 4,
      },
      {
        parameterCode: WaterParameter.TEMPERATURE,
        unit: "°C",
        bisAcceptableMin: null,
        bisAcceptableMax: null,
        bisPermissibleMax: null,
        physicalMin: 0,
        physicalMax: 60,
        flatlineWindowCount: 4,
      },
    ],
    ...overrides,
  };
}

function makeLatestTelemetry(
  overrides: Partial<LatestValidatedTelemetry> = {},
): LatestValidatedTelemetry {
  return {
    stationId: STATION_A_ID,
    stationCode: "WQMS-KA-BLR-014",
    lastValidatedAt: new Date("2026-07-15T09:55:00.000Z"),
    readings: [
      {
        parameterCode: WaterParameter.PH,
        value: 7.2,
        unit: "pH",
        recordedAt: new Date("2026-07-15T09:55:00.000Z"),
        bisAcceptableMin: 6.5,
        bisAcceptableMax: 8.5,
        bisPermissibleMax: null,
      },
      {
        parameterCode: WaterParameter.TURBIDITY,
        value: 0.8,
        unit: "NTU",
        recordedAt: new Date("2026-07-15T09:55:00.000Z"),
        bisAcceptableMin: null,
        bisAcceptableMax: 1,
        bisPermissibleMax: 5,
      },
      {
        parameterCode: WaterParameter.TEMPERATURE,
        value: 26.5,
        unit: "°C",
        recordedAt: new Date("2026-07-15T09:55:00.000Z"),
        bisAcceptableMin: null,
        bisAcceptableMax: null,
        bisPermissibleMax: null,
      },
    ],
    ...overrides,
  };
}

function makeRiskAssessment(
  overrides: Partial<RiskAssessmentDetailDto> = {},
): RiskAssessmentDetailDto {
  return {
    assessmentId: ASSESSMENT_A_ID,
    stationId: STATION_A_ID,
    stationCode: "WQMS-KA-BLR-014",
    evaluatedAt: "2026-07-15T09:56:00.000Z",
    telemetryTimestamp: "2026-07-15T09:55:00.000Z",
    riskLevel: RiskLevel.HIGH,
    riskScore: 78,
    trendDirection: TrendDirection.RAPIDLY_WORSENING,
    baselineMaturity: BaselineMaturity.ESTABLISHED,
    warningCriteriaMet: true,
    detectedPatternType: ContaminationPatternType.MICROBIAL_RUNOFF,
    predictedTimeToBreachMinutes: 45,
    projectedBreachParameter: WaterParameter.TURBIDITY,
    confidenceScore: 0.86,
    modelVersionId: "model-v2-internal-id",
    modelVersionTag: "cri-xgb-v2.3.1",
    evaluationMode: EvaluationMode.ML_PRIMARY,
    analysisTier: AnalysisTier.SYSTEM_1_FAST,
    safetyFloorOverrideApplied: false,
    deepAnalysisStatus: DeepAnalysisStatus.COMPLETED,
    plainLanguageExplanation:
      "Turbidity is rising rapidly after rainfall; boil drinking water as a precaution.",
    localizedSummaries: [
      {
        languageCode: PublicLanguageCode.EN,
        summaryText:
          "Turbidity is rising rapidly after rainfall; boil drinking water as a precaution.",
        templateValidated: true,
      },
      {
        languageCode: PublicLanguageCode.HI,
        summaryText:
          "वर्षा के बाद पानी में गंदलापन तेजी से बढ़ रहा है; सावधानी के तौर पर पानी उबालकर पिएं।",
        templateValidated: true,
      },
      {
        languageCode: PublicLanguageCode.TA,
        summaryText: "UNVALIDATED_DRAFT_TAMIL_TEXT",
        templateValidated: false,
      },
    ],
    parameterDeviations: [],
    recommendedLabTests: [
      {
        testCode: "BIS-ECOLI",
        testName: "E. coli & Thermotolerant Coliforms",
        priority: RecommendationPriority.IMMEDIATE,
        rationale: "Internal lab triage rationale",
      },
    ],
    recommendedActions: [
      {
        actionCategory: "TREATMENT_ADJUSTMENT",
        instruction: "Increase chlorination dosing to 2.5 mg/L at WTP inlet.",
        priority: RecommendationPriority.IMMEDIATE,
      },
    ],
    deepAnalysisEnrichment: {
      enrichmentId: "enrich-1",
      assessmentId: ASSESSMENT_A_ID,
      stationId: STATION_A_ID,
      status: DeepAnalysisStatus.COMPLETED,
      rootCauseHypotheses: [
        {
          hypothesisCode: "STORM_SEWER_INGRESS",
          description: "Suspected upstream stormwater cross-connection",
          supportingEvidence: ["turbidity_spike"],
          likelihoodScore: 0.82,
        },
      ],
      correlatedStationIds: [STATION_B_ID],
      regionalCorrelationSummary: "Correlated with upstream river intake.",
      enrichedExplanation: "Internal System-2 diagnostic note.",
      refinedSopGuidance: [
        {
          actionCategory: "CONTAINMENT_ISOLATION",
          instruction: "Isolate sector 4 valve immediately.",
          priority: RecommendationPriority.IMMEDIATE,
        },
      ],
      analysisModelTag: "system2-reasoner-v1",
      requestedAt: "2026-07-15T09:56:05.000Z",
      completedAt: "2026-07-15T09:56:15.000Z",
    },
    ...overrides,
  };
}

function makePublicStatus(
  overrides: Partial<PublicStationSafetyStatus> = {},
): PublicStationSafetyStatus {
  return {
    stationId: STATION_A_ID,
    hasActiveIncident: false,
    activeIncidentId: null,
    verificationStatus: PublicVerificationStatus.NONE,
    riskLevel: null,
    publicGuidance: null,
    localizedPublicGuidance: null,
    lastUpdatedAt: new Date("2026-07-15T09:57:00.000Z"),
    ...overrides,
  };
}

function createMockPorts() {
  const stations: StationSummary[] = [
    makeStationProfile({ stationId: STATION_A_ID, stationCode: "WQMS-A" }),
    makeStationProfile({
      stationId: STATION_B_ID,
      stationCode: "WQMS-B",
      name: "Koramangala Borewell",
      sourceType: WaterSourceType.BOREWELL,
      isPrioritySite: false,
      prioritySiteType: PrioritySiteType.NONE,
    }),
    makeStationProfile({
      stationId: STATION_C_ID,
      stationCode: "WQMS-C",
      name: "Whitefield Community Tank",
    }),
  ];

  const telemetryPort: PublicTelemetryPort = {
    listStations: vi.fn(async () => stations),
    getStationMetadata: vi.fn(async (stationId: string) => {
      const found = stations.find((s) => s.stationId === stationId);
      if (!found) {
        throw new AppError("STATION_NOT_FOUND", "Station not found.", 404);
      }
      return makeStationProfile(found);
    }),
    getLatestValidatedReadings: vi.fn(async (stationId: string) =>
      makeLatestTelemetry({ stationId }),
    ),
    getValidatedTelemetryHistory: vi.fn(
      async (input): Promise<ValidatedTelemetryHistory> => ({
        stationId: input.stationId,
        stationCode: "WQMS-A",
        fromTimestamp: new Date(input.fromTimestamp),
        toTimestamp: new Date(input.toTimestamp),
        parameterLimits: makeStationProfile().parameterLimits,
        readings: [
          {
            parameterCode: WaterParameter.PH,
            value: 7.1,
            unit: "pH",
            recordedAt: new Date("2026-07-14T10:00:00.000Z"),
            bisAcceptableMin: 6.5,
            bisAcceptableMax: 8.5,
            bisPermissibleMax: null,
          },
          {
            parameterCode: WaterParameter.TURBIDITY,
            value: 3.2,
            unit: "NTU",
            recordedAt: new Date("2026-07-14T10:00:00.000Z"),
            bisAcceptableMin: null,
            bisAcceptableMax: 1,
            bisPermissibleMax: 5,
          },
          {
            parameterCode: WaterParameter.TURBIDITY,
            value: 6.4,
            unit: "NTU",
            recordedAt: new Date("2026-07-15T09:00:00.000Z"),
            bisAcceptableMin: null,
            bisAcceptableMax: 1,
            bisPermissibleMax: 5,
          },
        ],
      }),
    ),
  };

  const riskPort: PublicRiskPort = {
    getLatestRiskAssessment: vi.fn(async () => makeRiskAssessment()),
    getMultiStationRiskSummary: vi.fn(
      async (): Promise<StationRiskSummaryDto[]> => [
        {
          stationId: STATION_A_ID,
          hasAssessment: true,
          latestAssessmentId: ASSESSMENT_A_ID,
          riskLevel: RiskLevel.LOW,
          riskScore: 12,
          trendDirection: TrendDirection.STABLE,
          warningCriteriaMet: false,
          detectedPatternType: ContaminationPatternType.NONE,
          predictedTimeToBreachMinutes: 120,
          projectedBreachParameter: WaterParameter.TURBIDITY,
          confidenceScore: 0.9,
          baselineMaturity: BaselineMaturity.ESTABLISHED,
          plainLanguageExplanation: "Water quality is within safe BIS limits.",
          localizedSummaries: [
            {
              languageCode: PublicLanguageCode.HI,
              summaryText: "पानी की गुणवत्ता सुरक्षित बीआईएस सीमा के भीतर है।",
              templateValidated: true,
            },
          ],
          evaluatedAt: "2026-07-15T09:56:00.000Z",
        },
        {
          stationId: STATION_B_ID,
          hasAssessment: true,
          latestAssessmentId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          riskLevel: RiskLevel.HIGH,
          riskScore: 81,
          trendDirection: TrendDirection.WORSENING,
          warningCriteriaMet: true,
          detectedPatternType: ContaminationPatternType.MICROBIAL_RUNOFF,
          predictedTimeToBreachMinutes: 35,
          projectedBreachParameter: WaterParameter.TURBIDITY,
          confidenceScore: 0.85,
          baselineMaturity: BaselineMaturity.ESTABLISHED,
          plainLanguageExplanation: "Elevated turbidity trend detected.",
          evaluatedAt: "2026-07-15T09:56:00.000Z",
        },
        {
          stationId: STATION_C_ID,
          hasAssessment: true,
          latestAssessmentId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          riskLevel: RiskLevel.CRITICAL,
          riskScore: 95,
          trendDirection: TrendDirection.RAPIDLY_WORSENING,
          warningCriteriaMet: true,
          detectedPatternType:
            ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE,
          predictedTimeToBreachMinutes: 0,
          projectedBreachParameter: WaterParameter.PH,
          confidenceScore: 0.91,
          baselineMaturity: BaselineMaturity.ESTABLISHED,
          plainLanguageExplanation: "Confirmed contamination detected.",
          evaluatedAt: "2026-07-15T09:56:00.000Z",
        },
      ],
    ),
    getStationRiskHistory: vi.fn(
      async (stationId, fromTimestamp, toTimestamp): Promise<StationRiskHistoryDto> => ({
        stationId,
        fromTimestamp,
        toTimestamp,
        assessments: [
          {
            assessmentId: ASSESSMENT_A_ID,
            evaluatedAt: "2026-07-15T09:00:00.000Z",
            telemetryTimestamp: "2026-07-15T08:55:00.000Z",
            riskLevel: RiskLevel.MODERATE,
            riskScore: 54,
            trendDirection: TrendDirection.WORSENING,
            warningCriteriaMet: true,
            detectedPatternType: ContaminationPatternType.MICROBIAL_RUNOFF,
            confidenceScore: 0.8,
            modelVersionTag: "cri-xgb-v2.3.1",
            evaluationMode: EvaluationMode.ML_PRIMARY,
            safetyFloorOverrideApplied: false,
            deepAnalysisStatus: DeepAnalysisStatus.NOT_REQUIRED,
          },
        ],
      }),
    ),
  };

  const statusPort: PublicStatusPort = {
    getPublicStationStatus: vi.fn(async () => makePublicStatus()),
    getMultiStationPublicStatus: vi.fn(
      async (): Promise<PublicStationSafetyStatus[]> => [
        makePublicStatus({
          stationId: STATION_A_ID,
          verificationStatus: PublicVerificationStatus.NONE,
        }),
        makePublicStatus({
          stationId: STATION_B_ID,
          hasActiveIncident: true,
          activeIncidentId: "inc-b",
          verificationStatus: PublicVerificationStatus.AI_PREDICTED,
          riskLevel: RiskLevel.HIGH,
          publicGuidance: "Boil water before drinking.",
        }),
        makePublicStatus({
          stationId: STATION_C_ID,
          hasActiveIncident: true,
          activeIncidentId: "inc-c",
          verificationStatus: PublicVerificationStatus.LAB_CONFIRMED,
          riskLevel: RiskLevel.CRITICAL,
          publicGuidance: "Do not consume water; alternate supply arranged.",
        }),
      ],
    ),
    listResolvedPublicAdvisories: vi.fn(
      async (): Promise<ResolvedPublicAdvisory[]> => [
        {
          advisoryId: ADVISORY_1_ID,
          stationId: STATION_A_ID,
          stationCode: "WQMS-A",
          stationName: "Jayanagar Primary School Overhead Tank",
          verificationStatus: "AI_PREDICTED",
          peakRiskLevel: RiskLevel.HIGH,
          openedAt: new Date("2026-07-10T06:00:00.000Z"),
          resolvedAt: new Date("2026-07-10T18:00:00.000Z"),
          publicAdvisorySummary:
            "Temporary turbidity spike cleared after tank flushing.",
          localizedAdvisorySummaries: [
            {
              languageCode: PublicLanguageCode.HI,
              text: "टंकी की सफाई के बाद अस्थायी गंदलापन दूर हो गया।",
              templateValidated: true,
            },
          ],
          labReferenceNumber: null,
        },
        {
          advisoryId: ADVISORY_2_ID,
          stationId: STATION_C_ID,
          stationCode: "WQMS-C",
          stationName: "Whitefield Community Tank",
          verificationStatus: "LAB_CONFIRMED",
          peakRiskLevel: RiskLevel.CRITICAL,
          openedAt: new Date("2026-07-12T04:00:00.000Z"),
          resolvedAt: new Date("2026-07-13T12:00:00.000Z"),
          publicAdvisorySummary:
            "Lab-confirmed microbial event remediated and verified safe.",
          localizedAdvisorySummaries: null,
          labReferenceNumber: "BIS-LAB-2026-0091",
        },
      ],
    ),
  };

  return { telemetryPort, riskPort, statusPort };
}

describe("Public Water Safety Portal (v2.0)", () => {
  beforeEach(() => {
    resetPublicPortalStore();
  });

  // -------------------------------------------------------------------------
  // 1. Login-Free Search & Overview with PublicSafetyBanner
  // -------------------------------------------------------------------------

  it("supports login-free station search with SAFE, AI-Predicted, and Lab-Confirmed banners", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    const result = await controller.searchPublicStations({}, NOW);
    expect(result.totalCount).toBe(3);
    expect(result.degradedSources).toEqual([]);

    const cardA = result.stations.find((s) => s.stationId === STATION_A_ID)!;
    expect(cardA.safetyBanner).toBe(PublicSafetyBanner.SAFE);
    expect(cardA.verificationStatus).toBe(PublicVerificationStatus.NONE);
    expect(cardA.verificationBadgeLabel).toBe("No Active Advisory");
    // LOW + STABLE suppresses time-to-breach even though upstream returned 120
    expect(cardA.predictedTimeToBreachMinutes).toBeNull();
    expect(cardA.projectedBreachParameter).toBeNull();

    const cardB = result.stations.find((s) => s.stationId === STATION_B_ID)!;
    expect(cardB.safetyBanner).toBe(PublicSafetyBanner.ADVISORY_AI_PREDICTED);
    expect(cardB.verificationStatus).toBe(
      PublicVerificationStatus.AI_PREDICTED,
    );
    expect(cardB.verificationBadgeLabel).toContain("AI-Predicted");
    // HIGH + WORSENING + HIGH confidence exposes time-to-breach
    expect(cardB.confidenceBand).toBe(PublicConfidenceBand.HIGH);
    expect(cardB.predictedTimeToBreachMinutes).toBe(35);
    expect(cardB.projectedBreachParameter).toBe(WaterParameter.TURBIDITY);

    const cardC = result.stations.find((s) => s.stationId === STATION_C_ID)!;
    expect(cardC.safetyBanner).toBe(PublicSafetyBanner.CONFIRMED_CONTAMINATION);
    expect(cardC.verificationStatus).toBe(
      PublicVerificationStatus.LAB_CONFIRMED,
    );
    expect(cardC.verificationBadgeLabel).toContain("Lab-Confirmed");
    expect(cardC.predictedTimeToBreachMinutes).toBe(0);
    expect(cardC.projectedBreachParameter).toBe(WaterParameter.PH);

    // Filter by verificationStatusFilter
    const labOnly = await controller.searchPublicStations(
      { verificationStatusFilter: PublicVerificationStatus.LAB_CONFIRMED },
      NOW,
    );
    expect(labOnly.totalCount).toBe(1);
    expect(labOnly.stations[0]?.stationId).toBe(STATION_C_ID);
  });

  it("computes SAFE, ADVISORY_AI_PREDICTED, CONFIRMED_CONTAMINATION, and DATA_UNAVAILABLE banners on overview", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    // SAFE overview (LOW risk, acceptable readings, no active incident)
    vi.mocked(ports.riskPort.getLatestRiskAssessment).mockResolvedValueOnce(
      makeRiskAssessment({
        riskLevel: RiskLevel.LOW,
        riskScore: 15,
        trendDirection: TrendDirection.STABLE,
      }),
    );
    const safeOverview = await controller.getPublicStationOverview(
      { stationId: STATION_A_ID },
      NOW,
    );
    expect(safeOverview.safetyBanner).toBe(PublicSafetyBanner.SAFE);
    expect(safeOverview.latestReadings).toHaveLength(3);
    expect(
      safeOverview.latestReadings.find(
        (r) => r.parameterCode === WaterParameter.PH,
      )?.bisComplianceStatus,
    ).toBe(BisComplianceStatus.WITHIN_ACCEPTABLE);
    expect(
      safeOverview.latestReadings.find(
        (r) => r.parameterCode === WaterParameter.TEMPERATURE,
      )?.bisComplianceStatus,
    ).toBe(BisComplianceStatus.NO_BIS_LIMIT);

    // Reset cache for next status test
    resetPublicPortalStore();

    // AI-Predicted overview
    vi.mocked(ports.statusPort.getPublicStationStatus).mockResolvedValueOnce(
      makePublicStatus({
        hasActiveIncident: true,
        activeIncidentId: "inc-ai",
        verificationStatus: PublicVerificationStatus.AI_PREDICTED,
        riskLevel: RiskLevel.HIGH,
        publicGuidance: "Boil water before consumption.",
      }),
    );
    const aiOverview = await controller.getPublicStationOverview(
      STATION_A_ID,
      NOW,
    );
    expect(aiOverview.safetyBanner).toBe(
      PublicSafetyBanner.ADVISORY_AI_PREDICTED,
    );
    expect(aiOverview.verificationBadgeLabel).toContain("AI-Predicted");
    expect(aiOverview.publicGuidance).toBe("Boil water before consumption.");

    resetPublicPortalStore();

    // Lab-Confirmed overview
    vi.mocked(ports.statusPort.getPublicStationStatus).mockResolvedValueOnce(
      makePublicStatus({
        hasActiveIncident: true,
        activeIncidentId: "inc-lab",
        verificationStatus: PublicVerificationStatus.LAB_CONFIRMED,
        riskLevel: RiskLevel.CRITICAL,
        publicGuidance: "Do not drink water.",
      }),
    );
    const labOverview = await controller.getPublicStationOverview(
      STATION_A_ID,
      NOW,
    );
    expect(labOverview.safetyBanner).toBe(
      PublicSafetyBanner.CONFIRMED_CONTAMINATION,
    );
    expect(labOverview.verificationBadgeLabel).toContain("Lab-Confirmed");

    resetPublicPortalStore();

    // Newly registered station with no readings & no risk assessment -> DATA_UNAVAILABLE (never SAFE!)
    vi.mocked(
      ports.telemetryPort.getLatestValidatedReadings,
    ).mockResolvedValueOnce({
      stationId: STATION_A_ID,
      stationCode: "WQMS-A",
      lastValidatedAt: null,
      readings: [],
    });
    vi.mocked(ports.riskPort.getLatestRiskAssessment).mockRejectedValueOnce(
      new AppError("RISK_ASSESSMENT_NOT_FOUND", "No assessment yet", 404),
    );
    const emptyOverview = await controller.getPublicStationOverview(
      STATION_A_ID,
      NOW,
    );
    expect(emptyOverview.safetyBanner).toBe(
      PublicSafetyBanner.DATA_UNAVAILABLE,
    );
    expect(emptyOverview.riskPrediction).toBeNull();
    expect(emptyOverview.degradedSources).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // 2. Confidence-Gated Time-to-Breach Projection
  // -------------------------------------------------------------------------

  it("suppresses predictedTimeToBreachMinutes on LOW risk, STABLE/IMPROVING trends, or LOW_PROVISIONAL confidence, and shows it on worsening HIGH/CRITICAL with HIGH confidence", () => {
    const composer = new PublicViewComposer();

    // Suppressed on LOW risk
    const lowRisk = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.LOW,
      trendDirection: TrendDirection.WORSENING,
      confidenceScore: 0.92,
      baselineMaturity: BaselineMaturity.ESTABLISHED,
      predictedTimeToBreachMinutes: 60,
      projectedBreachParameter: WaterParameter.TURBIDITY,
    });
    expect(lowRisk.confidenceBand).toBe(PublicConfidenceBand.HIGH);
    expect(lowRisk.predictedTimeToBreachMinutes).toBeNull();
    expect(lowRisk.projectedBreachParameter).toBeNull();

    // Suppressed on STABLE trend
    const stableTrend = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.HIGH,
      trendDirection: TrendDirection.STABLE,
      confidenceScore: 0.9,
      baselineMaturity: BaselineMaturity.ESTABLISHED,
      predictedTimeToBreachMinutes: 40,
      projectedBreachParameter: WaterParameter.TURBIDITY,
    });
    expect(stableTrend.predictedTimeToBreachMinutes).toBeNull();
    expect(stableTrend.projectedBreachParameter).toBeNull();

    // Suppressed on PROVISIONAL baseline -> LOW_PROVISIONAL
    const provisional = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.CRITICAL,
      trendDirection: TrendDirection.RAPIDLY_WORSENING,
      confidenceScore: 0.95,
      baselineMaturity: BaselineMaturity.PROVISIONAL,
      predictedTimeToBreachMinutes: 25,
      projectedBreachParameter: WaterParameter.PH,
    });
    expect(provisional.confidenceBand).toBe(
      PublicConfidenceBand.LOW_PROVISIONAL,
    );
    expect(provisional.predictedTimeToBreachMinutes).toBeNull();
    expect(provisional.projectedBreachParameter).toBeNull();

    // Suppressed on low confidenceScore -> LOW_PROVISIONAL
    const lowConfidence = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.HIGH,
      trendDirection: TrendDirection.WORSENING,
      confidenceScore: 0.42,
      baselineMaturity: BaselineMaturity.ESTABLISHED,
      predictedTimeToBreachMinutes: 30,
      projectedBreachParameter: WaterParameter.TURBIDITY,
    });
    expect(lowConfidence.confidenceBand).toBe(
      PublicConfidenceBand.LOW_PROVISIONAL,
    );
    expect(lowConfidence.predictedTimeToBreachMinutes).toBeNull();
    expect(lowConfidence.projectedBreachParameter).toBeNull();

    // Shown on worsening HIGH with HIGH confidence
    const highWorsening = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.HIGH,
      trendDirection: TrendDirection.WORSENING,
      confidenceScore: 0.85,
      baselineMaturity: BaselineMaturity.ESTABLISHED,
      predictedTimeToBreachMinutes: 45,
      projectedBreachParameter: WaterParameter.TURBIDITY,
    });
    expect(highWorsening.confidenceBand).toBe(PublicConfidenceBand.HIGH);
    expect(highWorsening.predictedTimeToBreachMinutes).toBe(45);
    expect(highWorsening.projectedBreachParameter).toBe(
      WaterParameter.TURBIDITY,
    );

    // Shown on rapidly worsening CRITICAL with MODERATE confidence
    const criticalRapid = composer.projectPublicForecastMetrics({
      riskLevel: RiskLevel.CRITICAL,
      trendDirection: TrendDirection.RAPIDLY_WORSENING,
      confidenceScore: 0.65,
      baselineMaturity: BaselineMaturity.ESTABLISHED,
      predictedTimeToBreachMinutes: 15,
      projectedBreachParameter: WaterParameter.PH,
    });
    expect(criticalRapid.confidenceBand).toBe(PublicConfidenceBand.MODERATE);
    expect(criticalRapid.predictedTimeToBreachMinutes).toBe(15);
    expect(criticalRapid.projectedBreachParameter).toBe(WaterParameter.PH);
  });

  // -------------------------------------------------------------------------
  // 3. Regional Language Selection, Deterministic EN Fallback & Validation
  // -------------------------------------------------------------------------

  it("uses validated Hindi summary when preferredLanguage=HI, falls back to EN when missing or unvalidated, and rejects invalid language codes", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    // Validated HI summary present
    const hiOverview = await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.HI },
      NOW,
    );
    expect(hiOverview.summaryLanguage).toBe(PublicLanguageCode.HI);
    expect(hiOverview.isFallbackLanguage).toBe(false);
    expect(hiOverview.riskPrediction?.summaryLanguage).toBe(
      PublicLanguageCode.HI,
    );
    expect(hiOverview.riskPrediction?.isFallbackLanguage).toBe(false);
    expect(hiOverview.riskPrediction?.plainLanguageExplanation).toContain(
      "गंदलापन",
    );

    // TA summary exists in fixture but has templateValidated = false -> deterministic EN fallback
    const taOverview = await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.TA },
      NOW,
    );
    expect(taOverview.summaryLanguage).toBe(PublicLanguageCode.EN);
    expect(taOverview.isFallbackLanguage).toBe(true);
    expect(taOverview.riskPrediction?.plainLanguageExplanation).not.toContain(
      "UNVALIDATED_DRAFT_TAMIL_TEXT",
    );
    expect(taOverview.riskPrediction?.plainLanguageExplanation).toContain(
      "Turbidity is rising rapidly",
    );

    // KN summary absent -> deterministic EN fallback
    const knOverview = await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.KN },
      NOW,
    );
    expect(knOverview.summaryLanguage).toBe(PublicLanguageCode.EN);
    expect(knOverview.isFallbackLanguage).toBe(true);

    // Invalid language code -> INVALID_INPUT
    await expect(
      controller.getPublicStationOverview(
        {
          stationId: STATION_A_ID,
          preferredLanguage: "FR" as PublicLanguageCode,
        },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    await expect(
      controller.searchPublicStations(
        { preferredLanguage: "DE" as PublicLanguageCode },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  // -------------------------------------------------------------------------
  // 4. Strict Sanitization: Strips System-2 & Internal Operator Fields
  // -------------------------------------------------------------------------

  it("strictly strips System-2 diagnostics, model tags, and operator playbooks, and always calls getLatestRiskAssessment with includeDeepAnalysis=false", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    const overview = await controller.getPublicStationOverview(
      STATION_A_ID,
      NOW,
    );

    // Verify includeDeepAnalysis = false was enforced at the boundary
    expect(ports.riskPort.getLatestRiskAssessment).toHaveBeenCalledWith(
      STATION_A_ID,
      false,
    );

    const risk = overview.riskPrediction as unknown as Record<string, unknown>;
    expect(risk).toBeDefined();

    // Forbidden internal / System-2 keys MUST NOT exist on PublicRiskSummary
    const forbiddenKeys = [
      "recommendedActions",
      "recommendedLabTests",
      "rootCauseHypotheses",
      "correlatedStationIds",
      "regionalCorrelationSummary",
      "enrichedExplanation",
      "refinedSopGuidance",
      "analysisModelTag",
      "deepAnalysisEnrichment",
      "modelVersionId",
      "modelVersionTag",
      "evaluationMode",
      "analysisTier",
      "deepAnalysisStatus",
      "safetyFloorOverrideApplied",
      "parameterDeviations",
    ];
    for (const key of forbiddenKeys) {
      expect(risk).not.toHaveProperty(key);
    }

    // Double-check serialized JSON contains none of the internal strings
    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain("STORM_SEWER_INGRESS");
    expect(serialized).not.toContain("cri-xgb-v2.3.1");
    expect(serialized).not.toContain("Increase chlorination dosing");
    expect(serialized).not.toContain("BIS-ECOLI");
    expect(serialized).not.toContain("Isolate sector 4 valve");
  });

  // -------------------------------------------------------------------------
  // 5. Language-Partitioned Cache, Stale Fallback & Partial Degradation
  // -------------------------------------------------------------------------

  it("serves language-partitioned cache hits and falls back to stale cache when telemetry service is temporarily unavailable", async () => {
    const ports = createMockPorts();
    const cacheRepository = new PublicReadCacheRepository(undefined, {
      defaultTtlMs: 30_000,
      defaultStaleWindowMs: 120_000,
    });
    const controller = new PublicPortalController({
      ...ports,
      cacheRepository,
    });

    // First call populates EN cache
    await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.EN },
      NOW,
    );
    expect(ports.telemetryPort.getStationMetadata).toHaveBeenCalledTimes(1);

    // Second call within TTL hits cache
    await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.EN },
      new Date(NOW.getTime() + 10_000),
    );
    expect(ports.telemetryPort.getStationMetadata).toHaveBeenCalledTimes(1);

    // After TTL expires, simulate telemetry outage -> serves stale EN snapshot with STATION_TELEMETRY degraded
    vi.mocked(ports.telemetryPort.getStationMetadata).mockRejectedValueOnce(
      new Error("connection refused"),
    );
    const staleOverview = await controller.getPublicStationOverview(
      { stationId: STATION_A_ID, preferredLanguage: PublicLanguageCode.MR },
      new Date(NOW.getTime() + 60_000),
    );
    expect(staleOverview.degradedSources).toContain(
      UpstreamSource.STATION_TELEMETRY,
    );
    expect(staleOverview.summaryLanguage).toBe(PublicLanguageCode.EN);
    expect(staleOverview.isFallbackLanguage).toBe(true);
  });

  it("degrades gracefully without false SAFE banner when PUBLIC_STATUS is unavailable", async () => {
    const ports = createMockPorts();
    vi.mocked(ports.statusPort.getPublicStationStatus).mockRejectedValueOnce(
      new Error("incident service timeout"),
    );
    vi.mocked(ports.riskPort.getLatestRiskAssessment).mockResolvedValueOnce(
      makeRiskAssessment({
        riskLevel: RiskLevel.LOW,
        riskScore: 10,
        trendDirection: TrendDirection.STABLE,
      }),
    );

    const controller = new PublicPortalController(ports);
    const overview = await controller.getPublicStationOverview(
      STATION_A_ID,
      NOW,
    );
    expect(overview.degradedSources).toContain(UpstreamSource.PUBLIC_STATUS);
    // Must NEVER display SAFE when active advisory status cannot be confirmed
    expect(overview.safetyBanner).toBe(PublicSafetyBanner.DATA_UNAVAILABLE);
  });

  // -------------------------------------------------------------------------
  // 6. Trends & Resolved Advisories
  // -------------------------------------------------------------------------

  it("composes historical trends with BIS IS 10500 compliance and strips internal model tags from riskTimeline", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    const trends = await controller.getPublicStationTrends(
      {
        stationId: STATION_A_ID,
        fromTimestamp: new Date("2026-07-14T00:00:00.000Z"),
        toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
      },
      NOW,
    );

    const turbiditySeries = trends.parameterSeries.find(
      (s) => s.parameterCode === WaterParameter.TURBIDITY,
    )!;
    expect(turbiditySeries.points).toHaveLength(2);
    expect(turbiditySeries.points[0]?.bisComplianceStatus).toBe(
      BisComplianceStatus.WITHIN_PERMISSIBLE,
    );
    expect(turbiditySeries.points[1]?.bisComplianceStatus).toBe(
      BisComplianceStatus.EXCEEDS_PERMISSIBLE,
    );

    expect(trends.riskTimeline).toHaveLength(1);
    expect(trends.riskTimeline[0]).not.toHaveProperty("modelVersionTag");
    expect(trends.riskTimeline[0]).not.toHaveProperty("evaluationMode");
  });

  it("lists resolved public advisories sorted by resolvedAt desc with regional language fallback", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    const result = await controller.listPublicResolvedAdvisories(
      { preferredLanguage: PublicLanguageCode.HI },
      NOW,
    );
    expect(result.totalCount).toBe(2);

    // Most recently resolved first (ADVISORY_2 resolved July 13 > ADVISORY_1 resolved July 10)
    const first = result.advisories[0]!;
    expect(first.advisoryId).toBe(ADVISORY_2_ID);
    expect(first.verificationStatus).toBe("LAB_CONFIRMED");
    expect(first.labReferenceNumber).toBe("BIS-LAB-2026-0091");
    expect(first.summaryLanguage).toBe(PublicLanguageCode.EN);
    expect(first.isFallbackLanguage).toBe(true);

    const second = result.advisories[1]!;
    expect(second.advisoryId).toBe(ADVISORY_1_ID);
    expect(second.verificationStatus).toBe("AI_PREDICTED");
    expect(second.summaryLanguage).toBe(PublicLanguageCode.HI);
    expect(second.isFallbackLanguage).toBe(false);
    expect(second.publicAdvisorySummary).toContain("टंकी की सफाई");
  });

  // -------------------------------------------------------------------------
  // 7. Public Open-Data Downloads (CSV & JSON) & Deduplication
  // -------------------------------------------------------------------------

  it("generates and serves CSV & JSON public measurement and advisory datasets with fingerprint deduplication", async () => {
    const ports = createMockPorts();
    const controller = new PublicPortalController(ports);

    // 1. Validated Measurements CSV
    const csvSummary = await controller.requestPublicDatasetDownload(
      {
        datasetType: PublicDatasetType.VALIDATED_MEASUREMENTS,
        format: PublicExportFormat.CSV,
        stationId: STATION_A_ID,
        fromTimestamp: new Date("2026-07-14T00:00:00.000Z"),
        toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
      },
      NOW,
    );
    expect(csvSummary.recordCount).toBe(3);

    // Identical request returns deduplicated downloadId without re-querying upstream
    const dedupSummary = await controller.requestPublicDatasetDownload(
      {
        datasetType: PublicDatasetType.VALIDATED_MEASUREMENTS,
        format: PublicExportFormat.CSV,
        stationId: STATION_A_ID,
        fromTimestamp: new Date("2026-07-14T00:00:00.000Z"),
        toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
      },
      new Date(NOW.getTime() + 5_000),
    );
    expect(dedupSummary.downloadId).toBe(csvSummary.downloadId);
    expect(
      ports.telemetryPort.getValidatedTelemetryHistory,
    ).toHaveBeenCalledTimes(1);

    const csvArtifact = await controller.getPublicDownloadArtifact(
      csvSummary.downloadId,
      NOW,
    );
    expect(csvArtifact.fileName).toBe("aquasense-WQMS-A-measurements.csv");
    expect(csvArtifact.contentPayload).toContain("BIS IS 10500:2012");
    expect(csvArtifact.contentPayload).toContain("WITHIN_PERMISSIBLE");
    expect(csvArtifact.contentPayload).toContain("EXCEEDS_PERMISSIBLE");

    // 2. Resolved Advisories JSON
    const jsonSummary = await controller.requestPublicDatasetDownload(
      {
        datasetType: PublicDatasetType.RESOLVED_ADVISORIES,
        format: PublicExportFormat.JSON,
        fromTimestamp: new Date("2026-07-01T00:00:00.000Z"),
        toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
      },
      NOW,
    );
    const jsonArtifact = await controller.getPublicDownloadArtifact(
      { downloadId: jsonSummary.downloadId },
      NOW,
    );
    expect(jsonArtifact.fileName).toBe(
      "aquasense-all-stations-resolved-advisories.json",
    );
    const parsed = JSON.parse(jsonArtifact.contentPayload) as {
      provenance: { datasetType: string; recordCount: number };
      records: Array<{
        verificationStatus: string;
        labReferenceNumber: string | null;
      }>;
    };
    expect(parsed.provenance.datasetType).toBe("RESOLVED_ADVISORIES");
    expect(parsed.provenance.recordCount).toBe(2);
    expect(parsed.records[0]?.verificationStatus).toBe("LAB_CONFIRMED");
    expect(parsed.records[0]?.labReferenceNumber).toBe("BIS-LAB-2026-0091");
    expect(parsed.records[1]?.verificationStatus).toBe("AI_PREDICTED");

    // 3. Expired download rejected with DOWNLOAD_EXPIRED
    await expect(
      controller.getPublicDownloadArtifact(
        csvSummary.downloadId,
        new Date(NOW.getTime() + 60 * 60 * 1000),
      ),
    ).rejects.toMatchObject({ code: "DOWNLOAD_EXPIRED" });

    // 4. Unknown download rejected with DOWNLOAD_NOT_FOUND
    await expect(
      controller.getPublicDownloadArtifact(
        "99999999-9999-4999-8999-999999999999",
        NOW,
      ),
    ).rejects.toMatchObject({ code: "DOWNLOAD_NOT_FOUND" });

    // 5. Validation errors: missing stationId for measurements, parameterCodes on advisories, window too large
    await expect(
      controller.requestPublicDatasetDownload(
        {
          datasetType: PublicDatasetType.VALIDATED_MEASUREMENTS,
          format: PublicExportFormat.CSV,
          fromTimestamp: new Date("2026-07-14T00:00:00.000Z"),
          toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
        },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    await expect(
      controller.requestPublicDatasetDownload(
        {
          datasetType: PublicDatasetType.RESOLVED_ADVISORIES,
          format: PublicExportFormat.JSON,
          fromTimestamp: new Date("2026-07-14T00:00:00.000Z"),
          toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
          parameterCodes: [WaterParameter.PH],
        },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    await expect(
      controller.requestPublicDatasetDownload(
        {
          datasetType: PublicDatasetType.VALIDATED_MEASUREMENTS,
          format: PublicExportFormat.CSV,
          stationId: STATION_A_ID,
          fromTimestamp: new Date("2025-01-01T00:00:00.000Z"),
          toTimestamp: new Date("2026-07-15T10:00:00.000Z"),
        },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "EXPORT_WINDOW_TOO_LARGE" });
  });
});
