import {
  handleRoute,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type {
  IncidentStatus,
  IncidentVerificationStatus,
  RiskLevel,
} from "@/lib/enums";
import { listIncidents } from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const stationId = url.searchParams.get("stationId") ?? undefined;
    const rawStationIds = url.searchParams.get("stationIds");
    const stationIds = rawStationIds
      ? rawStationIds.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    const rawStatuses = url.searchParams.get("status");
    const statusFilter = rawStatuses
      ? (rawStatuses
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean) as IncidentStatus[])
      : undefined;
    const verificationStatusFilter =
      (url.searchParams.get(
        "verificationStatus",
      ) as IncidentVerificationStatus | null) ?? undefined;
    const riskLevelFilter =
      (url.searchParams.get("riskLevel") as RiskLevel | null) ?? undefined;
    const priorityParam = url.searchParams.get("isPrioritySite");
    const isPrioritySite =
      priorityParam === "true"
        ? true
        : priorityParam === "false"
          ? false
          : undefined;
    const fromTimestamp = parseOptionalDate(
      url.searchParams.get("fromTimestamp"),
      "fromTimestamp",
    );
    const toTimestamp = parseOptionalDate(
      url.searchParams.get("toTimestamp"),
      "toTimestamp",
    );

    const incidents = await listIncidents({
      actorSessionToken,
      stationId,
      ...(stationIds && stationIds.length > 0 ? { stationIds } : {}),
      ...(statusFilter && statusFilter.length > 0 ? { statusFilter } : {}),
      verificationStatusFilter,
      riskLevelFilter,
      isPrioritySite,
      fromTimestamp,
      toTimestamp,
    });
    return { incidents, totalCount: incidents.length };
  });
}
