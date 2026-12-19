"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Droplets,
  FlaskConical,
  Layers,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TreatmentActionCategory, WaterParameter } from "@/lib/enums";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  getSafetyBannerStyle,
  type IncidentDto,
  type PublicParameterReadingDto,
  type PublicStationCardDto,
  type PublicStationOverviewDto,
} from "./types";

interface OperatorViewProps {
  token: string;
  refreshTick: number;
  section?: string;
  onSectionChange?: (section: string) => void;
}

const ACTION_CATEGORIES: Array<{
  value: TreatmentActionCategory;
  label: string;
}> = [
  { value: "TREATMENT_ADJUSTMENT", label: "Treatment Adjustment" },
  { value: "CONTAINMENT_ISOLATION", label: "Containment / Valve Isolation" },
  { value: "SOURCE_INSPECTION", label: "Source & Intake Inspection" },
  { value: "PUBLIC_PRECAUTION", label: "Public Precaution Notice" },
  { value: "OTHER", label: "Other Field Action" },
];

const CORE_TELEMETRY_META: Array<{
  code: WaterParameter;
  label: string;
  defaultUnit: string;
  bisFallback: string;
  normalRange: string;
}> = [
  {
    code: "PH",
    label: "pH",
    defaultUnit: "pH",
    bisFallback: "BIS 6.5–8.5",
    normalRange: "Baseline 7.1–7.5",
  },
  {
    code: "TURBIDITY",
    label: "Turbidity",
    defaultUnit: "NTU",
    bisFallback: "BIS ≤1.0 (5.0)",
    normalRange: "Baseline 0.8–1.8",
  },
  {
    code: "DISSOLVED_OXYGEN",
    label: "Dissolved Oxygen",
    defaultUnit: "mg/L",
    bisFallback: "BIS ≥5.0 mg/L",
    normalRange: "Baseline 5.8–6.8",
  },
  {
    code: "TEMPERATURE",
    label: "Temperature",
    defaultUnit: "°C",
    bisFallback: "Seasonal",
    normalRange: "Baseline 19–24 °C",
  },
];

type TrendRange = "6H" | "12H" | "24H";
const RANGE_HOURS: Record<TrendRange, number> = {
  "6H": 6,
  "12H": 12,
  "24H": 24,
};

function getParameterIcon(
  code: string,
): React.ComponentType<{ className?: string }> {
  switch (code) {
    case "PH":
      return FlaskConical;
    case "TURBIDITY":
      return Waves;
    case "DISSOLVED_OXYGEN":
      return Wind;
    case "TEMPERATURE":
      return Thermometer;
    case "TDS":
      return Layers;
    case "RESIDUAL_CHLORINE":
      return ShieldCheck;
    case "CONDUCTIVITY":
      return Zap;
    default:
      return Droplets;
  }
}

function getTelemetryStatus(reading?: PublicParameterReadingDto): {
  cls: string;
  label: string;
} {
  if (!reading) return { cls: "text-[#525866]", label: "—" };
  switch (reading.bisComplianceStatus) {
    case "EXCEEDS_PERMISSIBLE":
      return { cls: "text-[#BA1A1A]", label: "Exceeds BIS" };
    case "WITHIN_PERMISSIBLE":
      return { cls: "text-[#C2410C]", label: "Elevated" };
    case "WITHIN_ACCEPTABLE":
      return { cls: "text-[#1B7F4C]", label: "Normal" };
    default:
      return { cls: "text-[#B45309]", label: "Watch" };
  }
}

