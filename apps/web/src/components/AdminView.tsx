"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  type AdminStationDto,
  type HardwareFaultDto,
  type NotificationHistoryDto,
} from "./types";

interface AdminViewProps {
  token: string;
  refreshTick: number;
}

const ROLE_ROUTING_RULES = [
  {
    name: "Plant & Supply Operator",
    rule: "Primary SMS + Push for assigned stations",
    sla: "T+0 min",
  },
  {
    name: "Lab Technician",
    rule: "Confirmatory queue for High Risk alerts",
    sla: "On Request",
  },
  {
    name: "Water Manager",
    rule: "Escalation if unacknowledged >30m or Priority Site",
    sla: "T+30 min",
  },
];

export function AdminView({ token, refreshTick }: AdminViewProps) {
  const [stations, setStations] = useState<AdminStationDto[]>([]);
  const [faults, setFaults] = useState<HardwareFaultDto[]>([]);
  const [notifications, setNotifications] = useState<NotificationHistoryDto[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<
    Record<string, string>
  >({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [stationsRes, faultsRes, notifRes] = await Promise.all([
        apiFetch<AdminStationDto[] | { stations?: AdminStationDto[] }>(
          "/api/v1/stations",
          {},
          token,
        ),
        apiFetch<HardwareFaultDto[] | { faults?: HardwareFaultDto[] }>(
          "/api/v1/hardware-faults",
          {},
          token,
        ),
        apiFetch<
          | NotificationHistoryDto[]
          | {
              notifications?: NotificationHistoryDto[];
              history?: NotificationHistoryDto[];
            }
        >("/api/v1/notifications/history", {}, token),
      ]);

      setStations(
        Array.isArray(stationsRes) ? stationsRes : (stationsRes.stations ?? []),
      );
      setFaults(
        Array.isArray(faultsRes) ? faultsRes : (faultsRes.faults ?? []),
      );
      setNotifications(
        Array.isArray(notifRes)
          ? notifRes
          : (notifRes.notifications ?? notifRes.history ?? []),
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load admin data",
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchAdminData();
  }, [fetchAdminData, refreshTick]);

  async function handleResolveFault(faultId: string) {
    setResolvingId(faultId);
    setFeedback(null);
    try {
      const note =
        resolutionNotes[faultId]?.trim() ||
        "Field technician recalibrated probe and verified telemetry.";
      await apiFetch(
        `/api/v1/hardware-faults/${faultId}/resolve`,
        {
          method: "POST",
          body: JSON.stringify({ resolutionNote: note }),
        },
        token,
      );
      setFeedback({ type: "success", text: "Hardware fault resolved." });
      await fetchAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to resolve fault",
      });
    } finally {
      setResolvingId(null);
    }
  }

  const openFaultCount = faults.filter((f) => f.status === "OPEN").length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-base font-semibold text-[#0A0A0A]">
          System Administration
        </h1>
        <button
          type="button"
          onClick={() => void fetchAdminData()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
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

      {/* WQMS Station Registry & BIS IS 10500 Limits */}
      <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
          WQMS Station Registry ({stations.length})
        </h2>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                <th className="pb-2.5 pr-4">Station</th>
                <th className="pb-2.5 pr-4">Source</th>
                <th className="pb-2.5 pr-4">Priority</th>
                <th className="pb-2.5 pr-4">BIS IS 10500 Limits</th>
                <th className="pb-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E7EB]">
              {stations.map((st) => (
                <tr key={st.stationId} className="hover:bg-[#F7F8F8]">
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#0A0A0A]">{st.name}</p>
                    <p className="font-mono text-[11px] text-[#525866]">
                      {st.stationCode} · {st.villageOrWard}, {st.district}
                    </p>
                  </td>
                  <td className="py-3 pr-4 text-[#525866]">
                    {formatLabel(st.sourceType)}
                  </td>
                  <td className="py-3 pr-4">
                    {st.isPrioritySite ? (
                      <span className="rounded-md bg-[#E3F3FC] px-2 py-0.5 text-[11px] font-medium text-[#001E2B]">
                        {formatLabel(st.prioritySiteType)}
                      </span>
                    ) : (
                      <span className="text-[#525866]">Standard</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono text-[11px] text-[#525866]">
                    pH 6.5–8.5 · NTU ≤1.0 · DO ≥5.0
                  </td>
                  <td className="py-3">
                    <span
                      className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        st.operationalStatus === "ACTIVE"
                          ? "bg-[#E7F6EE] text-[#0D4A2B]"
                          : "bg-[#EEF2F6] text-[#334155]"
                      }`}
                    >
                      {formatLabel(st.operationalStatus)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hardware Maintenance (Isolated) + Alert Routing */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Hardware Maintenance Notices */}
        <section className="rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#334155]">
              Hardware Maintenance ({openFaultCount} Open)
            </h2>
            <span className="text-[11px] text-[#525866]">
              Isolated from contamination alerts
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {faults.length === 0 ? (
              <p className="py-4 text-xs text-[#525866]">
                No hardware or probe faults detected.
              </p>
            ) : (
              faults.map((fault) => (
                <div
                  key={fault.faultId}
                  className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#0A0A0A]">
                          {fault.stationCode}
                        </span>
                        <span className="rounded bg-[#EEF2F6] px-1.5 py-0.5 text-[11px] font-medium text-[#334155]">
                          {formatLabel(fault.faultType)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            fault.status === "OPEN"
                              ? "bg-[#FEF6DC] text-[#78350F]"
                              : "bg-[#E7F6EE] text-[#0D4A2B]"
                          }`}
                        >
                          {fault.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[#525866]">
                        {fault.diagnosticSummary}
                      </p>
                      <p className="mt-1 text-[11px] text-[#525866] tabular-telemetry">
                        {formatRelativeTime(fault.detectedAt)}
                      </p>
                    </div>

                    {fault.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={resolvingId !== null}
                        onClick={() => void handleResolveFault(fault.faultId)}
                        className="shrink-0 rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#EEF2F6] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {resolvingId === fault.faultId
                          ? "Resolving..."
                          : "Resolve"}
                      </button>
                    )}
                  </div>

                  {fault.status === "OPEN" && (
                    <input
                      type="text"
                      value={resolutionNotes[fault.faultId] ?? ""}
                      onChange={(e) =>
                        setResolutionNotes((prev) => ({
                          ...prev,
                          [fault.faultId]: e.target.value,
                        }))
                      }
                      placeholder="Calibration note (optional)..."
                      className="mt-2.5 w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Alert Routing & Dispatch History */}
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-5 lg:col-span-6">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Alert Routing & Escalation
            </h2>
            <div className="mt-3 divide-y divide-[#E3E7EB]">
              {ROLE_ROUTING_RULES.map((r) => (
                <div
                  key={r.name}
                  className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#0A0A0A]">{r.name}</p>
                    <p className="text-[#525866]">{r.rule}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-medium text-[#006689]">
                    {r.sla}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-[#E3E7EB] pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              Recent Dispatches ({notifications.length})
            </h2>
            <div className="mt-2.5 max-h-[200px] divide-y divide-[#E3E7EB] overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="py-2 text-xs text-[#525866]">
                  No notifications dispatched.
                </p>
              ) : (
                notifications.slice(0, 6).map((n) => (
                  <div
                    key={n.notificationId}
                    className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#0A0A0A]">
                        {n.subject}
                      </p>
                      <p className="text-[11px] text-[#525866]">
                        {formatLabel(n.noticeType)} · {n.deliveredCount}{" "}
                        delivered
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
