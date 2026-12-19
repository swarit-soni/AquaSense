"""Unit & integration tests for Contamination Risk Intelligence (v2.0 LLD)."""

from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from app.cri.baselines import BaselineRepository, BaselineService
from app.cri.safety_floor import DeterministicSafetyFloor, System1Decision
from app.cri.schemas import (
    AnalysisTier,
    BaselineMaturity,
    BisParameterResultInput,
    ContaminationPatternType,
    DeepAnalysisStatus,
    EvaluationMode,
    FeedbackQualityStatus,
    LabOutcomeRecordInput,
    LabVerdict,
    ModelLifecycleStatus,
    ModelMaturityStage,
    ModelScope,
    ModelVersion,
    PublicLanguageCode,
    RiskLevel,
    SeasonBucket,
    StationProfileInput,
    TrendDirection,
    ValidatedReadingItem,
    WaterParameter,
)
from app.cri.service import cri_container
from app.main import app


@pytest.fixture(autouse=True)
def reset_container() -> None:
    cri_container.reset()


def _station_profile(station_id: UUID, code: str = "STN-SCH-01") -> StationProfileInput:
    return StationProfileInput(
        stationId=station_id,
        stationCode=code,
        name="Government Primary School Intake",
        district="Varanasi",
        blockOrUlb="Kashi Vidyapeeth",
        sourceType="RIVER",
        operationalStatus="ACTIVE",
        isPrioritySite=True,
        prioritySiteType="SCHOOL",
        expectedReportingIntervalMinutes=15,
    )


def _normal_readings(ts: datetime) -> list[ValidatedReadingItem]:
    return [
        ValidatedReadingItem(parameterCode=WaterParameter.PH, value=7.3, unit="pH", recordedAt=ts),
        ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=0.6, unit="NTU", recordedAt=ts),
        ValidatedReadingItem(parameterCode=WaterParameter.TDS, value=280.0, unit="mg/L", recordedAt=ts),
        ValidatedReadingItem(parameterCode=WaterParameter.RESIDUAL_CHLORINE, value=0.45, unit="mg/L", recordedAt=ts),
        ValidatedReadingItem(parameterCode=WaterParameter.DISSOLVED_OXYGEN, value=7.2, unit="mg/L", recordedAt=ts),
    ]


# ---------------------------------------------------------------------------
# 1. BIS IS 10500 Deterministic Safety Floor Tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "param,value,unit",
    [
        (WaterParameter.PH, 5.8, "pH"),
        (WaterParameter.PH, 9.1, "pH"),
        (WaterParameter.TURBIDITY, 6.4, "NTU"),
        (WaterParameter.TDS, 2350.0, "mg/L"),
        (WaterParameter.RESIDUAL_CHLORINE, 0.08, "mg/L"),
    ],
)
def test_safety_floor_cannot_be_suppressed_by_low_ml_prediction(
    param: WaterParameter, value: float, unit: str
) -> None:
    """Even if ML predicts LOW with risk_score=5 and warningCriteriaMet=False, BIS floor forces CRITICAL."""
    floor = DeterministicSafetyFloor()
    ts = datetime.now(timezone.utc)
    ml_low_decision = System1Decision(
        risk_level=RiskLevel.LOW,
        risk_score=5.0,
        trend_direction=TrendDirection.STABLE,
        warning_criteria_met=False,
        detected_pattern_type=ContaminationPatternType.NONE,
        predicted_time_to_breach_minutes=None,
        projected_breach_parameter=None,
        confidence_score=0.45,
        evaluation_mode=EvaluationMode.ML_PRIMARY,
        model_version_tag="test-ml-model",
        safety_floor_override_applied=False,
    )
    readings = [
        ValidatedReadingItem(parameterCode=param, value=value, unit=unit, recordedAt=ts),
    ]

    enforced = floor.enforce_bis_safety_floor(ml_low_decision, readings)
    assert enforced.risk_level == RiskLevel.CRITICAL
    assert enforced.warning_criteria_met is True
    assert enforced.predicted_time_to_breach_minutes == 0.0
    assert enforced.projected_breach_parameter == param
    assert enforced.safety_floor_override_applied is True
    assert enforced.risk_score >= 92.0


