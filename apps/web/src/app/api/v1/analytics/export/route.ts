import {
  handleRoute,
  parseJsonBody,
  parseOptionalDate,
  requireSessionToken,
} from "@/app/api/_lib/route-helpers";
import {
  ExportFormat,
  ReportType,
  type IncidentStatus,
  type IncidentVerificationStatus,
  type WaterParameter,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import {
  downloadReportExport,
  exportIncidentResolutionReport,
  exportStationMeasurementHistory,
} from "@/modules/analytics-reporting";
import { listStations } from "@/modules/station-telemetry";

export const dynamic = "force-dynamic";

interface ExportRequestBody {
  reportType?: ReportType;
  format?: ExportFormat;
  district?: string;
  blockOrUlb?: string;
  stationIds?: string[];
  parameterCodes?: WaterParameter[];
  statusFilter?: IncidentStatus[];
  verificationStatusFilter?: IncidentVerificationStatus;
  isPrioritySite?: boolean;
  fromTimestamp?: string | Date;
  toTimestamp?: string | Date;
  includeBisLimits?: boolean;
  includeTreatmentActions?: boolean;
  includeEscalations?: boolean;
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const actorSessionToken = requireSessionToken(request);
    const body = await parseJsonBody<ExportRequestBody>(request);

    const now = new Date();
    const toTimestamp =
      parseOptionalDate(body.toTimestamp, "toTimestamp") ?? now;
    const fromTimestamp =
      parseOptionalDate(body.fromTimestamp, "fromTimestamp") ??
      new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const format = body.format ?? ExportFormat.CSV;
    const reportType = body.reportType ?? ReportType.STATION_MEASUREMENT_HISTORY;

    if (reportType === ReportType.STATION_MEASUREMENT_HISTORY) {
      let stationIds = body.stationIds;
      if (!stationIds || stationIds.length === 0) {
        const allStations = await listStations({
          district: body.district,
          blockOrUlb: body.blockOrUlb,
          isPrioritySite: body.isPrioritySite,
        });
        stationIds = allStations.map((s) => s.stationId);
      }

      const exportJob = await exportStationMeasurementHistory({
        actorSessionToken,
        stationIds,
        fromTimestamp,
        toTimestamp,
        ...(body.parameterCodes && body.parameterCodes.length > 0
          ? { parameterCodes: body.parameterCodes }
          : {}),
        format,
        includeBisLimits: body.includeBisLimits ?? true,
      });

      const artifact = await downloadReportExport({
        actorSessionToken,
        exportId: exportJob.exportId,
      });

      return { exportJob, artifact };
    }

    if (reportType === ReportType.INCIDENT_RESOLUTION_REPORT) {
      const exportJob = await exportIncidentResolutionReport({
        actorSessionToken,
        district: body.district,
        blockOrUlb: body.blockOrUlb,
        ...(body.stationIds && body.stationIds.length > 0
          ? { stationIds: body.stationIds }
          : {}),
        ...(body.statusFilter && body.statusFilter.length > 0
          ? { statusFilter: body.statusFilter }
          : {}),
        verificationStatusFilter: body.verificationStatusFilter,
        isPrioritySite: body.isPrioritySite,
        fromTimestamp,
        toTimestamp,
        format,
        includeTreatmentActions: body.includeTreatmentActions ?? true,
        includeEscalations: body.includeEscalations ?? true,
      });

      const artifact = await downloadReportExport({
        actorSessionToken,
        exportId: exportJob.exportId,
      });

      return { exportJob, artifact };
    }

    throw new AppError(
      "INVALID_INPUT",
      `Unsupported reportType: ${String(reportType)}`,
      400,
    );
  });
}
