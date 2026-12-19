"""System-2 Asynchronous Deep Analysis Engine (v2.0 LLD).

Runs asynchronously via FastAPI BackgroundTasks when warningCriteriaMet=True or
riskLevel >= MODERATE (or on demand via requestDeepAnalysis).
Computes ranked RootCauseHypothesis entries, cross-station regional correlation,
enrichedExplanation, and refinedSopGuidance, storing an additive DeepAnalysisEnrichment
without EVER mutating the immutable System-1 RiskAssessment.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from app.config import get_settings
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
    WaterParameter,
)

if TYPE_CHECKING:
    from app.cri.service import RiskAssessmentRepository, UpstreamTelemetryClient


class System2DeepAnalyzer:
    """Non-blocking deep root-cause attribution and regional correlation engine."""

    ANALYSIS_MODEL_TAG = "system2-attribution-v2.0"

    def __init__(
        self,
        assessment_repo: RiskAssessmentRepository,
        upstream_client: UpstreamTelemetryClient | None = None,
        safety_floor: DeterministicSafetyFloor | None = None,
    ) -> None:
        self.assessment_repo = assessment_repo
        self.upstream_client = upstream_client
        self.safety_floor = safety_floor or DeterministicSafetyFloor()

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

    def _correlate_regional_stations(
        self,
        assessment: RiskAssessmentDetail,
        neighbor_stations: list[StationProfileInput] | None = None,
        neighbor_readings_by_station: dict[str, list[ValidatedReadingItem]] | None = None,
    ) -> tuple[list[UUID], str]:
        """Identify neighboring stations exhibiting temporally correlated anomalies."""
        correlated_ids: list[UUID] = []

        # 1. Check explicitly provided neighbor readings (standalone/test mode)
        if neighbor_stations and neighbor_readings_by_station:
            for neighbor in neighbor_stations:
                if neighbor.stationId == assessment.stationId:
                    continue
                readings = neighbor_readings_by_station.get(str(neighbor.stationId), [])
                if any(
                    self.safety_floor._classify_reading_breach(r)[0] is not None
                    for r in readings
                ):
                    correlated_ids.append(neighbor.stationId)

        # 2. Also cross-check latest persisted RiskAssessments in our own repository
        for other in self.assessment_repo.list_latest_assessments():
            if other.stationId == assessment.stationId or other.stationId in correlated_ids:
                continue
            time_delta_hours = abs(
                (other.telemetryTimestamp - assessment.telemetryTimestamp).total_seconds()
            ) / 3600.0
            if time_delta_hours <= 4.0 and other.riskLevel in (RiskLevel.HIGH, RiskLevel.CRITICAL):
                correlated_ids.append(other.stationId)

        if correlated_ids:
            summary = (
                f"Regional correlation detected: {len(correlated_ids)} neighboring station(s) "
                "showed temporally aligned contamination anomalies within a 4-hour window, "
                "indicating a likely shared upstream catchment or trunk-line event."
            )
        else:
            summary = (
                "No active neighboring stations showed correlated anomalies within the 4-hour window; "
                "event appears localized to this station or intake."
            )

        return correlated_ids, summary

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

    DOSAGE_PRESCRIPTION_RE = re.compile(
        r"\b(dose|dosage|add|inject)\s+\d+(\.\d+)?\s*(mg/l|ppm|ml|kg|g/l)\b", re.I
    )

    def _synthesize_with_gemini(
        self,
        assessment: RiskAssessmentDetail,
        correlated_ids: list[UUID],
        regional_summary: str,
        baseline_hypotheses: list[RootCauseHypothesis],
        baseline_guidance: list[RecommendedAction],
    ) -> tuple[list[RootCauseHypothesis], str, list[RecommendedAction], str] | None:
        """Use Google Gemini (google-genai) to produce grounded System-2 root-cause analysis.

        Returns None when GEMINI_API_KEY is unset or if the API call/validation fails,
        allowing execute_deep_analysis() to fall back cleanly to deterministic attribution.
        """
        settings = get_settings()
        if not settings.gemini_api_key:
            return None

        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.gemini_api_key)
            system_instruction = (
                "You are the AquaSense System-2 Deep Contamination Analyst for drinking water utilities "
                "operating under BIS IS 10500:2012. Analyze the provided immutable System-1 RiskAssessment, "
                "parameter deviations, regional station correlation, and baseline hypotheses. "
                "HARD SAFETY GUARDRAILS: "
                "1) NEVER override or downplay the System-1 riskLevel or BIS IS 10500 safety floor. "
                "2) NEVER invent specific numeric chemical dosages (no mg/L, ppm, mL, or kg dosing prescriptions); "
                "provide only safe SOP inspection, containment, and confirmatory lab-testing actions. "
                "3) Ground every supportingEvidence item strictly in the provided observed parameters or correlation. "
                "Return strict JSON with keys: "
                "rootCauseHypotheses (list of 1-3 objects: {hypothesisCode, description, supportingEvidence: list[str], likelihoodScore: float 0-1}), "
                "enrichedExplanation (concise 2-3 sentence string), "
                "refinedSopGuidance (list of 1-3 objects: {actionCategory: one of TREATMENT_ADJUSTMENT|CONTAINMENT_ISOLATION|SOURCE_INSPECTION|PUBLIC_PRECAUTION, instruction: str, priority: one of ROUTINE|URGENT|IMMEDIATE})."
            )

            payload = {
                "stationCode": assessment.stationCode,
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
                "safetyFloorOverrideApplied": assessment.safetyFloorOverrideApplied,
                "parameterDeviations": [
                    d.model_dump(mode="json") for d in assessment.parameterDeviations
                ],
                "correlatedStationCount": len(correlated_ids),
                "regionalCorrelationSummary": regional_summary,
                "baselineHypotheses": [
                    h.model_dump(mode="json") for h in baseline_hypotheses
                ],
            }

            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=json.dumps(payload, default=str),
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    temperature=0.15,
                ),
            )

            raw_text = (response.text or "").strip()
            if not raw_text:
                return None
            parsed = json.loads(raw_text)

            # Validate hypotheses
            raw_hyps = parsed.get("rootCauseHypotheses") or []
            validated_hyps: list[RootCauseHypothesis] = []
            for item in raw_hyps[:3]:
                score = max(0.0, min(1.0, float(item.get("likelihoodScore", 0.5))))
                ev = [str(e).strip() for e in (item.get("supportingEvidence") or []) if str(e).strip()]
                desc = str(item.get("description", "")).strip()
                code = str(item.get("hypothesisCode", "")).strip().upper().replace(" ", "_")
                if code and desc and ev:
                    validated_hyps.append(
                        RootCauseHypothesis(
                            hypothesisCode=code[:64],
                            description=desc,
                            supportingEvidence=ev[:5],
                            likelihoodScore=round(score, 3),
                        )
                    )
            if not validated_hyps:
                validated_hyps = baseline_hypotheses
            else:
                validated_hyps.sort(key=lambda h: h.likelihoodScore, reverse=True)

            # Validate enriched explanation (block any accidental dosage prescription)
            enriched_explanation = str(parsed.get("enrichedExplanation", "")).strip()
            if not enriched_explanation or self.DOSAGE_PRESCRIPTION_RE.search(enriched_explanation):
                return None

            # Validate refined SOP guidance (block any dosage prescriptions)
            raw_actions = parsed.get("refinedSopGuidance") or []
            validated_actions: list[RecommendedAction] = []
            for act in raw_actions[:3]:
                instr = str(act.get("instruction", "")).strip()
                if not instr or self.DOSAGE_PRESCRIPTION_RE.search(instr):
                    continue
                try:
                    cat = ActionCategory(str(act.get("actionCategory", "SOURCE_INSPECTION")))
                except ValueError:
                    cat = ActionCategory.SOURCE_INSPECTION
                try:
                    prio = RecommendationPriority(str(act.get("priority", "URGENT")))
                except ValueError:
                    prio = RecommendationPriority.URGENT
                validated_actions.append(
                    RecommendedAction(actionCategory=cat, instruction=instr, priority=prio)
                )
            if not validated_actions:
                validated_actions = baseline_guidance

            model_tag = f"system2-gemini-{settings.gemini_model}"
            return validated_hyps, enriched_explanation, validated_actions, model_tag

        except Exception:
            return None

    def execute_deep_analysis(
        self,
        assessment_id: UUID,
        enrichment_id: UUID | None = None,
        neighbor_stations: list[StationProfileInput] | None = None,
        neighbor_readings_by_station: dict[str, list[ValidatedReadingItem]] | None = None,
        use_gemini: bool = True,
    ) -> DeepAnalysisEnrichmentDetail:
        """Run System-2 deliberation (Gemini-enhanced with deterministic fallback) and persist additive DeepAnalysisEnrichment."""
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
            correlated_ids, regional_summary = self._correlate_regional_stations(
                assessment,
                neighbor_stations=neighbor_stations,
                neighbor_readings_by_station=neighbor_readings_by_station,
            )
            hypotheses = self._attribute_root_causes(assessment, correlated_ids)
            refined_guidance = self._build_refined_sop_guidance(
                assessment, correlated_ids, hypotheses
            )
            top_hyp = hypotheses[0].hypothesisCode if hypotheses else "UNDETERMINED"
            enriched_explanation = (
                f"System-2 deep analysis for {assessment.stationCode} identified primary hypothesis "
                f"{top_hyp} (likelihood {hypotheses[0].likelihoodScore:.2f}). "
                f"{regional_summary}"
            )
            model_tag = self.ANALYSIS_MODEL_TAG

            if use_gemini:
                gemini_result = self._synthesize_with_gemini(
                    assessment=assessment,
                    correlated_ids=correlated_ids,
                    regional_summary=regional_summary,
                    baseline_hypotheses=hypotheses,
                    baseline_guidance=refined_guidance,
                )
                if gemini_result is not None:
                    hypotheses, enriched_explanation, refined_guidance, model_tag = gemini_result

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
