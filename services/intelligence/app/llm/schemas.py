"""Pydantic v2 schemas for the Grounded LLM Adapter (Analytics & Reporting v2.0 LLD)."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any
from uuid import UUID

from pydantic import BaseModel, Field

from app.cri.schemas import ContaminationPatternType, RiskLevel, WaterParameter


class QueryIntent(str, Enum):
    REGIONAL_RISK_SUMMARY = "REGIONAL_RISK_SUMMARY"
    PRIORITY_SITE_EXPOSURE = "PRIORITY_SITE_EXPOSURE"
    STATION_TIMELINE_SUMMARY = "STATION_TIMELINE_SUMMARY"
    RECURRING_PATTERN_ANALYSIS = "RECURRING_PATTERN_ANALYSIS"
    INCIDENT_STATUS_AND_HISTORY = "INCIDENT_STATUS_AND_HISTORY"
    BREACH_FORECAST_TRIAGE = "BREACH_FORECAST_TRIAGE"


class NarrativeBriefType(str, Enum):
    REGIONAL_EXECUTIVE_BRIEF = "REGIONAL_EXECUTIVE_BRIEF"
    RECURRING_PATTERNS_BRIEF = "RECURRING_PATTERNS_BRIEF"
    INCIDENT_REGULATORY_BRIEF = "INCIDENT_REGULATORY_BRIEF"


class NarrativeGenerationMode(str, Enum):
    GROUNDED_LLM = "GROUNDED_LLM"
    DETERMINISTIC_FALLBACK = "DETERMINISTIC_FALLBACK"
    DETERMINISTIC_REQUESTED = "DETERMINISTIC_REQUESTED"


class GroundingVerificationStatus(str, Enum):
    VERIFIED = "VERIFIED"
    FAILED_FALLBACK_APPLIED = "FAILED_FALLBACK_APPLIED"
    NOT_APPLICABLE_DETERMINISTIC = "NOT_APPLICABLE_DETERMINISTIC"


class NarrativeFallbackReason(str, Enum):
    LLM_UNAVAILABLE = "LLM_UNAVAILABLE"
    LLM_TIMEOUT = "LLM_TIMEOUT"
    SAFETY_POLICY_BLOCKED = "SAFETY_POLICY_BLOCKED"
    GROUNDING_VERIFICATION_FAILED = "GROUNDING_VERIFICATION_FAILED"
    CALLER_PREFERS_DETERMINISTIC = "CALLER_PREFERS_DETERMINISTIC"


ALLOWLISTED_READ_OPERATIONS: frozenset[str] = frozenset(
    {
        "buildRegionalOverview",
        "buildStationTimeline",
        "buildRecurringPatternsView",
        "buildIncidentLogView",
        "buildIncidentInspectionDetail",
    }
)


class AnalyticsQueryPlan(BaseModel):
    planId: UUID
    queryIntent: QueryIntent
    targetReadOperation: str
    district: str | None = None
    blockOrUlb: str | None = None
    stationIds: list[UUID] | None = None
    incidentId: UUID | None = None
    isPrioritySite: bool | None = None
    minRiskLevel: RiskLevel | None = None
    patternType: ContaminationPatternType | None = None
    parameterCodes: list[WaterParameter] | None = None
    fromTimestamp: datetime | None = None
    toTimestamp: datetime | None = None
    readOnlyVerified: bool = True


class DisambiguationOption(BaseModel):
    optionId: str
    label: str
    queryIntent: QueryIntent
    suggestedFilters: dict[str, Any] = Field(default_factory=dict)


class StationReference(BaseModel):
    stationId: UUID
    stationCode: str
    name: str
    district: str = ""
    isPrioritySite: bool = False
    prioritySiteType: str | None = None


class PlanQueryRequest(BaseModel):
    questionText: str = Field(min_length=1, max_length=1000)
    district: str | None = None
    blockOrUlb: str | None = None
    fromTimestamp: datetime | None = None
    toTimestamp: datetime | None = None
    knownStations: list[StationReference] = Field(default_factory=list)


class PlanQueryResponse(BaseModel):
    status: str  # "PLANNED" | "PROMPT_INJECTION_DETECTED" | "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE" | "QUERY_AMBIGUOUS"
    sanitizedQuestion: str
    guardrailOutcome: str
    queryPlan: AnalyticsQueryPlan | None = None
    errorCode: str | None = None
    errorMessage: str | None = None
    disambiguationOptions: list[DisambiguationOption] = Field(default_factory=list)


class EvidenceCitation(BaseModel):
    citationId: str
    sourceComponent: str
    entityType: str
    entityId: UUID
    stationCode: str | None = None
    observedAt: datetime | None = None
    excerptLabel: str


class GroundedClaim(BaseModel):
    claimId: str
    statementText: str
    citationIds: list[str] = Field(min_length=1)
    numericValuesVerified: bool = True


class SynthesizeNarrativeRequest(BaseModel):
    mode: str = "ANALYTICS_QA"  # "EXECUTIVE_BRIEF" | "ANALYTICS_QA"
    briefType: NarrativeBriefType | None = None
    questionText: str | None = None
    evidenceBundle: dict[str, Any] = Field(default_factory=dict)
    citations: list[EvidenceCitation] = Field(default_factory=list)
    preferDeterministic: bool = False


class SynthesizeNarrativeResponse(BaseModel):
    status: str  # "SYNTHESIZED" | "FALLBACK"
    generationMode: NarrativeGenerationMode
    verificationStatus: GroundingVerificationStatus
    fallbackReason: NarrativeFallbackReason | None = None
    guardrailOutcome: str = "ALLOWED"
    title: str | None = None
    summaryText: str
    claims: list[GroundedClaim] = Field(default_factory=list)
    citations: list[EvidenceCitation] = Field(default_factory=list)
    disclaimer: str = (
        "Analytical summary generated strictly from retrieved AquaSense records. "
        "Formal BIS IS 10500:2012 laboratory reports and deterministic exports remain the authoritative regulatory record."
    )
