import {
  handleRoute,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type {
  HardwareFaultStatus,
  HardwareFaultType,
} from "@/lib/enums";
import { getHardwareFaults } from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const stationId = url.searchParams.get("stationId") ?? undefined;
    const status =
      (url.searchParams.get("status") as HardwareFaultStatus | null) ??
      undefined;
    const faultType =
      (url.searchParams.get("faultType") as HardwareFaultType | null) ??
      undefined;

    const faults = await getHardwareFaults({
      actorSessionToken,
      stationId,
      status,
      faultType,
    });
    return { faults, totalCount: faults.length };
  });
}
