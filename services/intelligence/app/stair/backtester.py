"""Prediction Backtesting Engine powered by Public Historical Datasets + STAIR.

Replays AquaSense's real Contamination Risk Intelligence pipeline (BaselineService +
System1FastEvaluator + DeterministicSafetyFloor) over publicly available historical data:
1. USGS NWIS Continuous Multi-Parameter River Telemetry (chronological replay):
   - Warms up per-station seasonal/diurnal baselines on the initial window.
   - Evaluates out-of-sample snapshots chronologically.
   - Measures early-warning lead time (minutes before an actual future BIS breach),
     precision, recall, F1, false alarm rate, Brier calibration, safety-floor overrides,
     and p95 System-1 inference latency.
   - Uses STAIR to verify SOP/BIS clause grounding and historical-analog agreement
     (strictly excluding the evaluated station's own date to prevent data leakage).
2. Public Labeled Drinking-Water Potability Benchmark:
   - Evaluates AquaSense risk scoring against real labeled potability ground truth,
     plus STAIR SOP & Lab-Benchmark cluster alignment.
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import numpy as np

from app.cri.baselines import BaselineRepository, BaselineService
from app.cri.safety_floor import BIS_IS_10500_DEFAULTS, DeterministicSafetyFloor
from app.cri.schemas import (
    BaselineMaturity,
    ModelLifecycleStatus,
    ModelMaturityStage,
    ModelScope,
    ModelVersion,
    RISK_LEVEL_ORDER,
    RiskLevel,
    ValidatedReadingItem,
    WaterParameter,
)
from app.cri.system1 import System1FastEvaluator
from app.stair.corpus import PUBLIC_DATA_DIR, load_public_datasets
from app.stair.schemas import (
    BacktestCaseResult,
    BacktestDatasetMetrics,
    BacktestMode,
    BacktestRequest,
    BacktestResponse,
    StairDocType,
    StairSearchRequest,
)
from app.stair.tree_index import StairRetriever

PARAM_ENUM_MAP: dict[str, WaterParameter] = {p.value: p for p in WaterParameter}


def _dict_to_readings(
    raw: dict[str, float], recorded_at: datetime
) -> list[ValidatedReadingItem]:
    items: list[ValidatedReadingItem] = []
    for key, val in raw.items():
        param = PARAM_ENUM_MAP.get(key)
        if param is None:
            continue
        lim = BIS_IS_10500_DEFAULTS.get(param)
        items.append(
            ValidatedReadingItem(
                parameterCode=param,
                value=float(val),
                unit=lim.unit if lim else "",
                recordedAt=recorded_at,
                bisAcceptableMin=lim.acceptable_min if lim else None,
                bisAcceptableMax=lim.acceptable_max if lim else None,
                bisPermissibleMax=lim.permissible_max if lim else None,
            )
        )
    return items


def _has_bis_breach(
    safety_floor: DeterministicSafetyFloor, readings: list[ValidatedReadingItem]
) -> bool:
    for r in readings:
        req, _ = safety_floor._classify_reading_breach(r)
        if req is not None:
            return True
    return False


def _make_active_model() -> ModelVersion:
    return ModelVersion(
        id=uuid4(),
        modelVersionTag="cri-backtest-lgbm-v2.0",
        scope=ModelScope.GLOBAL,
        scopeKey="ALL",
        maturityStage=ModelMaturityStage.SUPERVISED_CALIBRATED,
        lifecycleStatus=ModelLifecycleStatus.ACTIVE,
        createdAt=datetime.now(timezone.utc),
    )


def _compute_metrics(
    dataset_name: str,
    tp: int,
    fp: int,
    tn: int,
    fn: int,
    brier_terms: list[float],
    latencies_ms: list[float],
    safety_overrides: int,
    early_leads: list[float],
    sop_grounded: int,
    sop_checked: int,
    analog_aligned: int,
    analog_checked: int,
    sample_cases: list[BacktestCaseResult],
) -> BacktestDatasetMetrics:
    total = tp + fp + tn + fn
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    far = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    acc = (tp + tn) / total if total > 0 else 0.0
    brier = float(np.mean(brier_terms)) if brier_terms else 0.0
    p95_lat = float(np.percentile(latencies_ms, 95)) if latencies_ms else 0.0
    avg_lead = round(float(np.mean(early_leads)), 1) if early_leads else None
    sop_rate = sop_grounded / sop_checked if sop_checked > 0 else 1.0
    analog_rate = analog_aligned / analog_checked if analog_checked > 0 else 0.0

    return BacktestDatasetMetrics(
        datasetName=dataset_name,
        totalEvaluated=total,
        truePositives=tp,
        falsePositives=fp,
        trueNegatives=tn,
        falseNegatives=fn,
        precision=round(precision, 4),
        recall=round(recall, 4),
        f1Score=round(f1, 4),
        falseAlarmRate=round(far, 4),
        accuracy=round(acc, 4),
        brierScore=round(brier, 4),
        safetyFloorOverrideCount=safety_overrides,
        earlyWarningCount=len(early_leads),
        avgEarlyWarningLeadMinutes=avg_lead,
        p95LatencyMs=round(p95_lat, 3),
        stairSopGroundedRate=round(sop_rate, 4),
        stairAnalogAlignmentRate=round(analog_rate, 4),
        sampleCases=sample_cases[:15],
    )


class PredictionBacktester:
    """Replays AquaSense System-1 + BIS Safety Floor + STAIR verification on public history."""

    def __init__(
        self,
        retriever: StairRetriever,
        data_dir: Path | None = None,
    ) -> None:
        self.retriever = retriever
        self.data_dir = data_dir or PUBLIC_DATA_DIR
        self.safety_floor = DeterministicSafetyFloor()
        self.system1 = System1FastEvaluator(self.safety_floor)

    def _verify_with_stair(
        self,
        pattern: str,
        deviated_params: list[str],
        predicted_positive: bool,
        station_code: str,
        date_str: str | None,
        analog_doc_types: list[StairDocType],
    ) -> tuple[str | None, str | None, float | None, bool]:
        query = (
            f"Water contamination pattern {pattern.replace('_', ' ')} affecting "
            f"{', '.join(deviated_params) if deviated_params else 'drinking water parameters'} "
            "BIS IS 10500 SOP and historical breach episodes"
        )
        sop_resp = self.retriever.search(
            StairSearchRequest(
                query=query,
                topK=1,
                beamWidth=3,
                docTypes=[StairDocType.REGULATORY_STANDARD, StairDocType.SOP_MANUAL],
                parameters=deviated_params or None,
                patternType=pattern if pattern != "NONE" else None,
            )
        )
        sop_path = sop_resp.hits[0].path if sop_resp.hits else None

        exclude = (station_code, date_str) if date_str else None
        analog_resp = self.retriever.search(
            StairSearchRequest(
                query=query,
                topK=3,
                beamWidth=3,
                docTypes=analog_doc_types,
                parameters=deviated_params or None,
                patternType=pattern if pattern != "NONE" else None,
            ),
            exclude_station_date=exclude,
        )
        analog_path: str | None = None
        analog_breach_rate: float | None = None
        aligned = False
        if analog_resp.hits:
            analog_path = analog_resp.hits[0].path
            rates = [
                float(h.metadata["breachRate"])
                for h in analog_resp.hits
                if "breachRate" in h.metadata
            ]
            if rates:
                analog_breach_rate = round(float(np.mean(rates)), 3)
                analog_suggests_breach = analog_breach_rate >= 0.35
                aligned = analog_suggests_breach == predicted_positive

        return sop_path, analog_path, analog_breach_rate, aligned

    def backtest_usgs_timeseries(
        self,
        usgs_data: dict[str, Any],
        request: BacktestRequest,
    ) -> BacktestDatasetMetrics:
        """Chronological replay across real USGS continuous multi-parameter river stations."""
        active_model = _make_active_model()
        tp = fp = tn = fn = 0
        brier_terms: list[float] = []
        latencies_ms: list[float] = []
        safety_overrides = 0
        early_leads: list[float] = []
        sop_grounded = sop_checked = 0
        analog_aligned = analog_checked = 0
        sample_cases: list[BacktestCaseResult] = []

        for station in usgs_data.get("stations", []):
            snaps = station.get("snapshots", [])
            if len(snaps) < 16:
                continue
            # Subsample evenly if station has more than maxSnapshotsPerStation
            if len(snaps) > request.maxSnapshotsPerStation:
                snaps = snaps[-request.maxSnapshotsPerStation :]

            st_id = uuid4()
            st_code = station["station_code"]

            # Convert all snapshots to (datetime, list[ValidatedReadingItem], is_breach)
            parsed: list[tuple[datetime, list[ValidatedReadingItem], bool]] = []
            for s in snaps:
                ts = datetime.fromisoformat(s["timestamp"])
                readings = _dict_to_readings(s["readings"], ts)
                if not readings:
                    continue
                is_b = _has_bis_breach(self.safety_floor, readings)
                parsed.append((ts, readings, is_b))

            if len(parsed) < 12:
                continue

            split_idx = max(8, int(len(parsed) * request.warmupRatio))
            warmup_readings = [r for _, rs, _ in parsed[:split_idx] for r in rs]

            # Build real seasonal/diurnal baselines on warm-up slice only (zero future leakage)
            b_repo = BaselineRepository()
            b_svc = BaselineService(b_repo, self.safety_floor)
            try:
                b_svc.compute_baselines_for_station(
                    station_id=st_id,
                    historical_readings=warmup_readings,
                    as_of_timestamp=parsed[split_idx - 1][0],
                )
            except Exception:
                pass

            # Chronological out-of-sample replay
            for idx in range(split_idx, len(parsed)):
                ts, latest_readings, current_breach = parsed[idx]
                # Recent 6-hour causal history window
                history_window: list[ValidatedReadingItem] = []
                for prev_idx in range(max(0, idx - 6), idx):
                    history_window.extend(parsed[prev_idx][1])

                baselines, maturity = b_svc.resolve_matching_baseline_bucket(st_id, ts)

                t_eval = time.perf_counter_ns()
                decision = self.system1.evaluate(
                    latest_readings=latest_readings,
                    recent_history=history_window,
                    baselines=baselines,
                    baseline_maturity=maturity,
                    active_model=active_model,
                )
                latencies_ms.append((time.perf_counter_ns() - t_eval) / 1_000_000.0)

                if decision.safety_floor_override_applied:
                    safety_overrides += 1

                # Ground truth: breach now OR within the next leadHorizonHours
                horizon_end = ts + timedelta(hours=request.leadHorizonHours)
                future_breach_ts: datetime | None = None
                for fut_idx in range(idx, len(parsed)):
                    f_ts, _, f_breach = parsed[fut_idx]
                    if f_ts > horizon_end:
                        break
                    if f_breach:
                        future_breach_ts = f_ts
                        break

                gt_positive = future_breach_ts is not None
                pred_positive = (
                    decision.warning_criteria_met
                    or RISK_LEVEL_ORDER[decision.risk_level] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
                )

                if pred_positive and gt_positive:
                    tp += 1
                elif pred_positive and not gt_positive:
                    fp += 1
                elif not pred_positive and not gt_positive:
                    tn += 1
                else:
                    fn += 1

                prob = min(1.0, max(0.0, decision.risk_score / 100.0))
                brier_terms.append((prob - (1.0 if gt_positive else 0.0)) ** 2)

                lead_mins: float | None = None
                if pred_positive and not current_breach and future_breach_ts is not None:
                    lead_mins = round((future_breach_ts - ts).total_seconds() / 60.0, 1)
                    if lead_mins > 0:
                        early_leads.append(lead_mins)

                # Run STAIR verification on flagged cases + sampled nominal cases (fast & thorough)
                sop_path = analog_path = None
                analog_rate = None
                stair_ok = False
                should_check_stair = request.enableStairVerification and (
                    pred_positive or gt_positive or (idx % 12 == 0)
                )
                if should_check_stair:
                    dev_params = [
                        d.parameterCode.value
                        for d in (decision.parameter_deviations or [])
                        if d.deviationScore >= 30.0
                    ]
                    sop_path, analog_path, analog_rate, stair_ok = self._verify_with_stair(
                        pattern=decision.detected_pattern_type.value,
                        deviated_params=dev_params,
                        predicted_positive=pred_positive,
                        station_code=st_code,
                        date_str=ts.strftime("%Y-%m-%d"),
                        analog_doc_types=[StairDocType.HISTORICAL_EPISODE],
                    )
                    sop_checked += 1
                    if sop_path is not None:
                        sop_grounded += 1
                    if analog_rate is not None:
                        analog_checked += 1
                        if stair_ok:
                            analog_aligned += 1

                if len(sample_cases) < 15 and (pred_positive or gt_positive or idx == split_idx):
                    sample_cases.append(
                        BacktestCaseResult(
                            caseId=f"{st_code}#{idx}",
                            stationCode=st_code,
                            timestamp=ts.isoformat(),
                            predictedRiskLevel=decision.risk_level.value,
                            predictedRiskScore=decision.risk_score,
                            warningCriteriaMet=decision.warning_criteria_met,
                            detectedPatternType=decision.detected_pattern_type.value,
                            groundTruthBreach=gt_positive,
                            earlyWarningLeadMinutes=lead_mins,
                            safetyFloorOverride=decision.safety_floor_override_applied,
                            stairTopSopPath=sop_path,
                            stairTopAnalogPath=analog_path,
                            stairAnalogBreachRate=analog_rate,
                            stairAligned=stair_ok,
                        )
                    )

        return _compute_metrics(
            dataset_name="USGS NWIS Real Continuous River Telemetry (Chronological Replay)",
            tp=tp,
            fp=fp,
            tn=tn,
            fn=fn,
            brier_terms=brier_terms,
            latencies_ms=latencies_ms,
            safety_overrides=safety_overrides,
            early_leads=early_leads,
            sop_grounded=sop_grounded,
            sop_checked=sop_checked,
            analog_aligned=analog_aligned,
            analog_checked=analog_checked,
            sample_cases=sample_cases,
        )

    def backtest_potability_benchmark(
        self,
        potability_data: dict[str, Any],
        request: BacktestRequest,
    ) -> BacktestDatasetMetrics:
        """Evaluate System-1 + BIS Safety Floor + STAIR on public labeled drinking-water samples."""
        samples = potability_data.get("samples", [])[: request.maxPotabilitySamples]
        active_model = _make_active_model()
        now = datetime.now(timezone.utc)

        tp = fp = tn = fn = 0
        brier_terms: list[float] = []
        latencies_ms: list[float] = []
        safety_overrides = 0
        sop_grounded = sop_checked = 0
        analog_aligned = analog_checked = 0
        sample_cases: list[BacktestCaseResult] = []

        for idx, sample in enumerate(samples):
            readings = _dict_to_readings(sample["readings"], now)
            if not readings:
                continue

            t_eval = time.perf_counter_ns()
            decision = self.system1.evaluate(
                latest_readings=readings,
                recent_history=[],
                baselines={},
                baseline_maturity=BaselineMaturity.PROVISIONAL,
                active_model=active_model,
            )
            latencies_ms.append((time.perf_counter_ns() - t_eval) / 1_000_000.0)

            if decision.safety_floor_override_applied:
                safety_overrides += 1

            # Ground truth: non-potable (potable=False) is a positive contamination case
            gt_positive = not bool(sample["potable"])
            pred_positive = (
                decision.warning_criteria_met
                or RISK_LEVEL_ORDER[decision.risk_level] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
            )

            if pred_positive and gt_positive:
                tp += 1
            elif pred_positive and not gt_positive:
                fp += 1
            elif not pred_positive and not gt_positive:
                tn += 1
            else:
                fn += 1

            prob = min(1.0, max(0.0, decision.risk_score / 100.0))
            brier_terms.append((prob - (1.0 if gt_positive else 0.0)) ** 2)

            sop_path = analog_path = None
            analog_rate = None
            stair_ok = False
            if request.enableStairVerification and (idx % 10 == 0):
                dev_params = [
                    d.parameterCode.value
                    for d in (decision.parameter_deviations or [])
                    if d.deviationScore >= 30.0
                ]
                sop_path, analog_path, analog_rate, stair_ok = self._verify_with_stair(
                    pattern=decision.detected_pattern_type.value,
                    deviated_params=dev_params,
                    predicted_positive=pred_positive,
                    station_code=sample["sampleId"],
                    date_str=None,
                    analog_doc_types=[StairDocType.LAB_BENCHMARK],
                )
                sop_checked += 1
                if sop_path is not None:
                    sop_grounded += 1
                if analog_rate is not None:
                    analog_checked += 1
                    if stair_ok:
                        analog_aligned += 1

            if len(sample_cases) < 12 and (idx % 20 == 0):
                sample_cases.append(
                    BacktestCaseResult(
                        caseId=sample["sampleId"],
                        stationCode="POTABILITY-LAB",
                        timestamp=now.isoformat(),
                        predictedRiskLevel=decision.risk_level.value,
                        predictedRiskScore=decision.risk_score,
                        warningCriteriaMet=decision.warning_criteria_met,
                        detectedPatternType=decision.detected_pattern_type.value,
                        groundTruthBreach=gt_positive,
                        earlyWarningLeadMinutes=None,
                        safetyFloorOverride=decision.safety_floor_override_applied,
                        stairTopSopPath=sop_path,
                        stairTopAnalogPath=analog_path,
                        stairAnalogBreachRate=analog_rate,
                        stairAligned=stair_ok,
                    )
                )

        return _compute_metrics(
            dataset_name="Public Labeled Water Potability Benchmark (Lab Ground Truth)",
            tp=tp,
            fp=fp,
            tn=tn,
            fn=fn,
            brier_terms=brier_terms,
            latencies_ms=latencies_ms,
            safety_overrides=safety_overrides,
            early_leads=[],
            sop_grounded=sop_grounded,
            sop_checked=sop_checked,
            analog_aligned=analog_aligned,
            analog_checked=analog_checked,
            sample_cases=sample_cases,
        )

    def backtest_cpcb_india(
        self,
        cpcb_data: dict[str, Any],
        request: BacktestRequest,
    ) -> BacktestDatasetMetrics:
        """Backtest System-1 + BIS Safety Floor + STAIR on real Indian CPCB river records (lab-verified)."""
        active_model = _make_active_model()
        tp = fp = tn = fn = 0
        brier_terms: list[float] = []
        latencies_ms: list[float] = []
        safety_overrides = 0
        sop_grounded = sop_checked = 0
        analog_aligned = analog_checked = 0
        sample_cases: list[BacktestCaseResult] = []

        eval_count = 0
        max_total = max(request.maxPotabilitySamples, 1000)

        for station in cpcb_data.get("stations", []):
            snaps = station.get("snapshots", [])
            if not snaps:
                continue
            st_id = uuid4()
            st_code = station["station_code"]

            # Use earlier years for baseline warmup when station has >= 4 yearly observations
            parsed = []
            for s in snaps:
                ts = datetime.fromisoformat(s["timestamp"])
                readings = _dict_to_readings(s["readings"], ts)
                if not readings:
                    continue
                lab_gt = s.get("labGroundTruth", {})
                gt_contam = bool(lab_gt.get("contaminated", _has_bis_breach(self.safety_floor, readings)))
                parsed.append((ts, s.get("year", ts.year), readings, gt_contam))

            if not parsed:
                continue

            b_repo = BaselineRepository()
            b_svc = BaselineService(b_repo, self.safety_floor)
            start_idx = 0
            if len(parsed) >= 4:
                start_idx = max(2, len(parsed) // 3)
                warmup_readings = [r for _, _, rs, _ in parsed[:start_idx] for r in rs]
                try:
                    b_svc.compute_baselines_for_station(
                        station_id=st_id,
                        historical_readings=warmup_readings,
                        as_of_timestamp=parsed[start_idx - 1][0],
                    )
                except Exception:
                    pass

            for idx in range(start_idx, len(parsed)):
                if eval_count >= max_total:
                    break
                eval_count += 1
                ts, year, readings, gt_positive = parsed[idx]
                history = [r for _, _, rs, _ in parsed[max(0, idx - 3) : idx] for r in rs]
                baselines, maturity = b_svc.resolve_matching_baseline_bucket(st_id, ts)

                t_eval = time.perf_counter_ns()
                decision = self.system1.evaluate(
                    latest_readings=readings,
                    recent_history=history,
                    baselines=baselines,
                    baseline_maturity=maturity,
                    active_model=active_model,
                )
                latencies_ms.append((time.perf_counter_ns() - t_eval) / 1_000_000.0)

                if decision.safety_floor_override_applied:
                    safety_overrides += 1

                pred_positive = (
                    decision.warning_criteria_met
                    or RISK_LEVEL_ORDER[decision.risk_level] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
                )

                if pred_positive and gt_positive:
                    tp += 1
                elif pred_positive and not gt_positive:
                    fp += 1
                elif not pred_positive and not gt_positive:
                    tn += 1
                else:
                    fn += 1

                prob = min(1.0, max(0.0, decision.risk_score / 100.0))
                brier_terms.append((prob - (1.0 if gt_positive else 0.0)) ** 2)

                sop_path = analog_path = None
                analog_rate = None
                stair_ok = False
                if request.enableStairVerification and (eval_count % 8 == 1 or pred_positive):
                    dev_params = [
                        d.parameterCode.value
                        for d in (decision.parameter_deviations or [])
                        if d.deviationScore >= 30.0
                    ]
                    sop_path, analog_path, analog_rate, stair_ok = self._verify_with_stair(
                        pattern=decision.detected_pattern_type.value,
                        deviated_params=dev_params,
                        predicted_positive=pred_positive,
                        station_code=st_code,
                        date_str=str(year),
                        analog_doc_types=[StairDocType.HISTORICAL_EPISODE],
                    )
                    sop_checked += 1
                    if sop_path is not None:
                        sop_grounded += 1
                    if analog_rate is not None:
                        analog_checked += 1
                        if stair_ok:
                            analog_aligned += 1

                if len(sample_cases) < 15 and (pred_positive or eval_count <= 5):
                    sample_cases.append(
                        BacktestCaseResult(
                            caseId=f"{st_code}#{year}",
                            stationCode=st_code,
                            timestamp=ts.isoformat(),
                            predictedRiskLevel=decision.risk_level.value,
                            predictedRiskScore=decision.risk_score,
                            warningCriteriaMet=decision.warning_criteria_met,
                            detectedPatternType=decision.detected_pattern_type.value,
                            groundTruthBreach=gt_positive,
                            earlyWarningLeadMinutes=None,
                            safetyFloorOverride=decision.safety_floor_override_applied,
                            stairTopSopPath=sop_path,
                            stairTopAnalogPath=analog_path,
                            stairAnalogBreachRate=analog_rate,
                            stairAligned=stair_ok,
                        )
                    )
            if eval_count >= max_total:
                break

        return _compute_metrics(
            dataset_name="Indian CPCB Historical River Water Quality (321 Stations, Lab Ground Truth)",
            tp=tp,
            fp=fp,
            tn=tn,
            fn=fn,
            brier_terms=brier_terms,
            latencies_ms=latencies_ms,
            safety_overrides=safety_overrides,
            early_leads=[],
            sop_grounded=sop_grounded,
            sop_checked=sop_checked,
            analog_aligned=analog_aligned,
            analog_checked=analog_checked,
            sample_cases=sample_cases,
        )

    def run(self, request: BacktestRequest) -> BacktestResponse:
        """Execute full prediction backtest + STAIR grounding verification."""
        t0 = time.perf_counter()
        stats = self.retriever.ensure_ready()
        usgs_data, potability_data, cpcb_data = load_public_datasets(self.data_dir)

        datasets: list[BacktestDatasetMetrics] = []
        if request.mode in (BacktestMode.ALL, BacktestMode.CPCB_INDIA):
            if cpcb_data and cpcb_data.get("stations"):
                datasets.append(self.backtest_cpcb_india(cpcb_data, request))
        if request.mode in (BacktestMode.ALL, BacktestMode.USGS_TIMESERIES):
            if usgs_data and usgs_data.get("stations"):
                datasets.append(self.backtest_usgs_timeseries(usgs_data, request))
        if request.mode in (BacktestMode.ALL, BacktestMode.POTABILITY_BENCHMARK):
            if potability_data and potability_data.get("samples"):
                datasets.append(self.backtest_potability_benchmark(potability_data, request))

        total_eval = sum(d.totalEvaluated for d in datasets)
        total_early = sum(d.earlyWarningCount for d in datasets)
        summary_parts = [
            f"Backtested {total_eval:,} historical evaluations across {len(datasets)} public dataset(s) "
            f"with STAIR index ({stats.totalNodes} hierarchical nodes, {stats.leafNodes} leaves)."
        ]
        for d in datasets:
            summary_parts.append(
                f"{d.datasetName}: Recall={d.recall:.1%}, Precision={d.precision:.1%}, "
                f"F1={d.f1Score:.3f}, Brier={d.brierScore:.3f}, p95={d.p95LatencyMs:.2f}ms, "
                f"STAIR SOP Grounding={d.stairSopGroundedRate:.0%}"
                + (
                    f", Early Warnings={d.earlyWarningCount} (avg {d.avgEarlyWarningLeadMinutes}m lead)"
                    if d.earlyWarningCount > 0
                    else ""
                )
                + "."
            )
        if total_early > 0:
            summary_parts.append(f"Total proactive pre-breach early warnings detected: {total_early}.")

        return BacktestResponse(
            executedAt=datetime.now(timezone.utc),
            durationSeconds=round(time.perf_counter() - t0, 3),
            stairIndexStats=stats,
            datasets=datasets,
            overallSummary=" ".join(summary_parts),
        )
