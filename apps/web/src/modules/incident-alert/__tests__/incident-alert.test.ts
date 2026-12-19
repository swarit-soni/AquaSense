import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  AlertDeliveryState,
  AnalysisTier,
  BaselineMaturity,
  ContaminationPatternType,
  DeepAnalysisStatus,
  DeliveryChannel,
  EscalationReason,
  EvaluationMode,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  LabVerdict,
  PrioritySiteType,
  PublicLanguageCode,
  PublicVerificationStatus,
  RecommendationPriority,
  RiskLevel,
  TreatmentActionCategory,
  TrendDirection,
  UserRole,
  WaterParameter,
  WaterSourceType,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  DeepAnalysisEnrichmentDto,
  RiskAssessmentDetailDto,
} from "@/lib/intelligence-client";
import {
  authenticateUser,
  authorizeAction,
  bootstrapSeedUser,
  resetIdentityStore,
} from "@/modules/identity-access";
import {
  createLabVerificationService,
  getGlobalLabVerificationStore,
} from "@/modules/lab-verification";
import {
  configureStationRouting,
  getSandboxDeliveries,
  resetNotificationStore,
  resetSandboxDeliveries,
} from "@/modules/notification-escalation";
import {
  registerStation,
  resetStationTelemetryStore,
} from "@/modules/station-telemetry";
import {
  acknowledgeIncident,
  attachDeepAnalysisEnrichment,
  checkAndTriggerEscalations,
  getIncidentDetail,
  getMultiStationPublicStatus,
  getPublicStationStatus,
  listIncidents,
  listResolvedPublicAdvisories,
  logTreatmentAction,
  processRiskEvaluation,
  requestLabVerification,
  resetIncidentStore,
  resolveIncident,
  syncLabOutcomes,
} from "../index";

interface TestContext {
  adminToken: string;
  operatorToken: string;
  operatorUserId: string;
  managerToken: string;
  managerUserId: string;
  labTechToken: string;
  schoolStationId: string;
  standardStationId: string;
}

