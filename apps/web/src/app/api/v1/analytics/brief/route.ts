import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { NarrativeBriefType } from "@/lib/enums";
import {
  generateExecutiveBrief,
  type GenerateExecutiveBriefInput,
} from "@/modules/analytics-reporting";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const body = await parseJsonBody<
      Partial<Omit<GenerateExecutiveBriefInput, "actorSessionToken">>
    >(request);

    return generateExecutiveBrief({
      ...body,
      actorSessionToken,
      briefType: body.briefType ?? NarrativeBriefType.REGIONAL_EXECUTIVE_BRIEF,
    });
  });
}
