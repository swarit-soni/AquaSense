"""FastAPI router exposing all 14 Contamination Risk Intelligence v2.0 LLD endpoints."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Query

from app.cri.schemas import (
    CRIError,
    CalibrationSyncSummary,
    ContaminationPatternType,
    DeepAnalysisEnrichmentDetail,
    DeepAnalysisJobStatus,
    DiurnalBucket,
    EvaluateStationRiskRequest,
    ModelLifecycleStatus,
    ModelRegistryOverview,
    ModelRollbackResult,
    ModelScope,
    ModelVersionSummary,
    MultiStationRiskSummaryRequest,
    PromoteModelVersionRequest,
    RecomputeBaselineRequest,
    RecurringPatternSummary,
    RequestDeepAnalysisRequest,
    RiskAssessmentDetail,
    RiskLevel,
    RollbackModelVersionRequest,
    SeasonBucket,
    StationBaselineProfile,
    StationRiskHistory,
    StationRiskSummary,
    SyncCalibrationFeedbackRequest,
    WaterParameter,
)
from app.cri.service import cri_container

router = APIRouter(prefix="/api/v1/cri", tags=["Contamination Risk Intelligence"])


# 1. evaluateStationRisk
@router.post("/evaluate", response_model=RiskAssessmentDetail)
def evaluate_station_risk(
    payload: EvaluateStationRiskRequest,
    background_tasks: BackgroundTasks,
) -> RiskAssessmentDetail:
    assessment, should_enqueue_s2 = cri_container.risk_service.evaluate_station_risk(
        station_id=payload.stationId,
        evaluated_at=payload.evaluatedAt,
        station_profile=payload.stationProfile,
        latest_readings=payload.latestReadings,
        recent_history=payload.recentHistory,
        telemetry_timestamp=payload.telemetryTimestamp,
    )
    if should_enqueue_s2:
        use_upstream = payload.stationProfile is None and payload.latestReadings is None
        background_tasks.add_task(
            cri_container.system2.execute_deep_analysis,
            assessment.assessmentId,
            station_profile=payload.stationProfile,
            use_upstream=use_upstream,
        )
    return assessment


# 2. getLatestRiskAssessment
@router.get("/stations/{station_id}/latest", response_model=RiskAssessmentDetail)
def get_latest_risk_assessment(
    station_id: UUID,
    includeDeepAnalysis: bool = Query(default=True),
) -> RiskAssessmentDetail:
    return cri_container.risk_service.get_latest_risk_assessment(
        station_id=station_id,
        include_deep_analysis=includeDeepAnalysis,
    )


# 3. getRiskAssessmentById
@router.get("/assessments/{assessment_id}", response_model=RiskAssessmentDetail)
def get_risk_assessment_by_id(
    assessment_id: UUID,
    includeDeepAnalysis: bool = Query(default=True),
) -> RiskAssessmentDetail:
    return cri_container.risk_service.get_risk_assessment_by_id(
        assessment_id=assessment_id,
        include_deep_analysis=includeDeepAnalysis,
    )


# 4. getMultiStationRiskSummary
@router.post("/stations/summary", response_model=list[StationRiskSummary])
def get_multi_station_risk_summary(
    payload: MultiStationRiskSummaryRequest,
) -> list[StationRiskSummary]:
    return cri_container.risk_service.get_multi_station_risk_summary(
        station_ids=payload.stationIds,
        min_risk_level=payload.minRiskLevel,
    )


# 5. getStationRiskHistory
@router.get("/stations/{station_id}/history", response_model=StationRiskHistory)
def get_station_risk_history(
    station_id: UUID,
    fromTimestamp: datetime = Query(...),
    toTimestamp: datetime = Query(...),
) -> StationRiskHistory:
    return cri_container.risk_service.get_station_risk_history(
        station_id=station_id,
        from_ts=fromTimestamp,
        to_ts=toTimestamp,
    )


# 6. getStationBaselines
@router.get("/stations/{station_id}/baselines", response_model=StationBaselineProfile)
def get_station_baselines(
    station_id: UUID,
    parameterCodes: list[WaterParameter] | None = Query(default=None),
    seasonBucket: SeasonBucket | None = Query(default=None),
    diurnalBucket: DiurnalBucket | None = Query(default=None),
) -> StationBaselineProfile:
    return cri_container.baseline_service.fetch_active_baselines(
        station_id=station_id,
        parameter_codes=parameterCodes,
        season_bucket=seasonBucket,
        diurnal_bucket=diurnalBucket,
    )


# 7. recomputeStationBaseline
@router.post("/stations/{station_id}/baselines/recompute", response_model=StationBaselineProfile)
def recompute_station_baseline(
    station_id: UUID,
    payload: RecomputeBaselineRequest,
) -> StationBaselineProfile:
    if payload.stationId != station_id:
        raise CRIError("INVALID_INPUT", "Path station_id must match payload stationId.", 400)

    as_of = payload.asOfTimestamp or datetime.now(timezone.utc)
    if payload.stationProfile is not None:
        profile = payload.stationProfile
    elif payload.historicalReadings is not None:
        profile = None
    else:
        profile = cri_container.upstream_client.fetch_station_metadata(station_id)

    if profile is not None and profile.operationalStatus in ("MAINTENANCE", "DECOMMISSIONED"):
        raise CRIError(
            "STATION_NOT_ACTIVE",
            f"Station {station_id} is in {profile.operationalStatus} status.",
            409,
        )

    if payload.historicalReadings is not None:
        readings = payload.historicalReadings
    else:
        readings = cri_container.upstream_client.fetch_telemetry_history(
            station_id, as_of - timedelta(days=payload.lookbackDays), as_of
        )

    return cri_container.baseline_service.compute_baselines_for_station(
        station_id=station_id,
        historical_readings=readings,
        as_of_timestamp=as_of,
    )


# 8. getRecurringPatterns
@router.get("/patterns", response_model=list[RecurringPatternSummary])
def get_recurring_patterns(
    fromTimestamp: datetime = Query(...),
    toTimestamp: datetime = Query(...),
    stationId: UUID | None = Query(default=None),
    stationIds: list[UUID] | None = Query(default=None),
    patternType: ContaminationPatternType | None = Query(default=None),
) -> list[RecurringPatternSummary]:
    return cri_container.risk_service.get_recurring_patterns(
        from_ts=fromTimestamp,
        to_ts=toTimestamp,
        station_id=stationId,
        station_ids=stationIds,
        pattern_type=patternType,
    )


# 9. requestDeepAnalysis
@router.post("/assessments/{assessment_id}/deep-analysis", response_model=DeepAnalysisJobStatus)
def request_deep_analysis(
    assessment_id: UUID,
    background_tasks: BackgroundTasks,
    payload: RequestDeepAnalysisRequest | None = None,
) -> DeepAnalysisJobStatus:
    job_status, pending = cri_container.risk_service.request_deep_analysis(assessment_id)
    use_upstream = not bool(
        payload and (payload.neighborStations or payload.neighborReadingsByStation)
    )
    background_tasks.add_task(
        cri_container.system2.execute_deep_analysis,
        assessment_id,
        pending.enrichmentId,
        payload.neighborStations if payload else None,
        payload.neighborReadingsByStation if payload else None,
        use_upstream=use_upstream,
    )
    return job_status


# 10. getDeepAnalysisResult
@router.get(
    "/assessments/{assessment_id}/deep-analysis",
    response_model=DeepAnalysisEnrichmentDetail,
)
def get_deep_analysis_result(assessment_id: UUID) -> DeepAnalysisEnrichmentDetail:
    return cri_container.risk_service.get_deep_analysis_result(assessment_id)


# 11. syncCalibrationFeedback
@router.post("/calibration/sync", response_model=CalibrationSyncSummary)
def sync_calibration_feedback(
    payload: SyncCalibrationFeedbackRequest | None = None,
) -> CalibrationSyncSummary:
    if payload is not None and payload.outcomes is not None:
        outcomes = payload.outcomes
    else:
        since = (
            payload.sinceTimestamp
            if payload and payload.sinceTimestamp
            else cri_container.registry.get_watermark()
        )
        max_records = payload.maxRecords if payload else None
        outcomes = cri_container.upstream_client.fetch_completed_lab_outcomes(
            since_ts=since,
            max_records=max_records,
        )
    return cri_container.calibration_service.sync_calibration_feedback(outcomes)


# 12. getModelRegistryStatus
@router.get("/models", response_model=ModelRegistryOverview)
def get_model_registry_status(
    scope: ModelScope | None = Query(default=None),
    scopeKey: str | None = Query(default=None),
    lifecycleStatus: ModelLifecycleStatus | None = Query(default=None),
) -> ModelRegistryOverview:
    return cri_container.calibration_service.get_model_registry_status(
        scope=scope,
        scope_key=scopeKey,
        lifecycle_status=lifecycleStatus,
    )


# 13. promoteModelVersion
@router.post("/models/{model_version_id}/promote", response_model=ModelVersionSummary)
def promote_model_version(
    model_version_id: UUID,
    payload: PromoteModelVersionRequest,
) -> ModelVersionSummary:
    if payload.modelVersionId != model_version_id:
        raise CRIError("INVALID_INPUT", "Path model_version_id must match payload modelVersionId.", 400)
    return cri_container.calibration_service.promote_model_version(
        model_id=model_version_id,
        approved_by_reference=payload.approvedByReference,
        promotion_note=payload.promotionNote,
        expected_version=payload.expectedVersion,
    )


# 14. rollbackModelVersion
@router.post("/models/{model_version_id}/rollback", response_model=ModelRollbackResult)
def rollback_model_version(
    model_version_id: UUID,
    payload: RollbackModelVersionRequest,
) -> ModelRollbackResult:
    if payload.modelVersionId != model_version_id:
        raise CRIError("INVALID_INPUT", "Path model_version_id must match payload modelVersionId.", 400)
    return cri_container.calibration_service.rollback_model_version(
        model_id=model_version_id,
        reason=payload.reason,
        triggered_by_reference=payload.triggeredByReference,
        expected_version=payload.expectedVersion,
    )
