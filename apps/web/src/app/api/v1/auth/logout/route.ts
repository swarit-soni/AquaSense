import {
  handleRoute,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { revokeSession } from "@/modules/identity-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const sessionToken = requireSessionToken(request);
    return revokeSession(sessionToken);
  });
}
