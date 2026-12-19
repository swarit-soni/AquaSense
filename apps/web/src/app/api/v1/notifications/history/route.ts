import {
  handleRoute,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type { NoticeType } from "@/lib/enums";
import {
  getDispatchHistory,
  type NotificationRecordSummary,
} from "@/modules/notification-escalation";
import { listStations } from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const stationId = url.searchParams.get("stationId") ?? undefined;
    const noticeType =
      (url.searchParams.get("noticeType") as NoticeType | null) ?? undefined;
    const fromDate = parseOptionalDate(
      url.searchParams.get("fromDate"),
      "fromDate",
    );
    const toDate = parseOptionalDate(
      url.searchParams.get("toDate"),
      "toDate",
    );

    if (stationId) {
      const notifications = await getDispatchHistory({
        actorSessionToken,
        stationId,
        noticeType,
        fromDate,
        toDate,
      });
      return { notifications, totalCount: notifications.length };
    }

    const stations = await listStations();
    const perStation = await Promise.all(
      stations.map((s) =>
        getDispatchHistory({
          actorSessionToken,
          stationId: s.stationId,
          noticeType,
          fromDate,
          toDate,
        }).catch(() => [] as NotificationRecordSummary[]),
      ),
    );

    const notifications = perStation
      .flat()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return { notifications, totalCount: notifications.length };
  });
}
