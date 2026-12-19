import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type {
  StationOperationalStatus,
  WaterSourceType,
} from "@/lib/enums";
import {
  listStations,
  registerStation,
  type RegisterStationInput,
} from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const district = url.searchParams.get("district") ?? undefined;
    const blockOrUlb = url.searchParams.get("blockOrUlb") ?? undefined;
    const searchQuery = url.searchParams.get("searchQuery") ?? undefined;
    const sourceType =
      (url.searchParams.get("sourceType") as WaterSourceType | null) ??
      undefined;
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

    const stations = await listStations({
      district,
      blockOrUlb,
      searchQuery,
      sourceType,
      isPrioritySite,
      operationalStatus,
    });
    return { stations, totalCount: stations.length };
  });
}

export async function POST(request: Request) {
  return handleRoute(
    async () => {
      const actorSessionToken = requireSessionToken(request);
      const body = await parseJsonBody<Omit<RegisterStationInput, "actorSessionToken">>(
        request,
      );
      return registerStation({
        ...body,
        actorSessionToken,
      });
    },
    { status: 201 },
  );
}
