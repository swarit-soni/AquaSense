import {
  handleRoute,
  labVerificationService,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import type { RiskLevel, VerificationStatus } from "@/lib/enums";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const sessionToken = requireSessionToken(request);
    const url = new URL(request.url);
    const rawStatus = url.searchParams.get("status");
    const statusFilter = rawStatus
      ? (rawStatus
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean) as VerificationStatus[])
      : undefined;
    const priorityParam = url.searchParams.get("prioritySiteOnly");
    const prioritySiteOnly =
      priorityParam === "true"
        ? true
        : priorityParam === "false"
          ? false
          : undefined;
    const riskLevelFilter =
      (url.searchParams.get("riskLevel") as RiskLevel | null) ?? undefined;

    const queue = await labVerificationService.getTestingQueue({
      sessionToken,
      ...(statusFilter && statusFilter.length > 0 ? { statusFilter } : {}),
      prioritySiteOnly,
      riskLevelFilter,
    });
    return { requests: queue, totalCount: queue.length };
  });
}
