"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import type { PrioritySiteType, WaterSourceType } from "@/lib/enums";
import {
  DEMO_ACCOUNTS,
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
  onSectionChange?: (section: string) => void;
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
  {
    name: "System Admin (Hardware)",
    rule: "Isolated offline, flatline & invalid probe notices only",
    sla: "T+0 min",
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
    bisAcceptableMin: 10,
    bisAcceptableMax: 30,
    bisPermissibleMax: 35,
    physicalMin: -5,
    physicalMax: 60,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: "TDS",
    unit: "mg/L",
    bisAcceptableMin: 0,
    bisAcceptableMax: 500,
    bisPermissibleMax: 2000,
    physicalMin: 0,
    physicalMax: 10000,
    flatlineWindowCount: 4,
  },
  {
    parameterCode: "RESIDUAL_CHLORINE",
    unit: "mg/L",
    bisAcceptableMin: 0.2,
    bisAcceptableMax: 1.0,
    bisPermissibleMax: 1.0,
    physicalMin: 0,
    physicalMax: 10,
    flatlineWindowCount: 4,
  },
];

export function AdminView({
  token,
  refreshTick,
  section = "home",
  onSectionChange,
}: AdminViewProps) {
  const [stations, setStations] = useState<AdminStationDto[]>([]);
  const [faults, setFaults] = useState<HardwareFaultDto[]>([]);
  const [notifications, setNotifications] = useState<NotificationHistoryDto[]>(
    [],
  );
  const [faultFilter, setFaultFilter] = useState<"ALL" | "OPEN" | "RESOLVED">(
    "ALL",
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
            parameterLimits: DEFAULT_BIS_LIMITS.slice(0, 4),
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

  const activeStationsCount = stations.filter(
    (s) => s.operationalStatus === "ACTIVE",
  ).length;
  const maintenanceCount = stations.length - activeStationsCount;
  const openFaults = faults.filter((f) => f.status === "OPEN");
  const visibleFaults = faults.filter((f) =>
    faultFilter === "ALL" ? true : f.status === faultFilter,
  );

  const sourceCounts = new Map<string, number>();
  for (const s of stations) {
    sourceCounts.set(s.sourceType, (sourceCounts.get(s.sourceType) ?? 0) + 1);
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
  // 1. HOME — Network Health Overview
  // -------------------------------------------------------------------------
  if (section === "home") {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Network Health
          </h1>
          <button
            type="button"
            onClick={() => void fetchAdminData()}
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
            <p className="text-xs text-[#525866]">Active Stations</p>
            <p className="mt-1 text-2xl font-semibold text-[#1B7F4C] tabular-telemetry">
              {activeStationsCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Maintenance</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {maintenanceCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Open Probe Faults</p>
            <p
              className={`mt-1 text-2xl font-semibold tabular-telemetry ${
                openFaults.length > 0 ? "text-[#B45309]" : "text-[#0A0A0A]"
              }`}
            >
              {openFaults.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-4">
            <p className="text-xs text-[#525866]">Dispatches Sent</p>
            <p className="mt-1 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
              {notifications.length}
            </p>
          </div>
        </section>

        {openFaults.length > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#CBD5E1] bg-[#EEF2F6]/70 p-5">
            <div>
              <p className="text-xs font-semibold text-[#334155]">
                {openFaults.length} Open Hardware Maintenance Notice
                {openFaults.length === 1 ? "" : "s"} (Isolated)
              </p>
              <p className="mt-1 text-xs text-[#525866]">
                {openFaults[0].stationCode} ·{" "}
                {formatLabel(openFaults[0].faultType)} —{" "}
                {openFaults[0].diagnosticSummary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSectionChange?.("hardware")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#334155] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#1E293B] cursor-pointer"
            >
              Open Diagnostics
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </section>
        )}

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Fleet Composition by Source Type
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from(sourceCounts.entries()).map(([src, count]) => (
              <div
                key={src}
                className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-3"
              >
                <p className="text-[11px] text-[#525866]">{formatLabel(src)}</p>
                <p className="mt-1 text-lg font-semibold text-[#0A0A0A] tabular-telemetry">
                  {count}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. STATIONS — WQMS Registry, Registration Form & BIS IS 10500 Limits
  // -------------------------------------------------------------------------
  if (section === "stations") {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            WQMS Stations & BIS Limits ({stations.length})
          </h1>
          <button
            type="button"
            onClick={() => setShowRegisterForm((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#006689] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {showRegisterForm ? "Cancel" : "Register Station"}
          </button>
        </div>

        {feedbackBanner}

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
                onChange={(e) =>
                  setSourceType(e.target.value as WaterSourceType)
                }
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
                    {pt === "NONE"
                      ? "Standard Site"
                      : `Priority: ${formatLabel(pt)}`}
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

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                  <th className="pb-2.5 pr-4">Station</th>
                  <th className="pb-2.5 pr-4">Source</th>
                  <th className="pb-2.5 pr-4">Priority</th>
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

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            BIS IS 10500:2012 Reference Thresholds
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E7EB] text-[11px] font-medium text-[#525866]">
                  <th className="pb-2.5 pr-4">Parameter</th>
                  <th className="pb-2.5 pr-4">Acceptable Range</th>
                  <th className="pb-2.5 pr-4">Permissible Max</th>
                  <th className="pb-2.5 pr-4">Probe Bounds</th>
                  <th className="pb-2.5">Flatline Window</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7EB] tabular-telemetry">
                {DEFAULT_BIS_LIMITS.map((lim) => (
                  <tr key={lim.parameterCode}>
                    <td className="py-2.5 pr-4 font-medium text-[#0A0A0A]">
                      {formatLabel(lim.parameterCode)} ({lim.unit})
                    </td>
                    <td className="py-2.5 pr-4 text-[#1B7F4C]">
                      {lim.bisAcceptableMin} – {lim.bisAcceptableMax}
                    </td>
                    <td className="py-2.5 pr-4 text-[#0A0A0A]">
                      {lim.bisPermissibleMax}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-[#525866]">
                      [{lim.physicalMin}, {lim.physicalMax}]
                    </td>
                    <td className="py-2.5 text-[#525866]">
                      {lim.flatlineWindowCount} readings
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3. HARDWARE — Isolated Probe & Gateway Maintenance
  // -------------------------------------------------------------------------
  if (section === "hardware") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold text-[#0A0A0A]">
              Hardware Maintenance ({openFaults.length} Open)
            </h1>
            <p className="text-xs text-[#525866]">
              Strictly isolated from water contamination alerts
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
            {(["ALL", "OPEN", "RESOLVED"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFaultFilter(f)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  faultFilter === f
                    ? "bg-[#334155] text-[#FFFFFF]"
                    : "text-[#525866] hover:text-[#0A0A0A]"
                }`}
              >
                {formatLabel(f)}
              </button>
            ))}
          </div>
        </div>

        {feedbackBanner}

        <section className="rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] p-5 space-y-3">
          {visibleFaults.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#525866]">
              No hardware or probe faults match this filter.
            </p>
          ) : (
            visibleFaults.map((fault) => (
              <div
                key={fault.faultId}
                className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-4 text-xs"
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
                    <p className="mt-1.5 text-[#525866]">
                      {fault.diagnosticSummary}
                    </p>
                    <p className="mt-1 text-[11px] text-[#525866] tabular-telemetry">
                      Detected {formatRelativeTime(fault.detectedAt)}
                      {fault.resolutionNote ? ` · ${fault.resolutionNote}` : ""}
                    </p>
                  </div>

                  {fault.status === "OPEN" && (
                    <button
                      type="button"
                      disabled={resolvingId !== null}
                      onClick={() => void handleResolveFault(fault.faultId)}
                      className="shrink-0 rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#EEF2F6] cursor-pointer disabled:opacity-50"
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
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 4. USERS & ROUTING — RBAC Directory, Escalation SLAs & Dispatch Audit
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <h1 className="text-base font-semibold text-[#0A0A0A]">
        Users, Roles & Alert Routing
      </h1>

      <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
          Assigned Role Directory
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DEMO_ACCOUNTS.map((acct) => (
            <div
              key={acct.email}
              className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] p-3.5 text-xs"
            >
              <p className="font-semibold text-[#0A0A0A]">{acct.label}</p>
              <p className="mt-0.5 font-mono text-[11px] text-[#006689]">
                {acct.email}
              </p>
              <p className="mt-1.5 text-[11px] text-[#525866]">
                {acct.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Alert Routing & Escalation SLAs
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
        </section>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            Notification Dispatch Audit ({notifications.length})
          </h2>
          <div className="mt-3 max-h-[240px] divide-y divide-[#E3E7EB] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="py-3 text-xs text-[#525866]">
                No notifications dispatched.
              </p>
            ) : (
              notifications.slice(0, 10).map((n) => (
                <div
                  key={n.notificationId}
                  className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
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
        </section>
      </div>
    </div>
  );
}
