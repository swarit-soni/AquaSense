"""Pydantic v2 schemas and enums for Contamination Risk Intelligence (v2.0 LLD)."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CRIError(Exception):
    """Named domain error matching Contamination Risk Intelligence v2.0 LLD error codes."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


# ---------------------------------------------------------------------------
# Core Enumerations (LLD Section 4.12)
# ---------------------------------------------------------------------------


class WaterParameter(str, Enum):
    PH = "PH"
    TURBIDITY = "TURBIDITY"
    DISSOLVED_OXYGEN = "DISSOLVED_OXYGEN"
    TEMPERATURE = "TEMPERATURE"
    TDS = "TDS"
    RESIDUAL_CHLORINE = "RESIDUAL_CHLORINE"
    CONDUCTIVITY = "CONDUCTIVITY"


class RiskLevel(str, Enum):
    LOW = "LOW"
    MODERATE = "MODERATE"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


RISK_LEVEL_ORDER: dict[RiskLevel, int] = {
    RiskLevel.LOW: 0,
    RiskLevel.MODERATE: 1,
    RiskLevel.HIGH: 2,
    RiskLevel.CRITICAL: 3,
}


class TrendDirection(str, Enum):
    IMPROVING = "IMPROVING"
    STABLE = "STABLE"
    WORSENING = "WORSENING"
    RAPIDLY_WORSENING = "RAPIDLY_WORSENING"


class BaselineMaturity(str, Enum):
    PROVISIONAL = "PROVISIONAL"
    ESTABLISHED = "ESTABLISHED"


class ContaminationPatternType(str, Enum):
    NONE = "NONE"
    MICROBIAL_RUNOFF = "MICROBIAL_RUNOFF"
    INDUSTRIAL_CHEMICAL_DISCHARGE = "INDUSTRIAL_CHEMICAL_DISCHARGE"
    ACIDIFICATION_SHIFT = "ACIDIFICATION_SHIFT"
    ALKALINE_SPIKE = "ALKALINE_SPIKE"
    ORGANIC_OXYGEN_DEPLETION = "ORGANIC_OXYGEN_DEPLETION"
    DISINFECTION_LOSS = "DISINFECTION_LOSS"
    MULTI_PARAMETER_ANOMALY = "MULTI_PARAMETER_ANOMALY"


class DeviationDirection(str, Enum):
    NORMAL = "NORMAL"
    BELOW_BASELINE = "BELOW_BASELINE"
    ABOVE_BASELINE = "ABOVE_BASELINE"
    APPROACHING_BIS_LIMIT = "APPROACHING_BIS_LIMIT"
    BREACHING_BIS_LIMIT = "BREACHING_BIS_LIMIT"


class RecommendationPriority(str, Enum):
    ROUTINE = "ROUTINE"
    URGENT = "URGENT"
    IMMEDIATE = "IMMEDIATE"


class ActionCategory(str, Enum):
    TREATMENT_ADJUSTMENT = "TREATMENT_ADJUSTMENT"
    CONTAINMENT_ISOLATION = "CONTAINMENT_ISOLATION"
    SOURCE_INSPECTION = "SOURCE_INSPECTION"
    PUBLIC_PRECAUTION = "PUBLIC_PRECAUTION"


class EvaluationMode(str, Enum):
    ML_PRIMARY = "ML_PRIMARY"
    FALLBACK_DETERMINISTIC = "FALLBACK_DETERMINISTIC"
    RULE_ONLY = "RULE_ONLY"


class AnalysisTier(str, Enum):
    SYSTEM_1_FAST = "SYSTEM_1_FAST"
    SYSTEM_2_DEEP = "SYSTEM_2_DEEP"


class DeepAnalysisStatus(str, Enum):
    NOT_REQUIRED = "NOT_REQUIRED"
    PENDING = "PENDING"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class SeasonBucket(str, Enum):
    WINTER = "WINTER"
    PRE_MONSOON = "PRE_MONSOON"
    MONSOON = "MONSOON"
    POST_MONSOON = "POST_MONSOON"