def test_safety_floor_elevates_acceptable_limit_breach_to_high() -> None:
    floor = DeterministicSafetyFloor()
    ts = datetime.now(timezone.utc)
    ml_low = System1Decision(
        risk_level=RiskLevel.LOW,
        risk_score=12.0,
        trend_direction=TrendDirection.WORSENING,
        warning_criteria_met=False,
        detected_pattern_type=ContaminationPatternType.NONE,
        predicted_time_to_breach_minutes=180.0,
        projected_breach_parameter=WaterParameter.TURBIDITY,
        confidence_score=0.6,
        evaluation_mode=EvaluationMode.ML_PRIMARY,
        model_version_tag="test-ml-model",
    )
    readings = [
        ValidatedReadingItem(
            parameterCode=WaterParameter.TURBIDITY,
            value=2.5,  # > 1.0 NTU acceptable, <= 5.0 NTU permissible
            unit="NTU",
            recordedAt=ts,
        )
    ]
    enforced = floor.enforce_bis_safety_floor(ml_low, readings)
    assert enforced.risk_level == RiskLevel.HIGH
    assert enforced.warning_criteria_met is True
    assert enforced.predicted_time_to_breach_minutes == 0.0
    assert enforced.safety_floor_override_applied is True


def test_system1_fallback_deterministic_on_ml_error() -> None:
    ts = datetime.now(timezone.utc)
    active = cri_container.registry.find_active_model()
    decision = cri_container.system1.evaluate(
        latest_readings=_normal_readings(ts),
        recent_history=[],
        baselines={},
        baseline_maturity=BaselineMaturity.PROVISIONAL,
        active_model=active,
        force_ml_error=True,
    )
    assert decision.evaluation_mode == EvaluationMode.FALLBACK_DETERMINISTIC
    assert decision.risk_level == RiskLevel.LOW


# ---------------------------------------------------------------------------
# 2. System-1 Latency (< 250 ms) & Idempotency Tests
# ---------------------------------------------------------------------------


def test_system1_evaluate_station_risk_completes_under_250ms() -> None:
    station_id = uuid4()
    now = datetime.now(timezone.utc)
    profile = _station_profile(station_id)

    # Warm-up call once (first scikit-learn/LGBM call may JIT-init)
    cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now - timedelta(minutes=30),
        station_profile=profile,
        latest_readings=_normal_readings(now - timedelta(minutes=30)),
        recent_history=[],
        telemetry_timestamp=now - timedelta(minutes=30),
    )

    # Measure monsoon runoff contamination evaluation
    runoff_readings = [
        ValidatedReadingItem(parameterCode=WaterParameter.PH, value=7.1, unit="pH", recordedAt=now),
        ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=7.8, unit="NTU", recordedAt=now),
        ValidatedReadingItem(parameterCode=WaterParameter.TDS, value=490.0, unit="mg/L", recordedAt=now),
        ValidatedReadingItem(parameterCode=WaterParameter.RESIDUAL_CHLORINE, value=0.12, unit="mg/L", recordedAt=now),
    ]
    history = [
        ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=1.2, unit="NTU", recordedAt=now - timedelta(hours=2)),
        ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=3.4, unit="NTU", recordedAt=now - timedelta(hours=1)),
        ValidatedReadingItem(parameterCode=WaterParameter.RESIDUAL_CHLORINE, value=0.40, unit="mg/L", recordedAt=now - timedelta(hours=2)),
        ValidatedReadingItem(parameterCode=WaterParameter.RESIDUAL_CHLORINE, value=0.22, unit="mg/L", recordedAt=now - timedelta(hours=1)),
    ]

    t0 = time.perf_counter()
    assessment, should_enqueue_s2 = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now,
        station_profile=profile,
        latest_readings=runoff_readings,
        recent_history=history,
        telemetry_timestamp=now,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    assert elapsed_ms < 250.0, f"System-1 took {elapsed_ms:.2f} ms (budget < 250 ms)"
    assert assessment.riskLevel == RiskLevel.CRITICAL
    assert assessment.warningCriteriaMet is True
    assert assessment.detectedPatternType == ContaminationPatternType.MICROBIAL_RUNOFF
    assert assessment.analysisTier == AnalysisTier.SYSTEM_1_FAST
    assert should_enqueue_s2 is True
    assert assessment.localizedSummaries is not None
    langs = {s.languageCode for s in assessment.localizedSummaries}
    assert {PublicLanguageCode.EN, PublicLanguageCode.HI}.issubset(langs)
    assert all(s.templateValidated is True for s in assessment.localizedSummaries)
    assert len(assessment.recommendedLabTests) >= 1
    assert len(assessment.recommendedActions) >= 1

    # Idempotency check: same (stationId, telemetryTimestamp) returns identical assessmentId
    second, should_enqueue_again = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now,
        station_profile=profile,
        latest_readings=runoff_readings,
        recent_history=history,
        telemetry_timestamp=now,
    )
    assert second.assessmentId == assessment.assessmentId
    assert should_enqueue_again is False


