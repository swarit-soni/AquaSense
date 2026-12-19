import { createHash } from "node:crypto";
import { ExportFormat, ReportType } from "@/lib/enums";
import type { IncidentDetail } from "@/modules/incident-alert";
import type {
  ParameterLimitSummary,
  StationProfile,
  ValidatedReadingItem,
} from "@/modules/station-telemetry";

export interface MeasurementHistoryExportDataset {
  station: StationProfile;
  parameterLimits: ParameterLimitSummary[];
  readings: ValidatedReadingItem[];
}

export interface FormattedReportArtifact {
  fileName: string;
  payloadContent: string;
  contentChecksum: string;
  sizeBytes: number;
  recordCount: number;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = value instanceof Date ? value.toISOString() : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateTag(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
}

/**
 * Generates a deterministic, lightweight valid PDF 1.4 text document
 * containing regulatory report lines without external PDF binary dependencies.
 */
function buildDeterministicTextPdf(title: string, lines: string[]): string {
  const maxLines = Math.min(lines.length, 48);
  const contentLines = [
    "BT",
    "/F1 10 Tf",
    "40 760 Td",
    `(${escapePdfText(title)}) Tj`,
    "0 -18 Td",
  ];

  for (let i = 0; i < maxLines; i += 1) {
    const line = lines[i] ?? "";
    contentLines.push(`(${escapePdfText(line.slice(0, 110))}) Tj`);
    contentLines.push("0 -14 Td");
  }
  if (lines.length > maxLines) {
    contentLines.push(
      `(${escapePdfText(`... ${lines.length - maxLines} additional rows omitted in PDF summary preview; see CSV/JSON for full table.`)}) Tj`,
    );
  }
  contentLines.push("ET");

  const streamBody = contentLines.join("\n");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return pdf;
}

export class ReportFormatter {
  computeContentChecksum(payload: string): string {
    return createHash("sha256").update(payload, "utf8").digest("hex");
  }