class DiurnalBucket(str, Enum):
    NIGHT = "NIGHT"
    MORNING_PEAK = "MORNING_PEAK"
    MIDDAY = "MIDDAY"
    EVENING_PEAK = "EVENING_PEAK"


class ModelScope(str, Enum):
    GLOBAL = "GLOBAL"
    SOURCE_TYPE = "SOURCE_TYPE"
    DISTRICT = "DISTRICT"
    STATION = "STATION"


class ModelMaturityStage(str, Enum):
    RULE_ONLY = "RULE_ONLY"
    UNSUPERVISED_MATURING = "UNSUPERVISED_MATURING"
    SUPERVISED_CALIBRATED = "SUPERVISED_CALIBRATED"


class ModelLifecycleStatus(str, Enum):
    SHADOW = "SHADOW"
    ACTIVE = "ACTIVE"
    RETIRED = "RETIRED"
    ROLLED_BACK = "ROLLED_BACK"


class DriftStatus(str, Enum):
    NOMINAL = "NOMINAL"
    DATA_DRIFT_WARNING = "DATA_DRIFT_WARNING"
    PERFORMANCE_DRIFT_CRITICAL = "PERFORMANCE_DRIFT_CRITICAL"


class FeedbackQualityStatus(str, Enum):
    ACCEPTED = "ACCEPTED"
    EXCESSIVE_SAMPLING_LAG = "EXCESSIVE_SAMPLING_LAG"
    QUARANTINED_SUSPECT = "QUARANTINED_SUSPECT"
    UNMATCHED_ASSESSMENT = "UNMATCHED_ASSESSMENT"


class PublicLanguageCode(str, Enum):
    EN = "EN"
    HI = "HI"
    KN = "KN"
    TA = "TA"
    TE = "TE"
    MR = "MR"
    BN = "BN"


class LabVerdict(str, Enum):
    LAB_CONFIRMED = "LAB_CONFIRMED"
    FALSE_ALARM = "FALSE_ALARM"


# ---------------------------------------------------------------------------
# Upstream Telemetry / Station / Lab Input Structures
# ---------------------------------------------------------------------------


class ValidatedReadingItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    parameterCode: WaterParameter
    value: float
    unit: str
    recordedAt: datetime
    bisAcceptableMin: float | None = None
    bisAcceptableMax: float | None = None
    bisPermissibleMax: float | None = None


class StationProfileInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    stationId: UUID
    stationCode: str
    name: str = ""
    district: str = ""
    blockOrUlb: str = ""
    sourceType: str = "RIVER"
    operationalStatus: str = "ACTIVE"
    isPrioritySite: bool = False
    prioritySiteType: str | None = None
    expectedReportingIntervalMinutes: int = 15

    @field_validator("name", "district", "blockOrUlb", mode="before")
    @classmethod
    def _coerce_null_str(cls, v: Any) -> str:
        return "" if v is None else str(v)


class BisParameterResultInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    parameterCode: WaterParameter | str
    measuredValue: float
    unit: str = ""
    bisCompliant: bool = True


class LabOutcomeRecordInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    outcomeId: UUID
    incidentId: UUID
    stationId: UUID
    verdict: LabVerdict
    testedAt: datetime
    recordedAt: datetime
    parameterResults: list[BisParameterResultInput] = Field(default_factory=list)
    labSummaryNotes: str | None = None


# ---------------------------------------------------------------------------
# Embedded Value Structures (LLD Sections 4.4 - 4.8.1)
# ---------------------------------------------------------------------------


class ParameterDeviation(BaseModel):
    parameterCode: WaterParameter
    observedValue: float
    unit: str
    baselineMin: float | None = None
    baselineMax: float | None = None
    bisAcceptableMin: float | None = None
    bisAcceptableMax: float | None = None
    bisPermissibleMax: float | None = None
    deviationScore: float = Field(ge=0.0, le=100.0)
    deviationDirection: DeviationDirection