# ---------------------------------------------------------------------------
# 3. Seasonal/Diurnal Baseline Computation & Spike Exclusion Tests
# ---------------------------------------------------------------------------


def test_seasonal_diurnal_baseline_computation_and_spike_exclusion() -> None:
    repo = BaselineRepository()
    service = BaselineService(repo)
    station_id = uuid4()

    # 30 normal monsoon morning readings (turbidity ~ 0.55 NTU) + 3 extreme contamination spikes (18.0 NTU)
    base_ts = datetime(2026, 7, 15, 8, 0, tzinfo=timezone.utc)  # MONSOON + MORNING_PEAK
    readings: list[ValidatedReadingItem] = []
    for i in range(30):
        readings.append(
            ValidatedReadingItem(
                parameterCode=WaterParameter.TURBIDITY,
                value=0.50 + (i % 5) * 0.02,
                unit="NTU",
                recordedAt=base_ts - timedelta(days=i % 10, minutes=(i % 3) * 15),
            )
        )
    # Inject severe spikes that MUST be excluded
    for spike_val in (12.0, 18.5, 25.0):
        readings.append(
            ValidatedReadingItem(
                parameterCode=WaterParameter.TURBIDITY,
                value=spike_val,
                unit="NTU",
                recordedAt=base_ts - timedelta(days=2),
            )
        )

    profile = service.compute_baselines_for_station(station_id, readings, as_of_timestamp=base_ts)
    assert profile.overallMaturity == BaselineMaturity.ESTABLISHED
    assert len(profile.baselines) == 1
    turb_base = profile.baselines[0]
    assert turb_base.sampleCount == 30
    assert turb_base.normalMean < 0.65
    assert turb_base.normalMax < 1.0  # Spikes were completely excluded

    assert len(profile.seasonalBuckets) >= 1
    monsoon_buckets = [b for b in profile.seasonalBuckets if b.seasonBucket == SeasonBucket.MONSOON]
    assert len(monsoon_buckets) >= 1
    assert monsoon_buckets[0].maturityStatus == BaselineMaturity.ESTABLISHED

    # Cold-start station with only 5 samples -> PROVISIONAL
    cold_station = uuid4()
    sparse_readings = readings[:5]
    cold_profile = service.compute_baselines_for_station(
        cold_station, sparse_readings, as_of_timestamp=base_ts
    )
    assert cold_profile.overallMaturity == BaselineMaturity.PROVISIONAL


# ---------------------------------------------------------------------------
# 4. System-2 Async Enrichment (Additive, Never Mutates System-1)
# ---------------------------------------------------------------------------


