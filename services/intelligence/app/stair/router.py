"""FastAPI router exposing STAIR hierarchical retrieval and prediction backtesting."""

from __future__ import annotations

from fastapi import APIRouter

from app.stair.backtester import PredictionBacktester
from app.stair.schemas import (
    BacktestRequest,
    BacktestResponse,
    StairIndexStats,
    StairSearchRequest,
    StairSearchResponse,
)
from app.stair.tree_index import stair_retriever

router = APIRouter(prefix="/api/v1/stair", tags=["STAIR & Backtesting"])

_backtester = PredictionBacktester(stair_retriever)


@router.get("/stats", response_model=StairIndexStats)
def get_stair_stats() -> StairIndexStats:
    """Return STAIR hierarchical tree statistics and embedded public dataset summary."""
    return stair_retriever.stats()


@router.post("/rebuild", response_model=StairIndexStats)
def rebuild_stair_index() -> StairIndexStats:
    """Rebuild and persist the STAIR hierarchical index from standards + public datasets."""
    return stair_retriever.build_index(persist=True)


@router.post("/search", response_model=StairSearchResponse)
def search_stair(payload: StairSearchRequest) -> StairSearchResponse:
    """Structure-aware top-down beam-search retrieval over BIS/CPHEEO/WHO SOPs & historical episodes."""
    return stair_retriever.search(payload)


@router.post("/backtest", response_model=BacktestResponse)
def run_prediction_backtest(payload: BacktestRequest | None = None) -> BacktestResponse:
    """Replay AquaSense System-1 + BIS Safety Floor + STAIR verification on public historical datasets."""
    req = payload or BacktestRequest()
    return _backtester.run(req)
