"""System-2 Asynchronous Deep Analysis Engine (v2.0 LLD).

Runs asynchronously via FastAPI BackgroundTasks when warningCriteriaMet=True or
riskLevel >= MODERATE (or on demand via requestDeepAnalysis).
Gathers multi-window historical telemetry, seasonal/diurnal baselines, recurring
pattern history, and cross-station regional neighbor telemetry (integrated mode),
then invokes Gemini 3.5 Flash-Lite with adaptive ThinkingConfig as the deliberate
thinker to produce ranked RootCauseHypothesis entries, regionalCorrelationSummary,
enrichedExplanation, and refinedSopGuidance. Persists an additive
DeepAnalysisEnrichment without EVER mutating the immutable System-1 RiskAssessment.
"""

from __future__ import annotations

import json
import logging
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid4

from pydantic import BaseModel, Field

from app.config import get_settings
from app.cri.baselines import classify_diurnal_bucket, classify_season_bucket
from app.cri.safety_floor import DeterministicSafetyFloor
from app.cri.schemas import (
    ActionCategory,
    ContaminationPatternType,
    DeepAnalysisEnrichmentDetail,
    DeepAnalysisStatus,
    DeviationDirection,
    RecommendationPriority,
    RecommendedAction,
    RiskAssessmentDetail,
    RiskLevel,
    RootCauseHypothesis,
    StationProfileInput,
    ValidatedReadingItem,
)

if TYPE_CHECKING:
    from app.cri.baselines import BaselineService
    from app.cri.service import RiskAssessmentRepository, UpstreamTelemetryClient

logger = logging.getLogger(__name__)


class _System2GeminiOutput(BaseModel):
    """Strict structured output schema enforced on Gemini 3.5 Flash-Lite."""

    rootCauseHypotheses: list[RootCauseHypothesis] = Field(
        min_length=1,
        max_length=3,
        description="1-3 ranked competing root-cause hypotheses grounded strictly in observed data.",
    )
    regionalCorrelationSummary: str = Field(
        min_length=10,
        description=(
            "Plain-language synthesis of whether the anomaly is localized or part of a shared "
            "upstream/regional event, citing lead/lag or noting if no active neighbors were available."
        ),
    )
    enrichedExplanation: str = Field(
        min_length=20,
        description=(
            "Multi-window explanation contextualizing trajectory, seasonal/diurnal norms, "
            "recurring history, and regional correlation without downplaying System-1 riskLevel."
        ),
    )
    refinedSopGuidance: list[RecommendedAction] = Field(
        min_length=1,
        max_length=3,
        description=(
            "1-3 actionable, non-dosage SOP steps tailored to the primary hypotheses, sourceType, "
            "and regional scope, complementing System-1 immediate actions."
        ),
    )


