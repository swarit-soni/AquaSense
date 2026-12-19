"""Closed-loop Calibration Service and Model Registry Store (v2.0 LLD).

Manages:
- ModelVersion registry with cold-start maturity stages (RULE_ONLY -> UNSUPERVISED_MATURING -> SUPERVISED_CALIBRATED)
- ModelLifecycleStatus transitions (SHADOW -> ACTIVE -> RETIRED / ROLLED_BACK) with optimistic concurrency
- syncCalibrationFeedback: matches LabOutcomeRecord to triggering RiskAssessment, screens
  EXCESSIVE_SAMPLING_LAG and QUARANTINED_SUSPECT labels, computes recall/FAR/Brier,
  evaluates DriftStatus, and triggers automatic rollback on PERFORMANCE_DRIFT_CRITICAL.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING
from uuid import UUID, uuid4

from app.config import get_settings
from app.cri.schemas import (
    CRIError,
    CalibrationFeedbackRecord,
    CalibrationSyncSummary,
    DriftStatus,
    EvaluationMode,
    FeedbackQualityStatus,
    LabOutcomeRecordInput,
    LabVerdict,
    ModelLifecycleStatus,
    ModelMaturityStage,
    ModelRegistryOverview,
    ModelRollbackResult,
    ModelScope,
    ModelVersion,
    ModelVersionSummary,
    RISK_LEVEL_ORDER,
    RiskAssessmentDetail,
    RiskLevel,
)

if TYPE_CHECKING:
    from app.cri.service import RiskAssessmentRepository


class ModelRegistryStore:
    """In-memory store for ModelVersion, CalibrationFeedbackRecord, and sync watermark."""

    def __init__(self) -> None:
        self._models: dict[UUID, ModelVersion] = {}
        self._feedback_by_outcome_id: dict[UUID, CalibrationFeedbackRecord] = {}
        self._feedback_list: list[CalibrationFeedbackRecord] = []
        self._watermark: datetime | None = None
        self._seed_default_models()

    def _seed_default_models(self) -> None:
        now = datetime.now(timezone.utc)
        active_global = ModelVersion(
            id=UUID("11111111-1111-4111-8111-111111111101"),
            modelVersionTag="cri-global-v2.0-unsupervised",
            scope=ModelScope.GLOBAL,
            scopeKey="ALL",
            maturityStage=ModelMaturityStage.UNSUPERVISED_MATURING,
            lifecycleStatus=ModelLifecycleStatus.ACTIVE,
            driftStatus=DriftStatus.NOMINAL,
            labeledSampleCount=0,
            shadowEvaluationsCount=120,
            promotionGatePassed=True,
            createdAt=now - timedelta(days=14),
            activatedAt=now - timedelta(days=7),
            lastEvaluatedAt=now,
            version=1,
        )
        shadow_global = ModelVersion(
            id=UUID("11111111-1111-4111-8111-111111111102"),
            modelVersionTag="cri-global-v2.1-lgbm-shadow",
            scope=ModelScope.GLOBAL,
            scopeKey="ALL",
            maturityStage=ModelMaturityStage.SUPERVISED_CALIBRATED,
            lifecycleStatus=ModelLifecycleStatus.SHADOW,
            driftStatus=DriftStatus.NOMINAL,
            labeledSampleCount=45,
            falseAlarmRate=0.08,
            confirmedDetectionRecall=0.94,
            brierCalibrationScore=0.11,
            shadowEvaluationsCount=60,
            promotionGatePassed=True,
            createdAt=now - timedelta(days=3),
            lastEvaluatedAt=now,
            version=1,
        )
        self._models[active_global.id] = active_global
        self._models[shadow_global.id] = shadow_global

    def save_model_version(self, model: ModelVersion) -> ModelVersion:
        self._models[model.id] = model
        return model

    def find_model_by_id(self, model_id: UUID) -> ModelVersion | None:
        return self._models.get(model_id)

    def list_models(
        self,
        scope: ModelScope | None = None,
        scope_key: str | None = None,
        lifecycle_status: ModelLifecycleStatus | None = None,
    ) -> list[ModelVersion]:
        items = list(self._models.values())
        if scope is not None:
            items = [m for m in items if m.scope == scope]
        if scope_key is not None:
            items = [m for m in items if m.scopeKey == scope_key]
        if lifecycle_status is not None:
            items = [m for m in items if m.lifecycleStatus == lifecycle_status]
        items.sort(key=lambda m: m.createdAt, reverse=True)
        return items

    def find_active_model(
        self,
        station_id: UUID | None = None,
        district: str | None = None,
        source_type: str | None = None,
    ) -> ModelVersion | None:
        """Resolve most specific ACTIVE model: STATION -> DISTRICT -> SOURCE_TYPE -> GLOBAL."""
        active = [
            m for m in self._models.values() if m.lifecycleStatus == ModelLifecycleStatus.ACTIVE
        ]
        if not active:
            return None

        lookup_order: list[tuple[ModelScope, str | None]] = [
            (ModelScope.STATION, str(station_id) if station_id else None),
            (ModelScope.DISTRICT, district),
            (ModelScope.SOURCE_TYPE, source_type),
            (ModelScope.GLOBAL, "ALL"),
        ]
        for scope, key in lookup_order:
            if not key:
                continue
            for m in active:
                if m.scope == scope and m.scopeKey == key:
                    return m
        return None

    def find_shadow_models(self) -> list[ModelVersion]:
        return [
            m for m in self._models.values() if m.lifecycleStatus == ModelLifecycleStatus.SHADOW
        ]

    def increment_shadow_evaluations(self, model_id: UUID) -> None:
        model = self._models.get(model_id)
        if model and model.lifecycleStatus == ModelLifecycleStatus.SHADOW:
            model.shadowEvaluationsCount += 1

    def save_calibration_feedback(self, record: CalibrationFeedbackRecord) -> CalibrationFeedbackRecord:
        self._feedback_by_outcome_id[record.labOutcomeId] = record
        self._feedback_list.append(record)
        return record

    def find_feedback_by_lab_outcome_id(self, lab_outcome_id: UUID) -> CalibrationFeedbackRecord | None:
        return self._feedback_by_outcome_id.get(lab_outcome_id)

    def list_accepted_feedback_for_model(self, model_id: UUID) -> list[CalibrationFeedbackRecord]:
        return [
            f
            for f in self._feedback_list
            if f.modelVersionId == model_id and f.qualityStatus == FeedbackQualityStatus.ACCEPTED
        ]

    def get_watermark(self) -> datetime | None:
        return self._watermark

    def set_watermark(self, ts: datetime) -> None:
        if self._watermark is None or ts > self._watermark:
            self._watermark = ts

    def reset(self) -> None:
        self._models.clear()
        self._feedback_by_outcome_id.clear()
        self._feedback_list.clear()
        self._watermark = None
        self._seed_default_models()


def to_model_summary(m: ModelVersion) -> ModelVersionSummary:
    return ModelVersionSummary(
        modelVersionId=m.id,
        modelVersionTag=m.modelVersionTag,
        scope=m.scope,
        scopeKey=m.scopeKey,
        maturityStage=m.maturityStage,
        lifecycleStatus=m.lifecycleStatus,
        driftStatus=m.driftStatus,
        labeledSampleCount=m.labeledSampleCount,
        falseAlarmRate=m.falseAlarmRate,
        confirmedDetectionRecall=m.confirmedDetectionRecall,
        brierCalibrationScore=m.brierCalibrationScore,
        shadowEvaluationsCount=m.shadowEvaluationsCount,
        promotionGatePassed=m.promotionGatePassed,
        activatedAt=m.activatedAt,
        lastEvaluatedAt=m.lastEvaluatedAt,
    )


class CalibrationService:
    """Closed-loop calibration, drift monitoring, and model lifecycle governance."""

    def __init__(
        self,
        registry: ModelRegistryStore,
        assessment_repo: RiskAssessmentRepository,
    ) -> None:
        self.registry = registry
        self.assessment_repo = assessment_repo

    def _find_matching_assessment(
        self, outcome: LabOutcomeRecordInput
    ) -> RiskAssessmentDetail | None:
        """Find the triggering RiskAssessment preceding labTestedAt within a 72h lookback."""
        window_start = outcome.testedAt - timedelta(hours=72)
        window_end = outcome.testedAt + timedelta(minutes=15)
        candidates = self.assessment_repo.find_history_models_by_station(
            outcome.stationId, window_start, window_end
        )
        if not candidates:
            return None
        # Prefer the latest warning-triggering assessment before testedAt
        preceding = [a for a in candidates if a.telemetryTimestamp <= outcome.testedAt]
        if not preceding:
            preceding = candidates
        warning_ones = [a for a in preceding if a.warningCriteriaMet]
        chosen_pool = warning_ones if warning_ones else preceding
        chosen_pool.sort(key=lambda a: a.telemetryTimestamp, reverse=True)
        return chosen_pool[0]

    def _screen_feedback(
        self,
        outcome: LabOutcomeRecordInput,
        assessment: RiskAssessmentDetail | None,
    ) -> tuple[FeedbackQualityStatus, float | None, str]:
        if assessment is None:
            return (
                FeedbackQualityStatus.UNMATCHED_ASSESSMENT,
                None,
                "No preceding RiskAssessment found within pre-test lookback window.",
            )

        lag_hours = (outcome.testedAt - assessment.telemetryTimestamp).total_seconds() / 3600.0
        settings = get_settings()

        if lag_hours > settings.sampling_lag_max_hours or lag_hours < -0.5:
            return (
                FeedbackQualityStatus.EXCESSIVE_SAMPLING_LAG,
                round(lag_hours, 2),
                f"Sampling lag {lag_hours:.1f}h exceeds hydrological validity threshold ({settings.sampling_lag_max_hours:.1f}h).",
            )

        # Screen suspect/contradictory labels:
        # 1. Lab verdict is FALSE_ALARM despite non-compliant BIS parameter results recorded in the same outcome
        non_compliant_results = [p for p in outcome.parameterResults if not p.bisCompliant]
        if outcome.verdict == LabVerdict.FALSE_ALARM and non_compliant_results:
            return (
                FeedbackQualityStatus.QUARANTINED_SUSPECT,
                round(lag_hours, 2),
                "Contradictory label: verdict is FALSE_ALARM despite non-compliant BIS IS 10500 lab parameter results.",
            )

        # 2. Lab verdict is FALSE_ALARM when deterministic BIS safety floor was breached at CRITICAL with no justification notes
        if (
            outcome.verdict == LabVerdict.FALSE_ALARM
            and assessment.safetyFloorOverrideApplied
            and assessment.riskLevel == RiskLevel.CRITICAL
            and not (outcome.labSummaryNotes and outcome.labSummaryNotes.strip())
        ):
            return (
                FeedbackQualityStatus.QUARANTINED_SUSPECT,
                round(lag_hours, 2),
                "Suspect label: FALSE_ALARM contradicts unannotated CRITICAL BIS IS 10500 safety floor breach.",
            )

        return (
            FeedbackQualityStatus.ACCEPTED,
            round(lag_hours, 2),
            "Passed sampling-lag and consistency screening; accepted for model calibration.",
        )

    def sync_calibration_feedback(
        self,
        outcomes: list[LabOutcomeRecordInput],
    ) -> CalibrationSyncSummary:
        synced_at = datetime.now(timezone.utc)
        matched_count = 0
        accepted_count = 0
        excluded_lag_count = 0
        quarantined_count = 0
        unmatched_count = 0
        affected_model_ids: set[UUID] = set()
        latest_recorded: datetime | None = self.registry.get_watermark()

        for outcome in outcomes:
            if latest_recorded is None or outcome.recordedAt > latest_recorded:
                latest_recorded = outcome.recordedAt

            if self.registry.find_feedback_by_lab_outcome_id(outcome.outcomeId) is not None:
                continue

            assessment = self._find_matching_assessment(outcome)
            quality_status, lag_hours, notes = self._screen_feedback(outcome, assessment)

            if assessment is not None:
                matched_count += 1
            if quality_status == FeedbackQualityStatus.ACCEPTED:
                accepted_count += 1
            elif quality_status == FeedbackQualityStatus.EXCESSIVE_SAMPLING_LAG:
                excluded_lag_count += 1
            elif quality_status == FeedbackQualityStatus.QUARANTINED_SUSPECT:
                quarantined_count += 1
            else:
                unmatched_count += 1

            model_id = assessment.modelVersionId if assessment else None
            record = CalibrationFeedbackRecord(
                id=uuid4(),
                labOutcomeId=outcome.outcomeId,
                incidentId=outcome.incidentId,
                stationId=outcome.stationId,
                matchedAssessmentId=assessment.assessmentId if assessment else None,
                modelVersionId=model_id,
                labVerdict=outcome.verdict,
                predictedRiskLevel=assessment.riskLevel if assessment else None,
                telemetryTimestamp=assessment.telemetryTimestamp if assessment else None,
                labTestedAt=outcome.testedAt,
                labRecordedAt=outcome.recordedAt,
                samplingLagHours=lag_hours,
                qualityStatus=quality_status,
                qualityNotes=notes,
                ingestedAt=synced_at,
            )
            self.registry.save_calibration_feedback(record)
            if model_id is not None and quality_status == FeedbackQualityStatus.ACCEPTED:
                affected_model_ids.add(model_id)

        drift_alerts_raised = self._evaluate_drift_and_performance(affected_model_ids, synced_at)
        if latest_recorded is not None:
            self.registry.set_watermark(latest_recorded)

        return CalibrationSyncSummary(
            syncedAt=synced_at,
            outcomesFetched=len(outcomes),
            matchedCount=matched_count,
            acceptedCount=accepted_count,
            excludedLagCount=excluded_lag_count,
            quarantinedCount=quarantined_count,
            unmatchedCount=unmatched_count,
            driftAlertsRaised=drift_alerts_raised,
            newWatermark=self.registry.get_watermark(),
        )

    def _evaluate_drift_and_performance(
        self, model_ids: set[UUID], evaluated_at: datetime
    ) -> list[UUID]:
        drift_alerts: list[UUID] = []
        for model_id in model_ids:
            model = self.registry.find_model_by_id(model_id)
            if model is None:
                continue
            accepted = self.registry.list_accepted_feedback_for_model(model_id)
            if not accepted:
                continue

            model.labeledSampleCount = len(accepted)
            model.lastEvaluatedAt = evaluated_at

            tp = fp = fn = tn = 0
            brier_sum = 0.0
            for fb in accepted:
                predicted_pos = (
                    fb.predictedRiskLevel is not None
                    and RISK_LEVEL_ORDER[fb.predictedRiskLevel] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
                )
                actual_pos = fb.labVerdict == LabVerdict.LAB_CONFIRMED
                if predicted_pos and actual_pos:
                    tp += 1
                elif predicted_pos and not actual_pos:
                    fp += 1
                elif not predicted_pos and actual_pos:
                    fn += 1
                else:
                    tn += 1

                p_prob = 0.85 if predicted_pos else 0.15
                y = 1.0 if actual_pos else 0.0
                brier_sum += (p_prob - y) ** 2

            recall = tp / (tp + fn) if (tp + fn) > 0 else 1.0
            far = fp / (tp + fp) if (tp + fp) > 0 else 0.0
            brier = brier_sum / len(accepted)

            model.confirmedDetectionRecall = round(recall, 4)
            model.falseAlarmRate = round(far, 4)
            model.brierCalibrationScore = round(brier, 4)

            # Graduate maturity if enough labeled samples accumulated
            if model.labeledSampleCount >= 10:
                model.maturityStage = ModelMaturityStage.SUPERVISED_CALIBRATED

            # Evaluate promotion gate for SHADOW models
            model.promotionGatePassed = (
                model.shadowEvaluationsCount >= 20
                and recall >= 0.80
                and far <= 0.25
                and brier <= 0.25
            )

            # Distinguish performance drift vs nominal
            if len(accepted) >= 5 and (recall < 0.65 or far > 0.45):
                model.driftStatus = DriftStatus.PERFORMANCE_DRIFT_CRITICAL
                drift_alerts.append(model.id)
                if model.lifecycleStatus == ModelLifecycleStatus.ACTIVE:
                    self.rollback_model_version(
                        model_id=model.id,
                        reason=f"Automatic rollback: PERFORMANCE_DRIFT_CRITICAL (recall={recall:.2f}, far={far:.2f})",
                        triggered_by_reference="system:calibration-service",
                    )
            elif len(accepted) >= 5 and (far > 0.30 or brier > 0.25):
                model.driftStatus = DriftStatus.DATA_DRIFT_WARNING
                drift_alerts.append(model.id)
            else:
                model.driftStatus = DriftStatus.NOMINAL

        return drift_alerts

    def get_model_registry_status(
        self,
        scope: ModelScope | None = None,
        scope_key: str | None = None,
        lifecycle_status: ModelLifecycleStatus | None = None,
    ) -> ModelRegistryOverview:
        models = self.registry.list_models(
            scope=scope, scope_key=scope_key, lifecycle_status=lifecycle_status
        )
        return ModelRegistryOverview(
            asOfTimestamp=datetime.now(timezone.utc),
            models=[to_model_summary(m) for m in models],
        )

    def promote_model_version(
        self,
        model_id: UUID,
        approved_by_reference: str,
        promotion_note: str,
        expected_version: int | None = None,
    ) -> ModelVersionSummary:
        if not approved_by_reference.strip() or not promotion_note.strip():
            raise CRIError(
                code="INVALID_INPUT",
                message="approvedByReference and promotionNote must be non-empty.",
                status_code=400,
            )

        candidate = self.registry.find_model_by_id(model_id)
        if candidate is None:
            raise CRIError(
                code="MODEL_VERSION_NOT_FOUND",
                message=f"Model version {model_id} not found.",
                status_code=404,
            )

        if expected_version is not None and candidate.version != expected_version:
            raise CRIError(
                code="CONCURRENT_MODEL_UPDATE",
                message=f"Model version mismatch: expected {expected_version}, found {candidate.version}.",
                status_code=409,
            )

        if candidate.lifecycleStatus != ModelLifecycleStatus.SHADOW:
            raise CRIError(
                code="INVALID_MODEL_LIFECYCLE_TRANSITION",
                message=f"Only SHADOW models can be promoted (current status: {candidate.lifecycleStatus.value}).",
                status_code=409,
            )

        if not candidate.promotionGatePassed:
            raise CRIError(
                code="PROMOTION_GATE_NOT_MET",
                message=f"Model {candidate.modelVersionTag} has not passed shadow promotion gates.",
                status_code=422,
            )

        now = datetime.now(timezone.utc)
        prior_active = self.registry.list_models(
            scope=candidate.scope,
            scope_key=candidate.scopeKey,
            lifecycle_status=ModelLifecycleStatus.ACTIVE,
        )
        previous_active_id: UUID | None = None
        for active_model in prior_active:
            active_model.lifecycleStatus = ModelLifecycleStatus.RETIRED
            active_model.retiredOrRolledBackAt = now
            active_model.version += 1
            previous_active_id = active_model.id

        candidate.lifecycleStatus = ModelLifecycleStatus.ACTIVE
        candidate.previousActiveModelId = previous_active_id
        candidate.activatedAt = now
        candidate.lastEvaluatedAt = now
        candidate.version += 1

        return to_model_summary(candidate)

    def rollback_model_version(
        self,
        model_id: UUID,
        reason: str,
        triggered_by_reference: str,
        expected_version: int | None = None,
    ) -> ModelRollbackResult:
        if not reason.strip() or not triggered_by_reference.strip():
            raise CRIError(
                code="INVALID_INPUT",
                message="reason and triggeredByReference must be non-empty.",
                status_code=400,
            )

        model = self.registry.find_model_by_id(model_id)
        if model is None:
            raise CRIError(
                code="MODEL_VERSION_NOT_FOUND",
                message=f"Model version {model_id} not found.",
                status_code=404,
            )

        if expected_version is not None and model.version != expected_version:
            raise CRIError(
                code="CONCURRENT_MODEL_UPDATE",
                message=f"Model version mismatch: expected {expected_version}, found {model.version}.",
                status_code=409,
            )

        if model.lifecycleStatus != ModelLifecycleStatus.ACTIVE:
            raise CRIError(
                code="INVALID_MODEL_LIFECYCLE_TRANSITION",
                message=f"Only ACTIVE models can be rolled back (current status: {model.lifecycleStatus.value}).",
                status_code=409,
            )

        now = datetime.now(timezone.utc)
        model.lifecycleStatus = ModelLifecycleStatus.ROLLED_BACK
        model.rollbackReason = f"[{triggered_by_reference}] {reason}"
        model.retiredOrRolledBackAt = now
        model.version += 1

        restored_id: UUID | None = None
        fallback_mode = EvaluationMode.FALLBACK_DETERMINISTIC

        if model.previousActiveModelId is not None:
            prev = self.registry.find_model_by_id(model.previousActiveModelId)
            if prev is not None and prev.lifecycleStatus == ModelLifecycleStatus.RETIRED:
                prev.lifecycleStatus = ModelLifecycleStatus.ACTIVE
                prev.activatedAt = now
                prev.retiredOrRolledBackAt = None
                prev.version += 1
                restored_id = prev.id
                fallback_mode = EvaluationMode.ML_PRIMARY

        return ModelRollbackResult(
            rolledBackModelId=model.id,
            restoredActiveModelId=restored_id,
            fallbackModeActivated=fallback_mode,
            rolledBackAt=now,
            reason=reason,
        )