export function OperatorView({
  token,
  refreshTick,
  section = "home",
  onSectionChange,
}: OperatorViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incidentParam = searchParams.get("incident");

  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(incidentParam);
  const [selectedDetail, setSelectedDetail] = useState<IncidentDto | null>(
    null,
  );
  const [stations, setStations] = useState<PublicStationCardDto[]>([]);
  const [paramStationId, setParamStationId] = useState<string | null>(null);
  const [stationOverview, setStationOverview] =
    useState<PublicStationOverviewDto | null>(null);
  const [trendRange, setTrendRange] = useState<TrendRange>("24H");
  const [selectedParam, setSelectedParam] =
    useState<WaterParameter>("TURBIDITY");
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [actionCategory, setActionCategory] =
    useState<TreatmentActionCategory>("TREATMENT_ADJUSTMENT");
  const [actionDescription, setActionDescription] = useState("");
  const [showResolveForm, setShowResolveForm] = useState(false);
  const [resolutionSummary, setResolutionSummary] = useState("");
  const [publicAdvisorySummary, setPublicAdvisorySummary] = useState("");

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<
        IncidentDto[] | { incidents?: IncidentDto[] }
      >("/api/v1/incidents", {}, token);
      const list = (Array.isArray(res) ? res : (res.incidents ?? [])).map(
        (item) => ({
          ...item,
          incidentId: item.incidentId ?? item.id ?? "",
        }),
      );
      setIncidents(list);
      if (list.length > 0) {
        setSelectedId((prev) =>
          prev && list.some((i) => i.incidentId === prev)
            ? prev
            : list[0].incidentId,
        );
      } else {
        setSelectedId(null);
        setSelectedDetail(null);
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load alerts",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchIncidents();
  }, [fetchIncidents, refreshTick]);

  useEffect(() => {
    if (!selectedId) {
      setSelectedDetail(null);
      return;
    }
    const base = incidents.find((i) => i.incidentId === selectedId) ?? null;
    setSelectedDetail(base);

    let cancelled = false;
    apiFetch<IncidentDto>(`/api/v1/incidents/${selectedId}`, {}, token)
      .then((detail) => {
        if (!cancelled && detail) {
          setSelectedDetail({
            ...detail,
            incidentId: detail.incidentId ?? detail.id ?? selectedId,
          });
        }
      })
      .catch(() => {
        // Fallback to list item
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, incidents, token]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<PublicStationCardDto[] | { stations?: PublicStationCardDto[] }>(
      "/api/v1/public/stations?preferredLanguage=EN",
    )
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res.stations ?? []);
        setStations(list);
        if (list.length > 0) {
          setParamStationId((prev) =>
            prev && list.some((s) => s.stationId === prev)
              ? prev
              : list[0].stationId,
          );
        }
      })
      .catch(() => {
        // Ignore station list errors
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const activeStationId = paramStationId ?? selectedDetail?.stationId ?? null;
  useEffect(() => {
    if (!activeStationId) {
      setStationOverview(null);
      return;
    }
    let cancelled = false;
    const toDate = new Date();
    const fromDate = new Date(
      toDate.getTime() - RANGE_HOURS[trendRange] * 60 * 60 * 1000,
    );
    const params = new URLSearchParams({
      preferredLanguage: "EN",
      fromTimestamp: fromDate.toISOString(),
      toTimestamp: toDate.toISOString(),
    });
    apiFetch<PublicStationOverviewDto>(
      `/api/v1/public/stations/${activeStationId}?${params.toString()}`,
    )
      .then((data) => {
        if (!cancelled) setStationOverview(data);
      })
      .catch(() => {
        if (!cancelled) setStationOverview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeStationId, trendRange, refreshTick]);

  async function handleAcknowledge(incidentId: string) {
    setBusyAction("ack");
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/incidents/${incidentId}/acknowledge`,
        {
          method: "POST",
          body: JSON.stringify({
            acknowledgementNote: "Operator acknowledged alert.",
          }),
        },
        token,
      );
      setFeedback({ type: "success", text: "Alert acknowledged." });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to acknowledge alert",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogAction(e: React.FormEvent, incidentId: string) {
    e.preventDefault();
    if (!actionDescription.trim()) return;
    setBusyAction("action");
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/incidents/${incidentId}/actions`,
        {
          method: "POST",
          body: JSON.stringify({
            actionCategory,
            actionDescription: actionDescription.trim(),
          }),
        },
        token,
      );
      setActionDescription("");
      setFeedback({ type: "success", text: "Shift action logged." });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to log action",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRequestLab(incidentId: string) {
    setBusyAction("lab");
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/incidents/${incidentId}/request-lab`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
        token,
      );
      setFeedback({ type: "success", text: "Confirmatory lab test requested." });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to request lab testing",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResolve(e: React.FormEvent, incidentId: string) {
    e.preventDefault();
    if (!resolutionSummary.trim() || !publicAdvisorySummary.trim()) return;
    setBusyAction("resolve");
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/incidents/${incidentId}/resolve`,
        {
          method: "POST",
          body: JSON.stringify({
            resolutionSummary: resolutionSummary.trim(),
            publicAdvisorySummary: publicAdvisorySummary.trim(),
          }),
        },
        token,
      );
      setResolutionSummary("");
      setPublicAdvisorySummary("");
      setShowResolveForm(false);
      setFeedback({ type: "success", text: "Incident resolved." });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to resolve incident",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const activeIncident = selectedDetail;
  const isClosed =
    activeIncident?.status === "RESOLVED" ||
    activeIncident?.status === "CLOSED_FALSE_ALARM";
  const openIncidents = incidents.filter(
    (i) => i.status !== "RESOLVED" && i.status !== "CLOSED_FALSE_ALARM",
  );
  const pendingLabCount = incidents.filter(
    (i) => i.labSyncStatus === "ENQUEUED",
  ).length;
  const totalLoggedActions = incidents.reduce(
    (sum, i) => sum + (i.treatmentActionCount ?? i.treatmentActions?.length ?? 0),
    0,
  );

  const readingsByCode = new Map<string, PublicParameterReadingDto>(
    (stationOverview?.latestReadings ?? []).map((r) => [r.parameterCode, r]),
  );
  const extraReadings = (stationOverview?.latestReadings ?? []).filter(
    (r) => !CORE_TELEMETRY_META.some((m) => m.code === r.parameterCode),
  );

  const activeSeries = (stationOverview?.trends?.parameterSeries ?? []).find(
    (s) => s.parameterCode === selectedParam,
  );
  const trendChartData = (activeSeries?.points ?? []).map((pt) => {
    const d = new Date(pt.recordedAt);
    return {
      time: Number.isNaN(d.getTime())
        ? ""
        : d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      value: Number(pt.value),
    };
  });

  const confidencePct = activeIncident
    ? Math.round(
        activeIncident.confidenceScore <= 1
          ? activeIncident.confidenceScore * 100
          : activeIncident.confidenceScore,
      )
    : null;

  const feedbackBanner = feedback && (
    <div
      className={`flex items-center justify-between rounded-lg px-3.5 py-2.5 text-xs font-medium ${
        feedback.type === "success"
          ? "bg-[#E7F6EE] text-[#0D4A2B]"
          : "bg-[#FDE8E6] text-[#7F1D1D]"
      }`}
    >
      <span>{feedback.text}</span>
      <button
        type="button"
        onClick={() => setFeedback(null)}
        className="text-xs underline cursor-pointer"
      >
        Dismiss
      </button>
    </div>
  );

  // -------------------------------------------------------------------------
  // 1. HOME — Shift Overview
  // -------------------------------------------------------------------------
  if (section === "home") {
    const topAlert = openIncidents[0] ?? null;
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Shift Overview
          </h1>
          <button
            type="button"
            onClick={() => void fetchIncidents()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {feedbackBanner}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Monitored Stations</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {stations.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Open Warnings</p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-telemetry ${
                openIncidents.length > 0 ? "text-[#BA1A1A]" : "text-[#1B7F4C]"
              }`}
            >
              {openIncidents.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Pending Lab Tests</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {pendingLabCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Actions Logged</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {totalLoggedActions}
            </p>
          </div>
        </section>

        {topAlert && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FDE8E6] bg-[#FFF0E3]/70 p-5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-[#BA1A1A] px-2 py-0.5 text-[11px] font-semibold text-[#FFFFFF]">
                  {topAlert.riskLevel}
                </span>
                <span className="text-xs font-semibold text-[#0A0A0A]">
                  {topAlert.stationName}
                </span>
                <span className="font-mono text-[11px] text-[#525866]">
                  {topAlert.stationCode}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[#525866]">
                {topAlert.plainLanguageSummary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedId(topAlert.incidentId);
                onSectionChange?.("alerts");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer"
            >
              Inspect Alert
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Station Health
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stations.map((st) => {
              const banner = getSafetyBannerStyle(st.safetyBanner);
              return (
                <button
                  key={st.stationId}
                  type="button"
                  onClick={() => {
                    setParamStationId(st.stationId);
                    onSectionChange?.("parameters");
                  }}
                  className="flex flex-col justify-between rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4 text-left hover:border-[#006689] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${banner.bg} ${banner.fg}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${banner.accent}`}
                      />
                      {banner.labelEn}
                    </span>
                    <span className="font-mono text-[11px] text-[#525866]">
                      {st.stationCode}
                    </span>
                  </div>
                  <p className="mt-2.5 text-xs font-semibold text-[#0A0A0A]">
                    {st.name}
                  </p>
                  <p className="mt-1 text-[11px] text-[#525866]">
                    {st.villageOrWard}, {st.district} ·{" "}
                    {formatRelativeTime(st.lastUpdatedAt)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. PARAMETERS — Live Telemetry + Real Drift Trend Chart
  // -------------------------------------------------------------------------
  if (section === "parameters") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-base font-semibold text-[#0A0A0A]">
              Live Parameters
            </h1>
            {stations.length > 0 && (
              <select
                value={activeStationId ?? ""}
                onChange={(e) => setParamStationId(e.target.value)}
                aria-label="Select station"
                className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
              >
                {stations.map((st) => (
                  <option key={st.stationId} value={st.stationId}>
                    {st.name} ({st.stationCode})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
            {(["6H", "12H", "24H"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTrendRange(r)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  trendRange === r
                    ? "bg-[#006689] text-[#FFFFFF]"
                    : "text-[#525866] hover:text-[#0A0A0A]"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {CORE_TELEMETRY_META.map((meta) => {
            const reading = readingsByCode.get(meta.code);
            const status = getTelemetryStatus(reading);
            const ParamIcon = getParameterIcon(meta.code);
            const isSelected = selectedParam === meta.code;
            const bisLabel =
              reading?.bisAcceptableMin !== null &&
              reading?.bisAcceptableMin !== undefined &&
              reading?.bisAcceptableMax !== null &&
              reading?.bisAcceptableMax !== undefined
                ? `BIS ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
                : reading?.bisAcceptableMax !== null &&
                    reading?.bisAcceptableMax !== undefined
                  ? `BIS ≤${reading.bisAcceptableMax}`
                  : meta.bisFallback;

            return (
              <button
                key={meta.code}
                type="button"
                onClick={() => setSelectedParam(meta.code)}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[#006689] bg-[#E3F3FC]/35"
                    : "border-[#E3E7EB] bg-[#FFFFFF] hover:border-[#CBD5E1]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525866]">
                    <ParamIcon className="h-3.5 w-3.5 shrink-0 text-[#006689]" />
                    {meta.label}
                  </span>
                  <span className={`text-[11px] font-semibold ${status.cls}`}>
                    {status.label}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
                  {reading ? Number(reading.value).toFixed(2) : "—"}{" "}
                  <span className="text-xs font-normal text-[#525866]">
                    {reading?.unit ?? meta.defaultUnit}
                  </span>
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#525866] tabular-telemetry">
                  <span>{meta.normalRange}</span>
                  <span className="font-medium text-[#0A0A0A]">{bisLabel}</span>
                </div>
              </button>
            );
          })}

          {extraReadings.map((reading) => {
            const status = getTelemetryStatus(reading);
            const ParamIcon = getParameterIcon(reading.parameterCode);
            const isSelected = selectedParam === reading.parameterCode;
            return (
              <button
                key={reading.parameterCode}
                type="button"
                onClick={() => setSelectedParam(reading.parameterCode)}
                className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? "border-[#006689] bg-[#E3F3FC]/35"
                    : "border-[#E3E7EB] bg-[#FFFFFF] hover:border-[#CBD5E1]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525866]">
                    <ParamIcon className="h-3.5 w-3.5 shrink-0 text-[#006689]" />
                    {formatLabel(reading.parameterCode)}
                  </span>
                  <span className={`text-[11px] font-semibold ${status.cls}`}>
                    {status.label}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
                  {Number(reading.value).toFixed(
                    reading.parameterCode === "TDS" ? 0 : 2,
                  )}{" "}
                  <span className="text-xs font-normal text-[#525866]">
                    {reading.unit}
                  </span>
                </p>
                {reading.bisAcceptableMax !== null && (
                  <p className="mt-2.5 text-[11px] text-[#525866] tabular-telemetry">
                    BIS ≤{reading.bisAcceptableMax} {reading.unit}
                  </p>
                )}
              </button>
            );
          })}
        </section>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Parameter Drift · {formatLabel(selectedParam)} ({trendRange})
            </h2>
            <span className="text-[11px] text-[#525866]">
              {activeSeries?.unit ?? ""}
            </span>
          </div>
          <div className="mt-4 h-[240px]">
            {trendChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendChartData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E3E7EB"
                  />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #E3E7EB",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#006689"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: "#006689" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#525866]">
                No drift data for this window.
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3. TREATMENT LOG — Dedicated Shift Logbook & Field Action Entry
  // -------------------------------------------------------------------------
  if (section === "treatment-log") {
    const actions = activeIncident?.treatmentActions ?? [];
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Shift Treatment Logbook
          </h1>
          {incidents.length > 0 && (
            <select
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            >
              {incidents.map((inc) => (
                <option key={inc.incidentId} value={inc.incidentId}>
                  {inc.stationName} ({inc.riskLevel} · {formatLabel(inc.status)})
                </option>
              ))}
            </select>
          )}
        </div>

        {feedbackBanner}

        {activeIncident && !isClosed ? (
          <form
            onSubmit={(e) => void handleLogAction(e, activeIncident.incidentId)}
            className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-3"
          >
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Log New Treatment / Containment Action
            </h2>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <select
                value={actionCategory}
                onChange={(e) =>
                  setActionCategory(e.target.value as TreatmentActionCategory)
                }
                className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
              >
                {ACTION_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={actionDescription}
                onChange={(e) => setActionDescription(e.target.value)}
                placeholder="e.g. Increased alum dosing by 15% and isolated Tank B outlet valve..."
                className="flex-1 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
              >
                {busyAction === "action" ? "Saving..." : "Log Action"}
              </button>
            </div>
          </form>
        ) : (
          <p className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 text-xs text-[#525866]">
            No open incident selected for logging new shift actions.
          </p>
        )}

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Logged Shift Entries ({actions.length})
          </h2>
          <div className="mt-3 divide-y divide-[#E3E7EB]">
            {actions.length === 0 ? (
              <p className="py-4 text-xs text-[#525866]">
                No treatment or containment actions logged for this incident yet.
              </p>
            ) : (
              actions.map((act) => (
                <div
                  key={act.actionId}
                  className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0 text-xs"
                >
                  <div>
                    <span className="rounded-md bg-[#F2F4F6] px-2 py-0.5 text-[11px] font-medium text-[#0A0A0A]">
                      {formatLabel(act.actionCategory)}
                    </span>
                    <p className="mt-1.5 text-[#0A0A0A]">
                      {act.actionDescription}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                    {formatRelativeTime(act.performedAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 4. ALERTS — Active Warnings & SOP Response
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Active Alerts ({incidents.length})
        </h1>
        <button
          type="button"
          onClick={() => void fetchIncidents()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {feedbackBanner}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
            {loading && incidents.length === 0 ? (
              <p className="p-4 text-xs text-[#525866]">Loading alerts...</p>
            ) : incidents.length === 0 ? (
              <p className="p-4 text-xs text-[#525866]">
                No active contamination alerts.
              </p>
            ) : (
              incidents.map((inc) => {
                const riskStyle = getRiskLevelStyle(inc.riskLevel);
                const isSelected = inc.incidentId === selectedId;
                return (
                  <button
                    key={inc.incidentId}
                    type="button"
                    onClick={() => {
                      setSelectedId(inc.incidentId);
                      setShowResolveForm(false);
                      const params = new URLSearchParams(searchParams.toString());
                      params.set("incident", inc.incidentId);
                      router.replace(`/operator?${params.toString()}`, {
                        scroll: false,
                      });
                    }}
                    className={`w-full p-3.5 text-left transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl ${
                      isSelected ? "bg-[#E3F3FC]/60" : "hover:bg-[#F7F8F8]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#0A0A0A]">
                        {inc.stationName}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${riskStyle.dot}`}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#525866]">
                      <span>
                        {inc.riskLevel} · {formatLabel(inc.status)}
                      </span>
                      <span className="tabular-telemetry">
                        {formatRelativeTime(inc.openedAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <div className="lg:col-span-8">
          {activeIncident ? (
            <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E3E7EB] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getRiskLevelStyle(activeIncident.riskLevel).bg} ${getRiskLevelStyle(activeIncident.riskLevel).fg}`}
                    >
                      {activeIncident.riskLevel}
                    </span>
                    <span className="rounded-md bg-[#F2F4F6] px-2 py-0.5 text-[11px] font-medium text-[#525866]">
                      {activeIncident.verificationStatus === "LAB_CONFIRMED"
                        ? "Lab-Confirmed"
                        : "AI-Predicted"}
                    </span>
                    {activeIncident.isPrioritySite && (
                      <span className="rounded-md bg-[#FDE8E6] px-2 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                        Priority Site
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-base font-semibold text-[#0A0A0A]">
                    {activeIncident.stationName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#525866]">
                    {formatLabel(activeIncident.status)} · Opened{" "}
                    {formatRelativeTime(activeIncident.openedAt)}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-right tabular-telemetry">
                  <div>
                    <p className="text-[11px] text-[#525866]">Time to breach</p>
                    <p className="text-sm font-semibold text-[#C2410C]">
                      {activeIncident.predictedTimeToBreachMinutes !== null
                        ? `${activeIncident.predictedTimeToBreachMinutes} min`
                        : "Immediate"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#525866]">Confidence</p>
                    <p className="text-sm font-semibold text-[#0A0A0A]">
                      {confidencePct !== null ? `${confidencePct}%` : "—"}
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#0A0A0A]">
                {activeIncident.plainLanguageSummary}
              </p>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg bg-[#F7F8F8] p-3.5">
                  <h3 className="text-xs font-semibold text-[#0A0A0A]">
                    Recommended Confirmatory Tests
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#525866]">
                    {(activeIncident.recommendedLabTests ?? []).length > 0 ? (
                      activeIncident.recommendedLabTests.map((t, i) => (
                        <li key={i}>• {t}</li>
                      ))
                    ) : (
                      <li>• Standard BIS IS 10500 confirmatory panel</li>
                    )}
                  </ul>
                </div>

                <div className="rounded-lg bg-[#F7F8F8] p-3.5">
                  <h3 className="text-xs font-semibold text-[#0A0A0A]">
                    Treatment & Containment Steps
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#525866]">
                    {(activeIncident.recommendedActions ?? []).length > 0 ? (
                      activeIncident.recommendedActions.map((a, i) => (
                        <li key={i}>• {a}</li>
                      ))
                    ) : (
                      <li>• Verify coagulant & residual chlorine dosing</li>
                    )}
                  </ul>
                </div>
              </div>

              {!isClosed && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#E3E7EB] pt-4">
                  {activeIncident.status === "OPEN" && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleAcknowledge(activeIncident.incidentId)
                      }
                      className="rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "ack"
                        ? "Acknowledging..."
                        : "Acknowledge Alert"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onSectionChange?.("treatment-log")}
                    className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer"
                  >
                    Log Treatment Action
                  </button>

                  {activeIncident.labSyncStatus === "NOT_REQUESTED" ? (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleRequestLab(activeIncident.incidentId)
                      }
                      className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#006689] hover:bg-[#E3F3FC]/50 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "lab"
                        ? "Requesting..."
                        : "Request Lab Test"}
                    </button>
                  ) : (
                    <span className="rounded-md bg-[#EEEBF7] px-2.5 py-1.5 text-xs font-medium text-[#1C1736]">
                      Lab: {formatLabel(activeIncident.labSyncStatus)}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowResolveForm((s) => !s)}
                    className="ml-auto rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#525866] hover:text-[#0A0A0A] cursor-pointer"
                  >
                    {showResolveForm ? "Cancel" : "Resolve"}
                  </button>
                </div>
              )}

              {showResolveForm && !isClosed && (
                <form
                  onSubmit={(e) =>
                    void handleResolve(e, activeIncident.incidentId)
                  }
                  className="space-y-2.5 rounded-lg bg-[#F7F8F8] p-3.5"
                >
                  <textarea
                    required
                    rows={2}
                    value={resolutionSummary}
                    onChange={(e) => setResolutionSummary(e.target.value)}
                    placeholder="Internal resolution summary..."
                    className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
                  />
                  <textarea
                    required
                    rows={2}
                    value={publicAdvisorySummary}
                    onChange={(e) => setPublicAdvisorySummary(e.target.value)}
                    placeholder="Public advisory summary..."
                    className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "resolve"
                        ? "Resolving..."
                        : "Confirm Resolution"}
                    </button>
                  </div>
                </form>
              )}

              {activeIncident.deepAnalysisEnrichment && (
                <details className="border-t border-[#E3E7EB] pt-3">
                  <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wider text-[#525866]">
                    Root Cause Analysis
                  </summary>
                  <div className="mt-2.5 space-y-2.5">
                    <p className="text-xs leading-relaxed text-[#0A0A0A]">
                      {activeIncident.deepAnalysisEnrichment.enrichedExplanation}
                    </p>
                    {activeIncident.deepAnalysisEnrichment.rootCauseHypotheses
                      .length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {activeIncident.deepAnalysisEnrichment.rootCauseHypotheses.map(
                          (hyp) => {
                            const pct = Math.round(
                              hyp.likelihoodScore <= 1
                                ? hyp.likelihoodScore * 100
                                : hyp.likelihoodScore,
                            );
                            return (
                              <div
                                key={hyp.hypothesisCode}
                                className="rounded-lg bg-[#F7F8F8] p-3 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#0A0A0A]">
                                    {formatLabel(hyp.hypothesisCode)}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#525866] tabular-telemetry">
                                    {pct}%
                                  </span>
                                </div>
                                <p className="mt-1 text-[#525866]">
                                  {hyp.description}
                                </p>
                              </div>
                            );
                          },
                        )}
                      </div>
                    )}
                  </div>
                </details>
              )}
            </section>
          ) : (
            <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-8 text-center text-xs text-[#525866]">
              No active contamination warnings.
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
