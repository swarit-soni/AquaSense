"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  MoreHorizontal,
  RefreshCw,
  Send,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  triggerFileDownload,
  type EvidenceCitationDto,
  type GroundedNarrativeResponseDto,
  type RegionalOverviewDto,
} from "./types";

interface AnalyticsViewProps {
  token: string;
  refreshTick: number;
  section?: string;
}

function getSafetyBarColor(safetyStatus: string): string {
  switch (safetyStatus) {
    case "CRITICAL":
      return "#BA1A1A";
    case "WARNING":
      return "#C2410C";
    case "WATCH":
      return "#B45309";
    case "SAFE":
      return "#1B7F4C";
    default:
      return "#006689";
  }
}

export function AnalyticsView({
  token,
  refreshTick,
  section = "home",
}: AnalyticsViewProps) {
  const [dateRange, setDateRange] = useState<"7D" | "30D" | "90D">("30D");
  const [overview, setOverview] = useState<RegionalOverviewDto | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [questionText, setQuestionText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [narrative, setNarrative] =
    useState<GroundedNarrativeResponseDto | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [selectedCitation, setSelectedCitation] =
    useState<EvidenceCitationDto | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await apiFetch<RegionalOverviewDto>(
        "/api/v1/analytics/overview",
        {},
        token,
      );
      setOverview(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load regional overview",
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview, refreshTick]);

  async function handleAskQuestion(e: React.FormEvent) {
    e.preventDefault();
    const q = questionText.trim();
    if (!q) return;
    setAiLoading(true);
    setAiError(null);
    setSelectedCitation(null);
    try {
      const res = await apiFetch<GroundedNarrativeResponseDto>(
        "/api/v1/analytics/ask",
        {
          method: "POST",
          body: JSON.stringify({ questionText: q }),
        },
        token,
      );
      setNarrative(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Query failed");
      setNarrative(null);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleGenerateBrief() {
    setAiLoading(true);
    setAiError(null);
    setSelectedCitation(null);
    try {
      const res = await apiFetch<GroundedNarrativeResponseDto>(
        "/api/v1/analytics/brief",
        {
          method: "POST",
          body: JSON.stringify({ briefType: "REGIONAL_EXECUTIVE_BRIEF" }),
        },
        token,
      );
      setNarrative(res);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : "Failed to generate brief",
      );
    } finally {
      setAiLoading(false);
    }
  }

  async function handleExport(
    reportType: "STATION_MEASUREMENT_HISTORY" | "INCIDENT_RESOLUTION_REPORT",
    format: "CSV" | "JSON",
  ) {
    const key = `${reportType}-${format}`;
    setExportingKey(key);
    try {
      const res = await apiFetch<{
        fileName?: string;
        payloadContent?: string;
        contentPayload?: string;
        data?: unknown;
      }>(
        "/api/v1/analytics/export",
        {
          method: "POST",
          body: JSON.stringify({ reportType, format }),
        },
        token,
      );
      const content =
        res.payloadContent ??
        res.contentPayload ??
        JSON.stringify(res.data ?? res, null, 2);
      const fileName =
        res.fileName ??
        `aquasense-${reportType.toLowerCase()}.${format.toLowerCase()}`;
      triggerFileDownload(content, fileName, format);
      setExportMenuOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExportingKey(null);
    }
  }

  const stations = overview?.stations ?? [];
  const totals = overview?.totals;
  const compliancePct =
    totals && totals.totalStations > 0
      ? `${((totals.safeCount / totals.totalStations) * 100).toFixed(1)}%`
      : "—";

  const escalatedStations = stations.filter(
    (s) =>
      s.safetyStatus === "CRITICAL" ||
      s.safetyStatus === "WARNING" ||
      (s.isPrioritySite && s.hasActiveIncident),
  );

  const chartData = stations.map((st) => ({
    code: st.stationCode,
    name: st.name,
    riskScore: Math.round(st.riskScore ?? 0),
    safetyStatus: st.safetyStatus,
  }));

  const citationMap = new Map<string, EvidenceCitationDto>(
    (narrative?.citations ?? []).map((c) => [c.citationId, c]),
  );

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Regional Overview
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
            {(["7D", "30D", "90D"] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDateRange(range)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  dateRange === range
                    ? "bg-[#006689] text-[#FFFFFF]"
                    : "text-[#525866] hover:text-[#0A0A0A]"
                }`}
              >
                {range}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void fetchOverview()}
            title="Refresh"
            aria-label="Refresh"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A] transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingOverview ? "animate-spin" : ""}`}
            />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((o) => !o)}
              title="Export reports"
              aria-label="Export reports"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 top-10 z-20 w-48 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                  Export
                </p>
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() =>
                    void handleExport("STATION_MEASUREMENT_HISTORY", "CSV")
                  }
                  className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                >
                  Measurement History (CSV)
                </button>
                <button
                  type="button"
                  disabled={exportingKey !== null}
                  onClick={() =>
                    void handleExport("INCIDENT_RESOLUTION_REPORT", "JSON")
                  }
                  className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                >
                  Incident Report (JSON)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-[#FDE8E6] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]">
          {error}
        </div>
      )}

      {/* Key Metrics */}
      {section === "home" && (
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#525866]">BIS Compliance</p>
          <p className="mt-1 text-2xl font-semibold text-[#1B7F4C] tabular-telemetry">
            {compliancePct}
          </p>
        </div>
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#525866]">Priority Sites</p>
          <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
            {totals?.prioritySiteCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#525866]">Active Incidents</p>
          <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
            {totals?.activeIncidentCount ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#525866]">Escalated Alerts</p>
          <p
            className={`mt-1 text-2xl font-semibold tabular-telemetry ${
              escalatedStations.length > 0
                ? "text-[#BA1A1A]"
                : "text-[#0A0A0A]"
            }`}
          >
            {escalatedStations.length}
          </p>
        </div>
      </section>
      )}

      {/* Escalated Alerts (only shown when present) */}
      {section === "home" && escalatedStations.length > 0 && (
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Escalated Alerts
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {escalatedStations.map((st) => {
              const isCritical = st.safetyStatus === "CRITICAL";
              return (
                <div
                  key={st.stationId}
                  className={`rounded-lg p-3.5 text-xs ${
                    isCritical
                      ? "bg-[#FDE8E6] text-[#7F1D1D]"
                      : "bg-[#FFF0E3] text-[#7C2D12]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold">{st.name}</p>
                    <span className="shrink-0 font-mono text-[11px] font-semibold tabular-telemetry">
                      {st.predictedTimeToBreachMinutes !== null
                        ? `${st.predictedTimeToBreachMinutes}m`
                        : st.riskLevel ?? st.safetyStatus}
                    </span>
                  </div>
                  <p className="mt-1 opacity-85">
                    {st.isPrioritySite
                      ? `${formatLabel(st.prioritySiteType)} · `
                      : ""}
                    {st.riskScore !== null
                      ? `${Math.round(st.riskScore)}% risk · `
                      : ""}
                    {formatLabel(st.verificationStatus ?? "AI_PREDICTED")}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Multi-Station Overview Table + Risk Distribution Chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {(section === "home" || section === "stations") && (
        <section
          className={`rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 ${
            section === "stations" ? "lg:col-span-12" : "lg:col-span-7"
          }`}
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Stations ({stations.length})
          </h2>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                  <th className="pb-2.5 pr-4">Station</th>
                  <th className="pb-2.5 pr-4">Status</th>
                  <th className="pb-2.5 pr-4">Risk</th>
                  <th className="pb-2.5">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7EB]">
                {stations.map((st) => {
                  const riskStyle = getRiskLevelStyle(st.riskLevel);
                  const isRising = st.trendDirection === "WORSENING";
                  const isImproving = st.trendDirection === "IMPROVING";
                  return (
                    <tr key={st.stationId} className="hover:bg-[#F7F8F8]">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[#0A0A0A]">
                            {st.name}
                          </span>
                          {st.isPrioritySite && (
                            <span className="rounded bg-[#E3F3FC] px-1.5 py-0.5 text-[10px] font-medium text-[#001E2B]">
                              Priority
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#525866]">
                          {st.villageOrWard}, {st.district}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${riskStyle.bg} ${riskStyle.fg}`}
                        >
                          {formatLabel(st.safetyStatus)}
                        </span>
                      </td>
                      <td className="py-3 pr-4 font-medium text-[#0A0A0A] tabular-telemetry">
                        {st.riskScore !== null
                          ? `${Math.round(st.riskScore)}%`
                          : "—"}
                      </td>
                      <td className="py-3">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isRising
                              ? "text-[#BA1A1A]"
                              : isImproving
                                ? "text-[#1B7F4C]"
                                : "text-[#525866]"
                          }`}
                        >
                          {isRising && <TrendingUp className="h-3 w-3" />}
                          {isImproving && <TrendingDown className="h-3 w-3" />}
                          {formatLabel(st.trendDirection ?? "STABLE")}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        )}

        {(section === "home" || section === "trends") && (
        <section
          className={`rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 ${
            section === "trends" ? "lg:col-span-12" : "lg:col-span-5"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Risk Score ({dateRange})
            </h2>
            <span className="text-[11px] text-[#525866]">
              {formatRelativeTime(overview?.generatedAt)}
            </span>
          </div>

          <div className="mt-4 h-[230px]">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E3E7EB"
                  />
                  <XAxis
                    dataKey="code"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #E3E7EB",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="riskScore" radius={[4, 4, 0, 0]} maxBarSize={28}>
                    {chartData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={getSafetyBarColor(entry.safetyStatus)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#525866]">
                No risk data available.
              </div>
            )}
          </div>
        </section>
        )}
      </div>

      {/* Regional Summary & Q&A (collapsible) */}
      {(section === "home" || section === "trends") && (
      <details
        open={section === "trends"}
        className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4"
      >
        <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wider text-[#525866]">
          Executive Brief & Q&A
        </summary>
        <div className="mt-3 space-y-3">
          <form
            onSubmit={(e) => void handleAskQuestion(e)}
            className="flex gap-2"
          >
            <input
              type="text"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Ask about regional risk, priority sites, or incidents..."
              className="flex-1 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
            />
            <button
              type="submit"
              disabled={aiLoading || !questionText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleGenerateBrief()}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer disabled:opacity-50"
            >
              {aiLoading ? "Working..." : "Brief"}
            </button>
          </form>

          {aiError && (
            <p className="rounded-lg bg-[#FDE8E6] px-3 py-2 text-xs text-[#7F1D1D]">
              {aiError}
            </p>
          )}

          {narrative && !aiLoading && (
            <div className="space-y-2.5 border-t border-[#E3E7EB] pt-3 text-xs">
              {(narrative.executiveSummary || narrative.answerSummary) && (
                <p className="leading-relaxed text-[#0A0A0A]">
                  {narrative.executiveSummary || narrative.answerSummary}
                </p>
              )}

              {narrative.claims && narrative.claims.length > 0 && (
                <div className="space-y-2">
                  {narrative.claims.map((claim) => (
                    <div
                      key={claim.claimId}
                      className="rounded-lg bg-[#F7F8F8] p-3"
                    >
                      <p className="text-[#0A0A0A]">{claim.statementText}</p>
                      {claim.citationIds.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {claim.citationIds.map((cid) => {
                            const cit = citationMap.get(cid);
                            const isSelected =
                              selectedCitation?.citationId === cid;
                            return (
                              <button
                                key={cid}
                                type="button"
                                onClick={() =>
                                  setSelectedCitation(
                                    isSelected ? null : (cit ?? null),
                                  )
                                }
                                className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                  isSelected
                                    ? "bg-[#006689] text-[#FFFFFF]"
                                    : "bg-[#E3F3FC] text-[#001E2B]"
                                }`}
                              >
                                [{cid}] {cit?.stationCode ?? ""}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {selectedCitation && (
                <p className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-3 py-2 text-[#525866]">
                  <strong className="text-[#0A0A0A]">
                    [{selectedCitation.citationId}]
                  </strong>{" "}
                  {selectedCitation.excerptLabel}
                </p>
              )}
            </div>
          )}
        </div>
      </details>
      )}
    </div>
  );
}