class RecommendedLabTest(BaseModel):
    testCode: str
    testName: str
    priority: RecommendationPriority
    rationale: str


class RecommendedAction(BaseModel):
    actionCategory: ActionCategory
    instruction: str
    priority: RecommendationPriority


class LocalizedSummary(BaseModel):
    languageCode: PublicLanguageCode
    summaryText: str
    templateValidated: bool = True


class RootCauseHypothesis(BaseModel):
    hypothesisCode: str
    description: str
    supportingEvidence: list[str]
    likelihoodScore: float = Field(ge=0.0, le=1.0)


# ---------------------------------------------------------------------------
# Primary Domain Records & Response DTOs (LLD Sections 3 & 4)
# ---------------------------------------------------------------------------


class StationBaseline(BaseModel):
    id: UUID
    stationId: UUID
    parameterCode: WaterParameter
    unit: str
    normalMean: float
    normalStdDev: float
    normalMin: float
    normalMax: float
    sampleCount: int
    maturityStatus: BaselineMaturity
    windowStart: datetime
    windowEnd: datetime
    isActive: bool = True
    computedAt: datetime


class SeasonalBaselineBucket(BaseModel):
    id: UUID
    stationId: UUID
    parameterCode: WaterParameter
    seasonBucket: SeasonBucket
    diurnalBucket: DiurnalBucket
    unit: str
    normalMean: float
    normalStdDev: float
    normalMin: float
    normalMax: float
    sampleCount: int
    maturityStatus: BaselineMaturity
    windowStart: datetime
    windowEnd: datetime
    isActive: bool = True
    computedAt: datetime


class ParameterBaselineSummary(BaseModel):
    baselineId: UUID
    parameterCode: WaterParameter
    unit: str
    normalMean: float
    normalStdDev: float
    normalMin: float
    normalMax: float
    sampleCount: int
    maturityStatus: BaselineMaturity
    windowStart: datetime
    windowEnd: datetime


class SeasonalBaselineBucketSummary(BaseModel):
    bucketId: UUID
    parameterCode: WaterParameter
    seasonBucket: SeasonBucket
    diurnalBucket: DiurnalBucket
    unit: str
    normalMean: float
    normalStdDev: float
    normalMin: float
    normalMax: float
    sampleCount: int
    maturityStatus: BaselineMaturity
    windowStart: datetime
    windowEnd: datetime


class StationBaselineProfile(BaseModel):
    stationId: UUID
    computedAt: datetime
    overallMaturity: BaselineMaturity
    baselines: list[ParameterBaselineSummary]
    seasonalBuckets: list[SeasonalBaselineBucketSummary]


class DeepAnalysisEnrichmentDetail(BaseModel):
    enrichmentId: UUID
    assessmentId: UUID
    stationId: UUID
    status: DeepAnalysisStatus
    rootCauseHypotheses: list[RootCauseHypothesis] = Field(default_factory=list)
    correlatedStationIds: list[UUID] = Field(default_factory=list)
    regionalCorrelationSummary: str = ""
    enrichedExplanation: str = ""
    refinedSopGuidance: list[RecommendedAction] = Field(default_factory=list)
    analysisModelTag: str = "system2-attribution-v2.0"
    requestedAt: datetime
    startedAt: datetime | None = None
    completedAt: datetime | None = None
    failureReason: str | None = None


class DeepAnalysisJobStatus(BaseModel):
    assessmentId: UUID
    enrichmentId: UUID | None = None
    deepAnalysisStatus: DeepAnalysisStatus
    requestedAt: datetime


