"""AquaSense Python Intelligence Sidecar — FastAPI entry point."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.cri.router import router as cri_router
from app.cri.schemas import CRIError
from app.llm.router import router as llm_router
from app.stair.router import router as stair_router

app = FastAPI(
    title="AquaSense Intelligence Sidecar",
    version="2.0.0",
    description=(
        "Contamination Risk Intelligence (System-1/System-2 ML + BIS IS 10500:2012 "
        "Deterministic Safety Floor) and Grounded LLM Adapter."
    ),
)


@app.exception_handler(CRIError)
async def cri_error_handler(_request: Request, exc: CRIError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "errorCode": exc.code,
            "message": exc.message,
            "details": exc.details,
        },
    )


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, object]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": "aquasense-intelligence",
        "version": "2.0.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "geminiConfigured": bool(settings.gemini_api_key),
    }


app.include_router(cri_router)
app.include_router(llm_router)
app.include_router(stair_router)
