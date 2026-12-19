"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Plus,
  RefreshCw,
  School,
  ShieldCheck,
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
  bisHelper: string;
}

const DEFAULT_BIS_ROWS: ParameterRow[] = [
  {
    parameterName: "Lab pH Value",
    measuredValue: "6.35",
    unit: "pH",
    bisAcceptableLimit: "6.5",
    bisPermissibleLimit: "8.5",
    bisHelper: "BIS Acceptable: 6.5 – 8.5",
  },
  {
    parameterName: "Lab Turbidity (NTU)",
    measuredValue: "5.4",
    unit: "NTU",
    bisAcceptableLimit: "1.0",
    bisPermissibleLimit: "5.0",
    bisHelper: "BIS Acceptable: 1.0 · Permissible: 5.0 NTU",
  },
  {
    parameterName: "Total Coliform (MPN / 100 mL)",
    measuredValue: "18",
    unit: "MPN/100mL",
    bisAcceptableLimit: "0",
    bisPermissibleLimit: "0",
    bisHelper: "BIS Requirement: Shall not be detectable (0)",
  },
  {
    parameterName: "Free Residual Chlorine (mg/L)",
    measuredValue: "0.05",
    unit: "mg/L",
    bisAcceptableLimit: "0.2",
    bisPermissibleLimit: "1.0",
    bisHelper: "BIS Minimum: 0.2 mg/L (0.5 mg/L viral protection)",
  },
];