class RiskAssessmentDetail(BaseModel):
    assessmentId: UUID
    stationId: UUID
    stationCode: str
    evaluatedAt: datetime
    telemetryTimestamp: datetime
    riskLevel: RiskLevel
    riskScore: float = Field(ge=0.0, le=100.0)
    trendDirection: TrendDirection
    baselineMaturity: BaselineMaturity
    warningCriteriaMet: bool
    detectedPatternType: ContaminationPatternType
    predictedTimeToBreachMinutes: float | None = None
    projectedBreachParameter: WaterParameter | None = None
    confidenceScore: float = Field(ge=0.0, le=1.0)
    modelVersionId: UUID | None = None
    modelVersionTag: str
    evaluationMode: EvaluationMode
    analysisTier: AnalysisTier = AnalysisTier.SYSTEM_1_FAST
    safetyFloorOverrideApplied: bool
    deepAnalysisStatus: DeepAnalysisStatus
    plainLanguageExplanation: str
    localizedSummaries: list[LocalizedSummary] | None = None
    parameterDeviations: list[ParameterDeviation]
    recommendedLabTests: list[RecommendedLabTest]
    recommendedActions: list[RecommendedAction]
    deepAnalysisEnrichment: DeepAnalysisEnrichmentDetail | None = None


class StationRiskSummary(BaseModel):
    stationId: UUID
    hasAssessment: bool
    latestAssessmentId: UUID | None = None
    riskLevel: RiskLevel | None = None
    riskScore: float | None = None
    trendDirection: TrendDirection | None = None
    warningCriteriaMet: bool | None = None
    detectedPatternType: ContaminationPatternType | None = None
    predictedTimeToBreachMinutes: float | None = None
    projectedBreachParameter: WaterParameter | None = None
    confidenceScore: float | None = None
    evaluationMode: EvaluationMode | None = None
    safetyFloorOverrideApplied: bool | None = None
    deepAnalysisStatus: DeepAnalysisStatus | None = None
    plainLanguageExplanation: str | None = None
    localizedSummaries: list[LocalizedSummary] | None = None
    evaluatedAt: datetime | None = None
    telemetryTimestamp: datetime | None = None
    baselineMaturity: BaselineMaturity | None = None


class RiskAssessmentSummary(BaseModel):
    assessmentId: UUID
    evaluatedAt: datetime
    telemetryTimestamp: datetime
    riskLevel: RiskLevel
    riskScore: float
    trendDirection: TrendDirection
    warningCriteriaMet: bool
    detectedPatternType: ContaminationPatternType
    predictedTimeToBreachMinutes: float | None = None
    projectedBreachParameter: WaterParameter | None = None
    confidenceScore: float
    modelVersionTag: str
    evaluationMode: EvaluationMode
    safetyFloorOverrideApplied: bool
    deepAnalysisStatus: DeepAnalysisStatus


class StationRiskHistory(BaseModel):
    stationId: UUID
    fromTimestamp: datetime
    toTimestamp: datetime
    assessments: list[RiskAssessmentSummary]


class RecurringPatternSummary(BaseModel):
    patternId: UUID
    stationId: UUID
    patternType: ContaminationPatternType
    affectedParameters: list[WaterParameter]
    occurrenceCount: int
    peakRiskLevel: RiskLevel
    typicalTimeWindow: str
    firstObservedAt: datetime
    lastObservedAt: datetime
    summaryDescription: str


class ModelVersion(BaseModel):
    id: UUID
    modelVersionTag: str
    scope: ModelScope
    scopeKey: str
    maturityStage: ModelMaturityStage
    lifecycleStatus: ModelLifecycleStatus
    driftStatus: DriftStatus = DriftStatus.NOMINAL
    labeledSampleCount: int = 0
    falseAlarmRate: float | None = None
    confirmedDetectionRecall: float | None = None
    brierCalibrationScore: float | None = None
    shadowEvaluationsCount: int = 0
    promotionGatePassed: bool = False
    previousActiveModelId: UUID | None = None
    rollbackReason: str | None = None
    createdAt: datetime
    activatedAt: datetime | None = None
    retiredOrRolledBackAt: datetime | None = None
    lastEvaluatedAt: datetime | None = None
    version: int = 1


