import {
  handleRoute,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type {
  RiskLevel,
  StationOperationalStatus,
  WaterSourceType,
} from "@/lib/enums";
import { getRegionalRiskOverview } from "@/modules/analytics-reporting";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const district = url.searchParams.get("district") ?? undefined;
    const blockOrUlb = url.searchParams.get("blockOrUlb") ?? undefined;
    const sourceType =
      (url.searchParams.get("sourceType") as WaterSourceType | null) ??
      undefined;
    const minRiskLevel =
      (url.searchParams.get("minRiskLevel") as RiskLevel | null) ?? undefined;
    const operationalStatus =
      (url.searchParams.get(
        "operationalStatus",
      ) as StationOperationalStatus | null) ?? undefined;
    const priorityParam = url.searchParams.get("isPrioritySite");
    const isPrioritySite =
      priorityParam === "true"
        ? true
        : priorityParam === "false"
          ? false
          : undefined;

    return getRegionalRiskOverview({
      actorSessionToken,
      district,
      blockOrUlb,
      sourceType,
      isPrioritySite,
      minRiskLevel,
      operationalStatus,
    });
  });
}
