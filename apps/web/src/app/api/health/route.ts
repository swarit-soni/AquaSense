import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/db";
import { intelligenceClient } from "@/lib/intelligence-client";

export const dynamic = "force-dynamic";

export async function GET() {
  const [dbHealth, intelligenceHealth] = await Promise.all([
    checkDatabaseHealth(),
    intelligenceClient
      .health()
      .then((res) => ({
        reachable: true,
        status: res.status,
        version: res.version,
        geminiConfigured: res.geminiConfigured,
      }))
      .catch((err) => ({
        reachable: false,
        status: "unreachable",
        error: err instanceof Error ? err.message : "Unknown error",
      })),
  ]);

  return NextResponse.json(
    {
      status: "ok",
      service: "aquasense-web",
      timestamp: new Date().toISOString(),
      dependencies: {
        database: dbHealth,
        intelligenceSidecar: intelligenceHealth,
      },
    },
    { status: 200 },
  );
}
