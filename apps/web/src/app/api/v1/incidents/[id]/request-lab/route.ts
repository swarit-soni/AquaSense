import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { requestLabVerification } from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: incidentId } = await context.params;
    const body = await parseJsonBody<{ additionalTests?: string[] }>(request);

    return requestLabVerification({
      actorSessionToken,
      incidentId,
      ...(body.additionalTests && body.additionalTests.length > 0
        ? { additionalTests: body.additionalTests }
        : {}),
    });
  });
}
