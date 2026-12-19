import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ensureAppSeeded,
  evaluateAndProcessTelemetry,
  handleRoute,
  parseJsonBody,
  resetAppRiskBootstrap,
} from "@/app/api/_lib/route-helpers";
import { WaterParameter } from "@/lib/enums";
import { AppError } from "@/lib/errors";
import { resetAllEpic1Stores } from "@/lib/seed";
import { resetAnalyticsStore } from "@/modules/analytics-reporting";
import { resetIncidentStore } from "@/modules/incident-alert";
import { getGlobalLabVerificationStore } from "@/modules/lab-verification";
import { resetPublicPortalStore } from "@/modules/public-portal";
import {
  ingestTelemetry,
  type TelemetryIngestionResult,
} from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

const DEMO_SCENARIOS = [
  "MONSOON_RUNOFF",
  "CHEMICAL_SPIKE",
  "FLATLINED_PROBE",
  "RESET",
] as const;

type DemoScenario = (typeof DEMO_SCENARIOS)[number];

const demoTriggerSchema = z.object({
  scenario: z.enum(DEMO_SCENARIOS),
  stationCode: z.string().trim().min(1).optional(),
});

function resetLabVerificationStore(): void {
  const store = getGlobalLabVerificationStore();
  store.requests.clear();
  store.outcomes.clear();
  store.outcomeByRequestId.clear();
  store.parametersByOutcomeId.clear();
}

