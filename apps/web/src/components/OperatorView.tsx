"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  RefreshCw,
  School,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { TreatmentActionCategory } from "@/lib/enums";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  type IncidentDto,
  type PublicParameterReadingDto,
  type PublicStationCardDto,
  type PublicStationOverviewDto,
} from "./types";

interface OperatorViewProps {
  token: string;
  refreshTick: number;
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
  code: string;
  label: string;
  defaultUnit: string;
  bisFallback: string;
  normalRange: string;
}> = [
  {
    code: "PH",
    label: "pH Level",
    defaultUnit: "pH",
    bisFallback: "BIS: 6.5–8.5",
    normalRange: "Normal: 7.1–7.5",
  },
  {
    code: "TURBIDITY",
    label: "Turbidity",
    defaultUnit: "NTU",
    bisFallback: "BIS: ≤1.0 (5.0)",
    normalRange: "Normal: 0.8–1.8",
  },
  {
    code: "DISSOLVED_OXYGEN",
    label: "Dissolved Oxygen",
    defaultUnit: "mg/L",
    bisFallback: "BIS: ≥5.0 mg/L",
    normalRange: "Normal: 5.8–6.8",
  },
  {
    code: "TEMPERATURE",
    label: "Temperature",
    defaultUnit: "°C",
    bisFallback: "Seasonal OK",
    normalRange: "Normal: 19–24 °C",
  },
];

function getTelemetryBadge(reading?: PublicParameterReadingDto): {
  bg: string;
  fg: string;
  label: string;
} {
  if (!reading) {
    return { bg: "bg-[#F0F4F7]", fg: "text-[#44474E]", label: "Awaiting" };
  }
  switch (reading.bisComplianceStatus) {
    case "EXCEEDS_PERMISSIBLE":
      return { bg: "bg-[#FFDAD6]", fg: "text-[#410002]", label: "Exceeds BIS" };
    case "WITHIN_PERMISSIBLE":
      return { bg: "bg-[#FFEDD5]", fg: "text-[#7C2D12]", label: "High Shift" };
    case "WITHIN_ACCEPTABLE":
      return { bg: "bg-[#D8F3E5]", fg: "text-[#0D4A2B]", label: "Normal" };
    default:
      return { bg: "bg-[#FEF3C7]", fg: "text-[#78350F]", label: "Watch" };
  }
}

