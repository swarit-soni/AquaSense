/**
 * AquaSense WQMS Demo Simulator CLI
 *
 * Usage:
 *   pnpm --filter web exec tsx ../../scripts/wqms-simulator.ts <scenario> [--url=http://localhost:3000] [--station=WQMS-KA-BLR-001]
 *
 * Scenarios:
 *   MONSOON_RUNOFF   - High turbidity + depleted chlorine at Yelahanka School Overhead Tank (Priority Site)
 *   CHEMICAL_SPIKE   - Severe acidic pH + TDS surge at Varanasi Ganga River Intake Station
 *   FLATLINED_PROBE  - Stuck pH probe (4 identical readings) at Whitefield Anganwadi Borewell -> Hardware Fault
 *   RESET            - Reset all in-memory stores and re-seed 6 Indian WQMS stations
 */

const VALID_SCENARIOS = [
  "MONSOON_RUNOFF",
  "CHEMICAL_SPIKE",
  "FLATLINED_PROBE",
  "RESET",
] as const;

type Scenario = (typeof VALID_SCENARIOS)[number];

function printUsage(): void {
  console.log("AquaSense WQMS Demo Simulator");
  console.log("");
  console.log("Usage:");
  console.log(
    "  pnpm --filter web exec tsx ../../scripts/wqms-simulator.ts <scenario> [--url=http://localhost:3000] [--station=CODE]",
  );
  console.log("");
  console.log(`Scenarios: ${VALID_SCENARIOS.join(" | ")}`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(0);
  }

  const rawScenario = args[0]?.toUpperCase() as Scenario;
  if (!VALID_SCENARIOS.includes(rawScenario)) {
    console.error(
      `Invalid scenario "${args[0]}". Expected one of: ${VALID_SCENARIOS.join(", ")}`,
    );
    printUsage();
    process.exit(1);
  }

  let baseUrl = process.env.AQUASENSE_WEB_URL ?? "http://localhost:3000";
  let stationCode: string | undefined;

  for (const arg of args.slice(1)) {
    if (arg.startsWith("--url=")) {
      baseUrl = arg.slice("--url=".length);
    } else if (arg.startsWith("--station=")) {
      stationCode = arg.slice("--station=".length);
    }
  }

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/api/v1/demo/trigger`;
  console.log(`[WQMS Simulator] Triggering scenario "${rawScenario}" -> ${endpoint}`);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      scenario: rawScenario,
      ...(stationCode ? { stationCode } : {}),
    }),
  });

  const payload = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!response.ok) {
    console.error(
      `[WQMS Simulator] Request failed (HTTP ${response.status}):`,
      JSON.stringify(payload, null, 2),
    );
    process.exit(1);
  }

  console.log(`[WQMS Simulator] Success (HTTP ${response.status})`);
  if (payload && typeof payload.summary === "string") {
    console.log(`Summary: ${payload.summary}`);
  }
  console.log(JSON.stringify(payload, null, 2));
}

main().catch((err) => {
  console.error("[WQMS Simulator] Unexpected error:", err);
  process.exit(1);
});
