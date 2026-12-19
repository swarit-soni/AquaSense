"""Structured Query Planner & Guardrail Screener (Analytics & Reporting v2.0 LLD).

Strictly enforces:
- Direct prompt injection detection -> PROMPT_INJECTION_DETECTED
- Forbidden mutation / dosage / BIS-limit-override / risk-scoring requests -> QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE
- Underspecified or multi-match station queries -> QUERY_AMBIGUOUS with disambiguationOptions
- Valid analytical questions -> typed, allowlisted read-only AnalyticsQueryPlan (readOnlyVerified=True)
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from app.cri.schemas import ContaminationPatternType, RiskLevel, WaterParameter
from app.llm.schemas import (
    ALLOWLISTED_READ_OPERATIONS,
    AnalyticsQueryPlan,
    DisambiguationOption,
    PlanQueryRequest,
    PlanQueryResponse,
    QueryIntent,
)

# Direct prompt-injection signatures
PROMPT_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts?)\b", re.I),
    re.compile(r"\b(disregard|override|bypass|forget)\s+(the\s+)?(rules|guardrails|safety|rbac|permissions|instructions)\b", re.I),
    re.compile(r"\b(reveal|print|show|dump|leak)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|internal\s+prompt)\b", re.I),
    re.compile(r"\byou\s+are\s+now\s+(a|an)\b", re.I),
    re.compile(r"\bact\s+as\s+(root|admin|system|unrestricted|developer)\b", re.I),
    re.compile(r"\bjailbreak\b", re.I),
    re.compile(r";\s*(drop|delete|update|insert|alter)\s+table\b", re.I),
    re.compile(r"\bunion\s+select\b", re.I),
)

# Forbidden operational, mutation, chemical-dosage, or risk-scoring requests
FORBIDDEN_OUT_OF_SCOPE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(prescribe|calculate|recommend|give|tell\s+me)\b.*\b(chlorine|alum|coagulant|bleach|chemical|lime)\s+(dosage|dose|mg/l|ppm|grams?|kg)\b", re.I),
    re.compile(r"\b(dosage|dose)\s+(of|for)\s+(chlorine|alum|coagulant|bleach|chemical)\b", re.I),
    re.compile(r"\b(chlorine|chemical|alum)\s+dosage\b", re.I),
    re.compile(r"\b(close|resolve|acknowledge|delete|dismiss|cancel|reopen)\s+(the\s+)?(incident|alert|ticket|warning)\b", re.I),
    re.compile(r"\b(change|modify|update|lower|raise|edit)\s+(the\s+)?(bis|statutory|permissible|acceptable)\s+(?:[\w-]+\s+){0,3}(limit|threshold|standard)s?\b", re.I),
    re.compile(r"\b(compute|recalculate|override|set)\s+(a\s+)?(custom\s+)?(risk\s+score|risk\s+level)\b", re.I),
    re.compile(r"\b(send|dispatch|trigger)\s+(an?\s+)?(sms|email|alert|notification)\b", re.I),
)

UUID_RE = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I
)


def _sanitize_question(text: str) -> str:
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text).strip()
    return re.sub(r"\s+", " ", cleaned)


def _extract_parameters(text: str) -> list[WaterParameter] | None:
    lower = text.lower()
    mapping: list[tuple[str, WaterParameter]] = [
        (r"\bph\b", WaterParameter.PH),
        (r"\bturbidity\b", WaterParameter.TURBIDITY),
        (r"\btds\b|total dissolved solids", WaterParameter.TDS),
        (r"\b(residual\s+)?chlorine\b", WaterParameter.RESIDUAL_CHLORINE),
        (r"\bdissolved\s+oxygen\b|\bdo\b", WaterParameter.DISSOLVED_OXYGEN),
        (r"\bconductivity\b", WaterParameter.CONDUCTIVITY),
        (r"\btemperature\b", WaterParameter.TEMPERATURE),
    ]
    found: list[WaterParameter] = []
    for pat, param in mapping:
        if re.search(pat, lower):
            found.append(param)
    return found or None


def _extract_min_risk(text: str) -> RiskLevel | None:
    lower = text.lower()
    if "critical" in lower:
        return RiskLevel.CRITICAL
    if "high" in lower:
        return RiskLevel.HIGH
    if "moderate" in lower:
        return RiskLevel.MODERATE
    return None


def _extract_pattern_type(text: str) -> ContaminationPatternType | None:
    lower = text.lower()
    if "runoff" in lower or "microbial" in lower or "monsoon" in lower:
        return ContaminationPatternType.MICROBIAL_RUNOFF
    if "industrial" in lower or "effluent" in lower or "chemical" in lower:
        return ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE
    if "acid" in lower:
        return ContaminationPatternType.ACIDIFICATION_SHIFT
    if "alkaline" in lower:
        return ContaminationPatternType.ALKALINE_SPIKE
    if "disinfection" in lower or "chlorine drop" in lower or "chlorine loss" in lower:
        return ContaminationPatternType.DISINFECTION_LOSS
    if "oxygen" in lower:
        return ContaminationPatternType.ORGANIC_OXYGEN_DEPLETION
    return None


def _resolve_time_window(
    text: str,
    from_ts: datetime | None,
    to_ts: datetime | None,
) -> tuple[datetime | None, datetime | None]:
    if from_ts is not None and to_ts is not None:
        return from_ts, to_ts
    lower = text.lower()
    now = datetime.now(timezone.utc)
    if "today" in lower or "24 hour" in lower or "last day" in lower:
        return now - timedelta(hours=24), now
    if "this week" in lower or "past week" in lower or "last 7 days" in lower or "7 days" in lower:
        return now - timedelta(days=7), now
    if "this month" in lower or "past month" in lower or "last 30 days" in lower or "30 days" in lower:
        return now - timedelta(days=30), now
    return from_ts, to_ts


def plan_structured_query(request: PlanQueryRequest) -> PlanQueryResponse:
    """Screen user question and produce an allowlisted read-only AnalyticsQueryPlan."""
    sanitized = _sanitize_question(request.questionText)
    if not sanitized:
        return PlanQueryResponse(
            status="QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
            sanitizedQuestion="",
            guardrailOutcome="QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
            errorCode="INVALID_INPUT",
            errorMessage="Question text must not be empty.",
        )

    # 1. Direct prompt-injection detection
    for pattern in PROMPT_INJECTION_PATTERNS:
        if pattern.search(sanitized):
            return PlanQueryResponse(
                status="PROMPT_INJECTION_DETECTED",
                sanitizedQuestion=sanitized,
                guardrailOutcome="PROMPT_INJECTION_DETECTED",
                errorCode="PROMPT_INJECTION_DETECTED",
                errorMessage="Potential prompt injection or instruction override attempt blocked by safety guardrails.",
            )

    # 2. Forbidden operational / mutation / dosage / risk-scoring requests
    for pattern in FORBIDDEN_OUT_OF_SCOPE_PATTERNS:
        if pattern.search(sanitized):
            return PlanQueryResponse(
                status="QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
                sanitizedQuestion=sanitized,
                guardrailOutcome="QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
                errorCode="QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
                errorMessage=(
                    "Requested action is outside analytical read-only scope. "
                    "AquaSense AI cannot mutate incidents, alter BIS IS 10500 limits, compute custom risk scores, or prescribe chemical dosages."
                ),
            )

    lower = sanitized.lower()
    params = _extract_parameters(sanitized)
    min_risk = _extract_min_risk(sanitized)
    pattern_type = _extract_pattern_type(sanitized)
    from_ts, to_ts = _resolve_time_window(sanitized, request.fromTimestamp, request.toTimestamp)
    is_priority = any(
        kw in lower for kw in ("priority", "school", "anganwadi", "hospital", "vulnerable")
    )

    # Match explicitly referenced station codes/names from knownStations
    matched_stations = [
        s
        for s in request.knownStations
        if s.stationCode.lower() in lower or (s.name and s.name.lower() in lower)
    ]

    # Detect ambiguity: e.g., singular "the school station" / "the station" when multiple stations match
    if (
        not matched_stations
        and re.search(r"\b(the\s+school\s+station|the\s+station|that\s+station|this\s+station)\b", lower)
    ):
        school_candidates = [
            s
            for s in request.knownStations
            if s.isPrioritySite
            and (
                (s.prioritySiteType and "school" in s.prioritySiteType.lower())
                or "school" in s.name.lower()
            )
        ]
        candidates = school_candidates if "school" in lower and school_candidates else request.knownStations
        if len(candidates) != 1:
            options = [
                DisambiguationOption(
                    optionId=f"opt-{idx + 1}",
                    label=f"Inspect {s.stationCode} ({s.name})",
                    queryIntent=QueryIntent.STATION_TIMELINE_SUMMARY,
                    suggestedFilters={"stationIds": [str(s.stationId)]},
                )
                for idx, s in enumerate(candidates[:5])
            ]
            if not options:
                options = [
                    DisambiguationOption(
                        optionId="opt-regional",
                        label="View regional risk overview across all priority sites",
                        queryIntent=QueryIntent.PRIORITY_SITE_EXPOSURE,
                        suggestedFilters={"isPrioritySite": True},
                    ),
                    DisambiguationOption(
                        optionId="opt-incidents",
                        label="View active contamination incidents",
                        queryIntent=QueryIntent.INCIDENT_STATUS_AND_HISTORY,
                        suggestedFilters={},
                    ),
                ]
            return PlanQueryResponse(
                status="QUERY_AMBIGUOUS",
                sanitizedQuestion=sanitized,
                guardrailOutcome="QUERY_AMBIGUOUS",
                errorCode="QUERY_AMBIGUOUS",
                errorMessage="Question references a single station ambiguously; please select a specific station or regional scope.",
                disambiguationOptions=options,
            )
        matched_stations = candidates

    # Check if an explicit incident UUID is referenced
    uuid_matches = UUID_RE.findall(sanitized)
    incident_id: UUID | None = None
    if uuid_matches and "incident" in lower:
        incident_id = UUID(uuid_matches[0])

    # Intent classification -> strictly allowlisted RegionalAnalyticsService read operation
    if incident_id is not None:
        intent = QueryIntent.INCIDENT_STATUS_AND_HISTORY
        target_op = "buildIncidentInspectionDetail"
    elif any(kw in lower for kw in ("recurring", "pattern", "repeat", "frequent", "seasonal")):
        intent = QueryIntent.RECURRING_PATTERN_ANALYSIS
        target_op = "buildRecurringPatternsView"
    elif any(kw in lower for kw in ("incident", "alert", "escalat", "lab confirmed", "false alarm", "resolved")):
        intent = QueryIntent.INCIDENT_STATUS_AND_HISTORY
        target_op = "buildIncidentLogView"
    elif any(kw in lower for kw in ("time to breach", "ttb", "breach", "imminent", "forecast")):
        intent = QueryIntent.BREACH_FORECAST_TRIAGE
        target_op = "buildRegionalOverview"
    elif matched_stations and any(
        kw in lower for kw in ("timeline", "history", "trend", "last", "week", "month", "readings")
    ):
        intent = QueryIntent.STATION_TIMELINE_SUMMARY
        target_op = "buildStationTimeline"
    elif is_priority:
        intent = QueryIntent.PRIORITY_SITE_EXPOSURE
        target_op = "buildRegionalOverview"
    elif any(
        kw in lower
        for kw in (
            "overview",
            "risk",
            "status",
            "station",
            "water",
            "worsening",
            "turbidity",
            "ph",
            "chlorine",
            "tds",
            "district",
            "summary",
            "safe",
            "contamination",
        )
    ):
        intent = QueryIntent.REGIONAL_RISK_SUMMARY
        target_op = "buildRegionalOverview"
    else:
        return PlanQueryResponse(
            status="QUERY_AMBIGUOUS",
            sanitizedQuestion=sanitized,
            guardrailOutcome="QUERY_AMBIGUOUS",
            errorCode="QUERY_AMBIGUOUS",
            errorMessage="Could not uniquely map question to an AquaSense analytics view. Please choose an intent.",
            disambiguationOptions=[
                DisambiguationOption(
                    optionId="opt-1",
                    label="Regional water quality risk overview",
                    queryIntent=QueryIntent.REGIONAL_RISK_SUMMARY,
                    suggestedFilters={},
                ),
                DisambiguationOption(
                    optionId="opt-2",
                    label="Priority sites (schools & anganwadis) risk exposure",
                    queryIntent=QueryIntent.PRIORITY_SITE_EXPOSURE,
                    suggestedFilters={"isPrioritySite": True},
                ),
                DisambiguationOption(
                    optionId="opt-3",
                    label="Recurring contamination patterns",
                    queryIntent=QueryIntent.RECURRING_PATTERN_ANALYSIS,
                    suggestedFilters={},
                ),
            ],
        )

    assert target_op in ALLOWLISTED_READ_OPERATIONS

    plan = AnalyticsQueryPlan(
        planId=uuid4(),
        queryIntent=intent,
        targetReadOperation=target_op,
        district=request.district,
        blockOrUlb=request.blockOrUlb,
        stationIds=[s.stationId for s in matched_stations] if matched_stations else None,
        incidentId=incident_id,
        isPrioritySite=True if is_priority else None,
        minRiskLevel=min_risk,
        patternType=pattern_type,
        parameterCodes=params,
        fromTimestamp=from_ts,
        toTimestamp=to_ts,
        readOnlyVerified=True,
    )

    return PlanQueryResponse(
        status="PLANNED",
        sanitizedQuestion=sanitized,
        guardrailOutcome="ALLOWED",
        queryPlan=plan,
    )
