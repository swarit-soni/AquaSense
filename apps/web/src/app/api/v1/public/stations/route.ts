import { handleRoute } from "@/app/api/_lib/route-helpers";
import type {
  PublicLanguageCode,
  PublicVerificationStatus,
  RiskLevel,
  WaterSourceType,
} from "@/lib/enums";
import { searchPublicStations } from "@/modules/public-portal";

export const dynamic = "force-dynamic";

/**
 * Login-free citizen endpoint for searching public water quality stations.
 */
export async function GET(request: Request) {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const district = url.searchParams.get("district") ?? undefined;
    const blockOrUlb = url.searchParams.get("blockOrUlb") ?? undefined;
    const searchQuery =
      url.searchParams.get("searchQuery") ??
      url.searchParams.get("q") ??
      undefined;
    const sourceType =
      (url.searchParams.get("sourceType") as WaterSourceType | null) ??
      undefined;
    const priorityParam = url.searchParams.get("isPrioritySite");
    const isPrioritySite =
      priorityParam === "true"
        ? true
        : priorityParam === "false"
          ? false
          : undefined;
    const riskLevelFilter =
      (url.searchParams.get("riskLevel") as RiskLevel | null) ?? undefined;
    const verificationStatusFilter =
      (url.searchParams.get(
        "verificationStatus",
      ) as PublicVerificationStatus | null) ?? undefined;
    const preferredLanguage =
      (url.searchParams.get("lang") as PublicLanguageCode | null) ??
      (url.searchParams.get("preferredLanguage") as PublicLanguageCode | null) ??
      "EN";

    return searchPublicStations({
      district,
      blockOrUlb,
      searchQuery,
      sourceType,
      isPrioritySite,
      riskLevelFilter,
      verificationStatusFilter,
      preferredLanguage,
    });
  });
}
