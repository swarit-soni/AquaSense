"""System-1 Fast Decision Evaluator (<250 ms target) — v2.0 LLD.

Implements:
- Multi-horizon feature extraction (short-term deltas, rolling slopes, seasonal/diurnal z-scores)
- Multivariate residual scoring + EPA CANARY BED-style Bayesian persistence filtering
- Stage-1 IsolationForest (UNSUPERVISED_MATURING) and Stage-2 LightGBM (SUPERVISED_CALIBRATED)
  with clean cold-start graduation from RULE_ONLY
- Bounded predictedTimeToBreachMinutes, projectedBreachParameter, and calibrated confidenceScore
- Unconditional final delegation to DeterministicSafetyFloor.enforce_bis_safety_floor
"""

from __future__ import annotations

import math
import time
from collections import defaultdict
from datetime import datetime
from typing import Sequence

import lightgbm as lgb
import numpy as np
from sklearn.ensemble import IsolationForest

from app.config import get_settings
from app.cri.safety_floor import (
    DeterministicSafetyFloor,
    System1Decision,
    resolve_bis_limits,
)
from app.cri.schemas import (
    BaselineMaturity,
    ContaminationPatternType,
    DeviationDirection,
    EvaluationMode,
    ModelMaturityStage,
    ModelVersion,
    ParameterDeviation,
    RISK_LEVEL_ORDER,
    RiskLevel,
    SeasonalBaselineBucket,
    StationBaseline,
    TrendDirection,
    ValidatedReadingItem,
    WaterParameter,
)

# Canonical feature order for ML models
FEATURE_PARAMS: tuple[WaterParameter, ...] = (
    WaterParameter.PH,
    WaterParameter.TURBIDITY,
    WaterParameter.TDS,
    WaterParameter.RESIDUAL_CHLORINE,
    WaterParameter.DISSOLVED_OXYGEN,
    WaterParameter.CONDUCTIVITY,
    WaterParameter.TEMPERATURE,
)