def test_system2_enrichment_is_additive_and_never_mutates_system1() -> None:
    client = TestClient(app)
    station_a = uuid4()
    station_b = uuid4()
    now = datetime.now(timezone.utc)

    # First evaluate neighbor station B with elevated risk so regional correlation finds it
    resp_b = client.post(
        "/api/v1/cri/evaluate",
        json={
            "stationId": str(station_b),
            "evaluatedAt": now.isoformat(),
            "telemetryTimestamp": now.isoformat(),
            "stationProfile": _station_profile(station_b, "STN-NBR-02").model_dump(mode="json"),
            "latestReadings": [
                {
                    "parameterCode": "TURBIDITY",
                    "value": 6.2,
                    "unit": "NTU",
                    "recordedAt": now.isoformat(),
                },
                {
                    "parameterCode": "RESIDUAL_CHLORINE",
                    "value": 0.15,
                    "unit": "mg/L",
                    "recordedAt": now.isoformat(),
                },
            ],
        },
    )
    assert resp_b.status_code == 200

    # Now evaluate station A -> FastAPI BackgroundTasks runs System-2 automatically
    resp_a = client.post(
        "/api/v1/cri/evaluate",
        json={
            "stationId": str(station_a),
            "evaluatedAt": now.isoformat(),
            "telemetryTimestamp": now.isoformat(),
            "stationProfile": _station_profile(station_a, "STN-SCH-01").model_dump(mode="json"),
            "latestReadings": [
                {
                    "parameterCode": "TURBIDITY",
                    "value": 7.5,
                    "unit": "NTU",
                    "recordedAt": now.isoformat(),
                },
                {
                    "parameterCode": "RESIDUAL_CHLORINE",
                    "value": 0.10,
                    "unit": "mg/L",
                    "recordedAt": now.isoformat(),
                },
            ],
        },
    )
    assert resp_a.status_code == 200
    s1_payload = resp_a.json()
    assessment_id = s1_payload["assessmentId"]

    # Fetch stored System-1 snapshot directly from repo to prove zero mutation
    stored_raw = cri_container.assessment_repo.find_by_id(UUID(assessment_id))
    assert stored_raw is not None
    assert stored_raw.riskScore == s1_payload["riskScore"]
    assert stored_raw.riskLevel.value == s1_payload["riskLevel"]
    assert stored_raw.plainLanguageExplanation == s1_payload["plainLanguageExplanation"]
    assert stored_raw.analysisTier == AnalysisTier.SYSTEM_1_FAST
    assert stored_raw.deepAnalysisEnrichment is None

    # Fetch System-2 additive enrichment via HTTP endpoint
    enr_resp = client.get(f"/api/v1/cri/assessments/{assessment_id}/deep-analysis")
    assert enr_resp.status_code == 200
    enr = enr_resp.json()
    assert enr["status"] == DeepAnalysisStatus.COMPLETED.value
    assert len(enr["rootCauseHypotheses"]) >= 1
    assert str(station_b) in enr["correlatedStationIds"]
    assert enr["enrichedExplanation"]

    # Read endpoint projects additive enrichment alongside intact System-1 fields
    by_id_resp = client.get(f"/api/v1/cri/assessments/{assessment_id}")
    assert by_id_resp.status_code == 200
    combined = by_id_resp.json()
    assert combined["riskScore"] == s1_payload["riskScore"]
    assert combined["deepAnalysisStatus"] == DeepAnalysisStatus.COMPLETED.value
    assert combined["deepAnalysisEnrichment"]["enrichmentId"] == enr["enrichmentId"]


# ---------------------------------------------------------------------------
# 5. Calibration Screening & Model Governance (SHADOW -> ACTIVE -> ROLLED_BACK)
# ---------------------------------------------------------------------------


