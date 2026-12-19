"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Database, Play, Search, ShieldCheck } from "lucide-react";

interface StairStatsDto {
  builtAt: string;
  buildDurationSeconds: number;
  totalNodes: number;
  leafNodes: number;
  maxDepth: number;
  embeddingDim: number;
  docTypeCounts: Record<string, number>;
  publicDataSummary: {
    cpcbStations?: number;
    cpcbRecords?: number;
    potabilitySamples?: number;
  };
}

interface StairHitDto {
  nodeId: string;
  path: string;
  breadcrumb: string[];
  title: string;
  docType: string;
  score: number;
  summary: string;
  metadata?: Record<string, unknown>;
}

interface BacktestCaseDto {
  caseId: string;
  stationCode: string;
  predictedRiskLevel: string;
  predictedRiskScore: number;
  groundTruthBreach: boolean;
  stairTopSopPath?: string | null;
  stairTopAnalogPath?: string | null;
  stairAnalogBreachRate?: number | null;
}

interface BacktestDatasetDto {
  datasetName: string;
  totalEvaluated: number;
  precision: number;
  recall: number;
  f1Score: number;
  falseAlarmRate: number;
  p95LatencyMs: number;
  stairSopGroundedRate: number;
  stairAnalogAlignmentRate: number;
  sampleCases: BacktestCaseDto[];
}

interface BacktestResponseDto {
  durationSeconds: number;
  overallSummary: string;
  datasets: BacktestDatasetDto[];
}

const EXAMPLE_QUERIES = [
  "Turbidity monsoon runoff rapid sand filter SOP",
  "Kerala river pH acidification historical breach",
  "E. coli school resampling BIS IS 10500",
  "Industrial chemical spill intake isolation",
];

