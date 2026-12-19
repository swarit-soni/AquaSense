"""Unit & integration tests for STAIR (Structure-Aware Information Retriever) and Backtesting."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient

from app.cri.schemas import (
    DeepAnalysisStatus,
    StationProfileInput,
    ValidatedReadingItem,
    WaterParameter,
)
from app.cri.service import cri_container
from app.main import app
from app.stair.backtester import PredictionBacktester
from app.stair.schemas import (
    BacktestMode,
    BacktestRequest,
    StairDocType,
    StairSearchRequest,
)
from app.stair.tree_index import StairRetriever

client = TestClient(app)


def _create_sample_public_data(tmp_path: Path) -> Path:
    """Create a realistic miniature public dataset fixture (USGS time-series + Potability)."""
    base_ts = datetime(2025, 7, 1, 0, 0, tzinfo=timezone.utc)
    snapshots = []
    for hour in range(72):
        ts = base_ts + timedelta(hours=hour)
        # First 48 hours normal river baseline; hours 48-56 progressive turbidity/DO contamination event
        if hour < 48:
            ph = 7.35 + (hour % 4) * 0.03
            turb = 0.65 + (hour % 3) * 0.05
            do_val = 6.8 - (hour % 3) * 0.05
            cond = 420.0 + (hour % 5) * 4.0
        elif hour < 52:
            # Ramp-up (pre-breach early warning zone: all params still within BIS limits,
            # while steep turbidity slope projects imminent breach < 120 min)
            step = hour - 47
            ph = 7.3 - 0.08 * step
            turb = 0.65 + 0.08 * step
            do_val = 6.2 - 0.20 * step
            cond = 440.0 + 40.0 * step
        elif hour < 58:
            # Active BIS IS 10500 breach (Turbidity > 5 NTU, DO < 4.5 mg/L)
            ph = 6.35
            turb = 8.4
            do_val = 3.8
            cond = 1250.0
        else:
            # Recovery
            ph = 7.3
            turb = 0.75
            do_val = 6.6
            cond = 430.0
        snapshots.append({
            "timestamp": ts.isoformat(),
            "readings": {
                "PH": round(ph, 3),
                "TURBIDITY": round(turb, 3),
                "DISSOLVED_OXYGEN": round(do_val, 3),
                "CONDUCTIVITY": round(cond, 2),
                "TDS": round(cond * 0.65, 2),
                "TEMPERATURE": 24.5,
            },
        })

    usgs_payload = {
        "source": "USGS Test Fixture",
        "totalSnapshots": len(snapshots),
        "stations": [
            {
                "site_no": "01646500",
                "station_code": "USGS-TEST-RIVER",
                "name": "Test River Monitoring Station",
                "district": "Test Basin",
                "source_type": "RIVER",
                "snapshotCount": len(snapshots),
                "snapshots": snapshots,
            }
        ],
    }
    (tmp_path / "usgs_water_quality.json").write_text(json.dumps(usgs_payload), encoding="utf-8")

    pot_samples = []
    for i in range(60):
        is_potable = i % 2 == 0
        pot_samples.append({
            "sampleId": f"WP-{i + 1:04d}",
            "potable": is_potable,
            "readings": {
                "PH": 7.2 if is_potable else 5.4,
                "TURBIDITY": 0.7 if is_potable else 7.2,
                "TDS": 320.0 if is_potable else 2400.0,
                "RESIDUAL_CHLORINE": 0.45 if is_potable else 0.08,
                "CONDUCTIVITY": 480.0 if is_potable else 2800.0,
            },
        })
    pot_payload = {
        "source": "Potability Test Fixture",
        "sampleCount": len(pot_samples),
        "potableCount": 30,
        "nonPotableCount": 30,
        "samples": pot_samples,
    }
    (tmp_path / "water_potability.json").write_text(json.dumps(pot_payload), encoding="utf-8")
    return tmp_path


def test_stair_hierarchical_retrieval_returns_exact_bis_and_sop_paths(tmp_path: Path) -> None:
    data_dir = _create_sample_public_data(tmp_path)
    retriever = StairRetriever(data_dir=data_dir, index_path=tmp_path / "stair.pkl")
    stats = retriever.build_index(persist=True)

    assert stats.totalNodes >= 15
    assert stats.leafNodes >= 10
    assert stats.maxDepth >= 2

    # Query for turbidity runoff -> should retrieve BIS Table 1 Turbidity or CPHEEO Ch. 7.4
    res = retriever.search(
        StairSearchRequest(
            query="High turbidity monsoon runoff rapid sand filter breakthrough coliform testing",
            topK=3,
            docTypes=[StairDocType.REGULATORY_STANDARD, StairDocType.SOP_MANUAL],
            parameters=["TURBIDITY"],
            patternType="MICROBIAL_RUNOFF",
        )
    )
    assert res.hits
    top_paths = [h.path for h in res.hits]
    assert any("Turbidity" in p or "Filtration" in p or "Coliform" in p for p in top_paths)
    assert res.hits[0].pathScore > 0
    assert len(res.hits[0].breadcrumb) >= 3

    # Query for historical episodes -> should retrieve USGS episode path
    hist_res = retriever.search(
        StairSearchRequest(
            query="USGS-TEST-RIVER monsoon turbidity breach episode",
            topK=3,
            docTypes=[StairDocType.HISTORICAL_EPISODE],
            parameters=["TURBIDITY"],
        )
    )
    assert hist_res.hits
    assert hist_res.hits[0].path.startswith("HISTORICAL_USGS_ARCHIVE >")
    assert "breachRate" in hist_res.hits[0].metadata


def test_backtester_replays_timeseries_and_potability_with_stair(tmp_path: Path) -> None:
    data_dir = _create_sample_public_data(tmp_path)
    retriever = StairRetriever(data_dir=data_dir, index_path=tmp_path / "stair.pkl")
    retriever.build_index(persist=False)

    backtester = PredictionBacktester(retriever=retriever, data_dir=data_dir)
    result = backtester.run(
        BacktestRequest(
            mode=BacktestMode.ALL,
            maxSnapshotsPerStation=72,
            maxPotabilitySamples=60,
            warmupRatio=0.35,
            leadHorizonHours=6,
            enableStairVerification=True,
        )
    )

    assert len(result.datasets) == 2
    usgs_metrics = result.datasets[0]
    pot_metrics = result.datasets[1]

    assert usgs_metrics.totalEvaluated > 20
    assert usgs_metrics.truePositives > 0
    assert usgs_metrics.recall >= 0.5
    assert usgs_metrics.p95LatencyMs < 250.0
    assert usgs_metrics.stairSopGroundedRate == 1.0
    assert usgs_metrics.earlyWarningCount >= 1

    assert pot_metrics.totalEvaluated == 60
    assert pot_metrics.precision >= 0.8
    assert pot_metrics.recall >= 0.8
    assert pot_metrics.stairSopGroundedRate == 1.0


def test_system2_deep_analysis_includes_stair_sop_grounding() -> None:
    cri_container.reset()
    station_id = uuid4()
    now = datetime.now(timezone.utc)
    profile = StationProfileInput(
        stationId=station_id,
        stationCode="AS-STAIR-01",
        name="STAIR Test WTP Intake",
        district="Pune",
        blockOrUlb="Haveli",
        sourceType="RIVER",
    )
    readings = [
        ValidatedReadingItem(parameterCode=WaterParameter.PH, value=7.2, unit="pH", recordedAt=now),
        ValidatedReadingItem(parameterCode=WaterParameter.TURBIDITY, value=8.5, unit="NTU", recordedAt=now),
        ValidatedReadingItem(parameterCode=WaterParameter.RESIDUAL_CHLORINE, value=0.1, unit="mg/L", recordedAt=now),
    ]
    assessment, _ = cri_container.risk_service.evaluate_station_risk(
        station_id=station_id,
        evaluated_at=now,
        station_profile=profile,
        latest_readings=readings,
        telemetry_timestamp=now,
    )
    enrichment = cri_container.system2.execute_deep_analysis(
        assessment.assessmentId,
        use_gemini=False,
        station_profile=profile,
    )
    assert enrichment.status == DeepAnalysisStatus.COMPLETED
    assert "STAIR SOP [" in enrichment.enrichedExplanation
    assert any("STAIR SOP [" in a.instruction for a in enrichment.refinedSopGuidance)


def test_stair_fastapi_endpoints() -> None:
    stats_resp = client.get("/api/v1/stair/stats")
    assert stats_resp.status_code == 200
    assert stats_resp.json()["totalNodes"] > 0

    search_resp = client.post(
        "/api/v1/stair/search",
        json={
            "query": "chemical spill pH drop industrial effluent isolation SOP",
            "topK": 3,
            "parameters": ["PH", "TDS"],
        },
    )
    assert search_resp.status_code == 200
    body = search_resp.json()
    assert len(body["hits"]) > 0
    assert ">" in body["hits"][0]["path"]