export function OperatorView({ token, refreshTick }: OperatorViewProps) {
  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<IncidentDto | null>(null);
  const [stations, setStations] = useState<PublicStationCardDto[]>([]);
  const [fallbackStationId, setFallbackStationId] = useState<string | null>(
    null,
  );
  const [stationOverview, setStationOverview] =
    useState<PublicStationOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Forms
  const [ackNote, setAckNote] = useState("");
  const [showActionForm, setShowActionForm] = useState(false);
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
        text:
          err instanceof Error
            ? err.message
            : "Failed to load contamination incidents",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchIncidents();
  }, [fetchIncidents, refreshTick]);

  // Fetch rich incident detail (System-2 enrichment & logged actions)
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

  // Always load monitored stations so live telemetry KPIs populate even with 0 incidents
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
          setFallbackStationId((prev) =>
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

  // Fetch live station telemetry for the 4-card KPI strip
  const activeStationId = selectedDetail?.stationId ?? fallbackStationId;
  useEffect(() => {
    if (!activeStationId) {
      setStationOverview(null);
      return;
    }
    let cancelled = false;
    apiFetch<PublicStationOverviewDto>(
      `/api/v1/public/stations/${activeStationId}?preferredLanguage=EN`,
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
  }, [activeStationId, refreshTick]);

  async function handleAcknowledge(incidentId: string) {
    setBusyAction("ack");
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/incidents/${incidentId}/acknowledge`,
        {
          method: "POST",
          body: JSON.stringify({
            acknowledgementNote:
              ackNote.trim() ||
              "Operator acknowledged alert and initiated intake verification.",
          }),
        },
        token,
      );
      setAckNote("");
      setFeedback({
        type: "success",
        text: "Incident acknowledged. Status updated to ACKNOWLEDGED.",
      });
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
      setShowActionForm(false);
      setFeedback({
        type: "success",
        text: "Treatment / containment action logged to incident timeline.",
      });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to log treatment action",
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
      setFeedback({
        type: "success",
        text: "Confirmatory BIS IS 10500 lab verification enqueued for District Lab.",
      });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to request lab verification",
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
      setFeedback({
        type: "success",
        text: "Incident resolved and sanitized public advisory published.",
      });
      await fetchIncidents();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to resolve incident",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const activeIncident = selectedDetail;
  const isClosed =
    activeIncident?.status === "RESOLVED" ||
    activeIncident?.status === "CLOSED_FALSE_ALARM";
  const openWarningCount = incidents.filter(
    (i) => i.status !== "RESOLVED" && i.status !== "CLOSED_FALSE_ALARM",
  ).length;

  const readingsByCode = new Map<string, PublicParameterReadingDto>(
    (stationOverview?.latestReadings ?? []).map((r) => [r.parameterCode, r]),
  );

  const confidencePct = activeIncident
    ? Math.round(
        activeIncident.confidenceScore <= 1
          ? activeIncident.confidenceScore * 100
          : activeIncident.confidenceScore,
      )
    : null;

  return (
    <div className="space-y-6">
      {/* Stitch Top Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE3E7] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#000000]">
              Plant & Supply Operator Dashboard
            </h1>
            {(activeIncident?.stationCode || stationOverview?.stationCode) && (
              <span className="rounded-full bg-[#F0F4F7] px-3 py-1 font-mono text-xs font-medium text-[#44474E]">
                {activeIncident?.stationCode ?? stationOverview?.stationCode}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#44474E]">
            {activeIncident
              ? `${activeIncident.stationName} · Last update ${formatRelativeTime(activeIncident.updatedAt)}`
              : stationOverview
                ? `${stationOverview.stationName} · Validated ${formatRelativeTime(stationOverview.lastValidatedAt)}`
                : "Live WQMS telemetry, AI-predicted contamination risks, and SOP treatment steps"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D8F3E5] px-3 py-1.5 text-xs font-semibold text-[#0D4A2B]">
            <span className="h-2 w-2 rounded-full bg-[#1B7F4C]" />
            Probe Stream Live
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold tabular-telemetry ${
              openWarningCount > 0
                ? "bg-[#FFEDD5] text-[#7C2D12]"
                : "bg-[#F0F4F7] text-[#44474E]"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                openWarningCount > 0 ? "bg-[#C2410C]" : "bg-[#94A3B8]"
              }`}
            />
            {openWarningCount} Active AI Warning
            {openWarningCount === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            onClick={() => void fetchIncidents()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#C2E8FF]/60 hover:text-[#001E2B] transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </header>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "success"
              ? "border-[#D8F3E5] bg-[#D8F3E5] text-[#0D4A2B]"
              : "border-[#FFDAD6] bg-[#FFDAD6] text-[#410002]"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-full px-2 py-0.5 hover:bg-black/5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Card Live Telemetry KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CORE_TELEMETRY_META.map((meta) => {
          const reading = readingsByCode.get(meta.code);
          const badge = getTelemetryBadge(reading);
          const bisLabel =
            reading?.bisAcceptableMin !== null &&
            reading?.bisAcceptableMin !== undefined &&
            reading?.bisAcceptableMax !== null &&
            reading?.bisAcceptableMax !== undefined
              ? `BIS: ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
              : reading?.bisAcceptableMax !== null &&
                  reading?.bisAcceptableMax !== undefined
                ? `BIS: ≤${reading.bisAcceptableMax}${
                    reading.bisPermissibleMax
                      ? ` (${reading.bisPermissibleMax})`
                      : ""
                  }`
                : meta.bisFallback;

          return (
            <div
              key={meta.code}
              className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#000000]">
                  {meta.label}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.bg} ${badge.fg}`}
                >
                  {badge.label}
                </span>
              </div>

              <div className="mt-3 flex items-baseline gap-1.5 tabular-telemetry">
                <span className="font-display text-3xl font-bold text-[#000000]">
                  {reading ? Number(reading.value).toFixed(2) : "—"}
                </span>
                <span className="text-xs font-medium text-[#44474E]">
                  {reading?.unit ?? meta.defaultUnit}
                </span>
              </div>

              <div className="mt-3.5 flex items-center justify-between gap-2 rounded-full bg-[#F0F4F7] px-3 py-1.5 text-[11px] tabular-telemetry">
                <span className="text-[#44474E]">{meta.normalRange}</span>
                <span className="font-semibold text-[#000000]">{bisLabel}</span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Main 8/4 Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Cols: Active AI-Predicted Warning + SOP + System-2 Enrichment */}
        <div className="space-y-6 lg:col-span-8">
          {activeIncident ? (
            <>
              <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
                {/* Top Warning Badges + Time to Breach & Confidence Tiles */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3 py-1 text-xs font-semibold text-[#1C1736]">
                        <Sparkles className="h-3.5 w-3.5" />
                        {activeIncident.verificationStatus === "LAB_CONFIRMED"
                          ? "Lab-Confirmed Contamination"
                          : "AI-Predicted Contamination Risk"}
                      </span>
                      <span className="font-mono text-xs text-[#44474E]">
                        {activeIncident.stationCode}
                      </span>
                      {activeIncident.isPrioritySite && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-xs font-bold text-[#410002]">
                          <School className="h-3 w-3" />
                          Priority Site
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-xl font-bold tracking-tight text-[#000000]">
                      {activeIncident.stationName}
                    </h2>
                    <p className="text-xs text-[#44474E]">
                      Status:{" "}
                      <strong className="text-[#000000]">
                        {formatLabel(activeIncident.status)}
                      </strong>{" "}
                      · Risk:{" "}
                      <strong className="text-[#000000]">
                        {activeIncident.riskLevel}
                      </strong>{" "}
                      · Opened {formatRelativeTime(activeIncident.openedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="rounded-2xl bg-[#FFEDD5] px-4 py-2.5 text-center">
                      <p className="text-[11px] font-semibold text-[#7C2D12]">
                        Time to Breach
                      </p>
                      <p className="mt-0.5 font-display text-lg font-bold text-[#7C2D12] tabular-telemetry">
                        {activeIncident.predictedTimeToBreachMinutes !== null
                          ? `${activeIncident.predictedTimeToBreachMinutes} min`
                          : "Immediate"}
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#E6DEFF] px-4 py-2.5 text-center">
                      <p className="text-[11px] font-semibold text-[#1C1736]">
                        Confidence
                      </p>
                      <p className="mt-0.5 font-display text-lg font-bold text-[#1C1736] tabular-telemetry">
                        {confidencePct !== null ? `${confidencePct}%` : "—"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Plain-Language Shift Explanation */}
                <div className="mt-5 rounded-2xl bg-[#F0F4F7] p-4">
                  <p className="text-xs font-bold text-[#000000]">
                    Plain-Language Shift Explanation
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#000000]">
                    {activeIncident.plainLanguageSummary}
                  </p>
                </div>

                {/* Recommended Confirmatory Tests + Immediate Treatment & Containment */}
                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] p-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#000000]">
                      <FlaskConical className="h-4 w-4 text-[#605A7D]" />
                      Recommended Confirmatory Tests
                    </div>
                    <ul className="mt-3 space-y-2 text-xs text-[#44474E]">
                      {(activeIncident.recommendedLabTests ?? []).length > 0 ? (
                        activeIncident.recommendedLabTests.map((t, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#605A7D]" />
                            <span>{t}</span>
                          </li>
                        ))
                      ) : (
                        <li>Standard BIS IS 10500 confirmatory panel</li>
                      )}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] p-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#000000]">
                      <Wrench className="h-4 w-4 text-[#006689]" />
                      Immediate Treatment & Containment
                    </div>
                    <ul className="mt-3 space-y-2 text-xs text-[#44474E]">
                      {(activeIncident.recommendedActions ?? []).length > 0 ? (
                        activeIncident.recommendedActions.map((a, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#006689]" />
                            <span>{a}</span>
                          </li>
                        ))
                      ) : (
                        <li>Verify coagulant & residual chlorine dosing</li>
                      )}
                    </ul>
                  </div>
                </div>

                {/* Primary M3 Expressive Action Row */}
                {!isClosed && (
                  <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-[#DFE3E7] pt-5">
                    {activeIncident.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleAcknowledge(activeIncident.incidentId)
                        }
                        className="inline-flex items-center gap-2 rounded-full bg-[#006689] px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        {busyAction === "ack"
                          ? "Acknowledging..."
                          : "Acknowledge Alert"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowActionForm((s) => !s)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#C2E8FF] px-5 py-2.5 text-xs font-semibold text-[#001E2B] hover:bg-[#a9dcfb] transition-colors cursor-pointer"
                    >
                      <Wrench className="h-4 w-4" />
                      {showActionForm
                        ? "Hide Action Form"
                        : "Log Containment Action"}
                    </button>

                    {activeIncident.labSyncStatus === "NOT_REQUESTED" ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleRequestLab(activeIncident.incidentId)
                        }
                        className="inline-flex items-center gap-2 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-5 py-2.5 text-xs font-semibold text-[#006689] hover:bg-[#F0F4F7] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <FlaskConical className="h-4 w-4" />
                        {busyAction === "lab"
                          ? "Enqueuing..."
                          : "Request Lab Testing"}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-4 py-2 text-xs font-semibold text-[#1C1736]">
                        <FlaskConical className="h-3.5 w-3.5" />
                        Lab Testing {formatLabel(activeIncident.labSyncStatus)}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowResolveForm((s) => !s)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#D8F3E5] hover:text-[#0D4A2B] transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {showResolveForm ? "Cancel" : "Resolve Incident"}
                    </button>
                  </div>
                )}

                {/* Inline Containment Action Form */}
                {showActionForm && !isClosed && (
                  <form
                    onSubmit={(e) =>
                      void handleLogAction(e, activeIncident.incidentId)
                    }
                    className="mt-4 flex flex-col gap-3 rounded-2xl border border-[#C2E8FF] bg-[#F0F4F7] p-4 sm:flex-row"
                  >
                    <select
                      value={actionCategory}
                      onChange={(e) =>
                        setActionCategory(
                          e.target.value as TreatmentActionCategory,
                        )
                      }
                      className="rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] outline-none focus:border-[#006689]"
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
                      placeholder="Describe alum dosing adjustment, gate diversion, or chlorination..."
                      className="flex-1 rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="rounded-full bg-[#006689] px-5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "action" ? "Saving..." : "Save Action"}
                    </button>
                  </form>
                )}

                {/* Inline Resolve Incident Form */}
                {showResolveForm && !isClosed && (
                  <form
                    onSubmit={(e) =>
                      void handleResolve(e, activeIncident.incidentId)
                    }
                    className="mt-4 space-y-3 rounded-2xl border border-[#C2E8FF] bg-[#F0F4F7] p-4"
                  >
                    <h4 className="text-xs font-bold text-[#001E2B]">
                      Resolve Incident & Publish Citizen Advisory Summary
                    </h4>
                    <textarea
                      required
                      rows={2}
                      value={resolutionSummary}
                      onChange={(e) => setResolutionSummary(e.target.value)}
                      placeholder="Internal resolution summary..."
                      className="w-full rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                    <textarea
                      required
                      rows={2}
                      value={publicAdvisorySummary}
                      onChange={(e) => setPublicAdvisorySummary(e.target.value)}
                      placeholder="Citizen-safe public advisory summary..."
                      className="w-full rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busyAction !== null}
                        className="rounded-full bg-[#006689] px-5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === "resolve"
                          ? "Resolving..."
                          : "Confirm Resolution"}
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* System-2 DeepAnalysisEnrichment Card */}
              {activeIncident.deepAnalysisEnrichment && (
                <section className="rounded-3xl border border-[#605A7D]/25 bg-[#E6DEFF]/40 p-6">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#605A7D] text-[#FFFFFF]">
                      <BrainCircuit className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#1C1736]">
                        System-2 Deep Analysis Enrichment
                      </p>
                      <p className="text-xs text-[#605A7D]">
                        {activeIncident.deepAnalysisEnrichment.analysisModelTag}{" "}
                        · Confidence{" "}
                        <span className="font-semibold tabular-telemetry">
                          {Math.round(
                            activeIncident.deepAnalysisEnrichment
                              .analysisConfidence <= 1
                              ? activeIncident.deepAnalysisEnrichment
                                  .analysisConfidence * 100
                              : activeIncident.deepAnalysisEnrichment
                                  .analysisConfidence,
                          )}
                          %
                        </span>
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#1C1736]">
                    {activeIncident.deepAnalysisEnrichment.enrichedExplanation}
                  </p>
                  {activeIncident.deepAnalysisEnrichment.rootCauseHypotheses
                    .length > 0 && (
                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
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
                              className="rounded-2xl border border-[#605A7D]/20 bg-[#FFFFFF] p-4"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#1C1736]">
                                  {formatLabel(hyp.hypothesisCode)}
                                </span>
                                <span className="rounded-full bg-[#E6DEFF] px-2.5 py-0.5 text-[11px] font-bold text-[#1C1736] tabular-telemetry">
                                  {pct}%
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#44474E]">
                                {hyp.description}
                              </p>
                            </div>
                          );
                        },
                      )}
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-10 text-center">
              <CheckCircle2 className="mx-auto h-9 w-9 text-[#1B7F4C]" />
              <p className="mt-3 font-display text-base font-bold text-[#000000]">
                All Clear — No Active Contamination Warnings
              </p>
              <p className="mt-1 text-xs text-[#44474E]">
                Use the <strong>Live Demo Simulator</strong> to trigger{" "}
                <em>Monsoon Runoff</em> or <em>Chemical Spike</em> and inspect
                live early-warning forecasts.
              </p>
              {stations.length > 0 && (
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                  {stations.slice(0, 4).map((st) => (
                    <button
                      key={st.stationId}
                      type="button"
                      onClick={() => setFallbackStationId(st.stationId)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        st.stationId === activeStationId
                          ? "bg-[#006689] text-[#FFFFFF]"
                          : "bg-[#F0F4F7] text-[#44474E] hover:bg-[#C2E8FF]/60"
                      }`}
                    >
                      {st.stationCode}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right 4 Cols: Assigned Stations / Active Queue + Recent Shift Activity */}
        <div className="space-y-6 lg:col-span-4">
          {/* Active Incidents Queue Card */}
          <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#000000]">
                Assigned Incidents ({incidents.length})
              </h3>
              <span className="text-xs text-[#44474E]">Select to inspect</span>
            </div>

            <div className="mt-3 space-y-2.5">
              {loading && incidents.length === 0 ? (
                <p className="rounded-2xl bg-[#F0F4F7] p-4 text-center text-xs text-[#44474E]">
                  Loading incidents...
                </p>
              ) : incidents.length === 0 ? (
                <p className="rounded-2xl bg-[#F0F4F7] p-4 text-center text-xs text-[#44474E]">
                  All assigned stations operating within BIS limits.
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
                        setShowActionForm(false);
                      }}
                      className={`w-full rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "border-[#006689] bg-[#C2E8FF]/25"
                          : "border-[#DFE3E7] bg-[#F7F8F8] hover:bg-[#F0F4F7]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-[#000000]">
                          {inc.stationName}
                        </span>
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${riskStyle.dot}`}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#44474E]">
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
          </section>

          {/* Recent Shift Activity */}
          <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#006689]" />
              <h3 className="font-display text-sm font-bold text-[#000000]">
                Recent Shift Activity
              </h3>
            </div>

            <div className="mt-3 space-y-2.5">
              {activeIncident?.treatmentActions &&
              activeIncident.treatmentActions.length > 0 ? (
                activeIncident.treatmentActions.map((act) => (
                  <div
                    key={act.actionId}
                    className="rounded-2xl bg-[#F0F4F7] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#000000]">
                        {formatLabel(act.actionCategory)}
                      </p>
                      <span className="shrink-0 text-[11px] text-[#44474E] tabular-telemetry">
                        {formatRelativeTime(act.performedAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#44474E]">
                      {act.actionDescription}
                    </p>
                  </div>
                ))
              ) : (
                <p className="rounded-2xl bg-[#F0F4F7] p-4 text-xs text-[#44474E]">
                  No containment actions logged for this shift yet. Click{" "}
                  <strong>Log Containment Action</strong> to record dosing or
                  valve isolation steps.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