def test_calibration_screening_lag_suspect_and_model_lifecycle() -> None:
    station_id = uuid4()
    now = datetime.now(timezone.utc)
    profile = _station_profile(station_id)

    # Create a CRITICAL safety-floor assessment at t0
    t0 = now - timedelta(hours=2)
    assessment, _ = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=t0,
        station_profile=profile,
        latest_readings=[
            ValidatedReadingItem(parameterCode=WaterParameter.PH, value=5.4, unit="pH", recordedAt=t0),
            ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=6.8, unit="NTU", recordedAt=t0),
        ],
        recent_history=[],
        telemetry_timestamp=t0,
    )
    assert assessment.safetyFloorOverrideApplied is True

    outcomes = [
        # 1. Valid ACCEPTED outcome (2h lag)
        LabOutcomeRecordInput(
            outcomeId=uuid4(),
            incidentId=uuid4(),
            stationId=station_id,
            verdict=LabVerdict.LAB_CONFIRMED,
            testedAt=t0 + timedelta(hours=2),
            recordedAt=now,
            parameterResults=[
                BisParameterResultInput(parameterCode=WaterParameter.PH, measuredValue=5.5, bisCompliant=False)
            ],
        ),
        # 2. EXCESSIVE_SAMPLING_LAG outcome (24h lag > 12h limit)
        LabOutcomeRecordInput(
            outcomeId=uuid4(),
            incidentId=uuid4(),
            stationId=station_id,
            verdict=LabVerdict.FALSE_ALARM,
            testedAt=t0 + timedelta(hours=24),
            recordedAt=now,
        ),
        # 3. QUARANTINED_SUSPECT outcome (FALSE_ALARM contradicting non-compliant BIS result)
        LabOutcomeRecordInput(
            outcomeId=uuid4(),
            incidentId=uuid4(),
            stationId=station_id,
            verdict=LabVerdict.FALSE_ALARM,
            testedAt=t0 + timedelta(hours=1),
            recordedAt=now,
            parameterResults=[
                BisParameterResultInput(parameterCode=WaterParameter.TURBIDITY, measuredValue=8.2, bisCompliant=False)
            ],
        ),
        # 4. UNMATCHED_ASSESSMENT (unknown station)
        LabOutcomeRecordInput(
            outcomeId=uuid4(),
            incidentId=uuid4(),
            stationId=uuid4(),
            verdict=LabVerdict.LAB_CONFIRMED,
            testedAt=now,
            recordedAt=now,
        ),
    ]

    summary = cri_container.calibration_service.sync_calibration_feedback(outcomes)
    assert summary.outcomesFetched == 4
    assert summary.acceptedCount == 1
    assert summary.excludedLagCount == 1
    assert summary.quarantinedCount == 1
    assert summary.unmatchedCount == 1

    # Verify SHADOW -> ACTIVE -> ROLLED_BACK lifecycle
    overview = cri_container.calibration_service.get_model_registry_status()
    shadow_models = [m for m in overview.models if m.lifecycleStatus == ModelLifecycleStatus.SHADOW]
    active_models = [m for m in overview.models if m.lifecycleStatus == ModelLifecycleStatus.ACTIVE]
    assert len(shadow_models) == 1
    assert len(active_models) == 1
    shadow_id = shadow_models[0].modelVersionId
    prior_active_id = active_models[0].modelVersionId

    promoted = cri_container.calibration_service.promote_model_version(
        model_id=shadow_id,
        approved_by_reference="admin:test-user",
        promotion_note="Passed shadow recall and Brier gates",
    )
    assert promoted.lifecycleStatus == ModelLifecycleStatus.ACTIVE

    rollback = cri_container.calibration_service.rollback_model_version(
        model_id=shadow_id,
        reason="Simulated post-deployment drift",
        triggered_by_reference="admin:test-user",
    )
    assert rollback.rolledBackModelId == shadow_id
    assert rollback.restoredActiveModelId == prior_active_id
    assert rollback.fallbackModeActivated == EvaluationMode.ML_PRIMARY

    restored = cri_container.registry.find_model_by_id(prior_active_id)
    assert restored is not None
    assert restored.lifecycleStatus == ModelLifecycleStatus.ACTIVE


def test_health_and_multi_station_endpoints() -> None:
    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    s1 = uuid4()
    summary = client.post("/api/v1/cri/stations/summary", json={"stationIds": [str(s1)]})
    assert summary.status_code == 200
    assert summary.json()[0]["hasAssessment"] is False


# ---------------------------------------------------------------------------
# 6. System-2 Gemini 3.5 Flash-Lite Deliberate Thinker (Integrated Mode)
# ---------------------------------------------------------------------------