async function setupWorld(): Promise<TestContext> {
  resetIdentityStore();
  resetStationTelemetryStore();
  resetNotificationStore();
  resetSandboxDeliveries();
  resetIncidentStore();

  const labStore = getGlobalLabVerificationStore();
  labStore.requests.clear();
  labStore.outcomes.clear();
  labStore.outcomeByRequestId.clear();
  labStore.parametersByOutcomeId.clear();

  // 1. Bootstrap System Admin
  const admin = await bootstrapSeedUser({
    fullName: "System Admin",
    email: "admin@aquasense.in",
    phoneNumber: "+919800000001",
    password: "Password123!",
    role: UserRole.SYSTEM_ADMIN,
  });
  const adminSession = await authenticateUser({
    email: "admin@aquasense.in",
    password: "Password123!",
  });

  // 2. Register Priority-Site School Station & Standard Station
  const schoolReg = await registerStation({
    actorSessionToken: adminSession.sessionToken,
    stationCode: "KA-BLR-SCH-01",
    name: "Govt Primary School Overhead Tank",
    district: "Bengaluru Urban",
    blockOrUlb: "Yelahanka",
    villageOrWard: "Ward 4",
    latitude: 13.1007,
    longitude: 77.5963,
    sourceType: WaterSourceType.OVERHEAD_TANK,
    isPrioritySite: true,
    prioritySiteType: PrioritySiteType.SCHOOL,
    expectedReportingIntervalMinutes: 15,
    parameterLimits: [
      {
        parameterCode: WaterParameter.TURBIDITY,
        unit: "NTU",
        bisAcceptableMin: 0,
        bisAcceptableMax: 1,
        bisPermissibleMax: 5,
        physicalMin: 0,
        physicalMax: 1000,
      },
      {
        parameterCode: WaterParameter.RESIDUAL_CHLORINE,
        unit: "mg/L",
        bisAcceptableMin: 0.2,
        bisAcceptableMax: 1.0,
        bisPermissibleMax: 1.0,
        physicalMin: 0,
        physicalMax: 20,
      },
    ],
  });

  const standardReg = await registerStation({
    actorSessionToken: adminSession.sessionToken,
    stationCode: "KA-BLR-WTP-02",
    name: "Kaveri WTP Outlet 2",
    district: "Bengaluru Urban",
    blockOrUlb: "Bengaluru South",
    villageOrWard: "Ward 12",
    latitude: 12.9279,
    longitude: 77.6271,
    sourceType: WaterSourceType.WTP_OUTLET,
    isPrioritySite: false,
    prioritySiteType: PrioritySiteType.NONE,
    expectedReportingIntervalMinutes: 15,
    parameterLimits: [
      {
        parameterCode: WaterParameter.TURBIDITY,
        unit: "NTU",
        bisAcceptableMin: 0,
        bisAcceptableMax: 1,
        bisPermissibleMax: 5,
        physicalMin: 0,
        physicalMax: 1000,
      },
    ],
  });

  // 3. Create Plant Operator, Water Manager, and Lab Technician
  const operator = await bootstrapSeedUser({
    fullName: "Ravi Kumar",
    email: "operator@aquasense.in",
    phoneNumber: "+919800000002",
    password: "Password123!",
    role: UserRole.PLANT_OPERATOR,
    assignedStationIds: [
      schoolReg.station.stationId,
      standardReg.station.stationId,
    ],
  });
  const operatorSession = await authenticateUser({
    email: "operator@aquasense.in",
    password: "Password123!",
  });

  const manager = await bootstrapSeedUser({
    fullName: "Dr. Meena Rao",
    email: "manager@aquasense.in",
    phoneNumber: "+919800000003",
    password: "Password123!",
    role: UserRole.WATER_MANAGER,
  });
  const managerSession = await authenticateUser({
    email: "manager@aquasense.in",
    password: "Password123!",
  });

  await bootstrapSeedUser({
    fullName: "Suresh Chemist",
    email: "lab@aquasense.in",
    phoneNumber: "+919800000004",
    password: "Password123!",
    role: UserRole.LAB_TECHNICIAN,
  });
  const labSession = await authenticateUser({
    email: "lab@aquasense.in",
    password: "Password123!",
  });

  // 4. Configure Notification Routing for both stations
  for (const stationId of [
    schoolReg.station.stationId,
    standardReg.station.stationId,
  ]) {
    await configureStationRouting({
      actorSessionToken: adminSession.sessionToken,
      stationId,
      operatorContactUserIds: [operator.userId],
      escalationContactUserIds: [manager.userId],
      hardwareAdminUserIds: [admin.userId],
      enabledChannels: [DeliveryChannel.IN_APP, DeliveryChannel.SMS],
    });
  }

  return {
    adminToken: adminSession.sessionToken,
    operatorToken: operatorSession.sessionToken,
    operatorUserId: operator.userId,
    managerToken: managerSession.sessionToken,
    managerUserId: manager.userId,
    labTechToken: labSession.sessionToken,
    schoolStationId: schoolReg.station.stationId,
    standardStationId: standardReg.station.stationId,
  };
}

