"""SOP-grounded Recommendation Engine & Pre-Validated Localized Summaries (v2.0 LLD).

Translates parameter deviations, ContaminationPatternType, RiskLevel, and BIS IS 10500
Standard Operating Procedures into:
- Plain-language shift explanations
- Pre-validated citizen-safe localizedSummaries (EN and HI, templateValidated=True)
- Prioritized BIS IS 10500 confirmatory lab tests (empty when LOW + NONE)
- Immediate operator treatment/containment actions (empty when LOW + NONE)
"""

from __future__ import annotations

from app.cri.schemas import (
    ActionCategory,
    ContaminationPatternType,
    DeviationDirection,
    LocalizedSummary,
    ParameterDeviation,
    PublicLanguageCode,
    RecommendationPriority,
    RecommendedAction,
    RecommendedLabTest,
    RISK_LEVEL_ORDER,
    RiskLevel,
    TrendDirection,
    WaterParameter,
)


class RecommendationEngine:
    """Deterministic SOP-grounded explanation, localized summary, and action generator."""

    def build_plain_language_explanation(
        self,
        station_code: str,
        risk_level: RiskLevel,
        trend_direction: TrendDirection,
        pattern_type: ContaminationPatternType,
        deviations: list[ParameterDeviation],
        predicted_ttb_minutes: float | None,
        projected_breach_param: WaterParameter | None,
        safety_floor_override: bool,
        expected_param_count: int = 4,
    ) -> str:
        abnormal = [
            d for d in deviations if d.deviationDirection != DeviationDirection.NORMAL
        ]
        abnormal.sort(key=lambda d: d.deviationScore, reverse=True)

        if risk_level == RiskLevel.LOW and pattern_type == ContaminationPatternType.NONE:
            base = (
                f"Station {station_code} water quality is within normal seasonal/diurnal "
                f"baselines and BIS IS 10500:2012 limits (trend: {trend_direction.value.lower()})."
            )
            if len(deviations) < expected_param_count:
                base += (
                    f" Note: {len(deviations)} validated parameter(s) were available; "
                    "confidence is adjusted for partial sensor coverage."
                )
            return base

        parts: list[str] = [
            f"Station {station_code} shows {risk_level.value} contamination risk "
            f"({pattern_type.value.replace('_', ' ').lower()}, trend: {trend_direction.value.lower().replace('_', ' ')})."
        ]

        if abnormal:
            top = abnormal[:3]
            desc = ", ".join(
                f"{d.parameterCode.value} at {d.observedValue:.2f} {d.unit} ({d.deviationDirection.value.lower().replace('_', ' ')})"
                for d in top
            )
            parts.append(f"Primary parameter shifts: {desc}.")

        if safety_floor_override:
            parts.append(
                "BIS IS 10500:2012 Deterministic Safety Floor enforced an immediate statutory alert."
            )
        elif predicted_ttb_minutes is not None and projected_breach_param is not None:
            if predicted_ttb_minutes <= 0:
                parts.append(
                    f"{projected_breach_param.value} is currently breaching BIS IS 10500 limits."
                )
            else:
                parts.append(
                    f"{projected_breach_param.value} is projected to breach BIS IS 10500 limits "
                    f"in approximately {int(round(predicted_ttb_minutes))} minutes."
                )

        if len(deviations) < expected_param_count:
            parts.append(
                f"Partial probe coverage ({len(deviations)} validated parameter(s)); "
                "unavailable probes were excluded from scoring."
            )

        return " ".join(parts)

    def build_localized_summaries(
        self,
        station_code: str,
        risk_level: RiskLevel,
        trend_direction: TrendDirection,
        pattern_type: ContaminationPatternType,
    ) -> list[LocalizedSummary]:
        """Return pre-validated citizen-safe summaries in EN and HI (templateValidated=True)."""
        en_templates: dict[RiskLevel, str] = {
            RiskLevel.LOW: (
                f"Water quality at station {station_code} is currently within safe BIS IS 10500 limits."
            ),
            RiskLevel.MODERATE: (
                f"Water quality watch at station {station_code}: minor parameter changes detected "
                f"({pattern_type.value.replace('_', ' ').lower()}). Operators are monitoring closely."
            ),
            RiskLevel.HIGH: (
                f"Water safety advisory at station {station_code}: elevated contamination risk detected "
                f"(trend: {trend_direction.value.lower().replace('_', ' ')}). Boil water before drinking until lab confirmation is complete."
            ),
            RiskLevel.CRITICAL: (
                f"Urgent water safety alert at station {station_code}: BIS IS 10500 drinking-water limits "
                "are breached. Do not consume untreated water from this source until official clearance."
            ),
        }

        hi_templates: dict[RiskLevel, str] = {
            RiskLevel.LOW: (
                f"स्टेशन {station_code} पर पानी की गुणवत्ता वर्तमान में सुरक्षित BIS IS 10500 मानकों के भीतर है।"
            ),
            RiskLevel.MODERATE: (
                f"स्टेशन {station_code} पर जल गुणवत्ता निगरानी: सामान्य से हल्का बदलाव देखा गया है। "
                "ऑपरेटर स्थिति पर लगातार नजर रख रहे हैं।"
            ),
            RiskLevel.HIGH: (
                f"स्टेशन {station_code} के लिए जल सुरक्षा सलाह: संदूषण का उच्च जोखिम पाया गया है। "
                "लैब जांच की पुष्टि होने तक पानी उबालकर ही पिएं।"
            ),
            RiskLevel.CRITICAL: (
                f"स्टेशन {station_code} के लिए अत्यावश्यक जल सुरक्षा चेतावनी: BIS IS 10500 पेयजल मानक पार हो गए हैं। "
                "आधिकारिक पुष्टि होने तक इस स्रोत का बिना उपचारित पानी न पिएं।"
            ),
        }

        return [
            LocalizedSummary(
                languageCode=PublicLanguageCode.EN,
                summaryText=en_templates[risk_level],
                templateValidated=True,
            ),
            LocalizedSummary(
                languageCode=PublicLanguageCode.HI,
                summaryText=hi_templates[risk_level],
                templateValidated=True,
            ),
        ]

    def suggest_confirmatory_lab_tests(
        self,
        risk_level: RiskLevel,
        pattern_type: ContaminationPatternType,
        deviations: list[ParameterDeviation],
    ) -> list[RecommendedLabTest]:
        if risk_level == RiskLevel.LOW and pattern_type == ContaminationPatternType.NONE:
            return []

        priority = (
            RecommendationPriority.IMMEDIATE
            if risk_level == RiskLevel.CRITICAL
            else RecommendationPriority.URGENT
            if risk_level == RiskLevel.HIGH
            else RecommendationPriority.ROUTINE
        )

        tests: list[RecommendedLabTest] = []
        if pattern_type in (
            ContaminationPatternType.MICROBIAL_RUNOFF,
            ContaminationPatternType.DISINFECTION_LOSS,
        ):
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_COLIFORM_E_COLI",
                    testName="Total Coliform & E. coli Membrane Filtration (BIS IS 10500)",
                    priority=priority,
                    rationale="Elevated turbidity and/or low residual chlorine indicate heightened microbial contamination risk.",
                )
            )
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_FREE_RESIDUAL_CHLORINE",
                    testName="DPD Free Residual Chlorine & Turbidity Verification",
                    priority=priority,
                    rationale="Confirm disinfection barrier integrity and particulate load at source and distribution point.",
                )
            )
        elif pattern_type in (
            ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE,
            ContaminationPatternType.ACIDIFICATION_SHIFT,
            ContaminationPatternType.ALKALINE_SPIKE,
        ):
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_HEAVY_METALS",
                    testName="Heavy Metals & Toxic Substances Panel (Pb, As, Cr, Cd)",
                    priority=priority,
                    rationale="Abnormal pH shift paired with elevated TDS/conductivity suggests possible industrial effluent intrusion.",
                )
            )
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_CHEMICAL_OXYGEN_DEMAND",
                    testName="pH, Alkalinity, TDS & Chemical Oxygen Demand (COD)",
                    priority=priority,
                    rationale="Quantify chemical loading and verify statutory BIS IS 10500 pH compliance.",
                )
            )
        elif pattern_type == ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION:
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_BOD_COD_AMMONIA",
                    testName="BOD, COD & Free Ammonia Confirmatory Panel",
                    priority=priority,
                    rationale="Dissolved oxygen drop indicates organic loading or sewage ingress requiring confirmatory assay.",
                )
            )
        else:
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_COMPREHENSIVE_PHYSICOCHEMICAL",
                    testName="BIS IS 10500 Comprehensive Physico-Chemical & Microbial Screen",
                    priority=priority,
                    rationale="Multi-parameter anomaly detected across station sensors; full confirmatory verification required.",
                )
            )

        # If pH specifically breached and not yet covered
        breached_params = {
            d.parameterCode
            for d in deviations
            if d.deviationDirection == DeviationDirection.BREACHING_BIS_LIMIT
        }
        if WaterParameter.TURBIDITY in breached_params and not any(
            t.testCode == "BIS_COLIFORM_E_COLI" for t in tests
        ):
            tests.append(
                RecommendedLabTest(
                    testCode="BIS_COLIFORM_E_COLI",
                    testName="Total Coliform & E. coli Membrane Filtration (BIS IS 10500)",
                    priority=priority,
                    rationale="Turbidity breach can shield pathogens from disinfection; microbial verification is mandatory.",
                )
            )

        return tests

    def suggest_immediate_actions(
        self,
        risk_level: RiskLevel,
        pattern_type: ContaminationPatternType,
        source_type: str = "RIVER",
    ) -> list[RecommendedAction]:
        if risk_level == RiskLevel.LOW and pattern_type == ContaminationPatternType.NONE:
            return []

        priority = (
            RecommendationPriority.IMMEDIATE
            if risk_level == RiskLevel.CRITICAL
            else RecommendationPriority.URGENT
            if risk_level == RiskLevel.HIGH
            else RecommendationPriority.ROUTINE
        )

        actions: list[RecommendedAction] = []

        if pattern_type == ContaminationPatternType.MICROBIAL_RUNOFF:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.TREATMENT_ADJUSTMENT,
                    instruction="Inspect coagulation-flocculation and filtration units per plant SOP; verify chlorination contact time.",
                    priority=priority,
                )
            )
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.SOURCE_INSPECTION,
                    instruction=f"Inspect upstream {source_type.lower()} intake screens for silt, runoff plumes, or storm-drain ingress.",
                    priority=priority,
                )
            )
        elif pattern_type == ContaminationPatternType.DISINFECTION_LOSS:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.TREATMENT_ADJUSTMENT,
                    instruction="Verify chlorinator feed pump operation, reagent tank level, and residual chlorine at plant outlet per SOP.",
                    priority=priority,
                )
            )
        elif pattern_type in (
            ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE,
            ContaminationPatternType.ACIDIFICATION_SHIFT,
            ContaminationPatternType.ALKALINE_SPIKE,
        ):
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.CONTAINMENT_ISOLATION,
                    instruction="Isolate affected intake or divert supply to backup storage per emergency chemical-spill SOP.",
                    priority=priority,
                )
            )
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.SOURCE_INSPECTION,
                    instruction="Conduct immediate upstream catchment inspection for unauthorized effluent or chemical discharge.",
                    priority=priority,
                )
            )
        elif pattern_type == ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.TREATMENT_ADJUSTMENT,
                    instruction="Increase pre-aeration and monitor organic load through rapid sand filtration per SOP.",
                    priority=priority,
                )
            )
        else:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.SOURCE_INSPECTION,
                    instruction="Perform immediate on-site physical inspection and collect grab sample for BIS IS 10500 lab testing.",
                    priority=priority,
                )
            )

        if RISK_LEVEL_ORDER[risk_level] >= RISK_LEVEL_ORDER[RiskLevel.CRITICAL]:
            actions.append(
                RecommendedAction(
                    actionCategory=ActionCategory.PUBLIC_PRECAUTION,
                    instruction="Issue immediate boil-water / alternate-supply precaution for downstream priority sites (schools/anganwadis) pending lab confirmation.",
                    priority=RecommendationPriority.IMMEDIATE,
                )
            )

        return actions
