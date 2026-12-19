import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import {
  resolveIncident,
  type LocalizedPublicText,
} from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: incidentId } = await context.params;
    const body = await parseJsonBody<{
      resolutionSummary?: string;
      publicAdvisorySummary?: string;
      localizedAdvisorySummaries?: LocalizedPublicText[];
      cancelPendingLabRequest?: boolean;
    }>(request);

    return resolveIncident({
      actorSessionToken,
      incidentId,
      resolutionSummary: body.resolutionSummary ?? "",
      publicAdvisorySummary: body.publicAdvisorySummary ?? "",
      ...(body.localizedAdvisorySummaries
        ? { localizedAdvisorySummaries: body.localizedAdvisorySummaries }
        : {}),
      cancelPendingLabRequest: body.cancelPendingLabRequest ?? false,
    });
  });
}