export function StairBacktestPanel() {
  const [stats, setStats] = useState<StairStatsDto | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<StairHitDto[]>([]);
  const [searchLatencyMs, setSearchLatencyMs] = useState<number | null>(null);

  const [backtesting, setBacktesting] = useState(false);
  const [backtest, setBacktest] = useState<BacktestResponseDto | null>(null);
  const [backtestError, setBacktestError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/stair", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as StairStatsDto;
      setStats(data);
      setStatsError(null);
    } catch (err) {
      setStatsError(
        err instanceof Error ? err.message : "STAIR sidecar unreachable",
      );
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const runSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setSearching(true);
    try {
      const res = await fetch("/api/v1/stair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search", query: trimmed, topK: 4 }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        hits: StairHitDto[];
        latencyMs: number;
      };
      setHits(data.hits ?? []);
      setSearchLatencyMs(data.latencyMs ?? null);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : "STAIR search failed");
    } finally {
      setSearching(false);
    }
  };

  const runBacktest = async () => {
    setBacktesting(true);
    setBacktestError(null);
    try {
      const res = await fetch("/api/v1/stair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "backtest",
          mode: "ALL",
          maxPotabilitySamples: 500,
          enableStairVerification: true,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as BacktestResponseDto;
      setBacktest(data);
    } catch (err) {
      setBacktestError(
        err instanceof Error ? err.message : "Backtest execution failed",
      );
    } finally {
      setBacktesting(false);
    }
  };

  const cpcbStations = stats?.publicDataSummary?.cpcbStations ?? 0;
  const cpcbRecords = stats?.publicDataSummary?.cpcbRecords ?? 0;
  const potSamples = stats?.publicDataSummary?.potabilitySamples ?? 0;
  const totalPublic = cpcbRecords + potSamples;

  return (
    <section className="space-y-4 rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#525866]">
            <Database className="h-3.5 w-3.5 text-[#006689]" />
            STAIR Knowledge Tree & Public Data Backtesting
          </h2>
          <p className="mt-0.5 text-[11px] text-[#525866]">
            Structure-Aware Information Retriever indexing BIS IS 10500, CPHEEO
            SOPs, WHO Guidelines & real public water-quality archives.
          </p>
        </div>
        <button
          type="button"
          disabled={backtesting}
          onClick={() => void runBacktest()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {backtesting ? "Running Backtest..." : "Run Live Backtest"}
        </button>
      </div>

      {statsError && (
        <p className="rounded-lg bg-[#FDE8E6] px-3 py-2 text-xs text-[#7F1D1D]">
          {statsError}
        </p>
      )}

      {stats && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-2.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#525866]">
              STAIR Tree Nodes
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#0A0A0A]">
              {stats.totalNodes.toLocaleString()}
            </div>
            <div className="text-[10px] text-[#525866]">
              Built in {stats.buildDurationSeconds.toFixed(2)}s ·{" "}
              {stats.embeddingDim}d
            </div>
          </div>
          <div className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-2.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#525866]">
              CPCB India Stations
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#006689]">
              {cpcbStations.toLocaleString()}
            </div>
            <div className="text-[10px] text-[#525866]">
              {cpcbRecords.toLocaleString()} river records
            </div>
          </div>
          <div className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-2.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#525866]">
              Lab Potability Samples
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#0A0A0A]">
              {potSamples.toLocaleString()}
            </div>
            <div className="text-[10px] text-[#525866]">
              {totalPublic.toLocaleString()} total public rows
            </div>
          </div>
          <div className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-2.5">
            <div className="text-[10px] font-medium uppercase tracking-wider text-[#525866]">
              Standards & SOPs
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-[#1B7F4C]">
              {(stats.docTypeCounts?.REGULATORY_STANDARD ?? 0) +
                (stats.docTypeCounts?.SOP_MANUAL ?? 0)}
            </div>
            <div className="text-[10px] text-[#525866]">
              BIS IS 10500 · CPHEEO · WHO
            </div>
          </div>
        </div>
      )}

      {/* STAIR Hierarchical Search */}
      <div className="space-y-2 border-t border-[#E3E7EB] pt-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search BIS IS 10500 clauses, CPHEEO SOPs, or 321 Indian CPCB river episodes..."
            className="flex-1 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
          />
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            {searching ? "Searching..." : "STAIR Search"}
          </button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void runSearch(ex)}
              className="rounded-full bg-[#F0F4F7] px-2.5 py-1 text-[11px] text-[#44474E] hover:bg-[#C2E8FF] hover:text-[#001E2B] cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>

        {hits.length > 0 && (
          <div className="space-y-2 pt-1">
            {searchLatencyMs !== null && (
              <p className="text-[11px] text-[#525866]">
                Retrieved {hits.length} hierarchical paths in{" "}
                <strong className="text-[#0A0A0A]">
                  {searchLatencyMs.toFixed(1)} ms
                </strong>
              </p>
            )}
            {hits.map((hit) => (
              <div
                key={hit.nodeId}
                className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-semibold text-[#006689]">
                    {hit.path}
                  </span>
                  <span className="rounded bg-[#E3F3FC] px-1.5 py-0.5 text-[10px] font-medium text-[#001E2B]">
                    {hit.docType} · {(hit.score * 100).toFixed(0)}%
                  </span>
                </div>
                <p className="mt-1 font-medium text-[#0A0A0A]">{hit.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#525866]">
                  {hit.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Backtest Results */}
      {backtestError && (
        <p className="rounded-lg bg-[#FDE8E6] px-3 py-2 text-xs text-[#7F1D1D]">
          {backtestError}
        </p>
      )}

      {backtest && (
        <div className="space-y-3 border-t border-[#E3E7EB] pt-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0A0A0A]">
            <ShieldCheck className="h-4 w-4 text-[#1B7F4C]" />
            Backtest Completed in {backtest.durationSeconds.toFixed(2)}s
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {backtest.datasets.map((ds) => (
              <div
                key={ds.datasetName}
                className="space-y-2 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-3 text-xs"
              >
                <div className="font-semibold text-[#0A0A0A]">
                  {ds.datasetName}
                </div>
                <div className="grid grid-cols-3 gap-2 tabular-nums">
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      Precision
                    </span>
                    <span className="font-bold text-[#1B7F4C]">
                      {(ds.precision * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      Recall
                    </span>
                    <span className="font-bold text-[#0A0A0A]">
                      {(ds.recall * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      p95 Latency
                    </span>
                    <span className="font-bold text-[#006689]">
                      {ds.p95LatencyMs.toFixed(2)} ms
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      F1 Score
                    </span>
                    <span className="font-semibold text-[#0A0A0A]">
                      {ds.f1Score.toFixed(3)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      STAIR SOP
                    </span>
                    <span className="font-semibold text-[#1B7F4C]">
                      {(ds.stairSopGroundedRate * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#525866]">
                      Evaluated
                    </span>
                    <span className="font-semibold text-[#0A0A0A]">
                      {ds.totalEvaluated.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