export async function POST(request: Request) {
  return handleRoute(
    async () => {
      const rawBody = await parseJsonBody<Record<string, unknown>>(request);
      const parsed = demoTriggerSchema.safeParse(rawBody);
      if (!parsed.success) {
        throw new AppError(
          "INVALID_INPUT",
          `Invalid scenario. Expected one of: ${DEMO_SCENARIOS.join(", ")}.`,
          400,
          { issues: parsed.error.issues },
        );
      }

      const { scenario, stationCode: requestedStationCode } = parsed.data;
      const now = new Date();

      if (scenario === "RESET") {
        resetAllEpic1Stores();
        resetIncidentStore();
        resetLabVerificationStore();
        resetAnalyticsStore();
        resetPublicPortalStore();
        resetAppRiskBootstrap();
        const freshSeed = await ensureAppSeeded();

        return {
          scenario: "RESET" as DemoScenario,
          triggeredAt: now.toISOString(),
          summary: `Reset all in-memory stores and re-seeded ${freshSeed.stations.length} Indian WQMS stations with 24h baseline telemetry.`,
          stationsSeeded: freshSeed.stations.length,
          stationCodes: freshSeed.stations.map((s) => s.stationCode),
        };
      }

      const seed = await ensureAppSeeded();
      const findStation = (defaultCode: string) => {
        const targetCode = requestedStationCode ?? defaultCode;
        const found = seed.stations.find((s) => s.stationCode === targetCode);
        if (!found) {
          throw new AppError(
            "STATION_NOT_FOUND",
            `Seeded station ${targetCode} not found.`,
            404,
          );
        }
        return found;
      };

      if (scenario === "MONSOON_RUNOFF") {
        const station = findStation("WQMS-KA-BLR-001");
        const packetId = `demo-monsoon-${randomUUID().slice(0, 8)}`;

        const ingestion = await ingestTelemetry({
          stationCode: station.stationCode,
          deviceKey: station.deviceKey,
          packetId,
          recordedAt: now,
          readings: [
            { parameterCode: WaterParameter.PH, value: 6.55, unit: "pH" },
            { parameterCode: WaterParameter.TURBIDITY, value: 11.4, unit: "NTU" },
            { parameterCode: WaterParameter.DISSOLVED_OXYGEN, value: 4.1, unit: "mg/L" },
            { parameterCode: WaterParameter.TEMPERATURE, value: 23.1, unit: "°C" },
            { parameterCode: WaterParameter.TDS, value: 495, unit: "mg/L" },
            { parameterCode: WaterParameter.RESIDUAL_CHLORINE, value: 0.04, unit: "mg/L" },
          ],
        });

        const riskResult = await evaluateAndProcessTelemetry(station.stationId, now);

        return {
          scenario,
          triggeredAt: now.toISOString(),
          station: {
            stationId: station.stationId,
            stationCode: station.stationCode,
            name: station.name,
            isPrioritySite: station.isPrioritySite,
            prioritySiteType: station.prioritySiteType,
          },
          summary: `Simulated monsoon microbial runoff at ${station.name} (${station.stationCode}): Turbidity 11.4 NTU, Residual Chlorine 0.04 mg/L -> ${riskResult.assessment.riskLevel} risk (${riskResult.incidentEvaluation.actionTaken}).`,
          ingestion,
          riskAssessment: {
            assessmentId: riskResult.assessment.assessmentId,
            riskLevel: riskResult.assessment.riskLevel,
            riskScore: riskResult.assessment.riskScore,
            detectedPatternType: riskResult.assessment.detectedPatternType,
            evaluationMode: riskResult.assessment.evaluationMode,
            evaluatedViaSidecar: riskResult.evaluatedViaSidecar,
          },
          incidentEvaluation: riskResult.incidentEvaluation,
        };
      }

      if (scenario === "CHEMICAL_SPIKE") {
        const station = findStation("WQMS-UP-VAR-004");
        const packetId = `demo-chemical-${randomUUID().slice(0, 8)}`;

        const ingestion = await ingestTelemetry({
          stationCode: station.stationCode,
          deviceKey: station.deviceKey,
          packetId,
          recordedAt: now,
          readings: [
            { parameterCode: WaterParameter.PH, value: 4.8, unit: "pH" },
            { parameterCode: WaterParameter.TURBIDITY, value: 6.8, unit: "NTU" },
            { parameterCode: WaterParameter.DISSOLVED_OXYGEN, value: 3.8, unit: "mg/L" },
            { parameterCode: WaterParameter.TEMPERATURE, value: 29.4, unit: "°C" },
            { parameterCode: WaterParameter.TDS, value: 2450, unit: "mg/L" },
            { parameterCode: WaterParameter.RESIDUAL_CHLORINE, value: 0.08, unit: "mg/L" },
          ],
        });

        const riskResult = await evaluateAndProcessTelemetry(station.stationId, now);

        return {
          scenario,
          triggeredAt: now.toISOString(),
          station: {
            stationId: station.stationId,
            stationCode: station.stationCode,
            name: station.name,
            isPrioritySite: station.isPrioritySite,
            prioritySiteType: station.prioritySiteType,
          },
          summary: `Simulated industrial chemical spike at ${station.name} (${station.stationCode}): pH 4.8, TDS 2450 mg/L -> ${riskResult.assessment.riskLevel} risk (${riskResult.incidentEvaluation.actionTaken}).`,
          ingestion,
          riskAssessment: {
            assessmentId: riskResult.assessment.assessmentId,
            riskLevel: riskResult.assessment.riskLevel,
            riskScore: riskResult.assessment.riskScore,
            detectedPatternType: riskResult.assessment.detectedPatternType,
            evaluationMode: riskResult.assessment.evaluationMode,
            evaluatedViaSidecar: riskResult.evaluatedViaSidecar,
          },
          incidentEvaluation: riskResult.incidentEvaluation,
        };
      }

      // FLATLINED_PROBE scenario: 4 consecutive identical pH readings trigger hardware fault & quarantine
      const station = findStation("WQMS-KA-BLR-002");
      const ingestionResults: TelemetryIngestionResult[] = [];
      const openedFaultIds: string[] = [];
      let totalQuarantined = 0;

      for (let i = 0; i < 4; i += 1) {
        const recordedAt = new Date(now.getTime() - (3 - i) * 60 * 1000);
        const res = await ingestTelemetry({
          stationCode: station.stationCode,
          deviceKey: station.deviceKey,
          packetId: `demo-flatline-${randomUUID().slice(0, 6)}-${i + 1}`,
          recordedAt,
          readings: [
            // Frozen pH probe outputting exact constant 7.40 across 4 consecutive packets
            { parameterCode: WaterParameter.PH, value: 7.4, unit: "pH" },
            { parameterCode: WaterParameter.TURBIDITY, value: 0.72 + i * 0.04, unit: "NTU" },
            { parameterCode: WaterParameter.DISSOLVED_OXYGEN, value: 6.45 - i * 0.03, unit: "mg/L" },
            { parameterCode: WaterParameter.TEMPERATURE, value: 25.0 + i * 0.1, unit: "°C" },
            { parameterCode: WaterParameter.TDS, value: 418 + i * 2, unit: "mg/L" },
            { parameterCode: WaterParameter.RESIDUAL_CHLORINE, value: 0.34 + i * 0.01, unit: "mg/L" },
          ],
        });
        ingestionResults.push(res);
        totalQuarantined += res.quarantinedCount;
        openedFaultIds.push(...res.openedFaultIds);
      }

      const uniqueFaultIds = Array.from(new Set(openedFaultIds));

      return {
        scenario,
        triggeredAt: now.toISOString(),
        station: {
          stationId: station.stationId,
          stationCode: station.stationCode,
          name: station.name,
          isPrioritySite: station.isPrioritySite,
          prioritySiteType: station.prioritySiteType,
        },
        summary: `Simulated flatlined pH probe (constant 7.40 x 4 packets) at ${station.name} (${station.stationCode}): quarantined ${totalQuarantined} reading(s), opened ${uniqueFaultIds.length} hardware fault(s), and prevented false contamination alerting.`,
        packetsSent: ingestionResults.length,
        totalQuarantined,
        openedFaultIds: uniqueFaultIds,
        latestIngestion: ingestionResults[ingestionResults.length - 1],
      };
    },
    { seed: false },
  );
}