function makeSystem1Assessment(
  stationId: string,
  overrides: Partial<RiskAssessmentDetailDto> = {},
): RiskAssessmentDetailDto {
  return {
    assessmentId: randomUUID(),
    stationId,
    stationCode: "KA-BLR-SCH-01",
    evaluatedAt: new Date().toISOString(),
    telemetryTimestamp: new Date().toISOString(),
    riskLevel: RiskLevel.CRITICAL,
    riskScore: 0.92,
    trendDirection: TrendDirection.RAPIDLY_WORSENING,
    baselineMaturity: BaselineMaturity.ESTABLISHED,
    warningCriteriaMet: true,
    detectedPatternType: ContaminationPatternType.MICROBIAL_RUNOFF,
    predictedTimeToBreachMinutes: 25,
    projectedBreachParameter: WaterParameter.TURBIDITY,
    confidenceScore: 0.89,
    modelVersionId: randomUUID(),
    modelVersionTag: "cri-sys1-xgb-v2.1",
    evaluationMode: EvaluationMode.ML_PRIMARY,
    analysisTier: AnalysisTier.SYSTEM_1_FAST,
    safetyFloorOverrideApplied: true,
    deepAnalysisStatus: DeepAnalysisStatus.PENDING,
    plainLanguageExplanation:
      "Turbidity is rising rapidly and residual chlorine has dropped below BIS IS 10500 acceptable limits.",
    localizedSummaries: [
      {
        languageCode: PublicLanguageCode.EN,
        summaryText: "Boil water before drinking until further notice.",
        templateValidated: true,
      },
      {
        languageCode: PublicLanguageCode.KN,
        summaryText: "ಮುಂದಿನ ಸೂಚನೆಯವರೆಗೆ ನೀರನ್ನು ಕುದಿಸಿ ಕುಡಿಯಿರಿ.",
        templateValidated: true,
      },
      {
        languageCode: PublicLanguageCode.HI,
        summaryText: "Unvalidated draft machine translation — must be stripped.",
        templateValidated: false,
      },
    ],
    parameterDeviations: [],
    recommendedLabTests: [
      {
        testCode: "BIS_COLIFORM",
        testName: "Total Coliform & E. coli",
        priority: RecommendationPriority.IMMEDIATE,
        rationale: "Turbidity spike with chlorine drop",
      },
      {
        testCode: "BIS_TURBIDITY",
        testName: "Turbidity (NTU)",
        priority: RecommendationPriority.URGENT,
        rationale: "Approaching permissible limit",
      },
    ],
    recommendedActions: [
      {
        actionCategory: "CONTAINMENT_ISOLATION",
        instruction: "Isolate school overhead tank supply valve immediately.",
        priority: RecommendationPriority.IMMEDIATE,
      },
      {
        actionCategory: "TREATMENT_ADJUSTMENT",
        instruction: "Increase chlorination dosing and flush distribution line.",
        priority: RecommendationPriority.URGENT,
      },
    ],
    ...overrides,
  };
}

