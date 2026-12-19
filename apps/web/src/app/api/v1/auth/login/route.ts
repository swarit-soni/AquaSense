import {
  handleRoute,
  parseJsonBody,
} from "@/app/api/_lib/route-helpers";
import { authenticateUser } from "@/modules/identity-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = await parseJsonBody<{ email?: string; password?: string }>(
      request,
    );
    return authenticateUser({
      email: body.email ?? "",
      password: body.password ?? "",
    });
  });
}
