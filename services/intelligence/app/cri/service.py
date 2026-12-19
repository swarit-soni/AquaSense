"""RiskAssessmentRepository, UpstreamTelemetryClient, and RiskAssessmentService (v2.0 LLD)."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import httpx

from app.config import get_settings
from app.cri.baselines import BaselineRepository, BaselineService, classify_diurnal_bucket
from app.cri.calibration import CalibrationService, ModelRegistryStore
from app.cri.recommendations import RecommendationEngine
from app.cri.safety_floor import DeterministicSafetyFloor
from app.cri.schemas import (
    AnalysisTier,
    CRIError,
    ContaminationPatternType,
    DeepAnalysisEnrichmentDetail,
    DeepAnalysisJobStatus,
    DeepAnalysisStatus,
    DeviationDirection,
    LabOutcomeRecordInput,
    RISK_LEVEL_ORDER,
    RecurringPatternSummary,
    RiskAssessmentDetail,
    RiskAssessmentSummary,
    RiskLevel,
    StationProfileInput,
    StationRiskHistory,
    StationRiskSummary,
    ValidatedReadingItem,
    WaterParameter,
)
from app.cri.system1 import System1FastEvaluator
from app.cri.system2 import System2DeepAnalyzer


class RiskAssessmentRepository:
    """In-memory repository preserving immutable RiskAssessments and additive System-2 enrichments."""

    def __init__(self) -> None:
        self._by_id: dict[UUID, RiskAssessmentDetail] = {}
        self._by_station_and_ts: dict[tuple[UUID, datetime], UUID] = {}
        self._by_station: dict[UUID, list[UUID]] = defaultdict(list)
        self._enrichments_by_assessment: dict[UUID, DeepAnalysisEnrichmentDetail] = {}
        self._recurring_patterns: dict[tuple[UUID, ContaminationPatternType], RecurringPatternSummary] = {}

    def save_assessment(self, assessment: RiskAssessmentDetail) -> RiskAssessmentDetail:
        key = (assessment.stationId, assessment.telemetryTimestamp)
        if key in self._by_station_and_ts:
            existing_id = self._by_station_and_ts[key]
            return self._by_id[existing_id]
        # Store an immutable copy
        stored = assessment.model_copy(deep=True)
        self._by_id[stored.assessmentId] = stored
        self._by_station_and_ts[key] = stored.assessmentId
        self._by_station[stored.stationId].append(stored.assessmentId)
        return stored

    def find_by_id(self, assessment_id: UUID) -> RiskAssessmentDetail | None:
        item = self._by_id.get(assessment_id)
        return item.model_copy(deep=True) if item is not None else None

    def find_by_station_and_telemetry_timestamp(
        self, station_id: UUID, telemetry_timestamp: datetime
    ) -> RiskAssessmentDetail | None:
        aid = self._by_station_and_ts.get((station_id, telemetry_timestamp))
        return self.find_by_id(aid) if aid is not None else None

    def find_latest_by_station(self, station_id: UUID) -> RiskAssessmentDetail | None:
        ids = self._by_station.get(station_id, [])
        if not ids:
            return None
        assessments = [self._by_id[i] for i in ids]
        assessments.sort(key=lambda a: (a.telemetryTimestamp, a.evaluatedAt), reverse=True)
        return assessments[0].model_copy(deep=True)

    def list_latest_assessments(self) -> list[RiskAssessmentDetail]:
        result: list[RiskAssessmentDetail] = []
        for sid in self._by_station:
            latest = self.find_latest_by_station(sid)
            if latest is not None:
                result.append(latest)
        return result

    def find_history_models_by_station(
        self,
        station_id: UUID,
        from_ts: datetime,
        to_ts: datetime,
    ) -> list[RiskAssessmentDetail]:
        ids = self._by_station.get(station_id, [])
        items = [
            self._by_id[i].model_copy(deep=True)
            for i in ids
            if from_ts <= self._by_id[i].telemetryTimestamp <= to_ts
        ]
        items.sort(key=lambda a: a.telemetryTimestamp, reverse=True)
        return items

    def save_deep_analysis_enrichment(
        self, enrichment: DeepAnalysisEnrichmentDetail
    ) -> DeepAnalysisEnrichmentDetail:
        # Strictly additive: never touches self._by_id[assessment_id]
        stored = enrichment.model_copy(deep=True)
        self._enrichments_by_assessment[stored.assessmentId] = stored
        return stored

    def find_deep_analysis_by_assessment_id(
        self, assessment_id: UUID
    ) -> DeepAnalysisEnrichmentDetail | None:
        item = self._enrichments_by_assessment.get(assessment_id)
        return item.model_copy(deep=True) if item is not None else None

    def upsert_recurring_pattern(self, assessment: RiskAssessmentDetail) -> None:
        if not assessment.warningCriteriaMet or assessment.detectedPatternType == ContaminationPatternType.NONE:
            return

        key = (assessment.stationId, assessment.detectedPatternType)
        affected = [
            d.parameterCode
            for d in assessment.parameterDeviations
            if d.deviationDirection != DeviationDirection.NORMAL
        ]
        diurnal = classify_diurnal_bucket(assessment.telemetryTimestamp).value.replace("_", " ").lower()

        existing = self._recurring_patterns.get(key)
        if existing is None:
            self._recurring_patterns[key] = RecurringPatternSummary(
                patternId=uuid4(),
                stationId=assessment.stationId,
                patternType=assessment.detectedPatternType,
                affectedParameters=affected,
                occurrenceCount=1,
                peakRiskLevel=assessment.riskLevel,
                typicalTimeWindow=f"Observed during {diurnal} window",
                firstObservedAt=assessment.telemetryTimestamp,
                lastObservedAt=assessment.telemetryTimestamp,
                summaryDescription=(
                    f"Recurring {assessment.detectedPatternType.value.replace('_', ' ').lower()} "
                    f"pattern at {assessment.stationCode}."
                ),
            )
            return

        # Cooldown check: count as a new episode if > 2 hours since last observation
        if (assessment.telemetryTimestamp - existing.lastObservedAt).total_seconds() >= 7200:
            existing.occurrenceCount += 1
        if assessment.telemetryTimestamp > existing.lastObservedAt:
            existing.lastObservedAt = assessment.telemetryTimestamp
        if assessment.telemetryTimestamp < existing.firstObservedAt:
            existing.firstObservedAt = assessment.telemetryTimestamp
        if RISK_LEVEL_ORDER[assessment.riskLevel] > RISK_LEVEL_ORDER[existing.peakRiskLevel]:
            existing.peakRiskLevel = assessment.riskLevel
        merged_params = list(dict.fromkeys(existing.affectedParameters + affected))
        existing.affectedParameters = merged_params

    def find_recurring_patterns(
        self,
        from_ts: datetime,
        to_ts: datetime,
        station_id: UUID | None = None,
        station_ids: list[UUID] | None = None,
        pattern_type: ContaminationPatternType | None = None,
    ) -> list[RecurringPatternSummary]:
        results: list[RecurringPatternSummary] = []
        allowed_ids: set[UUID] | None = None
        if station_id is not None:
            allowed_ids = {station_id}
        elif station_ids is not None:
            allowed_ids = set(station_ids)

        for p in self._recurring_patterns.values():
            if allowed_ids is not None and p.stationId not in allowed_ids:
                continue
            if pattern_type is not None and p.patternType != pattern_type:
                continue
            if p.lastObservedAt < from_ts or p.firstObservedAt > to_ts:
                continue
            results.append(p.model_copy(deep=True))

        results.sort(key=lambda r: (r.occurrenceCount, r.lastObservedAt), reverse=True)
        return results

    def clear(self) -> None:
        self._by_id.clear()
        self._by_station_and_ts.clear()
        self._by_station.clear()
        self._enrichments_by_assessment.clear()
        self._recurring_patterns.clear()


class UpstreamTelemetryClient:
    """Optional HTTP client fetching Station Metadata, Validated Telemetry, and Lab Outcomes from WEB_API_URL."""

    def _headers(self) -> dict[str, str]:
        settings = get_settings()
        return {"X-Internal-Secret": settings.internal_api_secret}

    def fetch_station_metadata(self, station_id: UUID) -> StationProfileInput:
        settings = get_settings()
        try:
            resp = httpx.get(
                f"{settings.web_api_url}/api/v1/stations/{station_id}",
                headers=self._headers(),
                timeout=settings.http_timeout_seconds,
            )
            if resp.status_code == 404:
                raise CRIError("STATION_NOT_FOUND", f"Station {station_id} not found", 404)
            resp.raise_for_status()
            data = resp.json()
            station = data.get("station", data)
            return self._parse_station_profile(station, fallback_id=station_id)
        except CRIError:
            raise
        except Exception as exc:
            raise CRIError(
                "TELEMETRY_SERVICE_UNAVAILABLE",
                f"Failed to fetch station metadata from upstream: {exc}",
                503,
            ) from exc

    @staticmethod
    def _parse_station_profile(
        station: dict, fallback_id: UUID | None = None
    ) -> StationProfileInput:
        raw_id = station.get("stationId", station.get("id", fallback_id))
        return StationProfileInput(
            stationId=UUID(str(raw_id)),
            stationCode=station.get("stationCode", str(raw_id)[:8]),
            name=station.get("name", ""),
            district=station.get("district", ""),
            blockOrUlb=station.get("blockOrUlb", ""),
            sourceType=station.get("sourceType", "RIVER"),
            operationalStatus=station.get("operationalStatus", "ACTIVE"),
            isPrioritySite=bool(station.get("isPrioritySite", False)),
            prioritySiteType=station.get("prioritySiteType"),
            expectedReportingIntervalMinutes=int(
                station.get("expectedReportingIntervalMinutes", 15)
            ),
        )

    def fetch_stations(
        self,
        district: str | None = None,
        block_or_ulb: str | None = None,
        source_type: str | None = None,
        operational_status: str | None = "ACTIVE",
    ) -> list[StationProfileInput]:
        """Query Station & Telemetry Registry.listStations for regional neighbor discovery."""
        settings = get_settings()
        params: dict[str, str] = {}
        if district:
            params["district"] = district
        if block_or_ulb:
            params["blockOrUlb"] = block_or_ulb
        if source_type:
            params["sourceType"] = source_type
        if operational_status:
            params["operationalStatus"] = operational_status
        try:
            resp = httpx.get(
                f"{settings.web_api_url}/api/v1/stations",
                params=params,
                headers=self._headers(),
                timeout=settings.http_timeout_seconds,
            )
            resp.raise_for_status()
            data = resp.json()
            items = data.get("stations", data if isinstance(data, list) else [])
            profiles: list[StationProfileInput] = []
            for item in items:
                if isinstance(item, dict) and (item.get("stationId") or item.get("id")):
                    profiles.append(self._parse_station_profile(item))
            return profiles
        except Exception as exc:
            raise CRIError(
                "TELEMETRY_SERVICE_UNAVAILABLE",
                f"Failed to list stations from upstream: {exc}",
                503,
            ) from exc

    def fetch_latest_readings(
        self, station_id: UUID
    ) -> tuple[list[ValidatedReadingItem], datetime | None]:
        settings = get_settings()
        try:
            resp = httpx.get(
                f"{settings.web_api_url}/api/v1/stations/{station_id}/telemetry/latest",
                headers=self._headers(),
                timeout=settings.http_timeout_seconds,
            )
            if resp.status_code == 404:
                raise CRIError("STATION_NOT_FOUND", f"Station {station_id} not found", 404)
            resp.raise_for_status()
            data = resp.json()
            readings = [ValidatedReadingItem.model_validate(r) for r in data.get("readings", [])]
            last_ts_raw = data.get("lastValidatedAt")
            last_ts = (
                datetime.fromisoformat(last_ts_raw.replace("Z", "+00:00"))
                if last_ts_raw
                else (max(r.recordedAt for r in readings) if readings else None)
            )
            return readings, last_ts
        except CRIError:
            raise
        except Exception as exc:
            raise CRIError(
                "TELEMETRY_SERVICE_UNAVAILABLE",
                f"Failed to fetch latest telemetry from upstream: {exc}",
                503,
            ) from exc

    def fetch_telemetry_history(
        self, station_id: UUID, from_ts: datetime, to_ts: datetime
    ) -> list[ValidatedReadingItem]:
        settings = get_settings()
        try:
            resp = httpx.get(
                f"{settings.web_api_url}/api/v1/stations/{station_id}/telemetry/history",
                params={"from": from_ts.isoformat(), "to": to_ts.isoformat()},
                headers=self._headers(),
                timeout=settings.http_timeout_seconds,
            )
            resp.raise_for_status()
            data = resp.json()
            return [ValidatedReadingItem.model_validate(r) for r in data.get("readings", [])]
        except Exception as exc:
            raise CRIError(
                "TELEMETRY_SERVICE_UNAVAILABLE",
                f"Failed to fetch telemetry history from upstream: {exc}",
                503,
            ) from exc

    def fetch_completed_lab_outcomes(
        self, since_ts: datetime | None = None, max_records: int | None = None
    ) -> list[LabOutcomeRecordInput]:
        settings = get_settings()
        params: dict[str, str | int] = {}
        if since_ts is not None:
            params["recordedAfter"] = since_ts.isoformat()
        if max_records is not None:
            params["limit"] = max_records
        try:
            resp = httpx.get(
                f"{settings.web_api_url}/api/v1/lab/outcomes/completed",
                params=params,
                headers=self._headers(),
                timeout=settings.http_timeout_seconds,
            )
            resp.raise_for_status()
            data = resp.json()
            items = data.get("outcomes", data if isinstance(data, list) else [])
            return [LabOutcomeRecordInput.model_validate(item) for item in items]
        except Exception as exc:
            raise CRIError(
                "LAB_VERIFICATION_SERVICE_UNAVAILABLE",
                f"Failed to fetch completed lab outcomes from upstream: {exc}",
                503,
            ) from exc


class RiskAssessmentService:
    """Core runtime orchestrator for Contamination Risk Intelligence."""

    def __init__(
        self,
        assessment_repo: RiskAssessmentRepository,
        baseline_service: BaselineService,
        system1: System1FastEvaluator,
        system2: System2DeepAnalyzer,
        recommendations: RecommendationEngine,
        calibration_service: CalibrationService,
        registry: ModelRegistryStore,
        upstream_client: UpstreamTelemetryClient,
    ) -> None:
        self.assessment_repo = assessment_repo
        self.baseline_service = baseline_service
        self.system1 = system1
        self.system2 = system2
        self.recommendations = recommendations
        self.calibration_service = calibration_service
        self.registry = registry
        self.upstream_client = upstream_client

    def _project_assessment(
        self, assessment: RiskAssessmentDetail, include_deep_analysis: bool = True
    ) -> RiskAssessmentDetail:
        """Project latest additive DeepAnalysisEnrichment status without mutating stored snapshot."""
        enrichment = self.assessment_repo.find_deep_analysis_by_assessment_id(
            assessment.assessmentId
        )
        projected = assessment.model_copy(deep=True)
        if enrichment is not None:
            projected.deepAnalysisStatus = enrichment.status
            if include_deep_analysis and enrichment.status == DeepAnalysisStatus.COMPLETED:
                projected.deepAnalysisEnrichment = enrichment
        return projected

    def evaluate_station_risk(
        self,
        station_id: UUID,
        evaluated_at: datetime | None = None,
        station_profile: StationProfileInput | None = None,
        latest_readings: list[ValidatedReadingItem] | None = None,
        recent_history: list[ValidatedReadingItem] | None = None,
        telemetry_timestamp: datetime | None = None,
    ) -> tuple[RiskAssessmentDetail, bool]:
        """Execute System-1 evaluation + BIS Safety Floor; returns (assessment, should_enqueue_system2)."""
        now = evaluated_at or datetime.now(timezone.utc)
        if now > datetime.now(timezone.utc) + timedelta(minutes=15):
            raise CRIError(
                "INVALID_INPUT",
                "evaluatedAt cannot be unreasonably far in the future.",
                400,
            )

        # 1. Resolve station profile (direct payload or upstream fetch)
        profile = station_profile or self.upstream_client.fetch_station_metadata(station_id)
        if profile.operationalStatus in ("MAINTENANCE", "DECOMMISSIONED"):
            raise CRIError(
                "STATION_NOT_ACTIVE",
                f"Station {station_id} is in {profile.operationalStatus} status and cannot be evaluated.",
                409,
            )

        # 2. Resolve latest validated readings
        if latest_readings is not None:
            readings = latest_readings
            last_validated_at = telemetry_timestamp or (
                max(r.recordedAt for r in readings) if readings else None
            )
        else:
            readings, last_validated_at = self.upstream_client.fetch_latest_readings(station_id)

        if not readings or last_validated_at is None:
            raise CRIError(
                "NO_VALIDATED_TELEMETRY",
                f"No validated telemetry readings available for station {station_id}.",
                422,
            )

        # 3. Freshness check
        settings = get_settings()
        max_age_minutes = max(
            60.0, profile.expectedReportingIntervalMinutes * settings.telemetry_freshness_multiplier
        )
        age_minutes = (now - last_validated_at).total_seconds() / 60.0
        if age_minutes > max_age_minutes:
            raise CRIError(
                "STALE_TELEMETRY",
                f"Latest telemetry is {age_minutes:.1f} minutes old (freshness limit: {max_age_minutes:.1f} min).",
                422,
            )

        # 4. Snapshot idempotency on (stationId, telemetryTimestamp)
        existing = self.assessment_repo.find_by_station_and_telemetry_timestamp(
            station_id, last_validated_at
        )
        if existing is not None:
            return self._project_assessment(existing, include_deep_analysis=True), False

        # 5. Recent history window
        if recent_history is not None:
            history = recent_history
        elif latest_readings is not None:
            history = []
        else:
            history = self.upstream_client.fetch_telemetry_history(
                station_id, last_validated_at - timedelta(hours=6), last_validated_at
            )

        # 6. Resolve seasonal/diurnal baseline context
        baselines, baseline_maturity = self.baseline_service.resolve_matching_baseline_bucket(
            station_id, last_validated_at
        )

        # 7. Active model resolution & System-1 fast evaluation + BIS Safety Floor
        active_model = self.registry.find_active_model(
            station_id=station_id,
            district=profile.district or None,
            source_type=profile.sourceType or None,
        )
        decision = self.system1.evaluate(
            latest_readings=readings,
            recent_history=history,
            baselines=baselines,
            baseline_maturity=baseline_maturity,
            active_model=active_model,
        )

        # Log shadow model evaluation count non-blockingly
        for shadow in self.registry.find_shadow_models():
            self.registry.increment_shadow_evaluations(shadow.id)

        deviations = decision.parameter_deviations or []

        # 8. SOP-grounded explanation, localized summaries, lab tests, and operator actions
        explanation = self.recommendations.build_plain_language_explanation(
            station_code=profile.stationCode,
            risk_level=decision.risk_level,
            trend_direction=decision.trend_direction,
            pattern_type=decision.detected_pattern_type,
            deviations=deviations,
            predicted_ttb_minutes=decision.predicted_time_to_breach_minutes,
            projected_breach_param=decision.projected_breach_parameter,
            safety_floor_override=decision.safety_floor_override_applied,
        )
        localized = self.recommendations.build_localized_summaries(
            station_code=profile.stationCode,
            risk_level=decision.risk_level,
            trend_direction=decision.trend_direction,
            pattern_type=decision.detected_pattern_type,
        )
        lab_tests = self.recommendations.suggest_confirmatory_lab_tests(
            risk_level=decision.risk_level,
            pattern_type=decision.detected_pattern_type,
            deviations=deviations,
        )
        actions = self.recommendations.suggest_immediate_actions(
            risk_level=decision.risk_level,
            pattern_type=decision.detected_pattern_type,
            source_type=profile.sourceType,
        )

        should_enqueue_s2 = (
            decision.warning_criteria_met
            or RISK_LEVEL_ORDER[decision.risk_level] >= RISK_LEVEL_ORDER[RiskLevel.MODERATE]
        )
        initial_s2_status = (
            DeepAnalysisStatus.PENDING if should_enqueue_s2 else DeepAnalysisStatus.NOT_REQUIRED
        )

        assessment = RiskAssessmentDetail(
            assessmentId=uuid4(),
            stationId=station_id,
            stationCode=profile.stationCode,
            evaluatedAt=now,
            telemetryTimestamp=last_validated_at,
            riskLevel=decision.risk_level,
            riskScore=decision.risk_score,
            trendDirection=decision.trend_direction,
            baselineMaturity=baseline_maturity,
            warningCriteriaMet=decision.warning_criteria_met,
            detectedPatternType=decision.detected_pattern_type,
            predictedTimeToBreachMinutes=decision.predicted_time_to_breach_minutes,
            projectedBreachParameter=decision.projected_breach_parameter,
            confidenceScore=decision.confidence_score,
            modelVersionId=active_model.id if active_model is not None else None,
            modelVersionTag=decision.model_version_tag,
            evaluationMode=decision.evaluation_mode,
            analysisTier=AnalysisTier.SYSTEM_1_FAST,
            safetyFloorOverrideApplied=decision.safety_floor_override_applied,
            deepAnalysisStatus=initial_s2_status,
            plainLanguageExplanation=explanation,
            localizedSummaries=localized,
            parameterDeviations=deviations,
            recommendedLabTests=lab_tests,
            recommendedActions=actions,
            deepAnalysisEnrichment=None,
        )

        saved = self.assessment_repo.save_assessment(assessment)
        self.assessment_repo.upsert_recurring_pattern(saved)

        if should_enqueue_s2:
            self.system2.create_pending_enrichment(saved)

        return saved, should_enqueue_s2

    def get_latest_risk_assessment(
        self, station_id: UUID, include_deep_analysis: bool = True
    ) -> RiskAssessmentDetail:
        latest = self.assessment_repo.find_latest_by_station(station_id)
        if latest is None:
            raise CRIError(
                "RISK_ASSESSMENT_NOT_FOUND",
                f"No risk assessment found for station {station_id}.",
                404,
            )
        return self._project_assessment(latest, include_deep_analysis=include_deep_analysis)

    def get_risk_assessment_by_id(
        self, assessment_id: UUID, include_deep_analysis: bool = True
    ) -> RiskAssessmentDetail:
        assessment = self.assessment_repo.find_by_id(assessment_id)
        if assessment is None:
            raise CRIError(
                "RISK_ASSESSMENT_NOT_FOUND",
                f"Risk assessment {assessment_id} not found.",
                404,
            )
        return self._project_assessment(assessment, include_deep_analysis=include_deep_analysis)

    def get_multi_station_risk_summary(
        self,
        station_ids: list[UUID],
        min_risk_level: RiskLevel | None = None,
    ) -> list[StationRiskSummary]:
        if not station_ids:
            raise CRIError("INVALID_INPUT", "stationIds must not be empty.", 400)

        summaries: list[StationRiskSummary] = []
        for sid in station_ids:
            latest = self.assessment_repo.find_latest_by_station(sid)
            if latest is None:
                if min_risk_level is None:
                    summaries.append(StationRiskSummary(stationId=sid, hasAssessment=False))
                continue
            projected = self._project_assessment(latest, include_deep_analysis=False)
            if (
                min_risk_level is not None
                and RISK_LEVEL_ORDER[projected.riskLevel] < RISK_LEVEL_ORDER[min_risk_level]
            ):
                continue
            summaries.append(
                StationRiskSummary(
                    stationId=sid,
                    hasAssessment=True,
                    latestAssessmentId=projected.assessmentId,
                    riskLevel=projected.riskLevel,
                    riskScore=projected.riskScore,
                    trendDirection=projected.trendDirection,
                    warningCriteriaMet=projected.warningCriteriaMet,
                    detectedPatternType=projected.detectedPatternType,
                    predictedTimeToBreachMinutes=projected.predictedTimeToBreachMinutes,
                    projectedBreachParameter=projected.projectedBreachParameter,
                    confidenceScore=projected.confidenceScore,
                    evaluationMode=projected.evaluationMode,
                    safetyFloorOverrideApplied=projected.safetyFloorOverrideApplied,
                    deepAnalysisStatus=projected.deepAnalysisStatus,
                    plainLanguageExplanation=projected.plainLanguageExplanation,
                    localizedSummaries=projected.localizedSummaries,
                    evaluatedAt=projected.evaluatedAt,
                    telemetryTimestamp=projected.telemetryTimestamp,
                    baselineMaturity=projected.baselineMaturity,
                )
            )
        return summaries

    def get_station_risk_history(
        self,
        station_id: UUID,
        from_ts: datetime,
        to_ts: datetime,
    ) -> StationRiskHistory:
        if from_ts > to_ts:
            raise CRIError("INVALID_TIME_RANGE", "fromTimestamp must be <= toTimestamp.", 400)

        items = self.assessment_repo.find_history_models_by_station(station_id, from_ts, to_ts)
        summaries: list[RiskAssessmentSummary] = []
        for a in items:
            projected = self._project_assessment(a, include_deep_analysis=False)
            summaries.append(
                RiskAssessmentSummary(
                    assessmentId=projected.assessmentId,
                    evaluatedAt=projected.evaluatedAt,
                    telemetryTimestamp=projected.telemetryTimestamp,
                    riskLevel=projected.riskLevel,
                    riskScore=projected.riskScore,
                    trendDirection=projected.trendDirection,
                    warningCriteriaMet=projected.warningCriteriaMet,
                    detectedPatternType=projected.detectedPatternType,
                    predictedTimeToBreachMinutes=projected.predictedTimeToBreachMinutes,
                    projectedBreachParameter=projected.projectedBreachParameter,
                    confidenceScore=projected.confidenceScore,
                    modelVersionTag=projected.modelVersionTag,
                    evaluationMode=projected.evaluationMode,
                    safetyFloorOverrideApplied=projected.safetyFloorOverrideApplied,
                    deepAnalysisStatus=projected.deepAnalysisStatus,
                )
            )
        return StationRiskHistory(
            stationId=station_id,
            fromTimestamp=from_ts,
            toTimestamp=to_ts,
            assessments=summaries,
        )

    def get_recurring_patterns(
        self,
        from_ts: datetime,
        to_ts: datetime,
        station_id: UUID | None = None,
        station_ids: list[UUID] | None = None,
        pattern_type: ContaminationPatternType | None = None,
    ) -> list[RecurringPatternSummary]:
        if from_ts > to_ts:
            raise CRIError("INVALID_TIME_RANGE", "fromTimestamp must be <= toTimestamp.", 400)
        return self.assessment_repo.find_recurring_patterns(
            from_ts=from_ts,
            to_ts=to_ts,
            station_id=station_id,
            station_ids=station_ids,
            pattern_type=pattern_type,
        )

    def request_deep_analysis(
        self,
        assessment_id: UUID,
    ) -> tuple[DeepAnalysisJobStatus, DeepAnalysisEnrichmentDetail]:
        assessment = self.assessment_repo.find_by_id(assessment_id)
        if assessment is None:
            raise CRIError(
                "RISK_ASSESSMENT_NOT_FOUND",
                f"Risk assessment {assessment_id} not found.",
                404,
            )

        existing = self.assessment_repo.find_deep_analysis_by_assessment_id(assessment_id)
        if existing is not None:
            if existing.status == DeepAnalysisStatus.COMPLETED:
                raise CRIError(
                    "DEEP_ANALYSIS_ALREADY_COMPLETED",
                    f"Deep analysis for assessment {assessment_id} is already completed.",
                    409,
                )
            if existing.status in (DeepAnalysisStatus.PENDING, DeepAnalysisStatus.IN_PROGRESS):
                raise CRIError(
                    "DEEP_ANALYSIS_IN_PROGRESS",
                    f"Deep analysis for assessment {assessment_id} is already {existing.status.value}.",
                    409,
                )

        pending = self.system2.create_pending_enrichment(assessment)
        status = DeepAnalysisJobStatus(
            assessmentId=assessment_id,
            enrichmentId=pending.enrichmentId,
            deepAnalysisStatus=pending.status,
            requestedAt=pending.requestedAt,
        )
        return status, pending

    def get_deep_analysis_result(self, assessment_id: UUID) -> DeepAnalysisEnrichmentDetail:
        assessment = self.assessment_repo.find_by_id(assessment_id)
        if assessment is None:
            raise CRIError(
                "RISK_ASSESSMENT_NOT_FOUND",
                f"Risk assessment {assessment_id} not found.",
                404,
            )
        enrichment = self.assessment_repo.find_deep_analysis_by_assessment_id(assessment_id)
        if enrichment is None:
            raise CRIError(
                "DEEP_ANALYSIS_NOT_FOUND",
                f"No deep analysis enrichment exists for assessment {assessment_id}.",
                404,
            )
        return enrichment


# ---------------------------------------------------------------------------
# Singleton Service Container
# ---------------------------------------------------------------------------


class CRIContainer:
    def __init__(self) -> None:
        self.safety_floor = DeterministicSafetyFloor()
        self.baseline_repo = BaselineRepository()
        self.baseline_service = BaselineService(self.baseline_repo, self.safety_floor)
        self.assessment_repo = RiskAssessmentRepository()
        self.registry = ModelRegistryStore()
        self.upstream_client = UpstreamTelemetryClient()
        self.system1 = System1FastEvaluator(self.safety_floor)
        self.system2 = System2DeepAnalyzer(
            self.assessment_repo,
            self.upstream_client,
            self.safety_floor,
            self.baseline_service,
        )
        self.recommendations = RecommendationEngine()
        self.calibration_service = CalibrationService(self.registry, self.assessment_repo)
        self.risk_service = RiskAssessmentService(
            assessment_repo=self.assessment_repo,
            baseline_service=self.baseline_service,
            system1=self.system1,
            system2=self.system2,
            recommendations=self.recommendations,
            calibration_service=self.calibration_service,
            registry=self.registry,
            upstream_client=self.upstream_client,
        )

    def reset(self) -> None:
        self.baseline_repo.clear()
        self.assessment_repo.clear()
        self.registry.reset()


cri_container = CRIContainer()
