import {
  handleRoute,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type {
  GroundingVerificationStatus,
  NarrativeAuditType,
  NarrativeGenerationMode,
} from "@/lib/enums";
import { listNarrativeAuditLogs } from "@/modules/analytics-reporting";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const auditType =
      (url.searchParams.get("auditType") as NarrativeAuditType | null) ??
      undefined;
    const requestedByUserId =
      url.searchParams.get("requestedByUserId") ?? undefined;
    const generationMode =
      (url.searchParams.get(
        "generationMode",
      ) as NarrativeGenerationMode | null) ?? undefined;
    const verificationStatus =
      (url.searchParams.get(
        "verificationStatus",
      ) as GroundingVerificationStatus | null) ?? undefined;
    const fromTimestamp = parseOptionalDate(
      url.searchParams.get("fromTimestamp"),
      "fromTimestamp",
    );
    const toTimestamp = parseOptionalDate(
      url.searchParams.get("toTimestamp"),
      "toTimestamp",
    );

    const logs = await listNarrativeAuditLogs({
      actorSessionToken,
      auditType,
      requestedByUserId,
      generationMode,
      verificationStatus,
      fromTimestamp,
      toTimestamp,
    });

    return { logs, totalCount: logs.length };
  });
}