export function LabQueueView({ token, refreshTick }: LabQueueViewProps) {
  const [queue, setQueue] = useState<LabQueueItemDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<LabVerdict | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [labReferenceNumber, setLabReferenceNumber] = useState(
    `SMP-DL-${String(Math.floor(1000 + Math.random() * 9000))}`,
  );
  const [summaryNotes, setSummaryNotes] = useState("");
  const [paramRows, setParamRows] = useState<ParameterRow[]>(DEFAULT_BIS_ROWS);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<
        | LabQueueItemDto[]
        | { queue?: LabQueueItemDto[]; requests?: LabQueueItemDto[] }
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
        parameterName: "Ammonia-Nitrogen (mg/L)",
        measuredValue: "0.5",
        unit: "mg/L",
        bisAcceptableLimit: "0.5",
        bisPermissibleLimit: "",
        bisHelper: "BIS Acceptable: 0.5 mg/L",
      },
    ]);
  }

  function removeRow(idx: number) {
    setParamRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function submitVerdict(verdict: LabVerdict) {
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

    setSubmitting(verdict);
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
        `SMP-DL-${String(Math.floor(1000 + Math.random() * 9000))}`,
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
      setSubmitting(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stitch Lab Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE3E7] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#000000]">
            Lab Technician Workspace
          </h1>
          <p className="mt-1 text-xs text-[#44474E]">
            District Water Testing Laboratory · BIS IS 10500:2012 Confirmatory
            Verification Queue
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3.5 py-1.5 text-xs font-semibold text-[#1C1736]">
            <ShieldCheck className="h-3.5 w-3.5" />
            NABL Accredited Protocol
          </span>
          <button
            type="button"
            onClick={() => void fetchQueue()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E6DEFF]/60 transition-colors cursor-pointer"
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

      {/* 5/7 Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 5 Cols: Open Alerts Queue */}
        <section className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-sm font-bold text-[#000000]">
              Open Alerts Queue ({queue.length})
            </h2>
            <span className="text-xs text-[#44474E]">
              Sorted by Risk & Priority
            </span>
          </div>

          {loading && queue.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 text-center text-sm text-[#44474E]">
              Loading prioritized lab requests...
            </div>
          ) : queue.length === 0 ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#1B7F4C]" />
              <p className="mt-2 font-display text-sm font-bold text-[#000000]">
                Lab Queue is Empty
              </p>
              <p className="mt-1 text-xs text-[#44474E]">
                Request lab testing from the <strong>Operator Console</strong>{" "}
                or trigger a contamination scenario in the left rail.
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
                      ? "border-[#006689] bg-[#FFFFFF] ring-2 ring-[#C2E8FF]"
                      : "border-[#DFE3E7] bg-[#FFFFFF] hover:border-[#006689]/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-telemetry ${riskStyle.bg} ${riskStyle.fg}`}
                      >
                        P{Math.max(1, Math.min(3, Math.ceil((100 - req.priorityScore) / 30)))} ·{" "}
                        {req.riskLevel}
                      </span>
                      {req.isPrioritySite && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-bold text-[#410002]">
                          <School className="h-3 w-3" />
                          Priority Site · School
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-[#44474E]">
                      {formatRelativeTime(req.flaggedAt)}
                    </span>
                  </div>

                  <h3 className="mt-2.5 font-display text-sm font-bold text-[#000000]">
                    {req.stationName}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#44474E] tabular-telemetry">
                    Priority Score: {Math.round(req.priorityScore)} ·{" "}
                    {formatLabel(req.status)}
                  </p>

                  {/* Inset Recommended Tests Box */}
                  <div className="mt-3 rounded-2xl bg-[#F0F4F7] p-3">
                    <p className="text-[11px] font-bold text-[#000000]">
                      Recommended Tests:
                    </p>
                    <p className="mt-0.5 text-xs text-[#44474E]">
                      {(req.recommendedTests ?? []).length > 0
                        ? req.recommendedTests.join(", ")
                        : "Total Coliform MPN, Turbidity, Free Residual Chlorine"}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Right 7 Cols: Structured BIS IS 10500:2012 Entry Card */}
        <section className="lg:col-span-7">
          {selectedRequest ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DFE3E7] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#E6DEFF] px-3 py-0.5 text-xs font-semibold text-[#1C1736]">
                      BIS IS 10500:2012 Entry
                    </span>
                    <input
                      type="text"
                      value={labReferenceNumber}
                      onChange={(e) => setLabReferenceNumber(e.target.value)}
                      aria-label="Sample Reference Number"
                      className="rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-3 py-0.5 font-mono text-xs font-semibold text-[#000000] outline-none focus:border-[#006689]"
                    />
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold text-[#000000]">
                    {selectedRequest.stationName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#44474E] tabular-telemetry">
                    Linked Incident: {selectedRequest.incidentId.slice(0, 12)} ·
                    Flagged {formatRelativeTime(selectedRequest.flaggedAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={addRow}
                  className="inline-flex items-center gap-1 rounded-full bg-[#F0F4F7] px-3 py-1.5 text-xs font-semibold text-[#006689] hover:bg-[#C2E8FF] transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Parameter
                </button>
              </div>

              {/* 2-Column Parameter Input Grid */}
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {paramRows.map((row, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={row.parameterName}
                        onChange={(e) =>
                          updateRow(idx, "parameterName", e.target.value)
                        }
                        className="w-full bg-transparent text-xs font-bold text-[#000000] outline-none"
                      />
                      {paramRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          title="Remove parameter"
                          className="text-[#44474E] hover:text-[#BA1A1A] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="any"
                      value={row.measuredValue}
                      onChange={(e) =>
                        updateRow(idx, "measuredValue", e.target.value)
                      }
                      className="w-full rounded-xl border border-[#DFE3E7] bg-[#F0F4F7] px-3.5 py-2.5 text-sm font-semibold text-[#000000] tabular-telemetry outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                    />
                    <p className="text-[11px] text-[#44474E]">
                      {row.bisHelper ||
                        `BIS Limit: ${row.bisAcceptableLimit} ${row.unit}`}
                    </p>
                  </div>
                ))}
              </div>

              {/* Chemist Verification Notes */}
              <div className="mt-5">
                <label className="mb-1.5 block text-xs font-bold text-[#000000]">
                  Chemist Verification Notes
                </label>
                <textarea
                  rows={3}
                  value={summaryNotes}
                  onChange={(e) => setSummaryNotes(e.target.value)}
                  placeholder="Enter formal confirmatory observations, basin isolation recommendation, or false-alarm rationale..."
                  className="w-full rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-3 text-xs text-[#000000] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                />
              </div>

              {/* Formal BIS IS 10500 Classification Footer */}
              <div className="mt-5 rounded-2xl bg-[#F0F4F7] p-4">
                <p className="text-xs font-bold text-[#000000]">
                  Formal BIS IS 10500 Classification
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => void submitVerdict("LAB_CONFIRMED")}
                    className="inline-flex items-center gap-2 rounded-full border border-[#BA1A1A]/40 bg-[#FFDAD6] px-5 py-2.5 text-xs font-bold text-[#410002] hover:bg-[#fcc7c1] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <AlertCircle className="h-4 w-4 text-[#BA1A1A]" />
                    {submitting === "LAB_CONFIRMED"
                      ? "Submitting..."
                      : "Classify as Lab-Confirmed Contamination"}
                  </button>

                  <button
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => void submitVerdict("FALSE_ALARM")}
                    className="inline-flex items-center gap-2 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-5 py-2.5 text-xs font-bold text-[#006689] hover:bg-[#C2E8FF]/50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FlaskConical className="h-4 w-4" />
                    {submitting === "FALSE_ALARM"
                      ? "Submitting..."
                      : "Mark as False Alarm"}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-10 text-center text-sm text-[#44474E]">
              Select a queued station alert on the left to record formal BIS IS
              10500:2012 confirmatory results.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
