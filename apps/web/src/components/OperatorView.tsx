"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  RefreshCw,
  School,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type { TreatmentActionCategory } from "@/lib/enums";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  type IncidentDto,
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

export function OperatorView({ token, refreshTick }: OperatorViewProps) {
  const [incidents, setIncidents] = useState<IncidentDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<IncidentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Forms
  const [ackNote, setAckNote] = useState("");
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

  // Try fetching rich detail for selected incident (for System-2 enrichment & action log)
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
        // Fallback to list item if detail route is not separately exposed
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, incidents, token]);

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

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] px-6 py-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C2E8FF] px-3 py-1 text-xs font-semibold text-[#001E2B]">
            <ShieldAlert className="h-3.5 w-3.5" />
            Plant & Supply Operator Command
          </span>
          <h1 className="mt-1.5 text-xl font-bold text-[#000000]">
            Active Contamination Incidents & Early Warnings
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void fetchIncidents()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#C2E8FF] hover:text-[#001E2B] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Queue
        </button>
      </div>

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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Incident List */}
        <div className="space-y-3 lg:col-span-4">
          {loading && incidents.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 text-center text-sm text-[#44474E]">
              Loading contamination incidents...
            </div>
          ) : incidents.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#1B7F4C]" />
              <p className="mt-2 text-sm font-bold text-[#000000]">
                All Clear — No Active Incidents
              </p>
              <p className="mt-1 text-xs text-[#44474E]">
                Trigger <strong>Monsoon Runoff</strong> or{" "}
                <strong>Chemical Spike</strong> in the simulator bar above to
                test early warning detection.
              </p>
            </div>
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
                  }}
                  className={`w-full rounded-3xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-[#006689] bg-[#FFFFFF] ring-2 ring-[#C2E8FF]"
                      : "border-[#DFE3E7] bg-[#FFFFFF] hover:border-[#006689]/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-[#006689] tabular-telemetry">
                        {inc.stationCode}
                      </span>
                      <h3 className="truncate text-sm font-bold text-[#000000]">
                        {inc.stationName}
                      </h3>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${riskStyle.bg} ${riskStyle.fg}`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${riskStyle.dot}`}
                      />
                      {inc.riskLevel}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-[#F0F4F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#000000]">
                      {formatLabel(inc.status)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        inc.verificationStatus === "LAB_CONFIRMED"
                          ? "bg-[#FFDAD6] text-[#410002]"
                          : "bg-[#E6DEFF] text-[#1C1736]"
                      }`}
                    >
                      {formatLabel(inc.verificationStatus)}
                    </span>
                    {inc.isPrioritySite && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#78350F]">
                        <School className="h-3 w-3" />
                        Priority
                      </span>
                    )}
                  </div>

                  <p className="mt-2 line-clamp-2 text-xs text-[#44474E]">
                    {inc.plainLanguageSummary}
                  </p>
                  <p className="mt-2 text-[11px] text-[#44474E] tabular-telemetry">
                    Opened {formatRelativeTime(inc.openedAt)}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Incident Detail, System-1 Forecast, System-2 Deep Analysis & Operator Actions */}
        <div className="space-y-5 lg:col-span-8">
          {activeIncident ? (
            <>
              {/* System-1 Fast Forecast Card */}
              <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#C2E8FF] px-3 py-0.5 text-xs font-bold text-[#001E2B]">
                        System-1 Fast Forecast
                      </span>
                      {activeIncident.safetyFloorOverrideApplied && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-bold text-[#410002]">
                          <AlertOctagon className="h-3 w-3" />
                          BIS Safety Floor Override
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-xl font-bold text-[#000000]">
                      {activeIncident.stationName}{" "}
                      <span className="text-sm font-medium text-[#006689]">
                        ({activeIncident.stationCode})
                      </span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 tabular-telemetry">
                    <div className="rounded-2xl bg-[#F0F4F7] px-3.5 py-2 text-right">
                      <p className="text-[10px] font-semibold uppercase text-[#44474E]">
                        Confidence
                      </p>
                      <p className="text-base font-bold text-[#000000]">
                        {Math.round(
                          activeIncident.confidenceScore <= 1
                            ? activeIncident.confidenceScore * 100
                            : activeIncident.confidenceScore,
                        )}
                        %
                      </p>
                    </div>
                    {activeIncident.predictedTimeToBreachMinutes !== null && (
                      <div className="rounded-2xl bg-[#FFEDD5] px-3.5 py-2 text-right">
                        <p className="text-[10px] font-semibold uppercase text-[#7C2D12]">
                          Time to Breach
                        </p>
                        <p className="flex items-center gap-1 text-base font-bold text-[#7C2D12]">
                          <Clock className="h-4 w-4" />~
                          {activeIncident.predictedTimeToBreachMinutes} min
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <p className="mt-3 rounded-2xl bg-[#F0F4F7] p-4 text-sm leading-relaxed text-[#000000]">
                  {activeIncident.plainLanguageSummary}
                </p>

                {/* Recommended Actions & Confirmatory Tests */}
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-2xl border border-[#DFE3E7] p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#006689]">
                      Recommended Treatment Steps
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-[#000000]">
                      {(activeIncident.recommendedActions ?? []).map(
                        (act, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#006689]" />
                            <span>{act}</span>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-[#DFE3E7] p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#605A7D]">
                      Recommended Confirmatory Lab Tests
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(activeIncident.recommendedLabTests ?? []).map(
                        (test, idx) => (
                          <span
                            key={idx}
                            className="rounded-full bg-[#E6DEFF] px-3 py-1 text-xs font-semibold text-[#1C1736]"
                          >
                            {test}
                          </span>
                        ),
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Action Toolbar */}
                {!isClosed && (
                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#DFE3E7] pt-4">
                    {activeIncident.status === "OPEN" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={ackNote}
                          onChange={(e) => setAckNote(e.target.value)}
                          placeholder="Optional acknowledgement note..."
                          className="rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleAcknowledge(activeIncident.incidentId)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          {busyAction === "ack"
                            ? "Acknowledging..."
                            : "Acknowledge Alert"}
                        </button>
                      </div>
                    )}

                    {activeIncident.labSyncStatus === "NOT_REQUESTED" && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleRequestLab(activeIncident.incidentId)
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#605A7D] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#4E4968] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        {busyAction === "lab"
                          ? "Enqueuing..."
                          : "Request Lab Verification"}
                      </button>
                    )}

                    {activeIncident.labSyncStatus === "ENQUEUED" && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3.5 py-2 text-xs font-semibold text-[#1C1736]">
                        <FlaskConical className="h-3.5 w-3.5" />
                        Lab Verification Enqueued
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowResolveForm((s) => !s)}
                      className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#006689] bg-[#C2E8FF]/60 px-4 py-2 text-xs font-semibold text-[#001E2B] hover:bg-[#C2E8FF] transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {showResolveForm ? "Cancel Resolution" : "Resolve Incident"}
                    </button>
                  </div>
                )}

                {/* Resolve Incident Inline Form */}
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
                      placeholder="Internal resolution summary (e.g., Flushed distribution line, adjusted alum & chlorine dosing, turbidity restored to 0.8 NTU)..."
                      className="w-full rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                    <textarea
                      required
                      rows={2}
                      value={publicAdvisorySummary}
                      onChange={(e) => setPublicAdvisorySummary(e.target.value)}
                      placeholder="Citizen-safe public advisory summary (published to login-free Public Portal)..."
                      className="w-full rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#000000] outline-none focus:border-[#006689]"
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
              </div>

              {/* System-2 DeepAnalysisEnrichment Card (#E6DEFF Secondary Container Accent) */}
              {activeIncident.deepAnalysisEnrichment && (
                <div className="rounded-3xl border border-[#605A7D]/25 bg-[#E6DEFF]/45 p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-2xl bg-[#605A7D] text-[#FFFFFF]">
                        <BrainCircuit className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#1C1736]">
                          System-2 Deep Analysis Enrichment
                        </p>
                        <p className="text-[11px] text-[#605A7D]">
                          Model:{" "}
                          {activeIncident.deepAnalysisEnrichment.analysisModelTag}{" "}
                          • Confidence:{" "}
                          <span className="tabular-telemetry font-semibold">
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
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-[#1C1736]">
                    {activeIncident.deepAnalysisEnrichment.enrichedExplanation}
                  </p>

                  {activeIncident.deepAnalysisEnrichment
                    .regionalCorrelationSummary && (
                    <p className="mt-2 rounded-2xl bg-[#FFFFFF]/80 px-3.5 py-2.5 text-xs text-[#1C1736]">
                      <strong>Regional Correlation:</strong>{" "}
                      {
                        activeIncident.deepAnalysisEnrichment
                          .regionalCorrelationSummary
                      }
                    </p>
                  )}

                  {/* Root-Cause Hypotheses */}
                  <div className="mt-4 space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#1C1736]">
                      Root-Cause Hypotheses
                    </h3>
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
                                {pct}% likelihood
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#44474E]">
                              {hyp.description}
                            </p>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E6DEFF]">
                              <div
                                className="h-full rounded-full bg-[#605A7D]"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            {hyp.supportingEvidence.length > 0 && (
                              <ul className="mt-2 flex flex-wrap gap-1.5">
                                {hyp.supportingEvidence.map((ev, i) => (
                                  <li
                                    key={i}
                                    className="rounded-full bg-[#F0F4F7] px-2.5 py-0.5 text-[11px] text-[#44474E]"
                                  >
                                    {ev}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>
                </div>
              )}

              {/* Treatment Action Logger */}
              {!isClosed && (
                <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
                  <div className="flex items-center gap-2">
                    <Wrench className="h-4 w-4 text-[#006689]" />
                    <h3 className="text-sm font-bold text-[#000000]">
                      Log Field Treatment or Containment Action
                    </h3>
                  </div>

                  <form
                    onSubmit={(e) =>
                      void handleLogAction(e, activeIncident.incidentId)
                    }
                    className="mt-3 flex flex-col gap-3 sm:flex-row"
                  >
                    <select
                      value={actionCategory}
                      onChange={(e) =>
                        setActionCategory(
                          e.target.value as TreatmentActionCategory,
                        )
                      }
                      className="rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] outline-none focus:border-[#006689]"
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
                      placeholder="Describe dosing adjustment, valve isolation, or intake flushing..."
                      className="flex-1 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs text-[#000000] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                    />

                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="rounded-full bg-[#006689] px-5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === "action" ? "Logging..." : "Log Action"}
                    </button>
                  </form>

                  {activeIncident.treatmentActions &&
                    activeIncident.treatmentActions.length > 0 && (
                      <div className="mt-4 space-y-2 border-t border-[#DFE3E7] pt-4">
                        <p className="text-xs font-bold text-[#44474E]">
                          Logged Field Actions (
                          {activeIncident.treatmentActions.length})
                        </p>
                        {activeIncident.treatmentActions.map((act) => (
                          <div
                            key={act.actionId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F0F4F7] px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <span className="mr-2 rounded-full bg-[#C2E8FF] px-2 py-0.5 text-[10px] font-bold text-[#001E2B]">
                                {formatLabel(act.actionCategory)}
                              </span>
                              <span className="text-[#000000]">
                                {act.actionDescription}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#44474E] tabular-telemetry">
                              {formatRelativeTime(act.performedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center text-sm text-[#44474E]">
              Select an incident from the queue to inspect forecasts and log
              treatment actions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