  formatMeasurementHistory(params: {
    datasets: MeasurementHistoryExportDataset[];
    fromTimestamp: Date;
    toTimestamp: Date;
    format: ExportFormat;
    includeBisLimits: boolean;
    generatedAt: Date;
    requestedByUserId: string;
  }): FormattedReportArtifact {
    const sortedDatasets = [...params.datasets].sort((a, b) =>
      a.station.stationCode.localeCompare(b.station.stationCode),
    );

    const flatRows: Array<{
      stationId: string;
      stationCode: string;
      stationName: string;
      district: string;
      blockOrUlb: string;
      sourceType: string;
      isPrioritySite: boolean;
      parameterCode: string;
      value: number;
      unit: string;
      recordedAt: string;
      bisAcceptableMin: number | null;
      bisAcceptableMax: number | null;
      bisPermissibleMax: number | null;
    }> = [];

    for (const dataset of sortedDatasets) {
      const sortedReadings = [...dataset.readings].sort(
        (a, b) =>
          a.recordedAt.getTime() - b.recordedAt.getTime() ||
          a.parameterCode.localeCompare(b.parameterCode),
      );

      for (const reading of sortedReadings) {
        flatRows.push({
          stationId: dataset.station.stationId,
          stationCode: dataset.station.stationCode,
          stationName: dataset.station.name,
          district: dataset.station.district,
          blockOrUlb: dataset.station.blockOrUlb,
          sourceType: dataset.station.sourceType,
          isPrioritySite: dataset.station.isPrioritySite,
          parameterCode: reading.parameterCode,
          value: reading.value,
          unit: reading.unit,
          recordedAt: reading.recordedAt.toISOString(),
          bisAcceptableMin: reading.bisAcceptableMin,
          bisAcceptableMax: reading.bisAcceptableMax,
          bisPermissibleMax: reading.bisPermissibleMax,
        });
      }
    }

    const ext = params.format.toLowerCase();
    const fileName = `aquasense-measurements-${formatDateTag(params.fromTimestamp)}-to-${formatDateTag(params.toTimestamp)}.${ext}`;
    let payloadContent: string;

    if (params.format === ExportFormat.CSV) {
      const baseHeaders = [
        "stationId",
        "stationCode",
        "stationName",
        "district",
        "blockOrUlb",
        "sourceType",
        "isPrioritySite",
        "parameterCode",
        "value",
        "unit",
        "recordedAt",
      ];
      const headers = params.includeBisLimits
        ? [
            ...baseHeaders,
            "bisAcceptableMin",
            "bisAcceptableMax",
            "bisPermissibleMax",
          ]
        : baseHeaders;

      const lines = [
        `# AquaSense Regulatory Export: ${ReportType.STATION_MEASUREMENT_HISTORY}`,
        `# Standard: BIS IS 10500:2012 | Window: ${params.fromTimestamp.toISOString()} to ${params.toTimestamp.toISOString()} | GeneratedAt: ${params.generatedAt.toISOString()}`,
        headers.join(","),
      ];

      for (const row of flatRows) {
        const values: unknown[] = [
          row.stationId,
          row.stationCode,
          row.stationName,
          row.district,
          row.blockOrUlb,
          row.sourceType,
          row.isPrioritySite,
          row.parameterCode,
          row.value,
          row.unit,
          row.recordedAt,
        ];
        if (params.includeBisLimits) {
          values.push(
            row.bisAcceptableMin,
            row.bisAcceptableMax,
            row.bisPermissibleMax,
          );
        }
        lines.push(values.map(escapeCsvCell).join(","));
      }
      payloadContent = `${lines.join("\n")}\n`;
    } else if (params.format === ExportFormat.JSON) {
      const document = {
        metadata: {
          reportType: ReportType.STATION_MEASUREMENT_HISTORY,
          standard: "BIS IS 10500:2012",
          fromTimestamp: params.fromTimestamp.toISOString(),
          toTimestamp: params.toTimestamp.toISOString(),
          generatedAt: params.generatedAt.toISOString(),
          requestedByUserId: params.requestedByUserId,
          includeBisLimits: params.includeBisLimits,
          stationCount: sortedDatasets.length,
          recordCount: flatRows.length,
        },
        records: flatRows.map((row) =>
          params.includeBisLimits
            ? row
            : {
                stationId: row.stationId,
                stationCode: row.stationCode,
                stationName: row.stationName,
                district: row.district,
                blockOrUlb: row.blockOrUlb,
                sourceType: row.sourceType,
                isPrioritySite: row.isPrioritySite,
                parameterCode: row.parameterCode,
                value: row.value,
                unit: row.unit,
                recordedAt: row.recordedAt,
              },
        ),
      };
      payloadContent = `${JSON.stringify(document, null, 2)}\n`;
    } else {
      const pdfLines = [
        `Report Type: ${ReportType.STATION_MEASUREMENT_HISTORY}`,
        `Standard: BIS IS 10500:2012`,
        `Window: ${params.fromTimestamp.toISOString()} to ${params.toTimestamp.toISOString()}`,
        `GeneratedAt: ${params.generatedAt.toISOString()} | Records: ${flatRows.length}`,
        "--------------------------------------------------------------------------------",
        ...flatRows.map((r) => {
          const bisPart = params.includeBisLimits
            ? ` | BIS[${r.bisAcceptableMin ?? "-"}..${r.bisAcceptableMax ?? "-"} / perm ${r.bisPermissibleMax ?? "-"}]`
            : "";
          return `${r.recordedAt} | ${r.stationCode} | ${r.parameterCode}=${r.value} ${r.unit}${bisPart}`;
        }),
      ];
      payloadContent = buildDeterministicTextPdf(
        "AquaSense Station Measurement History Report",
        pdfLines,
      );
    }

    const contentChecksum = this.computeContentChecksum(payloadContent);
    return {
      fileName,
      payloadContent,
      contentChecksum,
      sizeBytes: Buffer.byteLength(payloadContent, "utf8"),
      recordCount: flatRows.length,
    };
  }

