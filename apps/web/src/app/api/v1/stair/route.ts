import { NextResponse } from "next/server";

const SIDECAR_BASE = (
  process.env.INTELLIGENCE_SERVICE_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export async function GET() {
  try {
    const res = await fetch(`${SIDECAR_BASE}/api/v1/stair/stats`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        errorCode: "INTELLIGENCE_UNAVAILABLE",
        message:
          err instanceof Error
            ? err.message
            : "Failed to fetch STAIR stats from intelligence sidecar.",
      },
      { status: 503 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "search" | "backtest";
      [key: string]: unknown;
    };
    const action = body.action === "backtest" ? "backtest" : "search";
    const { action: _ignored, ...payload } = body;

    const endpoint =
      action === "backtest"
        ? `${SIDECAR_BASE}/api/v1/stair/backtest`
        : `${SIDECAR_BASE}/api/v1/stair/search`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(action === "backtest" ? 45_000 : 15_000),
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        errorCode: "INTELLIGENCE_UNAVAILABLE",
        message:
          err instanceof Error
            ? err.message
            : "STAIR request to intelligence sidecar failed.",
      },
      { status: 503 },
    );
  }
}
