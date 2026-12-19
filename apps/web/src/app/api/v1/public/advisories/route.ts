import {
  handleRoute,
  parseOptionalDate,
} from "@/app/api/_lib/route-helpers";
import type { PublicLanguageCode } from "@/lib/enums";
import { listPublicResolvedAdvisories } from "@/modules/public-portal";

export const dynamic = "force-dynamic";

/**
 * Login-free citizen endpoint for listing resolved public water safety advisories.
 */
export async function GET(request: Request) {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const stationId = url.searchParams.get("stationId") ?? undefined;
    const fromTimestamp = parseOptionalDate(
      url.searchParams.get("fromTimestamp"),
      "fromTimestamp",
    );
    const toTimestamp = parseOptionalDate(
      url.searchParams.get("toTimestamp"),
      "toTimestamp",
    );
    const preferredLanguage =
      (url.searchParams.get("lang") as PublicLanguageCode | null) ??
      (url.searchParams.get("preferredLanguage") as PublicLanguageCode | null) ??
      "EN";

    return listPublicResolvedAdvisories({
      stationId,
      fromTimestamp,
      toTimestamp,
      preferredLanguage,
    });
  });
}
