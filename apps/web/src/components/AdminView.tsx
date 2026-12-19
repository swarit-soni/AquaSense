"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import type { PrioritySiteType, WaterSourceType } from "@/lib/enums";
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
  section?: string;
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

const SOURCE_TYPES: WaterSourceType[] = [
  "WTP_OUTLET",
  "RIVER",
  "BOREWELL",
  "OVERHEAD_TANK",
  "HANDPUMP",
  "LAKE_RESERVOIR",
];

const PRIORITY_TYPES: PrioritySiteType[] = [
  "NONE",
  "SCHOOL",
  "ANGANWADI",
  "HOSPITAL",
  "COMMUNITY_CENTER",
];

const DEFAULT_BIS_LIMITS = [
  {
    parameterCode: "PH",
    unit: "pH",
    bisAcceptableMin: 6.5,
    bisAcceptableMax: 8.5,
    bisPermissibleMax: 8.5,
    physicalMin: 0,
    physicalMax: 14,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: "TURBIDITY",
    unit: "NTU",
    bisAcceptableMin: 0,
    bisAcceptableMax: 1.0,
    bisPermissibleMax: 5.0,
    physicalMin: 0,
    physicalMax: 1000,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: "DISSOLVED_OXYGEN",
    unit: "mg/L",
    bisAcceptableMin: 5.0,
    bisAcceptableMax: 14.0,
    bisPermissibleMax: 14.0,
    physicalMin: 0,
    physicalMax: 20,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: "TEMPERATURE",
    unit: "°C",
    bisAcceptableMin: 5,
    bisAcceptableMax: 35,
    bisPermissibleMax: 40,
    physicalMin: 0,
    physicalMax: 60,
    flatlineWindowCount: 4,
  },
];

export function AdminView({
  token,
  refreshTick,
  section = "home",
}: AdminViewProps) {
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

  // FR 11: Register Station form
  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [stationCode, setStationCode] = useState("");
  const [stationName, setStationName] = useState("");
  const [district, setDistrict] = useState("Pune");
  const [blockOrUlb, setBlockOrUlb] = useState("Haveli");
  const [villageOrWard, setVillageOrWard] = useState("");
  const [sourceType, setSourceType] = useState<WaterSourceType>("WTP_OUTLET");
  const [prioritySiteType, setPrioritySiteType] =
    useState<PrioritySiteType>("NONE");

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

  async function handleRegisterStation(e: React.FormEvent) {
    e.preventDefault();
    if (!stationCode.trim() || !stationName.trim() || !villageOrWard.trim())
      return;
    setRegistering(true);
    setFeedback(null);
    try {
      await apiFetch(
        "/api/v1/stations",
        {
          method: "POST",
          body: JSON.stringify({
            stationCode: stationCode.trim().toUpperCase(),
            name: stationName.trim(),
            district: district.trim(),
            blockOrUlb: blockOrUlb.trim(),
            villageOrWard: villageOrWard.trim(),
            latitude: 18.5204,
            longitude: 73.8567,
            sourceType,
            isPrioritySite: prioritySiteType !== "NONE",
            prioritySiteType,
            expectedReportingIntervalMinutes: 15,
            parameterLimits: DEFAULT_BIS_LIMITS,
          }),
        },
        token,
      );
      setStationCode("");
      setStationName("");
      setVillageOrWard("");
      setPrioritySiteType("NONE");
      setShowRegisterForm(false);
      setFeedback({ type: "success", text: "Station registered." });
      await fetchAdminData();
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error ? err.message : "Failed to register station",
      });
    } finally {
      setRegistering(false);
    }
  }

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
        text: err instanceof Error ? err.message : "Failed to resolve fault",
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRegisterForm((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#006689] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {showRegisterForm ? "Cancel" : "Register Station"}
          </button>
          <button
            type="button"
            onClick={() => void fetchAdminData()}
            title="Refresh"
            aria-label="Refresh"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A] transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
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

      {/* FR 11: Register Station Form (tucked until clicked) */}
      {showRegisterForm && (
        <form
          onSubmit={(e) => void handleRegisterStation(e)}
          className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-3"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Register WQMS Station (BIS IS 10500 Defaults)
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={stationCode}
              onChange={(e) => setStationCode(e.target.value)}
              placeholder="Code (e.g. WQMS-PNQ-09)"
              className="rounded-lg border border-[#E3E7EB] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            />
            <input
              type="text"
              required
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="Station Name"
              className="rounded-lg border border-[#E3E7EB] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            />
            <input
              type="text"
              required
              value={villageOrWard}
              onChange={(e) => setVillageOrWard(e.target.value)}
              placeholder="Village / Ward"
              className="rounded-lg border border-[#E3E7EB] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            />
            <input
              type="text"
              required
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="District"
              className="rounded-lg border border-[#E3E7EB] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            />
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as WaterSourceType)}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            >
              {SOURCE_TYPES.map((st) => (
                <option key={st} value={st}>
                  {formatLabel(st)}
                </option>
              ))}
            </select>
            <select
              value={prioritySiteType}
              onChange={(e) =>
                setPrioritySiteType(e.target.value as PrioritySiteType)
              }
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
            >
              {PRIORITY_TYPES.map((pt) => (
                <option key={pt} value={pt}>
                  {pt === "NONE" ? "Standard Site" : `Priority: ${formatLabel(pt)}`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={registering}
              className="rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer disabled:opacity-50"
            >
              {registering ? "Registering..." : "Save Station"}
            </button>
          </div>
        </form>
      )}

      {/* Primary: WQMS Station Registry (FR 11) */}
      {(section === "home" || section === "stations") && (
      <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
          WQMS Stations ({stations.length})
        </h2>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                <th className="pb-2.5 pr-4">Station</th>
                <th className="pb-2.5 pr-4">Source</th>
                <th className="pb-2.5 pr-4">Priority</th>
                <th className="pb-2.5 pr-4">BIS IS 10500</th>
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
      )}

      {/* Primary: Isolated Hardware Maintenance Notices (FR 12) */}
      {(section === "home" || section === "hardware") && (
      <section className="rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-5">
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
            <p className="py-3 text-xs text-[#525866]">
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
      )}

      {/* Secondary: Alert Routing & Dispatch History (FR 13) */}
      {(section === "home" || section === "routing") && (
      <details
        open={section === "routing"}
        className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5"
      >
        <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-wider text-[#525866]">
          Alert Routing & Dispatches ({notifications.length})
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="divide-y divide-[#E3E7EB]">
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

          <div className="max-h-[180px] divide-y divide-[#E3E7EB] overflow-y-auto">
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
                      {formatLabel(n.noticeType)} · {n.deliveredCount} delivered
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
      </details>
      )}
    </div>
  );
}
