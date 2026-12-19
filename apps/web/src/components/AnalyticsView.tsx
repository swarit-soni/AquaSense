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
  Download,
  RefreshCw,
  Send,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { PublicSafetyBanner } from "@/lib/enums";
import { StairBacktestPanel } from "./StairBacktestPanel";
import { StationMap, type MapStationMarker } from "./StationMap";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  triggerFileDownload,
  type EvidenceCitationDto,
  type GroundedNarrativeResponseDto,
  type PublicStationCardDto,
  type RegionalOverviewDto,
} from "./types";

interface AnalyticsViewProps {
  token: string;
  refreshTick: number;
  section?: string;
  onSectionChange?: (section: string) => void;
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

function mapSafetyToBanner(safetyStatus: string): PublicSafetyBanner {
  switch (safetyStatus) {
    case "CRITICAL":
      return "CONFIRMED_CONTAMINATION";
    case "WARNING":
      return "ADVISORY_AI_PREDICTED";
    case "WATCH":
      return "CAUTION_ELEVATED_RISK";
    case "SAFE":
      return "SAFE";
    default:
      return "DATA_UNAVAILABLE";
  }
}

export function AnalyticsView({
  token,
  refreshTick,
  section = "home",
}: AnalyticsViewProps) {
  const [dateRange, setDateRange] = useState<"7D" | "30D" | "90D">("30D");
  const [stationFilter, setStationFilter] = useState<
    "ALL" | "PRIORITY" | "AT_RISK"
  >("ALL");
  const [mapSelectedId, setMapSelectedId] = useState<string | null>(null);
  const [overview, setOverview] = useState<RegionalOverviewDto | null>(null);
  const [publicCoords, setPublicCoords] = useState<
    Map<string, { lat: number; lng: number }>
  >(new Map());
  const [loadingOverview, setLoadingOverview] = useState(true);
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
      const [res, pubRes] = await Promise.all([
        apiFetch<RegionalOverviewDto>("/api/v1/analytics/overview", {}, token),
        apiFetch<
          PublicStationCardDto[] | { stations?: PublicStationCardDto[] }
        >("/api/v1/public/stations?preferredLanguage=EN").catch(() => []),
      ]);
      setOverview(res);
      const pubList = Array.isArray(pubRes) ? pubRes : (pubRes.stations ?? []);
      const coordMap = new Map<string, { lat: number; lng: number }>();
      for (const p of pubList) {
        if (typeof p.latitude === "number" && typeof p.longitude === "number") {
          coordMap.set(p.stationId, { lat: p.latitude, lng: p.longitude });
        }
      }
      setPublicCoords(coordMap);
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

  const filteredStations = stations.filter((s) => {
    if (stationFilter === "PRIORITY") return s.isPrioritySite;
    if (stationFilter === "AT_RISK")
      return s.safetyStatus !== "SAFE" && s.safetyStatus !== "NO_DATA";
    return true;
  });

  const chartData = stations.map((st) => ({
    code: st.stationCode,
    name: st.name,
    riskScore: Math.round(st.riskScore ?? 0),
    safetyStatus: st.safetyStatus,
  }));

  const patternCounts = new Map<string, number>();
  for (const st of stations) {
    const p = st.detectedPatternType;
    if (p && p !== "NONE") {
      patternCounts.set(p, (patternCounts.get(p) ?? 0) + 1);
    }
  }

  const citationMap = new Map<string, EvidenceCitationDto>(
    (narrative?.citations ?? []).map((c) => [c.citationId, c]),
  );

  // -------------------------------------------------------------------------
  // 1. HOME — Executive Regional Oversight
  // -------------------------------------------------------------------------
  if (section === "home") {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Regional Oversight
          </h1>
          <button
            type="button"
            onClick={() => void fetchOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingOverview ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-lg bg-[#FDE8E6] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]">
            {error}
          </div>
        )}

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

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Escalated Critical & Priority Alerts ({escalatedStations.length})
          </h2>
          {escalatedStations.length === 0 ? (
            <p className="mt-3 text-xs text-[#525866]">
              No escalated warnings. All priority schools, anganwadis, and
              hospitals are within safe thresholds.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {escalatedStations.map((st) => {
                const isCritical = st.safetyStatus === "CRITICAL";
                return (
                  <div
                    key={st.stationId}
                    className={`rounded-lg p-4 text-xs ${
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
          )}
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. STATIONS — Filterable Risk Matrix + Multi-Station Regional Map
  // -------------------------------------------------------------------------
  if (section === "stations") {
    const mapMarkers: MapStationMarker[] = filteredStations
      .filter((s) => publicCoords.has(s.stationId))
      .map((s) => {
        const coords = publicCoords.get(s.stationId)!;
        return {
          stationId: s.stationId,
          stationCode: s.stationCode,
          name: s.name,
          subtitle: `${s.villageOrWard}, ${s.district}`,
          latitude: coords.lat,
          longitude: coords.lng,
          safetyBanner: mapSafetyToBanner(s.safetyStatus),
          statusLabel: `${formatLabel(s.safetyStatus)}${s.riskScore !== null ? ` (${Math.round(s.riskScore)}%)` : ""}`,
        };
      });

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Regional Stations ({filteredStations.length})
          </h1>
          <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "PRIORITY", label: "Priority Sites" },
                { id: "AT_RISK", label: "At Risk" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStationFilter(f.id)}
                className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                  stationFilter === f.id
                    ? "bg-[#006689] text-[#FFFFFF]"
                    : "text-[#525866] hover:text-[#0A0A0A]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {mapMarkers.length > 0 && (
          <StationMap
            stations={mapMarkers}
            selectedStationId={mapSelectedId}
            onSelectStation={setMapSelectedId}
            language="EN"
          />
        )}

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                  <th className="pb-2.5 pr-4">Station</th>
                  <th className="pb-2.5 pr-4">Status</th>
                  <th className="pb-2.5 pr-4">Risk</th>
                  <th className="pb-2.5 pr-4">Trend</th>
                  <th className="pb-2.5">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7EB]">
                {filteredStations.map((st) => {
                  const riskStyle = getRiskLevelStyle(st.riskLevel);
                  const isRising = st.trendDirection === "WORSENING";
                  const isImproving = st.trendDirection === "IMPROVING";
                  return (
                    <tr
                      key={st.stationId}
                      onClick={() => setMapSelectedId(st.stationId)}
                      className={`cursor-pointer transition-colors ${
                        st.stationId === mapSelectedId
                          ? "bg-[#E3F3FC]/40"
                          : "hover:bg-[#F7F8F8]"
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[#0A0A0A]">
                            {st.name}
                          </span>
                          {st.isPrioritySite && (
                            <span className="rounded bg-[#E3F3FC] px-1.5 py-0.5 text-[10px] font-medium text-[#001E2B]">
                              {formatLabel(st.prioritySiteType)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#525866]">
                          {st.stationCode} · {st.villageOrWard}, {st.district}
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
                      <td className="py-3 pr-4">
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
                      <td className="py-3 text-[#525866]">
                        {st.verificationStatus
                          ? formatLabel(st.verificationStatus)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3. REPORTS & EXPORTS — Cross-Station Incident Log + Regulatory Exports
  // -------------------------------------------------------------------------
  if (section === "reports") {
    const incidentStations = stations.filter((s) => s.hasActiveIncident);
    return (
      <div className="space-y-5">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Reports & Regulatory Exports
        </h1>

        {error && (
          <div className="rounded-lg bg-[#FDE8E6] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
            <div>
              <h2 className="text-sm font-semibold text-[#0A0A0A]">
                Station Measurement History
              </h2>
              <p className="mt-0.5 text-xs text-[#525866]">
                Validated BIS IS 10500 telemetry records (CSV)
              </p>
            </div>
            <button
              type="button"
              disabled={exportingKey !== null}
              onClick={() =>
                void handleExport("STATION_MEASUREMENT_HISTORY", "CSV")
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
            <div>
              <h2 className="text-sm font-semibold text-[#0A0A0A]">
                Incident Resolution Report
              </h2>
              <p className="mt-0.5 text-xs text-[#525866]">
                Active & resolved contamination incidents (JSON)
              </p>
            </div>
            <button
              type="button"
              disabled={exportingKey !== null}
              onClick={() =>
                void handleExport("INCIDENT_RESOLUTION_REPORT", "JSON")
              }
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Active Incident Log ({incidentStations.length})
          </h2>
          <div className="mt-3 divide-y divide-[#E3E7EB]">
            {incidentStations.length === 0 ? (
              <p className="py-4 text-xs text-[#525866]">
                No open contamination incidents across monitored stations.
              </p>
            ) : (
              incidentStations.map((st) => (
                <div
                  key={st.stationId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0A0A0A]">{st.name}</p>
                    <p className="text-[11px] text-[#525866]">
                      {st.stationCode} · {st.district} ·{" "}
                      {formatLabel(st.incidentStatus ?? "OPEN")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-[#F2F4F6] px-2 py-0.5 text-[11px] font-medium text-[#525866]">
                      {formatLabel(st.verificationStatus ?? "AI_PREDICTED")}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getRiskLevelStyle(st.riskLevel).bg} ${getRiskLevelStyle(st.riskLevel).fg}`}
                    >
                      {st.riskLevel ?? st.safetyStatus}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 4. TRENDS — Risk Distribution, Recurring Patterns & Grounded AI Brief
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Trends & Patterns
        </h1>
        <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
          {(["7D", "30D", "90D"] as const).map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setDateRange(range)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                dateRange === range
                  ? "bg-[#006689] text-[#FFFFFF]"
                  : "text-[#525866] hover:text-[#0A0A0A]"
              }`}
            >
              {range}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 lg:col-span-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Station Risk Distribution ({dateRange})
            </h2>
            <span className="text-[11px] text-[#525866]">
              {formatRelativeTime(overview?.generatedAt)}
            </span>
          </div>
          <div className="mt-4 h-[240px]">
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
                  <Bar
                    dataKey="riskScore"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  >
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

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 lg:col-span-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Recurring Patterns
          </h2>
          <div className="mt-3 divide-y divide-[#E3E7EB]">
            {patternCounts.size === 0 ? (
              <p className="py-3 text-xs text-[#525866]">
                No abnormal contamination patterns detected.
              </p>
            ) : (
              Array.from(patternCounts.entries()).map(([pattern, count]) => (
                <div
                  key={pattern}
                  className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0 text-xs"
                >
                  <span className="font-medium text-[#0A0A0A]">
                    {formatLabel(pattern)}
                  </span>
                  <span className="rounded-md bg-[#F2F4F6] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0A0A0A] tabular-telemetry">
                    {count} station{count === 1 ? "" : "s"}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
          Executive Brief & Grounded Q&A
        </h2>
        <form onSubmit={(e) => void handleAskQuestion(e)} className="flex gap-2">
          <input
            type="text"
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="Ask about regional risk, priority sites, or recurring patterns..."
            className="flex-1 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
          />
          <button
            type="submit"
            disabled={aiLoading || !questionText.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void handleGenerateBrief()}
            className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
          >
            {aiLoading ? "Working..." : "Generate Brief"}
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
      </section>

      <StairBacktestPanel />
    </div>
  );
}
