import {
  evaluateAndProcessTelemetry,
  handleRoute,
  parseJsonBody,
} from "@/app/api/_lib/route-helpers";
import {
  ingestTelemetry,
  type IngestTelemetryInput,
} from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = await parseJsonBody<IngestTelemetryInput>(request);
    const ingestion = await ingestTelemetry(body);

    if (ingestion.validatedCount > 0) {
      const riskResult = await evaluateAndProcessTelemetry(ingestion.stationId);
      return {
        ingestion,
        riskAssessment: riskResult.assessment,
        incidentEvaluation: riskResult.incidentEvaluation,
        evaluatedViaSidecar: riskResult.evaluatedViaSidecar,
      };
    }

    return {
      ingestion,
      riskAssessment: null,
      incidentEvaluation: null,
      evaluatedViaSidecar: false,
    };
  });
}