  formatIncidentResolutionReport(params: {
    incidents: Array<{
      detail: IncidentDetail;
      district: string | null;
      blockOrUlb: string | null;
      sourceType: string | null;
    }>;
    fromTimestamp: Date;
    toTimestamp: Date;
    format: ExportFormat;
    includeTreatmentActions: boolean;
    includeEscalations: boolean;
    generatedAt: Date;
    requestedByUserId: string;
  }): FormattedReportArtifact {
    const sorted = [...params.incidents].sort(
      (a, b) => b.detail.openedAt.getTime() - a.detail.openedAt.getTime(),
    );

    const ext = params.format.toLowerCase();
    const fileName = `aquasense-incidents-${formatDateTag(params.fromTimestamp)}-to-${formatDateTag(params.toTimestamp)}.${ext}`;
    let payloadContent: string;

    if (params.format === ExportFormat.CSV) {
      const headers = [
        "incidentId",
        "stationId",
        "stationCode",
        "stationName",
        "district",
        "blockOrUlb",
        "isPrioritySite",
        "status",
        "verificationStatus",
        "riskLevel",
        "peakRiskLevel",
        "confidenceScore",
        "predictedTimeToBreachMinutes",
        "projectedBreachParameter",
        "analysisTier",
        "labReferenceNumber",
        "labSummaryNotes",
        "openedAt",
        "resolvedAt",
        "resolutionSummary",
      ];
      if (params.includeTreatmentActions) {
        headers.push("treatmentActionCount", "treatmentActionsSummary");
      }
      if (params.includeEscalations) {
        headers.push("escalationCount", "escalationsSummary");
      }

      const lines = [
        `# AquaSense Regulatory Export: ${ReportType.INCIDENT_RESOLUTION_REPORT}`,
        `# Standard: BIS IS 10500:2012 | Window: ${params.fromTimestamp.toISOString()} to ${params.toTimestamp.toISOString()} | GeneratedAt: ${params.generatedAt.toISOString()}`,
        headers.join(","),
      ];

      for (const entry of sorted) {
        const inc = entry.detail;
        const values: unknown[] = [
          inc.incidentId,
          inc.stationId,
          inc.stationCode,
          inc.stationName,
          entry.district,
          entry.blockOrUlb,
          inc.isPrioritySite,
          inc.status,
          inc.verificationStatus,
          inc.riskLevel,
          inc.peakRiskLevel,
          inc.confidenceScore,
          inc.predictedTimeToBreachMinutes,
          inc.projectedBreachParameter,
          inc.analysisTier,
          inc.labReferenceNumber,
          inc.labSummaryNotes,
          inc.openedAt,
          inc.resolvedAt,
          inc.resolutionSummary,
        ];
        if (params.includeTreatmentActions) {
          values.push(
            inc.treatmentActions.length,
            inc.treatmentActions
              .map(
                (a) =>
                  `[${a.performedAt.toISOString()}] ${a.actionCategory}: ${a.actionDescription}`,
              )
              .join(" ; "),
          );
        }
        if (params.includeEscalations) {
          values.push(
            inc.escalations.length,
            inc.escalations
              .map(
                (e) =>
                  `[${e.triggeredAt.toISOString()}] ${e.escalationReason} (${e.deliveryStatus})`,
              )
              .join(" ; "),
          );
        }
        lines.push(values.map(escapeCsvCell).join(","));
      }
      payloadContent = `${lines.join("\n")}\n`;
    } else if (params.format === ExportFormat.JSON) {
      const document = {
        metadata: {
          reportType: ReportType.INCIDENT_RESOLUTION_REPORT,
          standard: "BIS IS 10500:2012",
          fromTimestamp: params.fromTimestamp.toISOString(),
          toTimestamp: params.toTimestamp.toISOString(),
          generatedAt: params.generatedAt.toISOString(),
          requestedByUserId: params.requestedByUserId,
          includeTreatmentActions: params.includeTreatmentActions,
          includeEscalations: params.includeEscalations,
          recordCount: sorted.length,
        },
        incidents: sorted.map(({ detail, district, blockOrUlb, sourceType }) => ({
          incidentId: detail.incidentId,
          stationId: detail.stationId,
          stationCode: detail.stationCode,
          stationName: detail.stationName,
          district,
          blockOrUlb,
          sourceType,
          isPrioritySite: detail.isPrioritySite,
          prioritySiteType: detail.prioritySiteType,
          status: detail.status,
          verificationStatus: detail.verificationStatus,
          riskLevel: detail.riskLevel,
          peakRiskLevel: detail.peakRiskLevel,
          confidenceScore: detail.confidenceScore,
          predictedTimeToBreachMinutes: detail.predictedTimeToBreachMinutes,
          projectedBreachParameter: detail.projectedBreachParameter,
          analysisTier: detail.analysisTier,
          labReferenceNumber: detail.labReferenceNumber,
          labSummaryNotes: detail.labSummaryNotes,
          labVerdictRecordedAt: detail.labVerdictRecordedAt
            ? detail.labVerdictRecordedAt.toISOString()
            : null,
          openedAt: detail.openedAt.toISOString(),
          resolvedAt: detail.resolvedAt ? detail.resolvedAt.toISOString() : null,
          resolutionSummary: detail.resolutionSummary,
          ...(params.includeTreatmentActions
            ? {
                treatmentActions: detail.treatmentActions.map((a) => ({
                  actionId: a.actionId,
                  actionCategory: a.actionCategory,
                  actionDescription: a.actionDescription,
                  performedByUserId: a.performedByUserId,
                  performedAt: a.performedAt.toISOString(),
                })),
              }
            : {}),
          ...(params.includeEscalations
            ? {
                escalations: detail.escalations.map((e) => ({
                  escalationId: e.escalationId,
                  escalationReason: e.escalationReason,
                  deliveryStatus: e.deliveryStatus,
                  triggeredAt: e.triggeredAt.toISOString(),
                })),
              }
            : {}),
        })),
      };
      payloadContent = `${JSON.stringify(document, null, 2)}\n`;
    } else {
      const pdfLines = [
        `Report Type: ${ReportType.INCIDENT_RESOLUTION_REPORT}`,
        `Standard: BIS IS 10500:2012`,
        `Window: ${params.fromTimestamp.toISOString()} to ${params.toTimestamp.toISOString()}`,
        `GeneratedAt: ${params.generatedAt.toISOString()} | Incidents: ${sorted.length}`,
        "--------------------------------------------------------------------------------",
        ...sorted.flatMap(({ detail, district }) => {
          const base = `${detail.incidentId.slice(0, 8)} | ${detail.stationCode} (${district ?? "N/A"}) | ${detail.status} | ${detail.verificationStatus} | Peak:${detail.peakRiskLevel}`;
          const linesForInc = [base];
          if (detail.labReferenceNumber) {
            linesForInc.push(`  Lab Ref: ${detail.labReferenceNumber}`);
          }
          if (params.includeTreatmentActions && detail.treatmentActions.length > 0) {
            linesForInc.push(
              `  Treatment Actions: ${detail.treatmentActions.length} logged`,
            );
          }
          if (params.includeEscalations && detail.escalations.length > 0) {
            linesForInc.push(`  Escalations: ${detail.escalations.length} logged`);
          }
          return linesForInc;
        }),
      ];
      payloadContent = buildDeterministicTextPdf(
        "AquaSense Incident Resolution Regulatory Report",
        pdfLines,
      );
    }

    const contentChecksum = this.computeContentChecksum(payloadContent);
    return {
      fileName,
      payloadContent,
      contentChecksum,
      sizeBytes: Buffer.byteLength(payloadContent, "utf8"),
      recordCount: sorted.length,
    };
  }
}
