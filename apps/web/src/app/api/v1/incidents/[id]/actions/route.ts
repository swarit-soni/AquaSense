import {
  handleRoute,
  parseJsonBody,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type { TreatmentActionCategory } from "@/lib/enums";
import { logTreatmentAction } from "@/modules/incident-alert";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(
    async () => {
      const actorSessionToken = requireSessionToken(request);
      const { id: incidentId } = await context.params;
      const body = await parseJsonBody<{
        actionCategory?: TreatmentActionCategory;
        actionDescription?: string;
        performedAt?: string | Date;
      }>(request);

      return logTreatmentAction({
        actorSessionToken,
        incidentId,
        actionCategory: body.actionCategory as TreatmentActionCategory,
        actionDescription: body.actionDescription ?? "",
        performedAt:
          parseOptionalDate(body.performedAt, "performedAt") ?? new Date(),
      });
    },
    { status: 201 },
  );
}
