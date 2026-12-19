import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { acknowledgeIncident } from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: incidentId } = await context.params;
    const body = await parseJsonBody<{ acknowledgementNote?: string }>(request);
    return acknowledgeIncident({
      actorSessionToken,
      incidentId,
      ...(body.acknowledgementNote
        ? { acknowledgementNote: body.acknowledgementNote }
        : {}),
    });
  });
}