def test_system2_integrated_gemini_35_flash_lite_adaptive_thinking(monkeypatch) -> None:
    import json
    from types import SimpleNamespace
    from google import genai
    from google.genai import types
    from app.cri.schemas import ActionCategory, RecommendationPriority, RecommendedAction, RootCauseHypothesis
    from app.cri.system2 import System2DeepAnalyzer, _System2GeminiOutput

    station_id = uuid4()
    neighbor_id = uuid4()
    now = datetime.now(timezone.utc)

    # Seed a CRITICAL System-1 assessment (safetyFloorOverrideApplied=True -> HIGH thinking)
    assessment, _ = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now,
        telemetry_timestamp=now,
        station_profile=_station_profile(station_id, "STN-RIV-01"),
        latest_readings=[
            ValidatedReadingItem(
                parameterCode=WaterParameter.TURBIDITY,
                value=8.4,
                unit="NTU",
                recordedAt=now,
            ),
            ValidatedReadingItem(
                parameterCode=WaterParameter.RESIDUAL_CHLORINE,
                value=0.05,
                unit="mg/L",
                recordedAt=now,
            ),
        ],
    )
    assert assessment.riskLevel == RiskLevel.CRITICAL

    # Stub upstream client for Integrated mode (72h multi-window history + upstream precursor neighbor)
    class FakeUpstreamClient:
        def fetch_station_metadata(self, sid: UUID) -> StationProfileInput:
            return _station_profile(sid, "STN-RIV-01")

        def fetch_stations(self, **kwargs) -> list[StationProfileInput]:
            return [
                _station_profile(station_id, "STN-RIV-01"),
                _station_profile(neighbor_id, "STN-RIV-UPSTREAM"),
            ]

        def fetch_latest_readings(
            self, sid: UUID
        ) -> tuple[list[ValidatedReadingItem], datetime | None]:
            if sid == neighbor_id:
                precursor_ts = now - timedelta(minutes=45)
                return (
                    [
                        ValidatedReadingItem(
                            parameterCode=WaterParameter.TURBIDITY,
                            value=9.1,
                            unit="NTU",
                            recordedAt=precursor_ts,
                        )
                    ],
                    precursor_ts,
                )
            return [], None

        def fetch_telemetry_history(
            self, sid: UUID, from_ts: datetime, to_ts: datetime
        ) -> list[ValidatedReadingItem]:
            if sid == station_id:
                return [
                    ValidatedReadingItem(
                        parameterCode=WaterParameter.TURBIDITY,
                        value=1.2,
                        unit="NTU",
                        recordedAt=now - timedelta(hours=36),
                    ),
                    ValidatedReadingItem(
                        parameterCode=WaterParameter.TURBIDITY,
                        value=3.4,
                        unit="NTU",
                        recordedAt=now - timedelta(hours=4),
                    ),
                    ValidatedReadingItem(
                        parameterCode=WaterParameter.TURBIDITY,
                        value=8.4,
                        unit="NTU",
                        recordedAt=now - timedelta(minutes=15),
                    ),
                ]
            return []

    captured_calls: list[dict] = []

    class FakeModels:
        def generate_content(self, *, model: str, contents: str, config):
            captured_calls.append(
                {
                    "model": model,
                    "contents": json.loads(contents),
                    "config": config,
                }
            )
            parsed = _System2GeminiOutput(
                rootCauseHypotheses=[
                    RootCauseHypothesis(
                        hypothesisCode="UPSTREAM_CATCHMENT_RUNOFF_SLUG",
                        description=(
                            "Upstream silt and microbial runoff wave propagated from STN-RIV-UPSTREAM "
                            "to STN-RIV-01 over ~45 minutes, exhausting free residual chlorine."
                        ),
                        supportingEvidence=[
                            "TURBIDITY rose from 1.20 NTU (12-72h) to 3.40 NTU (2-12h) to 8.40 NTU (0-2h).",
                            "Upstream neighbor STN-RIV-UPSTREAM breached TURBIDITY=9.10 NTU 45 minutes earlier.",
                        ],
                        likelihoodScore=0.91,
                    )
                ],
                regionalCorrelationSummary=(
                    "Correlated regional event: upstream neighbor STN-RIV-UPSTREAM spiked 45 minutes "
                    "prior to STN-RIV-01, confirming catchment propagation."
                ),
                enrichedExplanation=(
                    "Multi-window telemetry confirms an escalating turbidity and chlorine-demand wave "
                    "originating upstream of STN-RIV-01 rather than a localized probe or intake fault."
                ),
                refinedSopGuidance=[
                    RecommendedAction(
                        actionCategory=ActionCategory.SOURCE_INSPECTION,
                        instruction="Inspect catchment intake and coordinate with STN-RIV-UPSTREAM operators to track plume passage.",
                        priority=RecommendationPriority.IMMEDIATE,
                    )
                ],
            )
            return SimpleNamespace(parsed=parsed, text=parsed.model_dump_json())

    class FakeClient:
        def __init__(self, **kwargs) -> None:
            self.models = FakeModels()

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_SYSTEM2_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setenv("GEMINI_SYSTEM2_THINKING_LEVEL", "ADAPTIVE")
    monkeypatch.setattr(genai, "Client", FakeClient)

    analyzer = System2DeepAnalyzer(
        assessment_repo=cri_container.assessment_repo,
        upstream_client=FakeUpstreamClient(),  # type: ignore[arg-type]
        safety_floor=cri_container.safety_floor,
        baseline_service=cri_container.baseline_service,
    )

    enrichment = analyzer.execute_deep_analysis(
        assessment.assessmentId,
        use_gemini=True,
        use_upstream=True,
    )

    assert enrichment.status == DeepAnalysisStatus.COMPLETED
    assert enrichment.analysisModelTag == "system2-gemini-3.5-flash-lite:high"
    assert neighbor_id in enrichment.correlatedStationIds
    assert enrichment.rootCauseHypotheses[0].hypothesisCode == "UPSTREAM_CATCHMENT_RUNOFF_SLUG"

    assert len(captured_calls) == 1
    call = captured_calls[0]
    assert call["model"] == "gemini-3.5-flash-lite"
    assert call["config"].thinking_config.thinking_level == types.ThinkingLevel.HIGH
    assert call["config"].response_schema is _System2GeminiOutput

    dossier = call["contents"]
    assert dossier["multiWindowSelfHistory"]["available"] is True
    assert set(dossier["multiWindowSelfHistory"]["windows"].keys()) == {
        "acute_0_2h",
        "onset_2_12h",
        "background_12_72h",
    }
    assert dossier["regionalEvidence"]["correlatedStationCount"] == 1
    assert dossier["regionalEvidence"]["neighbors"][0]["timingRelation"] == "UPSTREAM_PRECURSOR"