function makeSystem2Enrichment(
  stationId: string,
  assessmentId: string,
  overrides: Partial<DeepAnalysisEnrichmentDto> = {},
): DeepAnalysisEnrichmentDto {
  return {
    enrichmentId: randomUUID(),
    assessmentId,
    stationId,
    status: DeepAnalysisStatus.COMPLETED,
    rootCauseHypotheses: [
      {
        hypothesisCode: "STORM_RUNOFF_INGRESS",
        description: "Stormwater ingress into upstream feeder line.",
        supportingEvidence: [
          "Turbidity +340% over 30m",
          "Correlated spike at upstream intake",
        ],
        likelihoodScore: 0.86,
      },
    ],
    correlatedStationIds: [randomUUID()],
    regionalCorrelationSummary:
      "Upstream intake station recorded a matching turbidity pulse 45 minutes prior.",
    enrichedExplanation:
      "Multi-window System-2 correlation points to monsoon runoff entering the distribution feeder.",
    refinedSopGuidance: [
      {
        actionCategory: "SOURCE_INSPECTION",
        instruction: "Inspect feeder pipeline joints along Ward 4 culvert.",
        priority: RecommendationPriority.URGENT,
      },
    ],
    analysisModelTag: "cri-sys2-correlator-v2.0",
    requestedAt: new Date(Date.now() - 30_000).toISOString(),
    startedAt: new Date(Date.now() - 25_000).toISOString(),
    completedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("Incident & Alert Management v2.0", () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await setupWorld();
  });

  it("opens incident on System-1 immediately, dispatches operator alert, and triggers priority-site school escalation", async () => {
    const assessment = makeSystem1Assessment(ctx.schoolStationId);

    const evalResult = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: assessment.assessmentId,
      assessmentSnapshot: assessment,
    });

    expect(evalResult.actionTaken).toBe("INCIDENT_OPENED");
    expect(evalResult.alertDispatchStatus).toBe(AlertDeliveryState.DISPATCHED);
    expect(evalResult.escalationTriggered).toBe(true);
    expect(evalResult.incident).toBeDefined();

    const inc = evalResult.incident!;
    expect(inc.status).toBe(IncidentStatus.OPEN);
    expect(inc.verificationStatus).toBe(IncidentVerificationStatus.AI_PREDICTED);
    expect(inc.isPrioritySite).toBe(true);
    expect(inc.prioritySiteType).toBe(PrioritySiteType.SCHOOL);
    expect(inc.predictedTimeToBreachMinutes).toBe(25);
    expect(inc.projectedBreachParameter).toBe(WaterParameter.TURBIDITY);
    expect(inc.confidenceScore).toBe(0.89);
    expect(inc.modelVersionTag).toBe("cri-sys1-xgb-v2.1");
    expect(inc.evaluationMode).toBe(EvaluationMode.ML_PRIMARY);
    expect(inc.analysisTier).toBe(AnalysisTier.SYSTEM_1_FAST);
    expect(inc.safetyFloorOverrideApplied).toBe(true);
    // Unvalidated HI summary must have been filtered out
    expect(inc.localizedPublicGuidance).toHaveLength(2);
    expect(
      inc.localizedPublicGuidance?.every((g) => g.templateValidated === true),
    ).toBe(true);

    // Verify sandbox notifications received both operator alert and manager escalation
    const deliveries = getSandboxDeliveries();
    expect(deliveries.length).toBeGreaterThanOrEqual(2);

    // Re-evaluating the same assessmentId is idempotent (NO_CHANGE)
    const repeat = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: assessment.assessmentId,
      assessmentSnapshot: assessment,
    });
    expect(repeat.actionTaken).toBe("NO_CHANGE");
    expect(repeat.escalationTriggered).toBe(false);

    // LOW risk / warningCriteriaMet=false returns NO_WARNING
    const lowAssessment = makeSystem1Assessment(ctx.standardStationId, {
      riskLevel: RiskLevel.LOW,
      warningCriteriaMet: false,
    });
    const noWarn = await processRiskEvaluation({
      stationId: ctx.standardStationId,
      assessmentId: lowAssessment.assessmentId,
      assessmentSnapshot: lowAssessment,
    });
    expect(noWarn.actionTaken).toBe("NO_WARNING");
    expect(noWarn.incident).toBeUndefined();
  });

  it("attaches async System-2 deep analysis enrichment idempotently and enforces safety & closure guards", async () => {
    const assessment = makeSystem1Assessment(ctx.schoolStationId);
    const opened = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: assessment.assessmentId,
      assessmentSnapshot: assessment,
    });
    const incidentId = opened.incident!.incidentId;

    // Rejects station mismatch or non-COMPLETED status with ENRICHMENT_NOT_APPLICABLE
    const wrongStationEnrichment = makeSystem2Enrichment(
      ctx.standardStationId,
      assessment.assessmentId,
    );
    await expect(
      attachDeepAnalysisEnrichment({
        incidentId,
        assessmentId: assessment.assessmentId,
        enrichmentSnapshot: wrongStationEnrichment,
      }),
    ).rejects.toMatchObject({ code: "ENRICHMENT_NOT_APPLICABLE" });

    const pendingEnrichment = makeSystem2Enrichment(
      ctx.schoolStationId,
      assessment.assessmentId,
      { status: DeepAnalysisStatus.IN_PROGRESS },
    );
    await expect(
      attachDeepAnalysisEnrichment({
        incidentId,
        assessmentId: assessment.assessmentId,
        enrichmentSnapshot: pendingEnrichment,
      }),
    ).rejects.toMatchObject({ code: "ENRICHMENT_NOT_APPLICABLE" });

    // Attaches valid COMPLETED enrichment
    const validEnrichment = makeSystem2Enrichment(
      ctx.schoolStationId,
      assessment.assessmentId,
    );
    const attached = await attachDeepAnalysisEnrichment({
      incidentId,
      assessmentId: assessment.assessmentId,
      enrichmentSnapshot: validEnrichment,
    });
    expect(attached.actionTaken).toBe("ENRICHMENT_ATTACHED");
    expect(attached.enrichment?.enrichmentId).toBe(validEnrichment.enrichmentId);
    expect(attached.enrichment?.analysisConfidence).toBe(0.86);
    expect(attached.enrichment?.refinedActions).toEqual([
      "Inspect feeder pipeline joints along Ward 4 culvert.",
    ]);

    // Verify safety invariants: status, peakRiskLevel, verificationStatus unchanged
    const detail = await getIncidentDetail({
      actorSessionToken: ctx.operatorToken,
      incidentId,
    });
    expect(detail.status).toBe(IncidentStatus.OPEN);
    expect(detail.peakRiskLevel).toBe(RiskLevel.CRITICAL);
    expect(detail.verificationStatus).toBe(
      IncidentVerificationStatus.AI_PREDICTED,
    );
    expect(detail.deepAnalysisEnrichment?.enrichmentId).toBe(
      validEnrichment.enrichmentId,
    );

    // Duplicate attachment returns NO_CHANGE idempotently
    const duplicate = await attachDeepAnalysisEnrichment({
      incidentId,
      assessmentId: assessment.assessmentId,
      enrichmentSnapshot: validEnrichment,
    });
    expect(duplicate.actionTaken).toBe("NO_CHANGE");

    // Resolve incident -> late System-2 enrichment is rejected with INCIDENT_ALREADY_CLOSED
    await resolveIncident({
      actorSessionToken: ctx.operatorToken,
      incidentId,
      resolutionSummary: "Flushed tank and restored chlorination.",
      publicAdvisorySummary: "Water supply is now safe for consumption.",
    });

    const lateAssessmentId = randomUUID();
    const lateEnrichment = makeSystem2Enrichment(
      ctx.schoolStationId,
      lateAssessmentId,
    );
    await expect(
      attachDeepAnalysisEnrichment({
        incidentId,
        assessmentId: lateAssessmentId,
        enrichmentSnapshot: lateEnrichment,
      }),
    ).rejects.toMatchObject({ code: "INCIDENT_ALREADY_CLOSED" });
  });

  it("executes full operator acknowledge -> log treatment -> request lab -> LAB_CONFIRMED -> syncLabOutcomes -> resolve lifecycle", async () => {
    const assessment = makeSystem1Assessment(ctx.schoolStationId);
    const opened = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: assessment.assessmentId,
      assessmentSnapshot: assessment,
    });
    const incidentId = opened.incident!.incidentId;

    // 1. Operator acknowledges incident
    const acked = await acknowledgeIncident({
      actorSessionToken: ctx.operatorToken,
      incidentId,
      acknowledgementNote: "On-site at school tank; closing outlet valve.",
    });
    expect(acked.status).toBe(IncidentStatus.ACKNOWLEDGED);
    expect(acked.acknowledgedByUserId).toBe(ctx.operatorUserId);

    // 2. Operator logs treatment action -> advances to IN_PROGRESS
    const actionRes = await logTreatmentAction({
      actorSessionToken: ctx.operatorToken,
      incidentId,
      actionCategory: TreatmentActionCategory.CONTAINMENT_ISOLATION,
      actionDescription: "Isolated school tank and switched to tanker supply.",
      performedAt: new Date(),
    });
    expect(actionRes.incident.status).toBe(IncidentStatus.IN_PROGRESS);
    expect(actionRes.action.performedByUserId).toBe(ctx.operatorUserId);

    // 3. Operator requests confirmatory BIS IS 10500 lab verification
    const labRequested = await requestLabVerification({
      actorSessionToken: ctx.operatorToken,
      incidentId,
      additionalTests: ["Residual Chlorine (mg/L)"],
    });
    expect(labRequested.labSyncStatus).toBe(LabSyncStatus.ENQUEUED);
    expect(labRequested.labRequestId).toBeTruthy();
    expect(labRequested.recommendedLabTests).toContain(
      "Residual Chlorine (mg/L)",
    );

    // Duplicate lab request rejected
    await expect(
      requestLabVerification({
        actorSessionToken: ctx.operatorToken,
        incidentId,
      }),
    ).rejects.toMatchObject({ code: "LAB_VERIFICATION_ALREADY_REQUESTED" });

    // 4. Lab Technician records LAB_CONFIRMED outcome in Lab Verification module
    const labService = createLabVerificationService({
      authPort: {
        authorizeAction: (sessionToken, action, stationId) =>
          authorizeAction({ sessionToken, action, stationId }),
      },
    });
    await labService.recordLabOutcome({
      sessionToken: ctx.labTechToken,
      requestId: labRequested.labRequestId!,
      verdict: LabVerdict.LAB_CONFIRMED,
      labReferenceNumber: "BIS-KA-2026-0091",
      testedAt: new Date(),
      parameterResults: [
        {
          parameterName: "Turbidity",
          measuredValue: 7.4,
          unit: "NTU",
          bisAcceptableLimit: 1,
          bisPermissibleLimit: 5,
        },
      ],
      summaryNotes: "Confirmed bacterial turbidity exceedance above BIS limit.",
    });

    // 5. syncLabOutcomes transitions incident to LAB_CONFIRMED
    const syncSummary = await syncLabOutcomes({ incidentId });
    expect(syncSummary.outcomesChecked).toBe(1);
    expect(syncSummary.incidentsConfirmedCount).toBe(1);
    expect(syncSummary.incidentsClosedFalseAlarmCount).toBe(0);

    const afterSync = await getIncidentDetail({
      actorSessionToken: ctx.managerToken,
      incidentId,
    });
    expect(afterSync.verificationStatus).toBe(
      IncidentVerificationStatus.LAB_CONFIRMED,
    );
    expect(afterSync.labSyncStatus).toBe(LabSyncStatus.OUTCOME_SYNCED);
    expect(afterSync.labReferenceNumber).toBe("BIS-KA-2026-0091");

    // 6. Operator resolves incident with localized public advisory
    const resolved = await resolveIncident({
      actorSessionToken: ctx.operatorToken,
      incidentId,
      resolutionSummary: "Super-chlorinated tank; follow-up turbidity 0.6 NTU.",
      publicAdvisorySummary:
        "School water tank has been disinfected and cleared for safe drinking.",
      localizedAdvisorySummaries: [
        {
          languageCode: PublicLanguageCode.EN,
          text: "School water tank has been disinfected and cleared for safe drinking.",
          templateValidated: true,
        },
        {
          languageCode: PublicLanguageCode.KN,
          text: "ಶಾಲೆಯ ನೀರಿನ ಟ್ಯಾಂಕ್ ಶುದ್ಧೀಕರಿಸಲಾಗಿದೆ ಮತ್ತು ಕುಡಿಯಲು ಸುರಕ್ಷಿತವಾಗಿದೆ.",
          templateValidated: true,
        },
      ],
    });
    expect(resolved.status).toBe(IncidentStatus.RESOLVED);
    expect(resolved.resolvedByUserId).toBe(ctx.operatorUserId);

    // 7. listIncidents works for Water Manager and for Plant Operator without stationId
    const allIncidents = await listIncidents({
      actorSessionToken: ctx.managerToken,
      stationId: ctx.schoolStationId,
    });
    expect(allIncidents).toHaveLength(1);
    expect(allIncidents[0].treatmentActionCount).toBe(1);
    expect(allIncidents[0].escalationCount).toBe(1);
    expect(allIncidents[0].labReferenceNumber).toBe("BIS-KA-2026-0091");

    const operatorIncidents = await listIncidents({
      actorSessionToken: ctx.operatorToken,
    });
    expect(operatorIncidents).toHaveLength(1);
    expect(operatorIncidents[0].stationId).toBe(ctx.schoolStationId);
  });

  it("escalates unacknowledged CRITICAL incidents past SLA timeout idempotently", async () => {
    const openedAt = new Date(Date.now() - 25 * 60_000);
    const assessment = makeSystem1Assessment(ctx.standardStationId, {
      riskLevel: RiskLevel.CRITICAL,
    });
    const opened = await processRiskEvaluation(
      {
        stationId: ctx.standardStationId,
        assessmentId: assessment.assessmentId,
        evaluatedAt: openedAt,
        assessmentSnapshot: assessment,
      },
      openedAt,
    );
    expect(opened.escalationTriggered).toBe(false); // Non-priority station

    const sweep1 = await checkAndTriggerEscalations({
      evaluatedAt: new Date(),
      criticalAckTimeoutMinutes: 15,
    });
    expect(sweep1.incidentsEvaluated).toBe(1);
    expect(sweep1.escalationsTriggeredCount).toBe(1);

    // Second sweep does not duplicate escalation
    const sweep2 = await checkAndTriggerEscalations({
      evaluatedAt: new Date(),
      criticalAckTimeoutMinutes: 15,
    });
    expect(sweep2.incidentsEvaluated).toBe(1);
    expect(sweep2.escalationsTriggeredCount).toBe(0);

    const detail = await getIncidentDetail({
      actorSessionToken: ctx.managerToken,
      incidentId: opened.incident!.incidentId,
    });
    expect(detail.escalations).toHaveLength(1);
    expect(detail.escalations[0].escalationReason).toBe(
      EscalationReason.UNACKNOWLEDGED_CRITICAL,
    );
  });

  it("PublicStatusSanitizer strips all internal logs/System-2 diagnostics and hides CLOSED_FALSE_ALARM", async () => {
    // Incident 1 (School): Active with System-2 enrichment + treatment action + escalation
    const schoolAssessment = makeSystem1Assessment(ctx.schoolStationId);
    const schoolOpened = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: schoolAssessment.assessmentId,
      assessmentSnapshot: schoolAssessment,
    });
    const schoolIncidentId = schoolOpened.incident!.incidentId;

    await attachDeepAnalysisEnrichment({
      incidentId: schoolIncidentId,
      assessmentId: schoolAssessment.assessmentId,
      enrichmentSnapshot: makeSystem2Enrichment(
        ctx.schoolStationId,
        schoolAssessment.assessmentId,
      ),
    });
    await logTreatmentAction({
      actorSessionToken: ctx.operatorToken,
      incidentId: schoolIncidentId,
      actionCategory: TreatmentActionCategory.TREATMENT_ADJUSTMENT,
      actionDescription: "Internal dosing adjustment by operator.",
      performedAt: new Date(),
    });

    // Public status for school station (login-free, no session token)
    const publicSchool = await getPublicStationStatus(ctx.schoolStationId);
    expect(publicSchool.hasActiveIncident).toBe(true);
    expect(publicSchool.verificationStatus).toBe(
      PublicVerificationStatus.AI_PREDICTED,
    );
    expect(publicSchool.riskLevel).toBe(RiskLevel.CRITICAL);
    expect(publicSchool.localizedPublicGuidance).toHaveLength(2);
    expect(
      publicSchool.localizedPublicGuidance?.every((g) => g.templateValidated),
    ).toBe(true);

    // Strictly verify NO internal / System-2 / provenance / userId keys exist on public DTO
    const serialized = JSON.stringify(publicSchool);
    for (const forbiddenKey of [
      "deepAnalysisEnrichment",
      "rootCauseHypotheses",
      "correlatedStationIds",
      "regionalCorrelationSummary",
      "enrichedExplanation",
      "refinedLabTests",
      "refinedActions",
      "analysisConfidence",
      "modelVersionId",
      "modelVersionTag",
      "evaluationMode",
      "analysisTier",
      "safetyFloorOverrideApplied",
      "treatmentActions",
      "escalations",
      "acknowledgedByUserId",
      "acknowledgementNote",
      "resolvedByUserId",
      "resolutionSummary",
      ctx.operatorUserId,
    ]) {
      expect(serialized).not.toContain(forbiddenKey);
    }

    // Incident 2 (Standard station): Lab verdict FALSE_ALARM -> CLOSED_FALSE_ALARM
    const stdAssessment = makeSystem1Assessment(ctx.standardStationId, {
      riskLevel: RiskLevel.HIGH,
    });
    const stdOpened = await processRiskEvaluation({
      stationId: ctx.standardStationId,
      assessmentId: stdAssessment.assessmentId,
      assessmentSnapshot: stdAssessment,
    });
    const stdIncidentId = stdOpened.incident!.incidentId;
    const labReq = await requestLabVerification({
      actorSessionToken: ctx.operatorToken,
      incidentId: stdIncidentId,
    });

    const labService = createLabVerificationService({
      authPort: {
        authorizeAction: (sessionToken, action, stationId) =>
          authorizeAction({ sessionToken, action, stationId }),
      },
    });
    await labService.recordLabOutcome({
      sessionToken: ctx.labTechToken,
      requestId: labReq.labRequestId!,
      verdict: LabVerdict.FALSE_ALARM,
      labReferenceNumber: "BIS-KA-2026-0092",
      testedAt: new Date(),
      parameterResults: [
        {
          parameterName: "Turbidity",
          measuredValue: 0.4,
          unit: "NTU",
          bisAcceptableLimit: 1,
          bisPermissibleLimit: 5,
        },
      ],
      summaryNotes: "All parameters within BIS IS 10500 acceptable limits.",
    });

    const falseAlarmSync = await syncLabOutcomes({ incidentId: stdIncidentId });
    expect(falseAlarmSync.incidentsClosedFalseAlarmCount).toBe(1);

    // Multi-station public status: school active, standard station NONE
    const multi = await getMultiStationPublicStatus([
      ctx.schoolStationId,
      ctx.standardStationId,
    ]);
    expect(multi).toHaveLength(2);
    expect(multi[0].hasActiveIncident).toBe(true);
    expect(multi[1].hasActiveIncident).toBe(false);
    expect(multi[1].verificationStatus).toBe(PublicVerificationStatus.NONE);

    // listResolvedPublicAdvisories MUST hide CLOSED_FALSE_ALARM
    const advisoriesBeforeResolve = await listResolvedPublicAdvisories();
    expect(advisoriesBeforeResolve).toHaveLength(0);

    // Resolve school incident -> appears in resolved public advisories, still excluding false alarm
    await resolveIncident({
      actorSessionToken: ctx.operatorToken,
      incidentId: schoolIncidentId,
      resolutionSummary: "Internal root cause fixed.",
      publicAdvisorySummary: "Water supply is safe again.",
      localizedAdvisorySummaries: [
        {
          languageCode: PublicLanguageCode.EN,
          text: "Water supply is safe again.",
          templateValidated: true,
        },
        {
          languageCode: PublicLanguageCode.TA,
          text: "Unvalidated Tamil draft",
          templateValidated: false,
        },
      ],
    });

    const advisories = await listResolvedPublicAdvisories();
    expect(advisories).toHaveLength(1);
    expect(advisories[0].advisoryId).toBe(schoolIncidentId);
    expect(advisories[0].publicAdvisorySummary).toBe(
      "Water supply is safe again.",
    );
    expect(advisories[0].localizedAdvisorySummaries).toHaveLength(1);
    expect(advisories[0].localizedAdvisorySummaries?.[0].languageCode).toBe(
      PublicLanguageCode.EN,
    );
    expect(JSON.stringify(advisories)).not.toContain("Internal root cause fixed");
    expect(JSON.stringify(advisories)).not.toContain(stdIncidentId);
  });

  it("rejects unauthorized roles with FORBIDDEN_ROLE", async () => {
    const assessment = makeSystem1Assessment(ctx.schoolStationId);
    const opened = await processRiskEvaluation({
      stationId: ctx.schoolStationId,
      assessmentId: assessment.assessmentId,
      assessmentSnapshot: assessment,
    });

    await expect(
      acknowledgeIncident({
        actorSessionToken: ctx.labTechToken,
        incidentId: opened.incident!.incidentId,
      }),
    ).rejects.toBeInstanceOf(AppError);

    await expect(
      acknowledgeIncident({
        actorSessionToken: ctx.labTechToken,
        incidentId: opened.incident!.incidentId,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN_ROLE" });
  });
});
