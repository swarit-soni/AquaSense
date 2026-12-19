"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Cpu,
  RefreshCw,
  School,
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

const ROLE_ROUTING_RULES = [
  {
    name: "Plant & Supply Operator",
    rule: "Primary SMS + Push for assigned WTP & intake stations",
    sla: "T+0 min",
  },
  {
    name: "District Lab Technician",
    rule: "Auto-routed confirmatory queue for all High Risk alerts",
    sla: "On Request",
  },
  {
    name: "Water Manager (DWSM)",
    rule: "Auto-escalation if unacknowledged >30m or Priority Site",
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
      {/* Stitch System Admin Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DFE3E7] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#000000]">
            System Admin Console
          </h1>
          <p className="mt-1 text-xs text-[#44474E]">
            WQMS Station Registry, BIS IS 10500 Thresholds, Alert Routing &
            Isolated Hardware Diagnostics
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchAdminData()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#006689] px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Sync Registry & Diagnostics
        </button>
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

      {/* Full-Width WQMS Station Registry & BIS IS 10500 Thresholds */}
      <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#000000]">
              WQMS Station Registry & BIS IS 10500 Thresholds
            </h2>
            <p className="mt-0.5 text-xs text-[#44474E]">
              Location, source type, priority designation, monitored probes, and
              regulatory limits
            </p>
          </div>
          <span className="rounded-full bg-[#F0F4F7] px-3 py-1 text-xs font-semibold text-[#44474E] tabular-telemetry">
            Showing {stations.length} registered station
            {stations.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DFE3E7] bg-[#F7F8F8] text-[11px] font-semibold text-[#44474E]">
                <th className="py-3 pl-3 pr-4 rounded-l-xl">
                  Station ID & Location
                </th>
                <th className="py-3 pr-4">Source Type</th>
                <th className="py-3 pr-4">Priority</th>
                <th className="py-3 pr-4">BIS IS 10500 Thresholds</th>
                <th className="py-3 pr-3 rounded-r-xl">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE3E7]">
              {stations.map((st) => (
                <tr key={st.stationId} className="hover:bg-[#F0F4F7]/50">
                  <td className="py-3.5 pl-3 pr-4">
                    <p className="font-bold text-[#000000]">{st.name}</p>
                    <p className="font-mono text-[11px] text-[#44474E]">
                      {st.stationCode} · {st.villageOrWard}, {st.district}
                    </p>
                  </td>
                  <td className="py-3.5 pr-4 text-[#44474E]">
                    {formatLabel(st.sourceType)}
                  </td>
                  <td className="py-3.5 pr-4">
                    {st.isPrioritySite ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-bold text-[#410002]">
                        <School className="h-3 w-3" />
                        Priority · {formatLabel(st.prioritySiteType)}
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#F0F4F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#44474E]">
                        Standard
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[11px] text-[#44474E]">
                    pH 6.5–8.5 · NTU ≤1.0 · DO ≥5.0
                  </td>
                  <td className="py-3.5 pr-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        st.operationalStatus === "ACTIVE"
                          ? "bg-[#D8F3E5] text-[#0D4A2B]"
                          : "bg-[#E2E8F0] text-[#334155]"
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

      {/* Bottom 6/6 Split: Alert Escalation Routing + Visually Isolated Hardware Maintenance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 6 Cols: User Roles & Alert Escalation Routing + Dispatch Audit */}
        <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#000000]">
              User Roles & Alert Escalation Routing
            </h2>
            <span className="rounded-full bg-[#C2E8FF] px-3 py-1 text-xs font-semibold text-[#001E2B]">
              Active Rules
            </span>
          </div>

          <div className="mt-4 space-y-2.5">
            {ROLE_ROUTING_RULES.map((r) => (
              <div
                key={r.name}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[#F0F4F7] p-4"
              >
                <div>
                  <p className="text-xs font-bold text-[#000000]">{r.name}</p>
                  <p className="mt-0.5 text-xs text-[#44474E]">{r.rule}</p>
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-[#006689]">
                  {r.sla}
                </span>
              </div>
            ))}
          </div>

          {/* Live Notification Dispatch Audit */}
          <div className="mt-5 border-t border-[#DFE3E7] pt-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#000000]">
              <Bell className="h-3.5 w-3.5 text-[#006689]" />
              Recent Notification Dispatches ({notifications.length})
            </div>
            <div className="mt-2.5 max-h-[210px] space-y-2 overflow-y-auto pr-1">
              {notifications.length === 0 ? (
                <p className="rounded-2xl bg-[#F0F4F7] p-3 text-xs text-[#44474E]">
                  No alert notifications dispatched yet.
                </p>
              ) : (
                notifications.slice(0, 6).map((n) => (
                  <div
                    key={n.notificationId}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-[#DFE3E7] bg-[#F7F8F8] p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#000000]">
                        {n.subject}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#44474E]">
                        {formatLabel(n.noticeType)} · Delivered:{" "}
                        {n.deliveredCount}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#44474E] tabular-telemetry">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Right 6 Cols: Visually Isolated Hardware Maintenance Notices (Slate Surface) */}
        <section className="rounded-3xl border border-[#CBD5E1] bg-[#E2E8F0]/65 p-6 lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-[#334155]" />
              <div>
                <h2 className="font-display text-base font-bold text-[#1E293B]">
                  Hardware Maintenance Notices (Isolated)
                </h2>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Sensor & gateway faults only — strictly separated from water
                  contamination alerts
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#FFFFFF] px-3 py-1 text-xs font-bold text-[#334155] tabular-telemetry">
              {openFaultCount} Open Fault{openFaultCount === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {faults.length === 0 ? (
              <div className="rounded-2xl bg-[#FFFFFF] p-6 text-center text-xs text-[#475569]">
                <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-[#1B7F4C]" />
                All automated WQMS sensors and gateways are nominal. Trigger{" "}
                <strong>Flatlined Probe</strong> in the left rail to test
                hardware fault isolation.
              </div>
            ) : (
              faults.map((fault) => (
                <div
                  key={fault.faultId}
                  className="rounded-2xl border border-[#CBD5E1] bg-[#FFFFFF] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-[#000000]">
                          {fault.stationCode}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E2E8F0] px-2.5 py-0.5 text-[11px] font-bold text-[#334155]">
                          <Cpu className="h-3 w-3" />
                          {formatLabel(fault.faultType)}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            fault.status === "OPEN"
                              ? "bg-[#FEF3C7] text-[#78350F]"
                              : "bg-[#D8F3E5] text-[#0D4A2B]"
                          }`}
                        >
                          {fault.status}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#475569]">
                        {fault.diagnosticSummary}
                      </p>
                      <p className="mt-1 text-[11px] text-[#64748B] tabular-telemetry">
                        Detected {formatRelativeTime(fault.detectedAt)}
                      </p>
                    </div>

                    {fault.status === "OPEN" && (
                      <button
                        type="button"
                        disabled={resolvingId !== null}
                        onClick={() => void handleResolveFault(fault.faultId)}
                        className="shrink-0 rounded-full bg-[#E2E8F0] px-3.5 py-2 text-xs font-bold text-[#1E293B] hover:bg-[#CBD5E1] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {resolvingId === fault.faultId
                          ? "Resolving..."
                          : "Resolve Fault"}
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
                      placeholder="Optional field calibration note..."
                      className="mt-2.5 w-full rounded-xl border border-[#DFE3E7] bg-[#F7F8F8] px-3 py-1.5 text-xs text-[#000000] outline-none focus:border-[#006689]"
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
