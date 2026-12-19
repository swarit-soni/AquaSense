import {
  handleRoute,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { getIncidentDetail } from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: incidentId } = await context.params;
    return getIncidentDetail({ actorSessionToken, incidentId });
  });
}
