import {
  handleRoute,
  parseJsonBody,
  parseOptionalDate,
} from "@/app/api/_lib/route-helpers";
import {
  PublicDatasetType,
  PublicExportFormat,
  type WaterParameter,
} from "@/lib/enums";
import {
  getPublicDownloadArtifact,
  requestPublicDatasetDownload,
} from "@/modules/public-portal";

export const dynamic = "force-dynamic";

/**
 * Login-free citizen endpoint for generating and retrieving open water-safety datasets (CSV/JSON).
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    const body = await parseJsonBody<{
      datasetType?: PublicDatasetType;
      format?: PublicExportFormat;
      stationId?: string;
      fromTimestamp?: string | Date;
      toTimestamp?: string | Date;
      parameterCodes?: WaterParameter[];
    }>(request);

    const now = new Date();
    const toTimestamp =
      parseOptionalDate(body.toTimestamp, "toTimestamp") ?? now;
    const fromTimestamp =
      parseOptionalDate(body.fromTimestamp, "fromTimestamp") ??
      new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const summary = await requestPublicDatasetDownload({
      datasetType: body.datasetType ?? PublicDatasetType.VALIDATED_MEASUREMENTS,
      format: body.format ?? PublicExportFormat.CSV,
      stationId: body.stationId,
      fromTimestamp,
      toTimestamp,
      ...(body.parameterCodes && body.parameterCodes.length > 0
        ? { parameterCodes: body.parameterCodes }
        : {}),
    });

    const artifact = await getPublicDownloadArtifact(summary.downloadId);

    return { summary, artifact };
  });
}
