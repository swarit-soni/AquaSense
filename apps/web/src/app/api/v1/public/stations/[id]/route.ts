import {
  handleRoute,
  parseOptionalDate,
} from "@/app/api/_lib/route-helpers";
import type { PublicLanguageCode } from "@/lib/enums";
import {
  getPublicStationOverview,
  getPublicStationTrends,
} from "@/modules/public-portal";

export const dynamic = "force-dynamic";

/**
 * Login-free citizen endpoint for viewing a single station's safety overview
 * and recent 24-hour BIS-annotated parameter trends.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const { id: stationId } = await context.params;
    const url = new URL(request.url);
    const preferredLanguage =
      (url.searchParams.get("lang") as PublicLanguageCode | null) ??
      (url.searchParams.get("preferredLanguage") as PublicLanguageCode | null) ??
      "EN";
    const includeTrends = url.searchParams.get("includeTrends") !== "false";

    const overview = await getPublicStationOverview({
      stationId,
      preferredLanguage,
    });

    if (!includeTrends) {
      return overview;
    }

    const now = new Date();
    const toTimestamp =
      parseOptionalDate(url.searchParams.get("toTimestamp"), "toTimestamp") ??
      now;
    const fromTimestamp =
      parseOptionalDate(
        url.searchParams.get("fromTimestamp"),
        "fromTimestamp",
      ) ?? new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const trends = await getPublicStationTrends({
      stationId,
      fromTimestamp,
      toTimestamp,
    });

    return {
      ...overview,
      trends,
    };
  });
}