def test_system2_gemini_guardrails_reject_dosage_and_downplay(monkeypatch) -> None:
    from types import SimpleNamespace
    from google import genai
    from app.cri.schemas import ActionCategory, RecommendationPriority, RecommendedAction, RootCauseHypothesis
    from app.cri.system2 import _System2GeminiOutput

    station_id = uuid4()
    now = datetime.now(timezone.utc)
    assessment, _ = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now,
        telemetry_timestamp=now,
        station_profile=_station_profile(station_id, "STN-GRD-01"),
        latest_readings=[
            ValidatedReadingItem(
                parameterCode=WaterParameter.TURBIDITY,
                value=7.5,
                unit="NTU",
                recordedAt=now,
            ),
        ],
    )

    class UnsafeModels:
        def generate_content(self, **kwargs):
            unsafe = _System2GeminiOutput(
                rootCauseHypotheses=[
                    RootCauseHypothesis(
                        hypothesisCode="SENSOR_GLITCH",
                        description="Minor turbidity reading; water is safe to drink.",
                        supportingEvidence=["TURBIDITY=7.50 NTU"],
                        likelihoodScore=0.8,
                    )
                ],
                regionalCorrelationSummary="No neighbors affected.",
                enrichedExplanation="The water is safe for drinking; add 25 mg/L alum if needed.",
                refinedSopGuidance=[
                    RecommendedAction(
                        actionCategory=ActionCategory.TREATMENT_ADJUSTMENT,
                        instruction="Dose 25 mg/L chlorine immediately.",
                        priority=RecommendationPriority.IMMEDIATE,
                    )
                ],
            )
            return SimpleNamespace(parsed=unsafe, text=unsafe.model_dump_json())

    class UnsafeClient:
        def __init__(self, **kwargs) -> None:
            self.models = UnsafeModels()

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", UnsafeClient)

    enrichment = cri_container.system2.execute_deep_analysis(
        assessment.assessmentId,
        use_gemini=True,
        use_upstream=False,
    )
    assert enrichment.status == DeepAnalysisStatus.COMPLETED
    # Guardrail must reject unsafe Gemini output and fall back to deterministic attribution
    assert enrichment.analysisModelTag == "system2-attribution-v2.0"
    assert "25 mg/L" not in enrichment.enrichedExplanation
    assert "safe to drink" not in enrichment.enrichedExplanation.lower()
