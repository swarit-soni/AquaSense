"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Cpu,
  Radio,
  RefreshCw,
  School,
  Settings,
  Wrench,
} from "lucide-react";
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
          | { notifications?: NotificationHistoryDto[]; history?: NotificationHistoryDto[] }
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
        text:
          err instanceof Error
            ? err.message
            : "Failed to load System Admin telemetry & maintenance feeds",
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
        "Field technician recalibrated sensor probe and verified live telemetry packets.";
      await apiFetch(
        `/api/v1/hardware-faults/${faultId}/resolve`,
        {
          method: "POST",
          body: JSON.stringify({ resolutionNote: note }),
        },
        token,
      );
      setFeedback({
        type: "success",
        text: "Hardware maintenance fault marked as RESOLVED.",
      });
      await fetchAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to resolve hardware fault",
      });
    } finally {
      setResolvingId(null);
    }
  }

  const openFaultCount = faults.filter((f) => f.status === "OPEN").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] px-6 py-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C2E8FF] px-3 py-1 text-xs font-semibold text-[#001E2B]">
            <Settings className="h-3.5 w-3.5" />
            State / District Nodal System Admin
          </span>
          <h1 className="mt-1.5 text-xl font-bold text-[#000000]">
            WQMS Registry, Isolated Hardware Faults & Dispatch Audit
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void fetchAdminData()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#C2E8FF] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Admin Console
        </button>
      </section>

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

      {/* Isolated Hardware Maintenance Faults Panel */}
      <section className="rounded-3xl border border-[#605A7D]/30 bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E2E8F0] text-[#334155]">
              <Wrench className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#000000]">
                  Hardware Maintenance Faults
                </h2>
                <span className="rounded-full bg-[#E6DEFF] px-3 py-0.5 text-[11px] font-bold text-[#1C1736]">
                  Isolated from Water Contamination Alerts
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#44474E]">
                Flatlined probes, invalid physical sensor readings, and offline
                gateways are quarantined here so they never trigger false
                contamination alarms.
              </p>
            </div>
          </div>

          <span className="rounded-full bg-[#E2E8F0] px-3 py-1 text-xs font-bold text-[#334155] tabular-telemetry">
            {openFaultCount} Open Fault{openFaultCount === 1 ? "" : "s"}
          </span>
        </div>

        {faults.length === 0 ? (
          <div className="mt-4 rounded-2xl bg-[#F0F4F7] p-6 text-center text-xs text-[#44474E]">
            <CheckCircle2 className="mx-auto mb-1.5 h-6 w-6 text-[#1B7F4C]" />
            All automated WQMS sensors and gateways are operating nominally.
            Click <strong>Flatlined Probe</strong> in the simulator bar above to
            verify hardware fault isolation.
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {faults.map((fault) => (
              <div
                key={fault.faultId}
                className="rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7]/60 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#006689] tabular-telemetry">
                        {fault.stationCode}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E2E8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#334155]">
                        <Cpu className="h-3 w-3" />
                        {formatLabel(fault.faultType)}
                      </span>
                      {fault.affectedParameter && (
                        <span className="rounded-full bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#44474E] border border-[#DFE3E7]">
                          Probe: {formatLabel(fault.affectedParameter)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-[#000000]">
                      {fault.diagnosticSummary}
                    </p>
                    <p className="mt-1 text-[11px] text-[#44474E] tabular-telemetry">
                      Detected {formatRelativeTime(fault.detectedAt)} • Notice:{" "}
                      {formatLabel(fault.noticeDeliveryStatus)}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                      fault.status === "OPEN"
                        ? "bg-[#FEF3C7] text-[#78350F]"
                        : "bg-[#D8F3E5] text-[#0D4A2B]"
                    }`}
                  >
                    {fault.status}
                  </span>
                </div>

                {fault.status === "OPEN" && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#DFE3E7] pt-3">
                    <input
                      type="text"
                      value={resolutionNotes[fault.faultId] ?? ""}
                      onChange={(e) =>
                        setResolutionNotes((prev) => ({
                          ...prev,
                          [fault.faultId]: e.target.value,
                        }))
                      }
                      placeholder="Maintenance resolution note (e.g., Replaced turbidity probe)..."
                      className="flex-1 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-1.5 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                    <button
                      type="button"
                      disabled={resolvingId !== null}
                      onClick={() => void handleResolveFault(fault.faultId)}
                      className="rounded-full bg-[#006689] px-4 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {resolvingId === fault.faultId
                        ? "Resolving..."
                        : "Resolve Fault"}
                    </button>
                  </div>
                )}

                {fault.status === "RESOLVED" && fault.resolutionNote && (
                  <p className="mt-2 rounded-xl bg-[#D8F3E5]/60 px-3 py-1.5 text-xs text-[#0D4A2B]">
                    <strong>Resolved:</strong> {fault.resolutionNote}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Split: WQMS Station Registry + Notification Dispatch History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Station Registry Table */}
        <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#006689]" />
              <h2 className="text-base font-bold text-[#000000]">
                Registered WQMS Stations & BIS IS 10500 Network
              </h2>
            </div>
            <span className="rounded-full bg-[#F0F4F7] px-3 py-1 text-xs font-semibold text-[#44474E] tabular-telemetry">
              {stations.length} stations
            </span>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFE3E7] text-[11px] uppercase tracking-wider text-[#44474E]">
                  <th className="pb-2.5 pr-3">Code / Name</th>
                  <th className="pb-2.5 pr-3">Source</th>
                  <th className="pb-2.5 pr-3">Status</th>
                  <th className="pb-2.5">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE3E7]">
                {stations.map((st) => (
                  <tr key={st.stationId} className="hover:bg-[#F0F4F7]/50">
                    <td className="py-3 pr-3">
                      <div className="font-bold text-[#000000]">{st.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#44474E]">
                        <span className="font-semibold text-[#006689] tabular-telemetry">
                          {st.stationCode}
                        </span>
                        <span>
                          • {st.villageOrWard}, {st.district}
                        </span>
                        {st.isPrioritySite && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E6DEFF] px-2 py-0.5 text-[10px] font-bold text-[#1C1736]">
                            <School className="h-2.5 w-2.5" />
                            {formatLabel(st.prioritySiteType)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-[#44474E]">
                      {formatLabel(st.sourceType)}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          st.operationalStatus === "ACTIVE"
                            ? "bg-[#D8F3E5] text-[#0D4A2B]"
                            : "bg-[#FEF3C7] text-[#78350F]"
                        }`}
                      >
                        {st.operationalStatus}
                      </span>
                    </td>
                    <td className="py-3 text-[#44474E] tabular-telemetry">
                      {formatRelativeTime(st.lastSeenAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Notification Dispatch History Feed */}
        <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#605A7D]" />
              <h2 className="text-base font-bold text-[#000000]">
                Notification Dispatch History
              </h2>
            </div>
            <span className="rounded-full bg-[#F0F4F7] px-2.5 py-0.5 text-xs font-semibold text-[#44474E] tabular-telemetry">
              {notifications.length}
            </span>
          </div>

          <div className="mt-4 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <p className="rounded-2xl bg-[#F0F4F7] p-4 text-xs text-[#44474E]">
                No alerts or maintenance notices dispatched yet.
              </p>
            ) : (
              notifications.map((n) => {
                const badgeClass =
                  n.noticeType === "HARDWARE_MAINTENANCE"
                    ? "bg-[#E2E8F0] text-[#334155]"
                    : n.noticeType === "MANAGER_ESCALATION"
                      ? "bg-[#FFDAD6] text-[#410002]"
                      : "bg-[#FFEDD5] text-[#7C2D12]";
                return (
                  <div
                    key={n.notificationId}
                    className="rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7]/60 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badgeClass}`}
                      >
                        {formatLabel(n.noticeType)}
                      </span>
                      <span className="rounded-full bg-[#D8F3E5] px-2 py-0.5 text-[10px] font-bold text-[#0D4A2B]">
                        {formatLabel(n.overallStatus)} ({n.deliveredCount})
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-[#000000]">
                      {n.subject}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#44474E]">
                      {n.messageBody}
                    </p>
                    <p className="mt-1.5 text-[10px] text-[#44474E] tabular-telemetry">
                      {formatRelativeTime(n.createdAt)}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
