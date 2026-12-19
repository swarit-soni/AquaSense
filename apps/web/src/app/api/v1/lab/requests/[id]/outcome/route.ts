import {
  handleRoute,
  labVerificationService,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type { LabVerdict } from "@/lib/enums";
import { syncLabOutcomes } from "@/modules/incident-alert";
import type { BisParameterInput } from "@/modules/lab-verification";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const sessionToken = requireSessionToken(request);
    const { id: requestId } = await context.params;
    const body = await parseJsonBody<{
      verdict?: LabVerdict;
      labReferenceNumber?: string;
      testedAt?: string | Date;
      parameterResults?: BisParameterInput[];
      summaryNotes?: string;
      expectedVersion?: number;
    }>(request);

    const outcome = await labVerificationService.recordLabOutcome({
      sessionToken,
      requestId,
      verdict: body.verdict as LabVerdict,
      labReferenceNumber: body.labReferenceNumber ?? "",
      testedAt: body.testedAt ?? new Date(),
      parameterResults: body.parameterResults ?? [],
      summaryNotes: body.summaryNotes ?? "",
      ...(body.expectedVersion !== undefined
        ? { expectedVersion: body.expectedVersion }
        : {}),
    });

    const syncSummary = await syncLabOutcomes({
      incidentId: outcome.incidentId,
    });

    return { outcome, syncSummary };
  });
}
