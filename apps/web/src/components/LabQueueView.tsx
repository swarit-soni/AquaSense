"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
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
    parameterName: "pH",
    measuredValue: "6.35",
    unit: "pH",
    bisAcceptableLimit: "6.5",
    bisPermissibleLimit: "8.5",
    bisHelper: "BIS 6.5–8.5",
  },
  {
    parameterName: "Turbidity (NTU)",
    measuredValue: "5.4",
    unit: "NTU",
    bisAcceptableLimit: "1.0",
    bisPermissibleLimit: "5.0",
    bisHelper: "BIS ≤1.0 (5.0 max)",
  },
  {
    parameterName: "Total Coliform (MPN/100mL)",
    measuredValue: "18",
    unit: "MPN/100mL",
    bisAcceptableLimit: "0",
    bisPermissibleLimit: "0",
    bisHelper: "BIS 0 detectable",
  },
  {
    parameterName: "Free Residual Chlorine (mg/L)",
    measuredValue: "0.05",
    unit: "mg/L",
    bisAcceptableLimit: "0.2",
    bisPermissibleLimit: "1.0",
    bisHelper: "BIS ≥0.2 mg/L",
  },
];

export function LabQueueView({ token, refreshTick }: LabQueueViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestParam = searchParams.get("request");

  const [queue, setQueue] = useState<LabQueueItemDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(requestParam);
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
        text: err instanceof Error ? err.message : "Failed to load lab queue",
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
        bisHelper: "BIS ≤0.5 mg/L",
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
        text: "Enter at least one BIS IS 10500 parameter measurement.",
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
                : "Confirmatory sample within BIS IS 10500 acceptable limits."),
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
        text: `Outcome recorded (${formatLabel(verdict)}).`,
      });
      await fetchQueue();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to record lab outcome",
      });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Confirmatory Queue ({queue.length})
        </h1>
        <button
          type="button"
          onClick={() => void fetchQueue()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Prioritized Queue */}
        <aside className="lg:col-span-5">
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
            {loading && queue.length === 0 ? (
              <p className="p-4 text-xs text-[#525866]">Loading queue...</p>
            ) : queue.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#525866]">
                No pending confirmatory test requests.
              </p>
            ) : (
              queue.map((req) => {
                const riskStyle = getRiskLevelStyle(req.riskLevel);
                const isSelected = req.requestId === selectedId;
                return (
                  <button
                    key={req.requestId}
                    type="button"
                    onClick={() => {
                      setSelectedId(req.requestId);
                      router.replace(
                        `/lab?request=${encodeURIComponent(req.requestId)}`,
                        { scroll: false },
                      );
                    }}
                    className={`w-full p-4 text-left transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl ${
                      isSelected ? "bg-[#E3F3FC]/60" : "hover:bg-[#F7F8F8]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-telemetry ${riskStyle.bg} ${riskStyle.fg}`}
                        >
                          P
                          {Math.max(
                            1,
                            Math.min(3, Math.ceil((100 - req.priorityScore) / 30)),
                          )}{" "}
                          · {req.riskLevel}
                        </span>
                        {req.isPrioritySite && (
                          <span className="rounded-md bg-[#FDE8E6] px-2 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                            Priority Site
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#525866] tabular-telemetry">
                        {formatRelativeTime(req.flaggedAt)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs font-semibold text-[#0A0A0A]">
                      {req.stationName}
                    </p>
                    <p className="mt-1 text-xs text-[#525866]">
                      {(req.recommendedTests ?? []).length > 0
                        ? req.recommendedTests.join(", ")
                        : "Total Coliform MPN, Turbidity, Free Residual Chlorine"}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Formal BIS IS 10500 Outcome Form */}
        <section className="lg:col-span-7">
          {selectedRequest ? (
            <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E7EB] pb-4">
                <div>
                  <h2 className="text-base font-semibold text-[#0A0A0A]">
                    {selectedRequest.stationName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#525866] tabular-telemetry">
                    Flagged {formatRelativeTime(selectedRequest.flaggedAt)} ·{" "}
                    {formatLabel(selectedRequest.status)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={labReferenceNumber}
                    onChange={(e) => setLabReferenceNumber(e.target.value)}
                    aria-label="Lab Reference Number"
                    className="w-36 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-2.5 py-1.5 font-mono text-xs text-[#0A0A0A] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
                  />
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#006689] hover:bg-[#E3F3FC]/50 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Parameter
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {paramRows.map((row, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={row.parameterName}
                        onChange={(e) =>
                          updateRow(idx, "parameterName", e.target.value)
                        }
                        className="w-full bg-transparent text-xs font-medium text-[#0A0A0A] outline-none"
                      />
                      {paramRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          title="Remove parameter"
                          className="text-[#525866] hover:text-[#BA1A1A] cursor-pointer"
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
                      className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0A0A0A] tabular-telemetry outline-none focus:border-[#006689]"
                    />
                    <p className="text-[11px] text-[#525866]">
                      {row.bisHelper ||
                        `BIS ${row.bisAcceptableLimit} ${row.unit}`}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#525866]">
                  Verification Notes
                </label>
                <textarea
                  rows={2}
                  value={summaryNotes}
                  onChange={(e) => setSummaryNotes(e.target.value)}
                  placeholder="Confirmatory test observations..."
                  className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#E3E7EB] pt-4">
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => void submitVerdict("LAB_CONFIRMED")}
                  className="rounded-lg bg-[#BA1A1A] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#991515] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting === "LAB_CONFIRMED"
                    ? "Submitting..."
                    : "Confirm Contamination"}
                </button>
                <button
                  type="button"
                  disabled={submitting !== null}
                  onClick={() => void submitVerdict("FALSE_ALARM")}
                  className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting === "FALSE_ALARM"
                    ? "Submitting..."
                    : "Mark False Alarm"}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-8 text-center text-xs text-[#525866]">
              Select a request from the queue to record BIS IS 10500 results.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
