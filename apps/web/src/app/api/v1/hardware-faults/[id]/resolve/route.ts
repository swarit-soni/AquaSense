import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { resolveHardwareFault } from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const { id: faultId } = await context.params;
    const body = await parseJsonBody<{ resolutionNote?: string }>(request);

    return resolveHardwareFault({
      actorSessionToken,
      faultId,
      resolutionNote: body.resolutionNote ?? "",
    });
  });
}