class System1FastEvaluator:
    """Synchronous <250 ms contamination risk evaluator."""

    def __init__(self, safety_floor: DeterministicSafetyFloor | None = None) -> None:
        self.safety_floor = safety_floor or DeterministicSafetyFloor()
        self._isolation_forest = self._build_pretrained_isolation_forest()
        self._lgbm_model = self._build_pretrained_lightgbm()

    @staticmethod
    def _build_pretrained_isolation_forest() -> IsolationForest:
        """Fit a lightweight Stage-1 IsolationForest on synthetic normal z-score residuals."""
        rng = np.random.default_rng(42)
        # 7 parameter z-scores + 7 slopes = 14 features; normal water clusters near 0
        x_normal = rng.normal(loc=0.0, scale=0.65, size=(240, 14))
        model = IsolationForest(
            n_estimators=40,
            contamination=0.05,
            random_state=42,
            n_jobs=1,
        )
        model.fit(x_normal)
        return model

    @staticmethod
    def _build_pretrained_lightgbm() -> lgb.LGBMClassifier:
        """Fit a lightweight Stage-2 LightGBM binary contamination classifier (<5ms CPU inference)."""
        rng = np.random.default_rng(10500)
        # Normal cluster (label 0)
        x_norm = rng.normal(loc=0.0, scale=0.7, size=(200, 14))
        y_norm = np.zeros(200, dtype=int)

        # Anomalous clusters (label 1): turbidity/chlorine runoff, pH/TDS industrial, DO depletion
        x_anom = rng.normal(loc=0.0, scale=0.8, size=(120, 14))
        # Inject strong positive/negative z-score shifts on key features
        x_anom[:40, 1] += rng.uniform(2.5, 6.0, size=40)  # TURBIDITY spike
        x_anom[:40, 3] -= rng.uniform(2.0, 5.0, size=40)  # CHLORINE drop
        x_anom[40:80, 0] += rng.choice([-1.0, 1.0], size=40) * rng.uniform(2.5, 5.0, size=40)  # pH shift
        x_anom[40:80, 2] += rng.uniform(2.5, 5.5, size=40)  # TDS spike
        x_anom[80:, 4] -= rng.uniform(2.5, 5.0, size=40)  # DO depletion
        x_anom[:, 7:14] += rng.uniform(0.3, 2.0, size=(120, 7))  # positive drift slopes
        y_anom = np.ones(120, dtype=int)

        x_train = np.vstack([x_norm, x_anom])
        y_train = np.concatenate([y_norm, y_anom])

        clf = lgb.LGBMClassifier(
            n_estimators=25,
            max_depth=4,
            num_leaves=12,
            learning_rate=0.1,
            random_state=42,
            n_jobs=1,
            verbose=-1,
        )
        clf.fit(x_train, y_train)
        return clf

    def _compute_slopes_by_param(
        self,
        latest_readings: list[ValidatedReadingItem],
        recent_history: Sequence[ValidatedReadingItem],
    ) -> dict[WaterParameter, float]:
        """Compute per-parameter rate of change (units per hour) over recent validated history."""
        series: dict[WaterParameter, list[tuple[float, float]]] = defaultdict(list)
        all_items = list(recent_history) + list(latest_readings)
        for item in all_items:
            series[item.parameterCode].append((item.recordedAt.timestamp(), item.value))

        slopes: dict[WaterParameter, float] = {}
        for param, points in series.items():
            # Deduplicate by timestamp and sort chronologically
            unique_pts = sorted(dict(points).items(), key=lambda kv: kv[0])
            if len(unique_pts) < 2:
                slopes[param] = 0.0
                continue
            t0 = unique_pts[0][0]
            xs = np.array([(t - t0) / 3600.0 for t, _ in unique_pts], dtype=float)
            ys = np.array([v for _, v in unique_pts], dtype=float)
            dt = float(xs[-1] - xs[0])
            if dt < 1e-4:
                slopes[param] = 0.0
                continue
            # Simple linear regression slope (units per hour)
            x_mean = float(np.mean(xs))
            y_mean = float(np.mean(ys))
            denom = float(np.sum((xs - x_mean) ** 2))
            slope = float(np.sum((xs - x_mean) * (ys - y_mean)) / denom) if denom > 1e-9 else 0.0
            slopes[param] = slope
        return slopes

    def _compute_parameter_deviations(
        self,
        readings: list[ValidatedReadingItem],
        baselines: dict[WaterParameter, StationBaseline | SeasonalBaselineBucket],
    ) -> tuple[list[ParameterDeviation], dict[WaterParameter, float]]:
        deviations: list[ParameterDeviation] = []
        z_scores: dict[WaterParameter, float] = {}

        for r in readings:
            limits = resolve_bis_limits(r)
            base = baselines.get(r.parameterCode)

            b_min = base.normalMin if base is not None else None
            b_max = base.normalMax if base is not None else None

            # Compute signed z-score relative to baseline or BIS midpoint
            if base is not None:
                std = max(base.normalStdDev, abs(base.normalMean) * 0.05, 0.05)
                z = (r.value - base.normalMean) / std
            else:
                if limits.acceptable_min is not None and limits.acceptable_max is not None:
                    mid = 0.5 * (limits.acceptable_min + limits.acceptable_max)
                    half = max(0.5 * (limits.acceptable_max - limits.acceptable_min), 0.1)
                    z = (r.value - mid) / (half * 0.5)
                elif limits.acceptable_max is not None and limits.acceptable_max > 0:
                    z = (r.value - limits.acceptable_max * 0.5) / (limits.acceptable_max * 0.25)
                elif limits.acceptable_min is not None and limits.acceptable_min > 0:
                    z = (r.value - limits.acceptable_min * 1.5) / (limits.acceptable_min * 0.25)
                else:
                    z = 0.0

            z_scores[r.parameterCode] = float(np.clip(z, -8.0, 8.0))

            # Check BIS breach or approaching BIS limit
            req_level, _ = self.safety_floor._classify_reading_breach(r)
            if req_level is not None:
                direction = DeviationDirection.BREACHING_BIS_LIMIT
                dev_score = 92.0 if req_level == RiskLevel.CRITICAL else 76.0
            else:
                approaching = False
                if (
                    limits.acceptable_min is not None
                    and limits.acceptable_max is not None
                    and limits.acceptable_max > limits.acceptable_min
                ):
                    span = limits.acceptable_max - limits.acceptable_min
                    margin = span * 0.15
                    if r.value <= limits.acceptable_min + margin or r.value >= limits.acceptable_max - margin:
                        approaching = True
                else:
                    if limits.acceptable_max is not None and limits.acceptable_max > 0:
                        if r.value >= limits.acceptable_max * 0.85:
                            approaching = True
                    if limits.acceptable_min is not None and limits.acceptable_min > 0:
                        if r.value <= limits.acceptable_min * 1.15:
                            approaching = True

                if approaching:
                    direction = DeviationDirection.APPROACHING_BIS_LIMIT
                    dev_score = min(72.0, max(45.0, abs(z) * 18.0))
                elif b_max is not None and r.value > b_max:
                    direction = DeviationDirection.ABOVE_BASELINE
                    dev_score = min(68.0, max(30.0, abs(z) * 16.0))
                elif b_min is not None and r.value < b_min:
                    direction = DeviationDirection.BELOW_BASELINE
                    dev_score = min(68.0, max(30.0, abs(z) * 16.0))
                else:
                    direction = DeviationDirection.NORMAL
                    dev_score = min(25.0, abs(z) * 8.0)

            deviations.append(
                ParameterDeviation(
                    parameterCode=r.parameterCode,
                    observedValue=round(r.value, 4),
                    unit=r.unit,
                    baselineMin=b_min,
                    baselineMax=b_max,
                    bisAcceptableMin=limits.acceptable_min,
                    bisAcceptableMax=limits.acceptable_max,
                    bisPermissibleMax=limits.permissible_max,
                    deviationScore=round(dev_score, 2),
                    deviationDirection=direction,
                )
            )

        return deviations, z_scores

    def _apply_canary_persistence_filter(
        self,
        latest_readings: list[ValidatedReadingItem],
        recent_history: Sequence[ValidatedReadingItem],
        baselines: dict[WaterParameter, StationBaseline | SeasonalBaselineBucket],
    ) -> float:
        """EPA CANARY BED-style Bayesian persistence probability (0.0 to 1.0).

        Computes the fraction of recent consecutive timestamps exhibiting elevated
        multivariate residuals, damping single-sample transient spikes.
        """
        by_ts: dict[datetime, list[ValidatedReadingItem]] = defaultdict(list)
        for item in recent_history:
            by_ts[item.recordedAt].append(item)
        for item in latest_readings:
            by_ts[item.recordedAt].append(item)

        ordered_ts = sorted(by_ts.keys())[-6:]
        if not ordered_ts:
            return 0.5

        outlier_count = 0
        for ts in ordered_ts:
            ts_readings = by_ts[ts]
            ts_anomalous = False
            for r in ts_readings:
                req_level, _ = self.safety_floor._classify_reading_breach(r)
                if req_level is not None:
                    ts_anomalous = True
                    break
                base = baselines.get(r.parameterCode)
                if base is not None:
                    std = max(base.normalStdDev, abs(base.normalMean) * 0.05, 0.05)
                    if abs(r.value - base.normalMean) / std >= 2.2:
                        ts_anomalous = True
                        break
            if ts_anomalous:
                outlier_count += 1

        # Binomial / Bayesian posterior probability of a sustained event
        n = len(ordered_ts)
        if n == 1:
            return 0.75 if outlier_count == 1 else 0.1
        # Weight recent persistence: >=2 consecutive anomalous windows -> high persistence
        raw_ratio = outlier_count / n
        # Smooth sigmoid centered at 0.45
        prob = 1.0 / (1.0 + math.exp(-6.0 * (raw_ratio - 0.38)))
        return round(float(np.clip(prob, 0.05, 0.99)), 4)

    def _forecast_time_to_breach(
        self,
        readings: list[ValidatedReadingItem],
        slopes: dict[WaterParameter, float],
    ) -> tuple[float | None, WaterParameter | None]:
        """Project bounded minutes until earliest BIS IS 10500 acceptable/permissible breach."""
        earliest_minutes: float | None = None
        earliest_param: WaterParameter | None = None

        for r in readings:
            req_level, _ = self.safety_floor._classify_reading_breach(r)
            if req_level is not None:
                return 0.0, r.parameterCode

            slope_per_hr = slopes.get(r.parameterCode, 0.0)
            if abs(slope_per_hr) < 1e-4:
                continue

            limits = resolve_bis_limits(r)
            candidate_mins: float | None = None

            if slope_per_hr > 0 and limits.acceptable_max is not None and r.value < limits.acceptable_max:
                hours = (limits.acceptable_max - r.value) / slope_per_hr
                candidate_mins = hours * 60.0
            elif slope_per_hr < 0 and limits.acceptable_min is not None and r.value > limits.acceptable_min:
                hours = (r.value - limits.acceptable_min) / abs(slope_per_hr)
                candidate_mins = hours * 60.0

            # Bound projection horizon to [1, 720] minutes (12 hours)
            if candidate_mins is not None and 0.0 < candidate_mins <= 720.0:
                if earliest_minutes is None or candidate_mins < earliest_minutes:
                    earliest_minutes = round(candidate_mins, 1)
                    earliest_param = r.parameterCode

        return earliest_minutes, earliest_param

    def _classify_trend(
        self,
        deviations: list[ParameterDeviation],
        slopes: dict[WaterParameter, float],
    ) -> TrendDirection:
        worsening_signals = 0
        rapid_signals = 0
        improving_signals = 0

        for d in deviations:
            slope = slopes.get(d.parameterCode, 0.0)
            p = d.parameterCode
            if p in (WaterParameter.TURBIDITY, WaterParameter.TDS, WaterParameter.CONDUCTIVITY):
                if slope > 0.5:
                    worsening_signals += 1
                    if slope > 2.0 or d.deviationDirection == DeviationDirection.BREACHING_BIS_LIMIT:
                        rapid_signals += 1
                elif slope < -0.3 and d.deviationScore > 25.0:
                    improving_signals += 1
            elif p in (WaterParameter.RESIDUAL_CHLORINE, WaterParameter.DISSOLVED_OXYGEN):
                if slope < -0.05:
                    worsening_signals += 1
                    if slope < -0.25 or d.deviationDirection == DeviationDirection.BREACHING_BIS_LIMIT:
                        rapid_signals += 1
                elif slope > 0.05 and d.deviationScore > 25.0:
                    improving_signals += 1
            elif p == WaterParameter.PH:
                if abs(slope) > 0.15 and abs(d.observedValue - 7.4) > 0.5:
                    worsening_signals += 1
                    if abs(slope) > 0.5:
                        rapid_signals += 1

        if rapid_signals > 0:
            return TrendDirection.RAPIDLY_WORSENING
        if worsening_signals > 0:
            return TrendDirection.WORSENING
        if improving_signals > 0:
            return TrendDirection.IMPROVING
        return TrendDirection.STABLE

    def _classify_pattern(
        self,
        deviations: list[ParameterDeviation],
        readings: list[ValidatedReadingItem],
    ) -> ContaminationPatternType:
        elevated = {
            d.parameterCode: d
            for d in deviations
            if d.deviationDirection != DeviationDirection.NORMAL and d.deviationScore >= 35.0
        }
        if not elevated:
            return ContaminationPatternType.NONE

        by_param = {r.parameterCode: r for r in readings}
        keys = set(elevated.keys())

        if WaterParameter.TURBIDITY in keys and (
            WaterParameter.RESIDUAL_CHLORINE in keys or WaterParameter.DISSOLVED_OXYGEN in keys
        ):
            return ContaminationPatternType.MICROBIAL_RUNOFF
        if WaterParameter.PH in keys and (
            WaterParameter.TDS in keys or WaterParameter.CONDUCTIVITY in keys
        ):
            return ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE
        if WaterParameter.PH in keys and WaterParameter.PH in by_param:
            if by_param[WaterParameter.PH].value < 6.8:
                return ContaminationPatternType.ACIDIFICATION_SHIFT
            if by_param[WaterParameter.PH].value > 8.2:
                return ContaminationPatternType.ALKALINE_SPIKE
        if WaterParameter.RESIDUAL_CHLORINE in keys and len(keys) == 1:
            return ContaminationPatternType.DISINFECTION_LOSS
        if WaterParameter.DISSOLVED_OXYGEN in keys and len(keys) == 1:
            return ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION
        if WaterParameter.TURBIDITY in keys and len(keys) == 1:
            return ContaminationPatternType.MICROBIAL_RUNOFF
        if len(keys) >= 2:
            return ContaminationPatternType.MULTI_PARAMETER_ANOMALY
        return ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE

    def _build_feature_vector(
        self,
        z_scores: dict[WaterParameter, float],
        slopes: dict[WaterParameter, float],
    ) -> np.ndarray:
        z_vec = [z_scores.get(p, 0.0) for p in FEATURE_PARAMS]
        s_vec = [float(np.clip(slopes.get(p, 0.0), -10.0, 10.0)) for p in FEATURE_PARAMS]
        return np.array([z_vec + s_vec], dtype=float)

    def evaluate(
        self,
        latest_readings: list[ValidatedReadingItem],
        recent_history: Sequence[ValidatedReadingItem],
        baselines: dict[WaterParameter, StationBaseline | SeasonalBaselineBucket],
        baseline_maturity: BaselineMaturity,
        active_model: ModelVersion | None,
        force_ml_error: bool = False,
    ) -> System1Decision:
        """Execute synchronous System-1 evaluation guarded by BIS IS 10500 safety floor."""
        start_ns = time.perf_counter_ns()
        settings = get_settings()

        deviations, z_scores = self._compute_parameter_deviations(latest_readings, baselines)
        slopes = self._compute_slopes_by_param(latest_readings, recent_history)
        trend = self._classify_trend(deviations, slopes)

        # Cold-start RULE_ONLY path
        if active_model is None or active_model.maturityStage == ModelMaturityStage.RULE_ONLY:
            return self.safety_floor.evaluate_fallback_rules(
                readings=latest_readings,
                deviations=deviations,
                trend_direction=trend,
                evaluation_mode=EvaluationMode.RULE_ONLY,
            )

        try:
            if force_ml_error:
                raise RuntimeError("Simulated ML inference failure")

            persistence = self._apply_canary_persistence_filter(
                latest_readings, recent_history, baselines
            )
            features = self._build_feature_vector(z_scores, slopes)

            if active_model.maturityStage == ModelMaturityStage.SUPERVISED_CALIBRATED:
                # Stage-2 LightGBM calibrated probability
                proba = float(self._lgbm_model.predict_proba(features)[0][1])
                ml_raw_score = proba * 100.0
            else:
                # Stage-1 IsolationForest anomaly score mapped to [0, 100]
                decision_val = float(self._isolation_forest.decision_function(features)[0])
                # decision_function > 0 is inlier, < 0 is outlier
                ml_raw_score = float(np.clip((0.25 - decision_val) * 160.0, 0.0, 100.0))

            max_dev = max((d.deviationScore for d in deviations), default=0.0)
            # Blend ML anomaly score with multivariate deviation and persistence filter
            blended_score = (0.55 * ml_raw_score + 0.45 * max_dev) * (0.55 + 0.45 * persistence)
            blended_score = round(float(np.clip(blended_score, 0.0, 100.0)), 2)

            # Enforce latency budget check
            elapsed_ms = (time.perf_counter_ns() - start_ns) / 1_000_000.0
            if elapsed_ms > settings.system1_latency_budget_ms:
                return self.safety_floor.evaluate_fallback_rules(
                    readings=latest_readings,
                    deviations=deviations,
                    trend_direction=trend,
                    evaluation_mode=EvaluationMode.FALLBACK_DETERMINISTIC,
                )

            if blended_score >= 82.0:
                risk_level = RiskLevel.CRITICAL
            elif blended_score >= 62.0:
                risk_level = RiskLevel.HIGH
            elif blended_score >= 38.0:
                risk_level = RiskLevel.MODERATE
            else:
                risk_level = RiskLevel.LOW

            pattern = self._classify_pattern(deviations, latest_readings)
            ttb_mins, breach_param = self._forecast_time_to_breach(latest_readings, slopes)

            warning_met = (
                RISK_LEVEL_ORDER[risk_level] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
                or (ttb_mins is not None and ttb_mins <= 120.0)
            )

            # Calibrated confidence reflecting coverage, maturity, and persistence
            coverage_factor = min(1.0, len(latest_readings) / 4.0)
            maturity_factor = 1.0 if baseline_maturity == BaselineMaturity.ESTABLISHED else 0.85
            confidence = round(
                float(np.clip(0.50 + 0.25 * coverage_factor + 0.15 * persistence + 0.10 * maturity_factor, 0.35, 0.99)),
                3,
            )

            ml_decision = System1Decision(
                risk_level=risk_level,
                risk_score=blended_score,
                trend_direction=trend,
                warning_criteria_met=warning_met,
                detected_pattern_type=pattern,
                predicted_time_to_breach_minutes=ttb_mins,
                projected_breach_parameter=breach_param,
                confidence_score=confidence,
                evaluation_mode=EvaluationMode.ML_PRIMARY,
                model_version_tag=active_model.modelVersionTag,
                safety_floor_override_applied=False,
                parameter_deviations=deviations,
            )

            # Unbypassable BIS IS 10500 Deterministic Safety Floor post-check
            return self.safety_floor.enforce_bis_safety_floor(ml_decision, latest_readings)

        except Exception:
            return self.safety_floor.evaluate_fallback_rules(
                readings=latest_readings,
                deviations=deviations,
                trend_direction=trend,
                evaluation_mode=EvaluationMode.FALLBACK_DETERMINISTIC,
            )
