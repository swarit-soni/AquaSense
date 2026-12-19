"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Plus, RefreshCw, Trash2 } from "lucide-react";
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
  section?: string;
  onSectionChange?: (section: string) => void;
}

interface ParameterRow {
  parameterName: string;
  measuredValue: string;
  unit: string;
  bisAcceptableLimit: string;
  bisPermissibleLimit: string;
  bisHelper: string;
  mode: "range" | "max" | "min" | "zero";
}

interface CompletedLabRecord {
  labReferenceNumber: string;
  stationName: string;
  verdict: LabVerdict;
  summaryNotes: string;
  completedAt: string;
  parameterCount: number;
}

const DEFAULT_BIS_ROWS: ParameterRow[] = [
  {
    parameterName: "pH",
    measuredValue: "6.35",
    unit: "pH",
    bisAcceptableLimit: "6.5",
    bisPermissibleLimit: "8.5",
    bisHelper: "BIS 6.5–8.5",
    mode: "range",
  },
  {
    parameterName: "Turbidity (NTU)",
    measuredValue: "5.4",
    unit: "NTU",
    bisAcceptableLimit: "1.0",
    bisPermissibleLimit: "5.0",
    bisHelper: "BIS ≤1.0 (5.0 max)",
    mode: "max",
  },
  {
    parameterName: "Total Coliform (MPN/100mL)",
    measuredValue: "18",
    unit: "MPN/100mL",
    bisAcceptableLimit: "0",
    bisPermissibleLimit: "0",
    bisHelper: "BIS 0 detectable",
    mode: "zero",
  },
  {
    parameterName: "Free Residual Chlorine (mg/L)",
    measuredValue: "0.05",
    unit: "mg/L",
    bisAcceptableLimit: "0.2",
    bisPermissibleLimit: "1.0",
    bisHelper: "BIS ≥0.2 mg/L",
    mode: "min",
  },
];

function evaluateBisRow(row: ParameterRow): "pass" | "fail" | "neutral" {
  const val = Number(row.measuredValue);
  if (row.measuredValue === "" || Number.isNaN(val)) return "neutral";
  const acc = Number(row.bisAcceptableLimit);
  const perm = Number(row.bisPermissibleLimit || row.bisAcceptableLimit);
  switch (row.mode) {
    case "range":
      return val >= acc && val <= perm ? "pass" : "fail";
    case "zero":
      return val === 0 ? "pass" : "fail";
    case "min":
      return val >= acc ? "pass" : "fail";
    case "max":
    default:
      return val <= perm ? "pass" : "fail";
  }
}

