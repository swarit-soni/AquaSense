"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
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

export function OperatorView({ token, refreshTick }: OperatorViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const incidentParam = searchParams.get("incident");

  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(incidentParam);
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
      setShowActionForm(false);
      setFeedback({ type: "success", text: "Action logged." });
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

  const readingsByCode = new Map<string, PublicParameterReadingDto>(
    (stationOverview?.latestReadings ?? []).map((r) => [r.parameterCode, r]),
  );

  const extraReadings = (stationOverview?.latestReadings ?? []).filter(
    (r) => !CORE_TELEMETRY_META.some((m) => m.code === r.parameterCode),
  );

  const confidencePct = activeIncident
    ? Math.round(
        activeIncident.confidenceScore <= 1
          ? activeIncident.confidenceScore * 100
          : activeIncident.confidenceScore,
      )
    : null;

  return (
    <div className="space-y-5">
      {/* Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            {activeIncident?.stationName ??
              stationOverview?.stationName ??
              "Station Telemetry"}
          </h1>
          {(activeIncident?.stationCode || stationOverview?.stationCode) && (
            <span className="font-mono text-xs text-[#525866]">
              {activeIncident?.stationCode ?? stationOverview?.stationCode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!activeIncident && stations.length > 1 && (
            <select
              value={activeStationId ?? ""}
              onChange={(e) => setFallbackStationId(e.target.value)}
              aria-label="Select station"
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            >
              {stations.map((st) => (
                <option key={st.stationId} value={st.stationId}>
                  {st.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void fetchIncidents()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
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
      )}

      {/* Live Telemetry Strip (Core + Additional Parameters) */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CORE_TELEMETRY_META.map((meta) => {
          const reading = readingsByCode.get(meta.code);
          const status = getTelemetryStatus(reading);
          const bisLabel =
            reading?.bisAcceptableMin !== null &&
            reading?.bisAcceptableMin !== undefined &&
            reading?.bisAcceptableMax !== null &&
            reading?.bisAcceptableMax !== undefined
              ? `BIS ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
              : reading?.bisAcceptableMax !== null &&
                  reading?.bisAcceptableMax !== undefined
                ? `BIS ≤${reading.bisAcceptableMax}${
                    reading.bisPermissibleMax
                      ? ` (${reading.bisPermissibleMax})`
                      : ""
                  }`
                : meta.bisFallback;

          return (
            <div
              key={meta.code}
              className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#525866]">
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
            </div>
          );
        })}

        {extraReadings.map((reading) => {
          const status = getTelemetryStatus(reading);
          return (
            <div
              key={reading.parameterCode}
              className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#525866]">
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
            </div>
          );
        })}
      </section>

      {/* Main Split: Alerts Queue (4) + Active Alert Detail (8) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Alerts List */}
        <aside className="lg:col-span-4">
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
            <div className="flex items-center justify-between px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                Alerts ({incidents.length})
              </h2>
            </div>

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
                      setShowActionForm(false);
                      router.replace(
                        `/operator?incident=${encodeURIComponent(inc.incidentId)}`,
                        { scroll: false },
                      );
                    }}
                    className={`w-full p-3.5 text-left transition-colors cursor-pointer last:rounded-b-xl ${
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

        {/* Active Alert Details & Actions */}
        <div className="space-y-5 lg:col-span-8">
          {activeIncident ? (
            <>
              <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-5">
                {/* Alert Header */}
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
                      <p className="text-[11px] text-[#525866]">
                        Time to breach
                      </p>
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

                {/* Plain-Language Explanation */}
                <p className="text-sm leading-relaxed text-[#0A0A0A]">
                  {activeIncident.plainLanguageSummary}
                </p>

                {/* Recommended Tests & Treatment Steps */}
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

                {/* Operator Actions */}
                {!isClosed && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#E3E7EB] pt-4">
                    {activeIncident.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleAcknowledge(activeIncident.incidentId)
                        }
                        className="rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === "ack"
                          ? "Acknowledging..."
                          : "Acknowledge Alert"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowActionForm((s) => !s)}
                      className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
                    >
                      {showActionForm ? "Close Form" : "Log Action"}
                    </button>

                    {activeIncident.labSyncStatus === "NOT_REQUESTED" ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleRequestLab(activeIncident.incidentId)
                        }
                        className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#006689] hover:bg-[#E3F3FC]/50 transition-colors cursor-pointer disabled:opacity-50"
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
                      className="ml-auto rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#525866] hover:text-[#0A0A0A] transition-colors cursor-pointer"
                    >
                      {showResolveForm ? "Cancel" : "Resolve"}
                    </button>
                  </div>
                )}

                {showActionForm && !isClosed && (
                  <form
                    onSubmit={(e) =>
                      void handleLogAction(e, activeIncident.incidentId)
                    }
                    className="flex flex-col gap-2 rounded-lg bg-[#F7F8F8] p-3.5 sm:flex-row"
                  >
                    <select
                      value={actionCategory}
                      onChange={(e) =>
                        setActionCategory(
                          e.target.value as TreatmentActionCategory,
                        )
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
                      placeholder="Describe treatment or containment action taken..."
                      className="flex-1 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "action" ? "Saving..." : "Save"}
                    </button>
                  </form>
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

                {/* Deep Analysis (collapsible) */}
                {activeIncident.deepAnalysisEnrichment && (
                  <details className="border-t border-[#E3E7EB] pt-3">
                    <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wider text-[#525866]">
                      Root Cause Analysis
                    </summary>
                    <div className="mt-2.5 space-y-2.5">
                      <p className="text-xs leading-relaxed text-[#0A0A0A]">
                        {
                          activeIncident.deepAnalysisEnrichment
                            .enrichedExplanation
                        }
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

                {/* Logged Treatment Actions (collapsible) */}
                {activeIncident.treatmentActions &&
                  activeIncident.treatmentActions.length > 0 && (
                    <details className="border-t border-[#E3E7EB] pt-3">
                      <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wider text-[#525866]">
                        Logged Actions ({activeIncident.treatmentActions.length})
                      </summary>
                      <div className="mt-2.5 divide-y divide-[#E3E7EB]">
                        {activeIncident.treatmentActions.map((act) => (
                          <div
                            key={act.actionId}
                            className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0 text-xs"
                          >
                            <div>
                              <span className="font-medium text-[#0A0A0A]">
                                {formatLabel(act.actionCategory)}
                              </span>
                              <p className="mt-0.5 text-[#525866]">
                                {act.actionDescription}
                              </p>
                            </div>
                            <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                              {formatRelativeTime(act.performedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
              </section>
            </>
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