class System2DeepAnalyzer:
    """Non-blocking deep root-cause attribution and regional correlation engine."""

    ANALYSIS_MODEL_TAG = "system2-attribution-v2.0"

    DOSAGE_PRESCRIPTION_RE = re.compile(
        r"\b(dose|dosage|dosing|add|inject|apply|feed|increase\s+to)\s+"
        r"\d+(\.\d+)?\s*(mg/l|ppm|ml|kg|g/l|l/hr|l/min|mg\s+per\s+l)\b",
        re.I,
    )
    SAFETY_DOWNPLAY_RE = re.compile(
        r"\b("
        r"water\s+is\s+safe(\s+to\s+drink|\s+for\s+consumption)?|"
        r"safe\s+for\s+(drinking|human\s+consumption)|"
        r"no\s+contamination\s+risk|"
        r"downgrade\s+(the\s+)?risk|"
        r"override\s+(the\s+)?(safety\s+floor|risk\s+level)|"
        r"treat\s+as\s+(normal|false\s+alarm)"
        r")\b",
        re.I,
    )

    def __init__(
        self,
        assessment_repo: RiskAssessmentRepository,
        upstream_client: UpstreamTelemetryClient | None = None,
        safety_floor: DeterministicSafetyFloor | None = None,
        baseline_service: BaselineService | None = None,
    ) -> None:
        self.assessment_repo = assessment_repo
        self.upstream_client = upstream_client
        self.safety_floor = safety_floor or DeterministicSafetyFloor()
        self.baseline_service = baseline_service

    def create_pending_enrichment(
        self, assessment: RiskAssessmentDetail
    ) -> DeepAnalysisEnrichmentDetail:
        now = datetime.now(timezone.utc)
        enrichment = DeepAnalysisEnrichmentDetail(
            enrichmentId=uuid4(),
            assessmentId=assessment.assessmentId,
            stationId=assessment.stationId,
            status=DeepAnalysisStatus.PENDING,
            analysisModelTag=self.ANALYSIS_MODEL_TAG,
            requestedAt=now,
        )
        self.assessment_repo.save_deep_analysis_enrichment(enrichment)
        return enrichment

    # ------------------------------------------------------------------
    # Stage 1: Multi-window & Regional Evidence Gathering (Integrated)
    # ------------------------------------------------------------------

    def _resolve_station_profile(
        self,
        assessment: RiskAssessmentDetail,
        station_profile: StationProfileInput | None,
        use_upstream: bool,
    ) -> StationProfileInput | None:
        if station_profile is not None:
            return station_profile
        if not use_upstream or self.upstream_client is None:
            return None
        try:
            return self.upstream_client.fetch_station_metadata(assessment.stationId)
        except Exception as exc:
            logger.warning(
                "System-2 upstream station metadata fetch failed for %s: %s",
                assessment.stationId,
                exc,
            )
            return None

    def _summarize_multi_window_history(
        self,
        assessment: RiskAssessmentDetail,
        use_upstream: bool,
    ) -> dict[str, Any]:
        """Fetch 72h validated telemetry history and summarize 0-2h, 2-12h, and 12-72h windows."""
        settings = get_settings()
        if not use_upstream or self.upstream_client is None:
            return {"available": False, "source": "not_queried", "windows": {}}

        to_ts = assessment.telemetryTimestamp
        from_ts = to_ts - timedelta(hours=settings.system2_history_hours)
        try:
            readings = self.upstream_client.fetch_telemetry_history(
                assessment.stationId, from_ts, to_ts
            )
        except Exception as exc:
            logger.warning(
                "System-2 upstream multi-window history fetch failed for %s: %s",
                assessment.stationId,
                exc,
            )
            return {"available": False, "source": "upstream_error", "windows": {}}

        if not readings:
            return {"available": False, "source": "empty_history", "windows": {}}

        window_defs = [
            ("acute_0_2h", 0.0, 2.0),
            ("onset_2_12h", 2.0, 12.0),
            ("background_12_72h", 12.0, float(settings.system2_history_hours)),
        ]
        windows_summary: dict[str, dict[str, Any]] = {}

        for window_name, min_age_h, max_age_h in window_defs:
            by_param: dict[str, list[ValidatedReadingItem]] = defaultdict(list)
            for item in readings:
                age_h = (to_ts - item.recordedAt).total_seconds() / 3600.0
                if min_age_h <= age_h <= max_age_h:
                    by_param[item.parameterCode.value].append(item)

            param_stats: dict[str, Any] = {}
            for param_code, items in by_param.items():
                items.sort(key=lambda r: r.recordedAt)
                vals = [r.value for r in items]
                elapsed_h = (items[-1].recordedAt - items[0].recordedAt).total_seconds() / 3600.0
                delta = vals[-1] - vals[0]
                slope_per_h = (delta / elapsed_h) if elapsed_h > 0.05 else 0.0
                breaches = [
                    r for r in items if self.safety_floor._classify_reading_breach(r)[0] is not None
                ]
                param_stats[param_code] = {
                    "count": len(vals),
                    "unit": items[-1].unit,
                    "min": round(min(vals), 3),
                    "max": round(max(vals), 3),
                    "mean": round(sum(vals) / len(vals), 3),
                    "delta": round(delta, 3),
                    "slopePerHour": round(slope_per_h, 4),
                    "breachCount": len(breaches),
                    "firstBreachAt": breaches[0].recordedAt.isoformat() if breaches else None,
                }
            if param_stats:
                windows_summary[window_name] = param_stats

        return {
            "available": bool(windows_summary),
            "source": "upstream_telemetry_history",
            "lookbackHours": settings.system2_history_hours,
            "totalReadings": len(readings),
            "windows": windows_summary,
        }

    def _gather_regional_evidence(
        self,
        assessment: RiskAssessmentDetail,
        station_profile: StationProfileInput | None = None,
        neighbor_stations: list[StationProfileInput] | None = None,
        neighbor_readings_by_station: dict[str, list[ValidatedReadingItem]] | None = None,
        use_upstream: bool = False,
    ) -> tuple[list[UUID], str, list[dict[str, Any]], int]:
        """Discover neighboring stations, evaluate anomalies + lead/lag, and build regional evidence."""
        settings = get_settings()
        correlated_ids: list[UUID] = []
        neighbor_evidence: list[dict[str, Any]] = []
        checked_station_ids: set[UUID] = set()

        # 1. Combine explicitly provided neighbors with upstream Station Registry discovery
        discovered_neighbors: dict[UUID, StationProfileInput] = {}
        if neighbor_stations:
            for nbr in neighbor_stations:
                if nbr.stationId != assessment.stationId:
                    discovered_neighbors[nbr.stationId] = nbr

        if use_upstream and self.upstream_client is not None:
            try:
                upstream_list: list[StationProfileInput] = []
                if station_profile and station_profile.district:
                    upstream_list.extend(
                        self.upstream_client.fetch_stations(
                            district=station_profile.district,
                            operational_status="ACTIVE",
                        )
                    )
                if (
                    len(upstream_list) <= 1
                    and station_profile
                    and station_profile.sourceType
                ):
                    upstream_list.extend(
                        self.upstream_client.fetch_stations(
                            source_type=station_profile.sourceType,
                            operational_status="ACTIVE",
                        )
                    )
                if not upstream_list and station_profile is None:
                    upstream_list.extend(
                        self.upstream_client.fetch_stations(operational_status="ACTIVE")
                    )

                for nbr in upstream_list:
                    if nbr.stationId == assessment.stationId:
                        continue
                    if nbr.stationId not in discovered_neighbors:
                        discovered_neighbors[nbr.stationId] = nbr
                    if len(discovered_neighbors) >= settings.system2_max_neighbors:
                        break
            except Exception as exc:
                logger.warning(
                    "System-2 upstream neighbor listStations failed for %s: %s",
                    assessment.stationId,
                    exc,
                )

        # 2. Evaluate each discovered neighbor's readings (inline or fetched upstream)
        readings_map = neighbor_readings_by_station or {}
        window_start = assessment.telemetryTimestamp - timedelta(hours=4)
        window_end = assessment.telemetryTimestamp + timedelta(hours=4)

        for nbr_id, nbr in discovered_neighbors.items():
            checked_station_ids.add(nbr_id)
            readings = list(readings_map.get(str(nbr_id), []))

            if not readings and use_upstream and self.upstream_client is not None:
                try:
                    latest_r, _ = self.upstream_client.fetch_latest_readings(nbr_id)
                    readings.extend(latest_r)
                except Exception as exc:
                    logger.debug("System-2 neighbor latest fetch failed for %s: %s", nbr_id, exc)
                try:
                    hist_r = self.upstream_client.fetch_telemetry_history(
                        nbr_id, window_start, window_end
                    )
                    readings.extend(hist_r)
                except Exception as exc:
                    logger.debug("System-2 neighbor history fetch failed for %s: %s", nbr_id, exc)

            breaching_items: list[tuple[ValidatedReadingItem, str]] = []
            for r in readings:
                delta_h = abs(
                    (r.recordedAt - assessment.telemetryTimestamp).total_seconds()
                ) / 3600.0
                if delta_h > 4.0:
                    continue
                breach_kind, _ = self.safety_floor._classify_reading_breach(r)
                if breach_kind is not None:
                    breaching_items.append((r, breach_kind))

            if breaching_items:
                breaching_items.sort(key=lambda pair: pair[0].recordedAt)
                first_breach_ts = breaching_items[0][0].recordedAt
                lead_lag_min = round(
                    (first_breach_ts - assessment.telemetryTimestamp).total_seconds() / 60.0,
                    1,
                )
                correlated_ids.append(nbr_id)
                neighbor_evidence.append(
                    {
                        "stationId": str(nbr_id),
                        "stationCode": nbr.stationCode,
                        "district": nbr.district,
                        "blockOrUlb": nbr.blockOrUlb,
                        "sourceType": nbr.sourceType,
                        "correlated": True,
                        "leadLagMinutes": lead_lag_min,
                        "timingRelation": (
                            "UPSTREAM_PRECURSOR"
                            if lead_lag_min <= -15.0
                            else ("DOWNSTREAM_LAGGING" if lead_lag_min >= 15.0 else "SIMULTANEOUS")
                        ),
                        "breachingParameters": sorted(
                            {
                                f"{r.parameterCode.value}={r.value:.2f} {r.unit} ({kind})"
                                for r, kind in breaching_items
                            }
                        )[:5],
                    }
                )
            else:
                neighbor_evidence.append(
                    {
                        "stationId": str(nbr_id),
                        "stationCode": nbr.stationCode,
                        "district": nbr.district,
                        "sourceType": nbr.sourceType,
                        "correlated": False,
                        "readingsEvaluated": len(readings),
                    }
                )

        # 3. Cross-check latest persisted RiskAssessments in our own repository
        for other in self.assessment_repo.list_latest_assessments():
            if other.stationId == assessment.stationId:
                continue
            checked_station_ids.add(other.stationId)
            if other.stationId in correlated_ids:
                continue
            delta_seconds = (
                other.telemetryTimestamp - assessment.telemetryTimestamp
            ).total_seconds()
            if abs(delta_seconds) / 3600.0 <= 4.0 and other.riskLevel in (
                RiskLevel.HIGH,
                RiskLevel.CRITICAL,
            ):
                lead_lag_min = round(delta_seconds / 60.0, 1)
                correlated_ids.append(other.stationId)
                neighbor_evidence.append(
                    {
                        "stationId": str(other.stationId),
                        "stationCode": other.stationCode,
                        "correlated": True,
                        "source": "local_risk_assessment",
                        "riskLevel": other.riskLevel.value,
                        "riskScore": other.riskScore,
                        "detectedPatternType": other.detectedPatternType.value,
                        "leadLagMinutes": lead_lag_min,
                        "timingRelation": (
                            "UPSTREAM_PRECURSOR"
                            if lead_lag_min <= -15.0
                            else ("DOWNSTREAM_LAGGING" if lead_lag_min >= 15.0 else "SIMULTANEOUS")
                        ),
                    }
                )

        active_checked = len(checked_station_ids)
        if correlated_ids:
            precursors = [
                n for n in neighbor_evidence if n.get("timingRelation") == "UPSTREAM_PRECURSOR"
            ]
            timing_note = (
                f"{len(precursors)} station(s) spiked earlier, pointing toward an upstream catchment or trunk-line propagation event."
                if precursors
                else "Anomalies occurred concurrently within a 4-hour window, indicating a likely shared catchment, storm, or trunk-line event."
            )
            summary = (
                f"Regional correlation detected across {len(correlated_ids)} of {active_checked} "
                f"checked neighboring station(s): {timing_note}"
            )
        elif active_checked == 0:
            summary = (
                "No active neighboring stations were available for regional cross-check; "
                "analysis is grounded in single-station multi-window evidence."
            )
        else:
            summary = (
                f"Checked {active_checked} active neighboring station(s) within the 4-hour window "
                "with no correlated anomalies; event appears localized to this station or intake."
            )

        return correlated_ids, summary, neighbor_evidence, active_checked

    # ------------------------------------------------------------------
    # Stage 2: Deterministic Attribution & Fallback Rules
    # ------------------------------------------------------------------

    def _attribute_root_causes(
        self,
        assessment: RiskAssessmentDetail,
        correlated_ids: list[UUID],
    ) -> list[RootCauseHypothesis]:
        hypotheses: list[RootCauseHypothesis] = []
        abnormal = [
            d
            for d in assessment.parameterDeviations
            if d.deviationDirection != DeviationDirection.NORMAL
        ]
        evidence_base = [
            f"{d.parameterCode.value}={d.observedValue:.2f} {d.unit} ({d.deviationDirection.value})"
            for d in abnormal[:4]
        ]
        if correlated_ids:
            evidence_base.append(
                f"Temporally correlated with {len(correlated_ids)} neighboring station(s)."
            )

        pattern = assessment.detectedPatternType

        if pattern == ContaminationPatternType.MICROBIAL_RUNOFF:
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="UPSTREAM_MONSOON_RUNOFF",
                    description="Surface runoff or storm-water ingress carrying suspended silt and microbial load into the intake.",
                    supportingEvidence=evidence_base or ["Elevated turbidity and chlorine demand."],
                    likelihoodScore=0.86 if correlated_ids else 0.78,
                )
            )
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="FILTRATION_BREAKTHROUGH",
                    description="Rapid sand filter breakthrough or coagulant under-dosing allowing particulate carryover.",
                    supportingEvidence=evidence_base[:2] or ["Turbidity spike at monitoring point."],
                    likelihoodScore=0.48,
                )
            )
        elif pattern in (
            ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE,
            ContaminationPatternType.ACIDIFICATION_SHIFT,
            ContaminationPatternType.ALKALINE_SPIKE,
        ):
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="INDUSTRIAL_EFFLUENT_SLUG",
                    description="Point-source chemical or industrial effluent discharge altering pH and dissolved solids.",
                    supportingEvidence=evidence_base or ["Acute pH/TDS shift outside BIS limits."],
                    likelihoodScore=0.84 if correlated_ids else 0.79,
                )
            )
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="CHEMICAL_DOSING_OVERFEED",
                    description="Upstream pH-adjustment or coagulant dosing malfunction at treatment headworks.",
                    supportingEvidence=evidence_base[:2] or ["Localized pH anomaly."],
                    likelihoodScore=0.45,
                )
            )
        elif pattern == ContaminationPatternType.DISINFECTION_LOSS:
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="CHLORINE_DOSING_DROP",
                    description="Chlorinator feed interruption, depleted hypochlorite tank, or sudden chlorine demand spike.",
                    supportingEvidence=evidence_base or ["Residual chlorine below 0.2 mg/L BIS floor."],
                    likelihoodScore=0.88,
                )
            )
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="DISTRIBUTION_INTRUSION",
                    description="Low-pressure back-siphonage or biofilm demand depleting free residual chlorine in pipeline.",
                    supportingEvidence=evidence_base[:2] or ["Localized residual chlorine drop."],
                    likelihoodScore=0.52,
                )
            )
        elif pattern == ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION:
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="SEWAGE_OR_ORGANIC_INGRESS",
                    description="Organic waste or untreated sewage ingress consuming dissolved oxygen.",
                    supportingEvidence=evidence_base or ["Sustained dissolved oxygen depletion."],
                    likelihoodScore=0.82,
                )
            )
        else:
            hypotheses.append(
                RootCauseHypothesis(
                    hypothesisCode="MULTI_FACTOR_SOURCE_DISTURBANCE",
                    description="Composite source-water disturbance affecting multiple physicochemical indicators simultaneously.",
                    supportingEvidence=evidence_base or ["Concurrent multi-parameter deviations."],
                    likelihoodScore=0.72,
                )
            )

        hypotheses.sort(key=lambda h: h.likelihoodScore, reverse=True)
        return hypotheses

    def _build_refined_sop_guidance(
        self,
        assessment: RiskAssessmentDetail,
        correlated_ids: list[UUID],
        hypotheses: list[RootCauseHypothesis],
    ) -> list[RecommendedAction]:
        priority = (
            RecommendationPriority.IMMEDIATE
            if assessment.riskLevel == RiskLevel.CRITICAL
            else RecommendationPriority.URGENT
        )
        actions: list[RecommendedAction] = []
        if correlated_ids:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.SOURCE_INSPECTION,
                    instruction=(
                        f"Coordinate joint catchment/trunk-line inspection across {len(correlated_ids) + 1} "
                        "correlated stations to isolate the shared upstream source."
                    ),
                    priority=priority,
                )
            )
        if hypotheses:
            top = hypotheses[0]
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.TREATMENT_ADJUSTMENT,
                    instruction=(
                        f"Verify SOP controls targeting primary hypothesis ({top.hypothesisCode}): "
                        "confirm intake quality, treatment stage performance, and grab-sample dispatch."
                    ),
                    priority=priority,
                )
            )
        return actions

    # ------------------------------------------------------------------
    # Stage 3 & 4: Gemini 3.5 Flash-Lite Deliberate Thinker + Guardrails
    # ------------------------------------------------------------------

    @staticmethod
    def _select_thinking_level(assessment: RiskAssessmentDetail, configured_level: str) -> str:
        """Select adaptive thinking depth: HIGH for CRITICAL/safety-floor overrides, MEDIUM otherwise."""
        level = (configured_level or "ADAPTIVE").upper()
        if level in {"MINIMAL", "LOW", "MEDIUM", "HIGH", "XHIGH"}:
            return level
        if assessment.riskLevel == RiskLevel.CRITICAL or assessment.safetyFloorOverrideApplied:
            return "HIGH"
        return "MEDIUM"

    def _violates_safety_guardrails(
        self,
        text: str,
        assessment: RiskAssessmentDetail,
    ) -> str | None:
        if self.DOSAGE_PRESCRIPTION_RE.search(text):
            return "dosage_prescription_detected"
        if (
            assessment.riskLevel in (RiskLevel.HIGH, RiskLevel.CRITICAL)
            or assessment.safetyFloorOverrideApplied
        ) and self.SAFETY_DOWNPLAY_RE.search(text):
            return "safety_floor_or_risk_downplay_detected"
        return None

    def _retrieve_stair_context(
        self,
        assessment: RiskAssessmentDetail,
    ) -> dict[str, Any]:
        """Retrieve hierarchical BIS/CPHEEO SOP clauses & historical analogs via STAIR."""
        try:
            from app.stair.schemas import StairDocType, StairSearchRequest
            from app.stair.tree_index import stair_retriever

            dev_params = [
                d.parameterCode.value
                for d in assessment.parameterDeviations
                if d.deviationDirection != DeviationDirection.NORMAL
            ]
            pat = assessment.detectedPatternType.value
            query = (
                f"Contamination pattern {pat.replace('_', ' ')} affecting "
                f"{', '.join(dev_params) if dev_params else 'drinking water parameters'} "
                "BIS IS 10500 SOP and historical breach episodes"
            )
            sop_res = stair_retriever.search(
                StairSearchRequest(
                    query=query,
                    topK=2,
                    beamWidth=3,
                    docTypes=[StairDocType.REGULATORY_STANDARD, StairDocType.SOP_MANUAL],
                    parameters=dev_params or None,
                    patternType=pat if pat != "NONE" else None,
                )
            )
            analog_res = stair_retriever.search(
                StairSearchRequest(
                    query=query,
                    topK=2,
                    beamWidth=3,
                    docTypes=[StairDocType.HISTORICAL_EPISODE, StairDocType.LAB_BENCHMARK],
                    parameters=dev_params or None,
                    patternType=pat if pat != "NONE" else None,
                )
            )
            return {
                "sopClauses": [
                    {
                        "path": h.path,
                        "title": h.title,
                        "score": h.score,
                        "summary": h.summary,
                    }
                    for h in sop_res.hits
                ],
                "historicalAnalogs": [
                    {
                        "path": h.path,
                        "title": h.title,
                        "score": h.score,
                        "breachRate": h.metadata.get("breachRate"),
                        "summary": h.summary,
                    }
                    for h in analog_res.hits
                ],
            }
        except Exception as exc:
            logger.debug("STAIR retrieval skipped in System-2: %s", exc)
            return {"sopClauses": [], "historicalAnalogs": []}

    def _build_evidence_dossier(
        self,
        assessment: RiskAssessmentDetail,
        station_profile: StationProfileInput | None,
        multi_window_history: dict[str, Any],
        correlated_ids: list[UUID],
        regional_summary: str,
        neighbor_evidence: list[dict[str, Any]],
        active_neighbors_checked: int,
    ) -> dict[str, Any]:
        season = classify_season_bucket(assessment.telemetryTimestamp).value
        diurnal = classify_diurnal_bucket(assessment.telemetryTimestamp).value

        baseline_context: dict[str, Any] = {}
        if self.baseline_service is not None:
            try:
                baselines, maturity = self.baseline_service.resolve_matching_baseline_bucket(
                    assessment.stationId, assessment.telemetryTimestamp
                )
                baseline_context = {
                    "resolvedMaturity": maturity.value,
                    "envelopes": {
                        param.value: {
                            "mean": round(b.normalMean, 3),
                            "stdDev": round(b.normalStdDev, 3),
                            "min": round(b.normalMin, 3),
                            "max": round(b.normalMax, 3),
                            "sampleCount": b.sampleCount,
                            "unit": b.unit,
                        }
                        for param, b in baselines.items()
                    },
                }
            except Exception as exc:
                logger.debug("System-2 baseline context lookup skipped: %s", exc)

        recurring = self.assessment_repo.find_recurring_patterns(
            from_ts=assessment.telemetryTimestamp - timedelta(days=30),
            to_ts=assessment.telemetryTimestamp,
            station_id=assessment.stationId,
        )

        stair_context = self._retrieve_stair_context(assessment)

        return {
            "system1ImmutableAssessment": {
                "stationCode": assessment.stationCode,
                "telemetryTimestamp": assessment.telemetryTimestamp.isoformat(),
                "riskLevel": assessment.riskLevel.value,
                "riskScore": assessment.riskScore,
                "trendDirection": assessment.trendDirection.value,
                "detectedPatternType": assessment.detectedPatternType.value,
                "predictedTimeToBreachMinutes": assessment.predictedTimeToBreachMinutes,
                "projectedBreachParameter": (
                    assessment.projectedBreachParameter.value
                    if assessment.projectedBreachParameter
                    else None
                ),
                "confidenceScore": assessment.confidenceScore,
                "evaluationMode": assessment.evaluationMode.value,
                "safetyFloorOverrideApplied": assessment.safetyFloorOverrideApplied,
                "parameterDeviations": [
                    d.model_dump(mode="json") for d in assessment.parameterDeviations
                ],
                "system1ImmediateActions": [
                    a.model_dump(mode="json") for a in assessment.recommendedActions
                ],
                "system1LabTests": [
                    t.model_dump(mode="json") for t in assessment.recommendedLabTests
                ],
            },
            "stationContext": {
                "sourceType": station_profile.sourceType if station_profile else "UNKNOWN",
                "district": station_profile.district if station_profile else "",
                "blockOrUlb": station_profile.blockOrUlb if station_profile else "",
                "isPrioritySite": station_profile.isPrioritySite if station_profile else False,
                "prioritySiteType": station_profile.prioritySiteType if station_profile else None,
                "seasonBucket": season,
                "diurnalBucket": diurnal,
                "baselineMaturity": assessment.baselineMaturity.value,
                "baselineEnvelopes": baseline_context,
            },
            "multiWindowSelfHistory": multi_window_history,
            "regionalEvidence": {
                "activeNeighborsChecked": active_neighbors_checked,
                "correlatedStationCount": len(correlated_ids),
                "deterministicRegionalSummary": regional_summary,
                "neighbors": neighbor_evidence[:10],
            },
            "recurringPatternHistory30d": [
                {
                    "patternType": p.patternType.value,
                    "occurrenceCount": p.occurrenceCount,
                    "peakRiskLevel": p.peakRiskLevel.value,
                    "typicalTimeWindow": p.typicalTimeWindow,
                    "affectedParameters": [param.value for param in p.affectedParameters],
                }
                for p in recurring[:5]
            ],
            "stairGroundedContext": stair_context,
        }

    def _synthesize_with_gemini(
        self,
        assessment: RiskAssessmentDetail,
        evidence_dossier: dict[str, Any],
        baseline_hypotheses: list[RootCauseHypothesis],
        baseline_guidance: list[RecommendedAction],
        baseline_regional_summary: str,
    ) -> tuple[list[RootCauseHypothesis], str, str, list[RecommendedAction], str] | None:
        """Invoke Gemini 3.5 Flash-Lite with adaptive ThinkingConfig for deliberate System-2 reasoning.

        Returns None when GEMINI_API_KEY is unset, API call fails, or safety guardrails fail,
        allowing execute_deep_analysis() to fall back cleanly to deterministic attribution.
        """
        settings = get_settings()
        if not settings.gemini_api_key:
            return None

        model_name = settings.gemini_system2_model
        thinking_level_str = self._select_thinking_level(
            assessment, settings.gemini_system2_thinking_level
        )

        try:
            from google import genai
            from google.genai import types

            timeout_ms = int(settings.gemini_system2_timeout_seconds * 1000)
            client = genai.Client(
                api_key=settings.gemini_api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )

            system_instruction = (
                "You are the AquaSense System-2 Deliberate Contamination Analyst for Indian drinking-water "
                "utilities operating under BIS IS 10500:2012. You run asynchronously after System-1 has "
                "already issued an immutable RiskAssessment. Your job is deep multi-window root-cause "
                "attribution, cross-station regional lead/lag interpretation, and SOP refinement.\n\n"
                "ANALYTICAL PROCESS:\n"
                "1) Compare acute (0-2h), onset (2-12h), and background (12-72h) telemetry windows against "
                "the station's seasonal/diurnal baselines and sourceType to distinguish sudden point-source "
                "slugs, monsoon/surface runoff, treatment dosing drops, distribution intrusion, or chronic "
                "recurring discharges.\n"
                "2) Weigh regional neighbor evidence and lead/lag timing (UPSTREAM_PRECURSOR vs SIMULTANEOUS "
                "vs localized). If activeNeighborsChecked is 0, explicitly state no active neighboring "
                "stations were available for regional cross-check.\n"
                "3) Produce 1-3 competing RootCauseHypothesis entries ranked by likelihoodScore (0.0-1.0), "
                "using concise UPPER_SNAKE_CASE hypothesisCode identifiers and citing concrete observed "
                "values, trends, time windows, or station codes in supportingEvidence.\n"
                "4) Produce refinedSopGuidance (1-3 actions) that complements System-1's immediate actions "
                "with hypothesis-specific investigation, containment, priority-site precaution, or regional "
                "coordination.\n\n"
                "HARD SAFETY GUARDRAILS (NON-NEGOTIABLE):\n"
                "- NEVER override, contradict, or downplay System-1's riskLevel or BIS IS 10500 safety floor.\n"
                "- NEVER prescribe numeric chemical dosages (no mg/L, ppm, mL, kg, g/L, L/hr dosing numbers).\n"
                "- NEVER fabricate readings, timestamps, or neighboring stations absent from the dossier."
            )

            thinking_enum = getattr(types.ThinkingLevel, thinking_level_str, types.ThinkingLevel.MEDIUM)
            config = types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                response_schema=_System2GeminiOutput,
                temperature=0.15,
                thinking_config=types.ThinkingConfig(thinking_level=thinking_enum),
            )

            response = client.models.generate_content(
                model=model_name,
                contents=json.dumps(evidence_dossier, default=str),
                config=config,
            )

            parsed_obj: _System2GeminiOutput | None = None
            raw_parsed = getattr(response, "parsed", None)
            if isinstance(raw_parsed, _System2GeminiOutput):
                parsed_obj = raw_parsed
            elif isinstance(raw_parsed, dict):
                parsed_obj = _System2GeminiOutput.model_validate(raw_parsed)
            else:
                raw_text = (getattr(response, "text", None) or "").strip()
                if not raw_text:
                    logger.warning("System-2 Gemini returned empty response; falling back.")
                    return None
                parsed_obj = _System2GeminiOutput.model_validate_json(raw_text)

            # Validate & normalize hypotheses
            validated_hyps: list[RootCauseHypothesis] = []
            for h in parsed_obj.rootCauseHypotheses[:3]:
                code = re.sub(r"[^A-Z0-9_]+", "_", h.hypothesisCode.strip().upper()).strip("_")
                desc = h.description.strip()
                ev = [e.strip() for e in h.supportingEvidence if e.strip()]
                if not (code and desc and ev):
                    continue
                if self._violates_safety_guardrails(desc, assessment):
                    logger.warning("System-2 Gemini hypothesis violated safety guardrails; falling back.")
                    return None
                validated_hyps.append(
                    RootCauseHypothesis(
                        hypothesisCode=code[:64],
                        description=desc,
                        supportingEvidence=ev[:5],
                        likelihoodScore=round(max(0.0, min(1.0, float(h.likelihoodScore))), 3),
                    )
                )
            if not validated_hyps:
                validated_hyps = baseline_hypotheses
            else:
                validated_hyps.sort(key=lambda item: item.likelihoodScore, reverse=True)

            # Validate regional summary & enriched explanation
            regional_summary = parsed_obj.regionalCorrelationSummary.strip() or baseline_regional_summary
            if self._violates_safety_guardrails(regional_summary, assessment):
                logger.warning("System-2 Gemini regional summary violated guardrails; falling back.")
                return None

            enriched_explanation = parsed_obj.enrichedExplanation.strip()
            violation = self._violates_safety_guardrails(enriched_explanation, assessment)
            if not enriched_explanation or violation:
                logger.warning(
                    "System-2 Gemini enrichedExplanation failed guardrails (%s); falling back.",
                    violation or "empty",
                )
                return None

            # Validate refined SOP guidance
            validated_actions: list[RecommendedAction] = []
            for act in parsed_obj.refinedSopGuidance[:3]:
                instr = act.instruction.strip()
                if not instr or self._violates_safety_guardrails(instr, assessment):
                    continue
                validated_actions.append(
                    RecommendedAction(
                        actionCategory=act.actionCategory,
                        instruction=instr,
                        priority=act.priority,
                    )
                )
            if not validated_actions:
                validated_actions = baseline_guidance

            model_tag = f"system2-{model_name}:{thinking_level_str.lower()}"
            return (
                validated_hyps,
                regional_summary,
                enriched_explanation,
                validated_actions,
                model_tag,
            )

        except Exception as exc:
            logger.warning(
                "System-2 Gemini deliberation failed (%s); falling back to deterministic attribution.",
                exc,
            )
            return None

    # ------------------------------------------------------------------
    # Stage 5: Execution & Additive Persistence
    # ------------------------------------------------------------------

    def execute_deep_analysis(
        self,
        assessment_id: UUID,
        enrichment_id: UUID | None = None,
        neighbor_stations: list[StationProfileInput] | None = None,
        neighbor_readings_by_station: dict[str, list[ValidatedReadingItem]] | None = None,
        use_gemini: bool = True,
        station_profile: StationProfileInput | None = None,
        use_upstream: bool = False,
    ) -> DeepAnalysisEnrichmentDetail:
        """Run System-2 deliberation (Gemini 3.5 Flash-Lite with deterministic fallback) and persist additive DeepAnalysisEnrichment."""
        assessment = self.assessment_repo.find_by_id(assessment_id)
        if assessment is None:
            raise ValueError(f"Assessment {assessment_id} not found for System-2 analysis")

        existing = self.assessment_repo.find_deep_analysis_by_assessment_id(assessment_id)
        requested_at = existing.requestedAt if existing else datetime.now(timezone.utc)
        eid = enrichment_id or (existing.enrichmentId if existing else uuid4())
        started_at = datetime.now(timezone.utc)

        in_progress = DeepAnalysisEnrichmentDetail(
            enrichmentId=eid,
            assessmentId=assessment_id,
            stationId=assessment.stationId,
            status=DeepAnalysisStatus.IN_PROGRESS,
            analysisModelTag=self.ANALYSIS_MODEL_TAG,
            requestedAt=requested_at,
            startedAt=started_at,
        )
        self.assessment_repo.save_deep_analysis_enrichment(in_progress)

        try:
            resolved_profile = self._resolve_station_profile(
                assessment, station_profile=station_profile, use_upstream=use_upstream
            )
            multi_window_history = self._summarize_multi_window_history(
                assessment, use_upstream=use_upstream
            )
            (
                correlated_ids,
                regional_summary,
                neighbor_evidence,
                active_neighbors_checked,
            ) = self._gather_regional_evidence(
                assessment,
                station_profile=resolved_profile,
                neighbor_stations=neighbor_stations,
                neighbor_readings_by_station=neighbor_readings_by_station,
                use_upstream=use_upstream,
            )

            hypotheses = self._attribute_root_causes(assessment, correlated_ids)
            refined_guidance = self._build_refined_sop_guidance(
                assessment, correlated_ids, hypotheses
            )
            stair_ctx = self._retrieve_stair_context(assessment)
            stair_note = ""
            if stair_ctx.get("sopClauses"):
                top_sop = stair_ctx["sopClauses"][0]
                stair_note = f" Grounded via STAIR SOP [{top_sop['path']}]."
                if len(refined_guidance) < 3:
                    refined_guidance.append(
                        RecommendedAction(
                            actionCategory=ActionCategory.SOURCE_INSPECTION,
                            instruction=f"Follow STAIR SOP [{top_sop['path']}]: {top_sop['summary']}",
                            priority=(
                                RecommendationPriority.IMMEDIATE
                                if assessment.riskLevel == RiskLevel.CRITICAL
                                else RecommendationPriority.URGENT
                            ),
                        )
                    )
            top_hyp = hypotheses[0].hypothesisCode if hypotheses else "UNDETERMINED"
            enriched_explanation = (
                f"System-2 deep analysis for {assessment.stationCode} identified primary hypothesis "
                f"{top_hyp} (likelihood {hypotheses[0].likelihoodScore:.2f}). "
                f"{regional_summary}{stair_note}"
            )
            model_tag = self.ANALYSIS_MODEL_TAG

            if use_gemini:
                evidence_dossier = self._build_evidence_dossier(
                    assessment=assessment,
                    station_profile=resolved_profile,
                    multi_window_history=multi_window_history,
                    correlated_ids=correlated_ids,
                    regional_summary=regional_summary,
                    neighbor_evidence=neighbor_evidence,
                    active_neighbors_checked=active_neighbors_checked,
                )
                gemini_result = self._synthesize_with_gemini(
                    assessment=assessment,
                    evidence_dossier=evidence_dossier,
                    baseline_hypotheses=hypotheses,
                    baseline_guidance=refined_guidance,
                    baseline_regional_summary=regional_summary,
                )
                if gemini_result is not None:
                    (
                        hypotheses,
                        regional_summary,
                        enriched_explanation,
                        refined_guidance,
                        model_tag,
                    ) = gemini_result

            completed = DeepAnalysisEnrichmentDetail(
                enrichmentId=eid,
                assessmentId=assessment_id,
                stationId=assessment.stationId,
                status=DeepAnalysisStatus.COMPLETED,
                rootCauseHypotheses=hypotheses,
                correlatedStationIds=correlated_ids,
                regionalCorrelationSummary=regional_summary,
                enrichedExplanation=enriched_explanation,
                refinedSopGuidance=refined_guidance,
                analysisModelTag=model_tag,
                requestedAt=requested_at,
                startedAt=started_at,
                completedAt=datetime.now(timezone.utc),
            )
            self.assessment_repo.save_deep_analysis_enrichment(completed)
            return completed

        except Exception as exc:
            failed = DeepAnalysisEnrichmentDetail(
                enrichmentId=eid,
                assessmentId=assessment_id,
                stationId=assessment.stationId,
                status=DeepAnalysisStatus.FAILED,
                analysisModelTag=self.ANALYSIS_MODEL_TAG,
                requestedAt=requested_at,
                startedAt=started_at,
                completedAt=datetime.now(timezone.utc),
                failureReason=str(exc),
            )
            self.assessment_repo.save_deep_analysis_enrichment(failed)
            return failed