class ModelVersionSummary(BaseModel):
    modelVersionId: UUID
    modelVersionTag: str
    scope: ModelScope
    scopeKey: str
    maturityStage: ModelMaturityStage
    lifecycleStatus: ModelLifecycleStatus
    driftStatus: DriftStatus
    labeledSampleCount: int
    falseAlarmRate: float | None = None
    confirmedDetectionRecall: float | None = None
    brierCalibrationScore: float | None = None
    shadowEvaluationsCount: int
    promotionGatePassed: bool
    activatedAt: datetime | None = None
    lastEvaluatedAt: datetime | None = None


class ModelRegistryOverview(BaseModel):
    asOfTimestamp: datetime
    models: list[ModelVersionSummary]


class ModelRollbackResult(BaseModel):
    rolledBackModelId: UUID
    restoredActiveModelId: UUID | None = None
    fallbackModeActivated: EvaluationMode
    rolledBackAt: datetime
    reason: str


class CalibrationFeedbackRecord(BaseModel):
    id: UUID
    labOutcomeId: UUID
    incidentId: UUID
    stationId: UUID
    matchedAssessmentId: UUID | None = None
    modelVersionId: UUID | None = None
    labVerdict: LabVerdict
    predictedRiskLevel: RiskLevel | None = None
    telemetryTimestamp: datetime | None = None
    labTestedAt: datetime
    labRecordedAt: datetime
    samplingLagHours: float | None = None
    qualityStatus: FeedbackQualityStatus
    qualityNotes: str
    ingestedAt: datetime


class CalibrationSyncSummary(BaseModel):
    syncedAt: datetime
    outcomesFetched: int
    matchedCount: int
    acceptedCount: int
    excludedLagCount: int
    quarantinedCount: int
    unmatchedCount: int
    driftAlertsRaised: list[UUID]
    newWatermark: datetime | None = None


# ---------------------------------------------------------------------------
# HTTP Request Payloads
# ---------------------------------------------------------------------------


class EvaluateStationRiskRequest(BaseModel):
    stationId: UUID
    evaluatedAt: datetime | None = None
    # Optional direct payload overrides so sidecar works seamlessly standalone or integrated
    stationProfile: StationProfileInput | None = None
    latestReadings: list[ValidatedReadingItem] | None = None
    recentHistory: list[ValidatedReadingItem] | None = None
    telemetryTimestamp: datetime | None = None


class MultiStationRiskSummaryRequest(BaseModel):
    stationIds: list[UUID] = Field(min_length=1)
    minRiskLevel: RiskLevel | None = None


class RecomputeBaselineRequest(BaseModel):
    stationId: UUID
    lookbackDays: int = Field(default=30, gt=0, le=365)
    asOfTimestamp: datetime | None = None
    # Optional direct payload override for standalone execution/testing
    stationProfile: StationProfileInput | None = None
    historicalReadings: list[ValidatedReadingItem] | None = None


class RequestDeepAnalysisRequest(BaseModel):
    assessmentId: UUID
    reason: str | None = None
    # Optional direct neighbor data for standalone execution/testing
    neighborStations: list[StationProfileInput] | None = None
    neighborReadingsByStation: dict[str, list[ValidatedReadingItem]] | None = None


class SyncCalibrationFeedbackRequest(BaseModel):
    sinceTimestamp: datetime | None = None
    maxRecords: int | None = Field(default=None, gt=0, le=5000)
    # Optional direct lab outcomes override for standalone execution/testing
    outcomes: list[LabOutcomeRecordInput] | None = None


class PromoteModelVersionRequest(BaseModel):
    modelVersionId: UUID
    approvedByReference: str = Field(min_length=1)
    promotionNote: str = Field(min_length=1)
    expectedVersion: int | None = None


class RollbackModelVersionRequest(BaseModel):
    modelVersionId: UUID
    reason: str = Field(min_length=1)
    triggeredByReference: str = Field(min_length=1)
    expectedVersion: int | None = None
