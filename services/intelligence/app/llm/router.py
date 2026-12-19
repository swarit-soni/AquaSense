"""FastAPI router for the Grounded LLM Adapter (/api/v1/llm/*)."""

from __future__ import annotations

from fastapi import APIRouter

from app.llm.planner import plan_structured_query
from app.llm.schemas import (
    PlanQueryRequest,
    PlanQueryResponse,
    SynthesizeNarrativeRequest,
    SynthesizeNarrativeResponse,
)
from app.llm.synthesizer import synthesize_grounded_narrative

router = APIRouter(prefix="/api/v1/llm", tags=["Grounded LLM Adapter"])


@router.post("/plan-query", response_model=PlanQueryResponse)
def plan_query_endpoint(payload: PlanQueryRequest) -> PlanQueryResponse:
    return plan_structured_query(payload)


@router.post("/synthesize-narrative", response_model=SynthesizeNarrativeResponse)
def synthesize_narrative_endpoint(
    payload: SynthesizeNarrativeRequest,
) -> SynthesizeNarrativeResponse:
    return synthesize_grounded_narrative(payload)