export function LabQueueView({
  token,
  refreshTick,
  section = "home",
  onSectionChange,
}: LabQueueViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestParam = searchParams.get("request");

  const [queue, setQueue] = useState<LabQueueItemDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(requestParam);
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [completedReports, setCompletedReports] = useState<
    CompletedLabRecord[]
  >([]);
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

  const visibleQueue = priorityOnly
    ? queue.filter((q) => q.isPrioritySite)
    : queue;

  const priorityCount = queue.filter((q) => q.isPrioritySite).length;
  const confirmedCount = completedReports.filter(
    (r) => r.verdict === "LAB_CONFIRMED",
  ).length;
  const falseAlarmCount = completedReports.filter(
    (r) => r.verdict === "FALSE_ALARM",
  ).length;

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
        bisPermissibleLimit: "0.5",
        bisHelper: "BIS ≤0.5 mg/L",
        mode: "max",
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

    const refNum = labReferenceNumber.trim();
    const notes =
      summaryNotes.trim() ||
      (verdict === "LAB_CONFIRMED"
        ? "BIS IS 10500 confirmatory analysis verified contamination exceedance."
        : "Confirmatory sample within BIS IS 10500 acceptable limits.");

    setSubmitting(verdict);
    setFeedback(null);
    try {
      await apiFetch(
        `/api/v1/lab/requests/${selectedRequest.requestId}/outcome`,
        {
          method: "POST",
          body: JSON.stringify({
            verdict,
            labReferenceNumber: refNum,
            summaryNotes: notes,
            parameterResults: parsedParams,
          }),
        },
        token,
      );
      setCompletedReports((prev) => [
        {
          labReferenceNumber: refNum,
          stationName: selectedRequest.stationName,
          verdict,
          summaryNotes: notes,
          completedAt: new Date().toISOString(),
          parameterCount: parsedParams.length,
        },
        ...prev,
      ]);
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
  // 1. HOME — Lab Workbench Summary
  // -------------------------------------------------------------------------
  if (section === "home") {
    const topSample = queue[0] ?? null;
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Lab Workbench
          </h1>
          <button
            type="button"
            onClick={() => void fetchQueue()}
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
            <p className="text-xs text-[#525866]">Pending Samples</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {queue.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Priority Sites</p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-telemetry ${
                priorityCount > 0 ? "text-[#BA1A1A]" : "text-[#0A0A0A]"
              }`}
            >
              {priorityCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Confirmed</p>
            <p className="mt-1 text-2xl font-semibold text-[#BA1A1A] tabular-telemetry">
              {confirmedCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">False Alarms</p>
            <p className="mt-1 text-2xl font-semibold text-[#1B7F4C] tabular-telemetry">
              {falseAlarmCount}
            </p>
          </div>
        </section>

        {topSample ? (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getRiskLevelStyle(topSample.riskLevel).bg} ${getRiskLevelStyle(topSample.riskLevel).fg}`}
                >
                  Next Priority · {topSample.riskLevel}
                </span>
                {topSample.isPrioritySite && (
                  <span className="rounded-md bg-[#FDE8E6] px-2 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                    Priority Site
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-base font-semibold text-[#0A0A0A]">
                {topSample.stationName}
              </h2>
              <p className="mt-1 text-xs text-[#525866]">
                Recommended:{" "}
                {(topSample.recommendedTests ?? []).length > 0
                  ? topSample.recommendedTests.join(", ")
                  : "Total Coliform MPN, Turbidity, Free Residual Chlorine"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedId(topSample.requestId);
                onSectionChange?.("outcome");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer"
            >
              Open Lab Sheet
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        ) : (
          <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-8 text-center text-xs text-[#525866]">
            No pending confirmatory samples in the queue.
          </section>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. QUEUE — Full-Width Filterable Priority Queue
  // -------------------------------------------------------------------------
  if (section === "queue") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Confirmatory Queue ({visibleQueue.length})
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPriorityOnly((p) => !p)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                priorityOnly
                  ? "border-[#006689] bg-[#E3F3FC] text-[#001E2B]"
                  : "border-[#E3E7EB] bg-[#FFFFFF] text-[#525866]"
              }`}
            >
              Priority Sites Only
            </button>
            <button
              type="button"
              onClick={() => void fetchQueue()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {feedbackBanner}

        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
          {visibleQueue.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#525866]">
              No pending confirmatory test requests.
            </p>
          ) : (
            visibleQueue.map((req) => {
              const riskStyle = getRiskLevelStyle(req.riskLevel);
              return (
                <div
                  key={req.requestId}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-telemetry ${riskStyle.bg} ${riskStyle.fg}`}
                      >
                        Score {Math.round(req.priorityScore)} · {req.riskLevel}
                      </span>
                      {req.isPrioritySite && (
                        <span className="rounded-md bg-[#FDE8E6] px-2 py-0.5 text-[11px] font-semibold text-[#7F1D1D]">
                          Priority Site
                        </span>
                      )}
                      <span className="text-[11px] text-[#525866] tabular-telemetry">
                        Flagged {formatRelativeTime(req.flaggedAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-[#0A0A0A]">
                      {req.stationName}
                    </p>
                    <p className="mt-0.5 text-xs text-[#525866]">
                      {(req.recommendedTests ?? []).length > 0
                        ? req.recommendedTests.join(", ")
                        : "Total Coliform MPN, Turbidity, Free Residual Chlorine"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(req.requestId);
                      router.push(
                        `/lab?section=outcome&request=${encodeURIComponent(req.requestId)}`,
                      );
                    }}
                    className="rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer"
                  >
                    Enter Results
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3. COMPLETED REPORTS — Verified Lab Archive
  // -------------------------------------------------------------------------
  if (section === "completed") {
    return (
      <div className="space-y-5">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          Completed Lab Reports ({completedReports.length})
        </h1>

        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
          {completedReports.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#525866]">
              No completed BIS IS 10500 lab reports recorded in this session
              yet. Submit a verdict in Record Outcome to see it here.
            </p>
          ) : (
            completedReports.map((rep) => (
              <div
                key={`${rep.labReferenceNumber}-${rep.completedAt}`}
                className="flex flex-wrap items-start justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-[#0A0A0A]">
                      {rep.labReferenceNumber}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        rep.verdict === "LAB_CONFIRMED"
                          ? "bg-[#FDE8E6] text-[#7F1D1D]"
                          : "bg-[#E7F6EE] text-[#0D4A2B]"
                      }`}
                    >
                      {formatLabel(rep.verdict)}
                    </span>
                  </div>
                  <p className="mt-1 font-semibold text-[#0A0A0A]">
                    {rep.stationName}
                  </p>
                  <p className="mt-0.5 text-[#525866]">{rep.summaryNotes}</p>
                </div>
                <span className="text-[11px] text-[#525866] tabular-telemetry">
                  {rep.parameterCount} params ·{" "}
                  {formatRelativeTime(rep.completedAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 4. RECORD OUTCOME — Formal BIS IS 10500 Sheet with Live Pass/Fail
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            BIS IS 10500 Confirmatory Sheet
          </h1>
          {queue.length > 0 && (
            <select
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            >
              {queue.map((q) => (
                <option key={q.requestId} value={q.requestId}>
                  {q.stationName} ({q.riskLevel})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {feedbackBanner}

      {selectedRequest ? (
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6 space-y-5">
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
                className="inline-flex items-center gap-1 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-xs font-medium text-[#006689] hover:bg-[#E3F3FC]/50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Parameter
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {paramRows.map((row, idx) => {
              const check = evaluateBisRow(row);
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8]/50 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={row.parameterName}
                      onChange={(e) =>
                        updateRow(idx, "parameterName", e.target.value)
                      }
                      className="w-full bg-transparent text-xs font-semibold text-[#0A0A0A] outline-none"
                    />
                    {check !== "neutral" && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          check === "pass"
                            ? "bg-[#E7F6EE] text-[#0D4A2B]"
                            : "bg-[#FDE8E6] text-[#7F1D1D]"
                        }`}
                      >
                        {check === "pass" ? "Within BIS" : "Exceeds BIS"}
                      </span>
                    )}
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
                    className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-sm font-semibold text-[#0A0A0A] tabular-telemetry outline-none focus:border-[#006689]"
                  />
                  <p className="text-[11px] text-[#525866]">
                    {row.bisHelper || `BIS ${row.bisAcceptableLimit} ${row.unit}`}
                  </p>
                </div>
              );
            })}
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
              className="rounded-lg bg-[#BA1A1A] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#991515] cursor-pointer disabled:opacity-50"
            >
              {submitting === "LAB_CONFIRMED"
                ? "Submitting..."
                : "Confirm Contamination"}
            </button>
            <button
              type="button"
              disabled={submitting !== null}
              onClick={() => void submitVerdict("FALSE_ALARM")}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
            >
              {submitting === "FALSE_ALARM"
                ? "Submitting..."
                : "Mark False Alarm"}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-8 text-center text-xs text-[#525866]">
          No pending lab request selected.
        </div>
      )}
    </div>
  );
}
