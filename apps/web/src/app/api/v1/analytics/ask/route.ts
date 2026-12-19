import {
  handleRoute,
  parseJsonBody,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import {
  askAnalyticsQuestion,
  type AskAnalyticsQuestionInput,
} from "@/modules/analytics-reporting";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const body = await parseJsonBody<
      Partial<Omit<AskAnalyticsQuestionInput, "actorSessionToken">>
    >(request);

    return askAnalyticsQuestion({
      ...body,
      actorSessionToken,
      questionText: body.questionText ?? "",
    });
  });
}
