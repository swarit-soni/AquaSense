import {
  handleRoute,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import { verifySession } from "@/modules/identity-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const sessionToken = requireSessionToken(request);
    return verifySession(sessionToken);
  });
}
