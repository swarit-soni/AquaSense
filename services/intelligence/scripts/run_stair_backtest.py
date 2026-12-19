"""CLI runner: embed all public historical water-quality data into STAIR and run backtesting."""

from __future__ import annotations

import json
import sys
from pathlib import Path

# Ensure services/intelligence is on sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.stair.backtester import PredictionBacktester
from app.stair.schemas import BacktestMode, BacktestRequest
from app.stair.tree_index import stair_retriever


def main() -> int:
    print("=== 1. Building & Embedding STAIR Hierarchical Index ===")
    stats = stair_retriever.build_index(persist=True)
    print(json.dumps(stats.model_dump(mode="json"), indent=2))

    print("\n=== 2. Running Prediction Backtest + STAIR Verification ===")
    backtester = PredictionBacktester(stair_retriever)
    report = backtester.run(
        BacktestRequest(
            mode=BacktestMode.ALL,
            maxPotabilitySamples=1000,
            enableStairVerification=True,
        )
    )
    print(f"\nDuration: {report.durationSeconds:.2f}s")
    print(f"Summary: {report.overallSummary}\n")
    for ds in report.datasets:
        print(f"--- {ds.datasetName} ---")
        print(
            f"  Evaluated={ds.totalEvaluated:,} | TP={ds.truePositives} FP={ds.falsePositives} "
            f"TN={ds.trueNegatives} FN={ds.falseNegatives}"
        )
        print(
            f"  Precision={ds.precision:.2%} | Recall={ds.recall:.2%} | F1={ds.f1Score:.3f} | "
            f"FAR={ds.falseAlarmRate:.2%} | Accuracy={ds.accuracy:.2%} | Brier={ds.brierScore:.3f}"
        )
        print(
            f"  SafetyFloorOverrides={ds.safetyFloorOverrideCount} | p95Latency={ds.p95LatencyMs:.2f}ms | "
            f"STAIR SOP Grounded={ds.stairSopGroundedRate:.1%} | "
            f"STAIR Analog Alignment={ds.stairAnalogAlignmentRate:.1%}"
        )
        if ds.sampleCases:
            c = ds.sampleCases[0]
            print(
                f"  Sample Case ({c.caseId}): pred={c.predictedRiskLevel} ({c.predictedRiskScore}), "
                f"gtBreach={c.groundTruthBreach}, SOP=[{c.stairTopSopPath}], "
                f"Analog=[{c.stairTopAnalogPath}] (breachRate={c.stairAnalogBreachRate})"
            )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
