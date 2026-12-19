import {
  handleRoute,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type { WaterParameter } from "@/lib/enums";
import { getInternalTelemetryView } from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: stationId } = await context.params;
    const url = new URL(request.url);
    const fromTimestamp = parseOptionalDate(
      url.searchParams.get("fromTimestamp"),
      "fromTimestamp",
    );
    const toTimestamp = parseOptionalDate(
      url.searchParams.get("toTimestamp"),
      "toTimestamp",
    );
    const rawParams = url.searchParams.get("parameterCodes");
    const parameterCodes = rawParams
      ? (rawParams
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean) as WaterParameter[])
      : undefined;

    return getInternalTelemetryView({
      actorSessionToken,
      stationId,
      fromTimestamp,
      toTimestamp,
      ...(parameterCodes && parameterCodes.length > 0
        ? { parameterCodes }
        : {}),
    });
  });
}
