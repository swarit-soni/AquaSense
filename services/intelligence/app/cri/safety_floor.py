"""Deterministic BIS IS 10500:2012 Safety Floor & Fallback Engine.

Enforces unbypassable statutory drinking-water checks after System-1 ML inference:
- PH outside 6.5 - 8.5 (no relaxation) -> CRITICAL
- TURBIDITY > 5.0 NTU (permissible max) -> CRITICAL; > 1.0 NTU (acceptable) -> >= HIGH
- TDS > 2000 mg/L (permissible max) -> CRITICAL; > 500 mg/L (acceptable) -> >= HIGH
- RESIDUAL_CHLORINE < 0.2 mg/L (minimum disinfectant floor) -> CRITICAL; > 1.0 mg/L -> >= HIGH
- DISSOLVED_OXYGEN < 4.0 mg/L -> CRITICAL; < 5.0 mg/L -> >= HIGH
- CONDUCTIVITY > 2000 uS/cm -> HIGH

ML models can warn *earlier* than statutory thresholds, but can NEVER downgrade or
suppress a confirmed BIS IS 10500 breach.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.cri.schemas import (
    ContaminationPatternType,
    DeviationDirection,
    EvaluationMode,
    ParameterDeviation,
    RISK_LEVEL_ORDER,
    RiskLevel,
    TrendDirection,
    ValidatedReadingItem,
    WaterParameter,
)


@dataclass(frozen=True)
class BisStandardLimit:
    acceptable_min: float | None = None
    acceptable_max: float | None = None
    permissible_min: float | None = None
    permissible_max: float | None = None
    unit: str = ""


# Statutory BIS IS 10500:2012 drinking-water reference limits
BIS_IS_10500_DEFAULTS: dict[WaterParameter, BisStandardLimit] = {
    WaterParameter.PH: BisStandardLimit(
        acceptable_min=6.5,
        acceptable_max=8.5,
        permissible_min=6.5,
        permissible_max=8.5,  # No relaxation under BIS IS 10500:2012
        unit="pH",
    ),
    WaterParameter.TURBIDITY: BisStandardLimit(
        acceptable_min=0.0,
        acceptable_max=1.0,
        permissible_min=0.0,
        permissible_max=5.0,
        unit="NTU",
    ),
    WaterParameter.TDS: BisStandardLimit(
        acceptable_min=0.0,
        acceptable_max=500.0,
        permissible_min=0.0,
        permissible_max=2000.0,
        unit="mg/L",
    ),
    WaterParameter.RESIDUAL_CHLORINE: BisStandardLimit(
        acceptable_min=0.2,
        acceptable_max=1.0,
        permissible_min=0.2,  # Minimum free residual chlorine floor
        permissible_max=1.0,
        unit="mg/L",
    ),
    WaterParameter.DISSOLVED_OXYGEN: BisStandardLimit(
        acceptable_min=5.0,
        acceptable_max=None,
        permissible_min=4.0,
        permissible_max=None,
        unit="mg/L",
    ),
    WaterParameter.CONDUCTIVITY: BisStandardLimit(
        acceptable_min=None,
        acceptable_max=1000.0,
        permissible_min=None,
        permissible_max=2500.0,
        unit="uS/cm",
    ),
    WaterParameter.TEMPERATURE: BisStandardLimit(
        acceptable_min=5.0,
        acceptable_max=35.0,
        permissible_min=0.0,
        permissible_max=40.0,
        unit="°C",
    ),
}


@dataclass
class System1Decision:
    risk_level: RiskLevel
    risk_score: float
    trend_direction: TrendDirection
    warning_criteria_met: bool
    detected_pattern_type: ContaminationPatternType
    predicted_time_to_breach_minutes: float | None
    projected_breach_parameter: WaterParameter | None
    confidence_score: float
    evaluation_mode: EvaluationMode
    model_version_tag: str
    safety_floor_override_applied: bool = False
    parameter_deviations: list[ParameterDeviation] | None = None


def resolve_bis_limits(reading: ValidatedReadingItem) -> BisStandardLimit:
    """Merge station-supplied BIS limits with statutory BIS IS 10500:2012 defaults."""
    default = BIS_IS_10500_DEFAULTS.get(reading.parameterCode, BisStandardLimit(unit=reading.unit))
    acc_min = reading.bisAcceptableMin if reading.bisAcceptableMin is not None else default.acceptable_min
    acc_max = reading.bisAcceptableMax if reading.bisAcceptableMax is not None else default.acceptable_max
    perm_max = reading.bisPermissibleMax if reading.bisPermissibleMax is not None else default.permissible_max
    perm_min = default.permissible_min
    if reading.parameterCode == WaterParameter.PH:
        # BIS IS 10500:2012 specifies NO relaxation for pH (6.5 - 8.5 strictly)
        perm_min = acc_min if acc_min is not None else 6.5
        perm_max = acc_max if acc_max is not None else 8.5
    elif reading.parameterCode == WaterParameter.RESIDUAL_CHLORINE:
        perm_min = acc_min if acc_min is not None else 0.2
    return BisStandardLimit(
        acceptable_min=acc_min,
        acceptable_max=acc_max,
        permissible_min=perm_min,
        permissible_max=perm_max,
        unit=reading.unit or default.unit,
    )


class DeterministicSafetyFloor:
    """Unbypassable BIS IS 10500:2012 statutory safety gate and deterministic fallback."""

    FALLBACK_MODEL_TAG = "bis-deterministic-v1"

    def _classify_reading_breach(
        self, reading: ValidatedReadingItem
    ) -> tuple[RiskLevel | None, str | None]:
        """Return (min_required_risk_level, reason) if reading breaches BIS IS 10500 limits."""
        limits = resolve_bis_limits(reading)
        val = reading.value
        param = reading.parameterCode

        # Hard statutory permissible / no-relaxation breaches -> CRITICAL
        if param == WaterParameter.PH:
            if (limits.permissible_min is not None and val < limits.permissible_min) or (
                limits.permissible_max is not None and val > limits.permissible_max
            ):
                return RiskLevel.CRITICAL, f"pH {val:.2f} outside BIS IS 10500 statutory range 6.5-8.5"
        elif param == WaterParameter.TURBIDITY:
            if limits.permissible_max is not None and val > limits.permissible_max:
                return RiskLevel.CRITICAL, f"Turbidity {val:.2f} NTU exceeds BIS permissible max {limits.permissible_max} NTU"
            if limits.acceptable_max is not None and val > limits.acceptable_max:
                return RiskLevel.HIGH, f"Turbidity {val:.2f} NTU exceeds BIS acceptable limit {limits.acceptable_max} NTU"
        elif param == WaterParameter.TDS:
            if limits.permissible_max is not None and val > limits.permissible_max:
                return RiskLevel.CRITICAL, f"TDS {val:.1f} mg/L exceeds BIS permissible max {limits.permissible_max} mg/L"
            if limits.acceptable_max is not None and val > limits.acceptable_max:
                return RiskLevel.HIGH, f"TDS {val:.1f} mg/L exceeds BIS acceptable limit {limits.acceptable_max} mg/L"
        elif param == WaterParameter.RESIDUAL_CHLORINE:
            if limits.permissible_min is not None and val < limits.permissible_min:
                return RiskLevel.CRITICAL, f"Residual chlorine {val:.2f} mg/L below BIS minimum {limits.permissible_min} mg/L"
            if limits.acceptable_max is not None and val > limits.acceptable_max:
                return RiskLevel.HIGH, f"Residual chlorine {val:.2f} mg/L exceeds BIS upper limit {limits.acceptable_max} mg/L"
        elif param == WaterParameter.DISSOLVED_OXYGEN:
            if limits.permissible_min is not None and val < limits.permissible_min:
                return RiskLevel.CRITICAL, f"Dissolved oxygen {val:.2f} mg/L critically low (< {limits.permissible_min} mg/L)"
            if limits.acceptable_min is not None and val < limits.acceptable_min:
                return RiskLevel.HIGH, f"Dissolved oxygen {val:.2f} mg/L below acceptable {limits.acceptable_min} mg/L"
        elif param == WaterParameter.CONDUCTIVITY:
            if limits.permissible_max is not None and val > limits.permissible_max:
                return RiskLevel.CRITICAL, f"Conductivity {val:.1f} exceeds permissible threshold {limits.permissible_max}"
            if limits.acceptable_max is not None and val > limits.acceptable_max:
                return RiskLevel.HIGH, f"Conductivity {val:.1f} exceeds acceptable threshold {limits.acceptable_max}"
        elif param == WaterParameter.TEMPERATURE:
            if (limits.permissible_max is not None and val > limits.permissible_max) or (
                limits.permissible_min is not None and val < limits.permissible_min
            ):
                return RiskLevel.HIGH, f"Temperature {val:.1f} °C outside normal drinking-water bounds"

        return None, None

    def _infer_pattern_from_breaches(
        self,
        breached_params: list[WaterParameter],
        readings_by_param: dict[WaterParameter, ValidatedReadingItem],
    ) -> ContaminationPatternType:
        if not breached_params:
            return ContaminationPatternType.NONE

        param_set = set(breached_params)
        ph_reading = readings_by_param.get(WaterParameter.PH)

        if WaterParameter.TURBIDITY in param_set and WaterParameter.RESIDUAL_CHLORINE in param_set:
            return ContaminationPatternType.MICROBIAL_RUNOFF
        if WaterParameter.PH in param_set and (
            WaterParameter.TDS in param_set or WaterParameter.CONDUCTIVITY in param_set
        ):
            return ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE
        if WaterParameter.PH in param_set and ph_reading is not None:
            if ph_reading.value < 6.5:
                return ContaminationPatternType.ACIDIFICATION_SHIFT
            if ph_reading.value > 8.5:
                return ContaminationPatternType.ALKALINE_SPIKE
        if WaterParameter.RESIDUAL_CHLORINE in param_set and len(param_set) == 1:
            return ContaminationPatternType.DISINFECTION_LOSS
        if WaterParameter.DISSOLVED_OXYGEN in param_set and len(param_set) == 1:
            return ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION
        if WaterParameter.TURBIDITY in param_set and len(param_set) == 1:
            return ContaminationPatternType.MICROBIAL_RUNOFF
        if len(param_set) >= 2:
            return ContaminationPatternType.MULTI_PARAMETER_ANOMALY
        return ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE

    def enforce_bis_safety_floor(
        self,
        decision: System1Decision,
        readings: list[ValidatedReadingItem],
    ) -> System1Decision:
        """Unconditionally enforce BIS IS 10500:2012 statutory checks after System-1 scoring."""
        highest_required: RiskLevel | None = None
        primary_breach_param: WaterParameter | None = None
        breached_params: list[WaterParameter] = []
        readings_by_param = {r.parameterCode: r for r in readings}

        for reading in readings:
            req_level, _ = self._classify_reading_breach(reading)
            if req_level is not None:
                breached_params.append(reading.parameterCode)
                if highest_required is None or RISK_LEVEL_ORDER[req_level] > RISK_LEVEL_ORDER[highest_required]:
                    highest_required = req_level
                    primary_breach_param = reading.parameterCode

        if highest_required is None:
            return decision

        override_applied = False
        new_risk_level = decision.risk_level
        new_risk_score = decision.risk_score
        new_warning = decision.warning_criteria_met
        new_ttb = decision.predicted_time_to_breach_minutes
        new_breach_param = decision.projected_breach_parameter
        new_pattern = decision.detected_pattern_type

        if RISK_LEVEL_ORDER[highest_required] > RISK_LEVEL_ORDER[decision.risk_level]:
            new_risk_level = highest_required
            override_applied = True

        min_score = 92.0 if highest_required == RiskLevel.CRITICAL else 76.0
        if new_risk_score < min_score:
            new_risk_score = min_score
            override_applied = True

        if not new_warning:
            new_warning = True
            override_applied = True

        if new_ttb is None or new_ttb > 0:
            new_ttb = 0.0
            new_breach_param = primary_breach_param
            override_applied = True
        elif new_breach_param is None:
            new_breach_param = primary_breach_param

        if new_pattern == ContaminationPatternType.NONE:
            new_pattern = self._infer_pattern_from_breaches(breached_params, readings_by_param)

        # Ensure parameter deviations reflect BREACHING_BIS_LIMIT for breached parameters
        updated_deviations = decision.parameter_deviations
        if updated_deviations is not None:
            breached_set = set(breached_params)
            updated_deviations = [
                d.model_copy(
                    update={
                        "deviationDirection": DeviationDirection.BREACHING_BIS_LIMIT,
                        "deviationScore": max(d.deviationScore, 90.0 if highest_required == RiskLevel.CRITICAL else 75.0),
                    }
                )
                if d.parameterCode in breached_set
                else d
                for d in updated_deviations
            ]

        return System1Decision(
            risk_level=new_risk_level,
            risk_score=round(min(100.0, new_risk_score), 2),
            trend_direction=decision.trend_direction,
            warning_criteria_met=new_warning,
            detected_pattern_type=new_pattern,
            predicted_time_to_breach_minutes=new_ttb,
            projected_breach_parameter=new_breach_param,
            confidence_score=max(decision.confidence_score, 0.9 if highest_required == RiskLevel.CRITICAL else 0.8),
            evaluation_mode=decision.evaluation_mode,
            model_version_tag=decision.model_version_tag,
            safety_floor_override_applied=override_applied or decision.safety_floor_override_applied,
            parameter_deviations=updated_deviations,
        )

    def evaluate_fallback_rules(
        self,
        readings: list[ValidatedReadingItem],
        deviations: list[ParameterDeviation] | None = None,
        trend_direction: TrendDirection = TrendDirection.STABLE,
        evaluation_mode: EvaluationMode = EvaluationMode.FALLBACK_DETERMINISTIC,
    ) -> System1Decision:
        """Pure deterministic rule evaluation used on ML timeout/error or RULE_ONLY cold-start."""
        computed_deviations: list[ParameterDeviation] = []
        max_dev_score = 0.0
        approaching_param: WaterParameter | None = None

        if deviations is not None:
            computed_deviations = list(deviations)
            for dev in computed_deviations:
                if dev.deviationScore > max_dev_score:
                    max_dev_score = dev.deviationScore
                    if dev.deviationDirection in (
                        DeviationDirection.APPROACHING_BIS_LIMIT,
                        DeviationDirection.BREACHING_BIS_LIMIT,
                    ):
                        approaching_param = dev.parameterCode
        else:
            for r in readings:
                limits = resolve_bis_limits(r)
                req_level, _ = self._classify_reading_breach(r)
                if req_level == RiskLevel.CRITICAL:
                    score = 92.0
                    direction = DeviationDirection.BREACHING_BIS_LIMIT
                elif req_level == RiskLevel.HIGH:
                    score = 76.0
                    direction = DeviationDirection.BREACHING_BIS_LIMIT
                else:
                    # Check if within 15% of BIS acceptable limit
                    score = 10.0
                    direction = DeviationDirection.NORMAL
                    if (
                        limits.acceptable_min is not None
                        and limits.acceptable_max is not None
                        and limits.acceptable_max > limits.acceptable_min
                    ):
                        span = limits.acceptable_max - limits.acceptable_min
                        margin = span * 0.15
                        if r.value <= limits.acceptable_min + margin or r.value >= limits.acceptable_max - margin:
                            score = 48.0
                            direction = DeviationDirection.APPROACHING_BIS_LIMIT
                            approaching_param = r.parameterCode
                    else:
                        if limits.acceptable_max is not None and limits.acceptable_max > 0:
                            ratio = r.value / limits.acceptable_max
                            if ratio >= 0.85:
                                score = 48.0
                                direction = DeviationDirection.APPROACHING_BIS_LIMIT
                                approaching_param = r.parameterCode
                        if limits.acceptable_min is not None and limits.acceptable_min > 0:
                            if r.value <= limits.acceptable_min * 1.15:
                                score = max(score, 48.0)
                                direction = DeviationDirection.APPROACHING_BIS_LIMIT
                                approaching_param = r.parameterCode
                max_dev_score = max(max_dev_score, score)
                computed_deviations.append(
                    ParameterDeviation(
                        parameterCode=r.parameterCode,
                        observedValue=r.value,
                        unit=r.unit,
                        bisAcceptableMin=limits.acceptable_min,
                        bisAcceptableMax=limits.acceptable_max,
                        bisPermissibleMax=limits.permissible_max,
                        deviationScore=round(score, 2),
                        deviationDirection=direction,
                    )
                )

        if max_dev_score >= 85.0:
            risk_level = RiskLevel.CRITICAL
        elif max_dev_score >= 65.0:
            risk_level = RiskLevel.HIGH
        elif max_dev_score >= 40.0:
            risk_level = RiskLevel.MODERATE
        else:
            risk_level = RiskLevel.LOW

        warning_met = RISK_LEVEL_ORDER[risk_level] >= RISK_LEVEL_ORDER[RiskLevel.HIGH]
        ttb = 60.0 if (approaching_param is not None and risk_level == RiskLevel.MODERATE) else None

        base_decision = System1Decision(
            risk_level=risk_level,
            risk_score=round(max_dev_score, 2),
            trend_direction=trend_direction,
            warning_criteria_met=warning_met,
            detected_pattern_type=ContaminationPatternType.NONE,
            predicted_time_to_breach_minutes=ttb,
            projected_breach_parameter=approaching_param if ttb is not None else None,
            confidence_score=0.72 if len(readings) >= 3 else 0.55,
            evaluation_mode=evaluation_mode,
            model_version_tag=self.FALLBACK_MODEL_TAG,
            safety_floor_override_applied=False,
            parameter_deviations=computed_deviations,
        )
        return self.enforce_bis_safety_floor(base_decision, readings)
