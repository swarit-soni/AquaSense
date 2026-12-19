"""Pydantic schemas for STAIR hierarchical retrieval and prediction backtesting."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class StairDocType(str, Enum):
    REGULATORY_STANDARD = "REGULATORY_STANDARD"
    SOP_MANUAL = "SOP_MANUAL"
    HISTORICAL_EPISODE = "HISTORICAL_EPISODE"
    LAB_BENCHMARK = "LAB_BENCHMARK"


class StairNode(BaseModel):
    nodeId: str
    path: str
    breadcrumb: list[str]
    title: str
    level: int = Field(ge=0)
    parentId: str | None = None
    childrenIds: list[str] = Field(default_factory=list)
    docType: StairDocType
    summary: str
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class StairSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    topK: int = Field(default=5, ge=1, le=20)
    beamWidth: int = Field(default=3, ge=1, le=10)
    docTypes: list[StairDocType] | None = None
    parameters: list[str] | None = None
    patternType: str | None = None


class StairSearchHit(BaseModel):
    nodeId: str
    path: str
    breadcrumb: list[str]
    title: str
    docType: StairDocType
    score: float
    pathScore: float
    semanticScore: float
    metadataScore: float
    summary: str
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class StairSearchResponse(BaseModel):
    query: str
    latencyMs: float
    traversedNodes: int
    hits: list[StairSearchHit]


class StairIndexStats(BaseModel):
    builtAt: datetime
    buildDurationSeconds: float
    totalNodes: int
    leafNodes: int
    maxDepth: int
    embeddingDim: int
    docTypeCounts: dict[str, int]
    publicDataSummary: dict[str, Any] = Field(default_factory=dict)


class BacktestMode(str, Enum):
    ALL = "ALL"
    CPCB_INDIA = "CPCB_INDIA"
    USGS_TIMESERIES = "USGS_TIMESERIES"
    POTABILITY_BENCHMARK = "POTABILITY_BENCHMARK"


class BacktestRequest(BaseModel):
    mode: BacktestMode = BacktestMode.ALL
    maxSnapshotsPerStation: int = Field(default=180, ge=20, le=1000)
    maxPotabilitySamples: int = Field(default=600, ge=50, le=3500)
    warmupRatio: float = Field(default=0.35, ge=0.1, le=0.6)
    leadHorizonHours: int = Field(default=6, ge=1, le=24)
    enableStairVerification: bool = True


class BacktestCaseResult(BaseModel):
    caseId: str
    stationCode: str
    timestamp: str
    predictedRiskLevel: str
    predictedRiskScore: float
    warningCriteriaMet: bool
    detectedPatternType: str
    groundTruthBreach: bool
    earlyWarningLeadMinutes: float | None = None
    safetyFloorOverride: bool = False
    stairTopSopPath: str | None = None
    stairTopAnalogPath: str | None = None
    stairAnalogBreachRate: float | None = None
    stairAligned: bool = False


class BacktestDatasetMetrics(BaseModel):
    datasetName: str
    totalEvaluated: int
    truePositives: int
    falsePositives: int
    trueNegatives: int
    falseNegatives: int
    precision: float
    recall: float
    f1Score: float
    falseAlarmRate: float
    accuracy: float
    brierScore: float
    safetyFloorOverrideCount: int
    earlyWarningCount: int
    avgEarlyWarningLeadMinutes: float | None = None
    p95LatencyMs: float
    stairSopGroundedRate: float
    stairAnalogAlignmentRate: float
    sampleCases: list[BacktestCaseResult] = Field(default_factory=list)


class BacktestResponse(BaseModel):
    executedAt: datetime
    durationSeconds: float
    stairIndexStats: StairIndexStats
    datasets: list[BacktestDatasetMetrics]
    overallSummary: str
