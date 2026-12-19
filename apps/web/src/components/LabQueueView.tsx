"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Plus,
  RefreshCw,
  School,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type { LabVerdict } from "@/lib/enums";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getRiskLevelStyle,
  type LabQueueItemDto,
} from "./types";

interface LabQueueViewProps {
  token: string;
  refreshTick: number;
}

interface ParameterRow {
  parameterName: string;
  measuredValue: string;
  unit: string;
  bisAcceptableLimit: string;
  bisPermissibleLimit: string;
}

const DEFAULT_BIS_ROWS: ParameterRow[] = [
  {
    parameterName: "Turbidity",
    measuredValue: "7.4",
    unit: "NTU",
    bisAcceptableLimit: "1",
    bisPermissibleLimit: "5",
  },
  {
    parameterName: "pH",
    measuredValue: "6.1",
    unit: "pH",
    bisAcceptableLimit: "6.5",
    bisPermissibleLimit: "8.5",
  },
  {
    parameterName: "Residual Free Chlorine",
    measuredValue: "0.05",
    unit: "mg/L",
    bisAcceptableLimit: "0.2",
    bisPermissibleLimit: "1.0",
  },
];

export function LabQueueView({ token, refreshTick }: LabQueueViewProps) {
  const [queue, setQueue] = useState<LabQueueItemDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Outcome Form State
  const [verdict, setVerdict] = useState<LabVerdict>("LAB_CONFIRMED");
  const [labReferenceNumber, setLabReferenceNumber] = useState(
    `BIS-LAB-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
  );
  const [summaryNotes, setSummaryNotes] = useState("");
  const [paramRows, setParamRows] = useState<ParameterRow[]>(DEFAULT_BIS_ROWS);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<
        LabQueueItemDto[] | { queue?: LabQueueItemDto[]; requests?: LabQueueItemDto[] }
      >("/api/v1/lab/queue", {}, token);
      const list = (
        Array.isArray(res) ? res : (res.queue ?? res.requests ?? [])
      ).map((item) => ({
        ...item,
        requestId: item.requestId ?? item.id ?? "",
      }));
      setQueue(list);
      if (list.length > 0) {
        setSelectedId((prev) =>
          prev && list.some((q) => q.requestId === prev)
            ? prev
            : list[0].requestId,
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to load lab verification queue",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue, refreshTick]);

  const selectedRequest =
    queue.find((q) => q.requestId === selectedId) ?? null;

  function updateRow(idx: number, field: keyof ParameterRow, value: string) {
    setParamRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  }

  function addRow() {
    setParamRows((prev) => [
      ...prev,
      {
        parameterName: "",
        measuredValue: "",
        unit: "mg/L",
        bisAcceptableLimit: "",
        bisPermissibleLimit: "",
      },
    ]);
  }

  function removeRow(idx: number) {
    setParamRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmitOutcome(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRequest) return;

    const parsedParams = paramRows
      .filter((r) => r.parameterName.trim() && r.measuredValue !== "")
      .map((r) => ({
        parameterName: r.parameterName.trim(),
        measuredValue: Number(r.measuredValue),
        unit: r.unit.trim() || "mg/L",
        bisAcceptableLimit: Number(r.bisAcceptableLimit || 0),
        ...(r.bisPermissibleLimit !== ""
          ? { bisPermissibleLimit: Number(r.bisPermissibleLimit) }
          : {}),
      }));

    if (parsedParams.length === 0) {
      setFeedback({
        type: "error",
        text: "Please enter at least one BIS IS 10500 parameter measurement.",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/lab/requests/${selectedRequest.requestId}/outcome`,
        {
          method: "POST",
          body: JSON.stringify({
            verdict,
            labReferenceNumber: labReferenceNumber.trim(),
            summaryNotes:
              summaryNotes.trim() ||
              (verdict === "LAB_CONFIRMED"
                ? "BIS IS 10500 confirmatory analysis verified contamination exceedance."
                : "Confirmatory sample within BIS IS 10500 acceptable limits; closed as false alarm."),
            parameterResults: parsedParams,
          }),
        },
        token,
      );
      setSummaryNotes("");
      setLabReferenceNumber(
        `BIS-LAB-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`,
      );
      setFeedback({
        type: "success",
        text: `Formal lab outcome (${formatLabel(verdict)}) recorded & synced to Incident and Public Portal.`,
      });
      await fetchQueue();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to record BIS IS 10500 lab outcome",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] px-6 py-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3 py-1 text-xs font-semibold text-[#1C1736]">
            <FlaskConical className="h-3.5 w-3.5" />
            District / Sub-Divisional Water Testing Lab
          </span>
          <h1 className="mt-1.5 text-xl font-bold text-[#000000]">
            Prioritized BIS IS 10500 Confirmatory Queue
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E6DEFF] hover:text-[#1C1736] transition-colors cursor-pointer"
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
        {/* Left: Prioritized Chemist Queue */}
        <div className="space-y-3 lg:col-span-5">
          {loading && queue.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 text-center text-sm text-[#44474E]">
              Loading prioritized lab requests...
            </div>
          ) : queue.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#1B7F4C]" />
              <p className="mt-2 text-sm font-bold text-[#000000]">
                Lab Queue is Empty
              </p>
              <p className="mt-1 text-xs text-[#44474E]">
                Request lab verification from the <strong>Operator</strong> tab
                or trigger a contamination scenario above.
              </p>
            </div>
          ) : (
            queue.map((req) => {
              const riskStyle = getRiskLevelStyle(req.riskLevel);
              const isSelected = req.requestId === selectedId;
              return (
                <button
                  key={req.requestId}
                  type="button"
                  onClick={() => setSelectedId(req.requestId)}
                  className={`w-full rounded-3xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-[#605A7D] bg-[#FFFFFF] ring-2 ring-[#E6DEFF]"
                      : "border-[#DFE3E7] bg-[#FFFFFF] hover:border-[#605A7D]/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[#006689] px-2.5 py-0.5 text-[10px] font-bold text-[#FFFFFF] tabular-telemetry">
                          Priority {Math.round(req.priorityScore)}
                        </span>
                        {req.isPrioritySite && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[10px] font-bold text-[#78350F]">
                            <School className="h-3 w-3" />
                            School / Anganwadi Priority
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 truncate text-sm font-bold text-[#000000]">
                        {req.stationName}
                      </h3>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${riskStyle.bg} ${riskStyle.fg}`}
                    >
                      {req.riskLevel}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {(req.recommendedTests ?? []).map((t, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-[#E6DEFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1736]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-[#44474E] tabular-telemetry">
                    <span>Status: {formatLabel(req.status)}</span>
                    <span>Flagged {formatRelativeTime(req.flaggedAt)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: BIS IS 10500 Confirmatory Outcome Form */}
        <div className="lg:col-span-7">
          {selectedRequest ? (
            <form
              onSubmit={(e) => void handleSubmitOutcome(e)}
              className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#DFE3E7] pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#605A7D]">
                    Record Formal BIS IS 10500 Verdict
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#000000]">
                    {selectedRequest.stationName}
                  </h2>
                </div>
                <span className="rounded-full bg-[#F0F4F7] px-3 py-1 text-xs font-semibold text-[#44474E]">
                  {formatLabel(selectedRequest.status)}
                </span>
              </div>

              {/* Verdict Segmented Toggle */}
              <div className="mt-5">
                <label className="mb-2 block text-xs font-bold text-[#44474E]">
                  Confirmatory Lab Verdict
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setVerdict("LAB_CONFIRMED")}
                    className={`flex items-center justify-center gap-2 rounded-2xl border p-3.5 text-xs font-bold transition-colors cursor-pointer ${
                      verdict === "LAB_CONFIRMED"
                        ? "border-[#BA1A1A] bg-[#FFDAD6] text-[#410002]"
                        : "border-[#DFE3E7] bg-[#F0F4F7] text-[#44474E]"
                    }`}
                  >
                    <ShieldAlert className="h-4 w-4" />
                    LAB_CONFIRMED (Contamination)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerdict("FALSE_ALARM")}
                    className={`flex items-center justify-center gap-2 rounded-2xl border p-3.5 text-xs font-bold transition-colors cursor-pointer ${
                      verdict === "FALSE_ALARM"
                        ? "border-[#1B7F4C] bg-[#D8F3E5] text-[#0D4A2B]"
                        : "border-[#DFE3E7] bg-[#F0F4F7] text-[#44474E]"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    FALSE_ALARM (Within BIS Limits)
                  </button>
                </div>
              </div>

              {/* Lab Reference Number */}
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-bold text-[#44474E]">
                  Lab Reference / Report Number
                </label>
                <input
                  type="text"
                  required
                  value={labReferenceNumber}
                  onChange={(e) => setLabReferenceNumber(e.target.value)}
                  className="w-full rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-sm font-medium text-[#000000] tabular-telemetry outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                />
              </div>

              {/* BIS Parameter Results Table */}
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-bold text-[#44474E]">
                    BIS IS 10500 Parameter Measurements
                  </label>
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-full bg-[#C2E8FF] px-3 py-1 text-[11px] font-bold text-[#001E2B] hover:bg-[#006689] hover:text-[#FFFFFF] transition-colors cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add Parameter
                  </button>
                </div>

                <div className="space-y-2">
                  {paramRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center gap-2 rounded-2xl bg-[#F0F4F7] p-2.5"
                    >
                      <input
                        type="text"
                        placeholder="Parameter"
                        value={row.parameterName}
                        onChange={(e) =>
                          updateRow(idx, "parameterName", e.target.value)
                        }
                        className="col-span-4 rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#000000] outline-none focus:border-[#006689]"
                      />
                      <input
                        type="number"
                        step="any"
                        placeholder="Measured"
                        value={row.measuredValue}
                        onChange={(e) =>
                          updateRow(idx, "measuredValue", e.target.value)
                        }
                        className="col-span-2 rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#000000] tabular-telemetry outline-none focus:border-[#006689]"
                      />
                      <input
                        type="text"
                        placeholder="Unit"
                        value={row.unit}
                        onChange={(e) => updateRow(idx, "unit", e.target.value)}
                        className="col-span-2 rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#000000] outline-none focus:border-[#006689]"
                      />
                      <input
                        type="number"
                        step="any"
                        placeholder="BIS Acc."
                        value={row.bisAcceptableLimit}
                        onChange={(e) =>
                          updateRow(idx, "bisAcceptableLimit", e.target.value)
                        }
                        className="col-span-2 rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#000000] tabular-telemetry outline-none focus:border-[#006689]"
                      />
                      <div className="col-span-2 flex items-center justify-end gap-1">
                        <input
                          type="number"
                          step="any"
                          placeholder="Perm."
                          value={row.bisPermissibleLimit}
                          onChange={(e) =>
                            updateRow(
                              idx,
                              "bisPermissibleLimit",
                              e.target.value,
                            )
                          }
                          className="w-full rounded-xl border border-[#DFE3E7] bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#000000] tabular-telemetry outline-none focus:border-[#006689]"
                        />
                        {paramRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="rounded-full p-1 text-[#44474E] hover:bg-[#FFDAD6] hover:text-[#410002] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Chemist Notes */}
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-bold text-[#44474E]">
                  Confirmatory Chemist Summary Notes
                </label>
                <textarea
                  rows={3}
                  value={summaryNotes}
                  onChange={(e) => setSummaryNotes(e.target.value)}
                  placeholder="Enter sample condition, BIS IS 10500 testing methodology, and verification observations..."
                  className="w-full rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2.5 text-xs text-[#000000] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                />
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="submit"
                  disabled={
                    submitting || selectedRequest.status === "COMPLETED"
                  }
                  className="inline-flex items-center gap-2 rounded-full bg-[#006689] px-6 py-2.5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FlaskConical className="h-4 w-4" />
                  {submitting
                    ? "Recording Outcome..."
                    : "Submit Formal BIS Lab Outcome"}
                </button>
              </div>
            </form>
          ) : (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center text-sm text-[#44474E]">
              Select a queued verification request to record BIS IS 10500 lab
              results.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
