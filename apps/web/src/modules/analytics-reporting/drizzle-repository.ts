import { and, desc, eq, gte, lte } from "drizzle-orm";
import {
  getDb,
  narrativeAuditRecords,
  reportExportArtifacts,
  reportExportJobs,
} from "@/db";
import type {
  ExportFormat,
  ExportStatus,
  GroundingVerificationStatus,
  IncidentStatus,
  IncidentVerificationStatus,
  NarrativeAuditRecord,
  NarrativeAuditType,
  NarrativeBriefType,
  NarrativeFallbackReason,
  NarrativeGenerationMode,
  QueryIntent,
  ReportExportArtifact,
  ReportExportJob,
  ReportType,
  UserRole,
  WaterParameter,
} from "./types";
import type {
  INarrativeAuditRepository,
  IReportExportRepository,
  NarrativeAuditFilterCriteria,
  ReportExportFilterCriteria,
} from "./repository";

function mapExportJobRow(
  row: typeof reportExportJobs.$inferSelect,
): ReportExportJob {
  return {
    id: row.id,
    reportType: row.reportType as ReportType,
    format: row.format as ExportFormat,
    status: row.status as ExportStatus,
    requestedByUserId: row.requestedByUserId,
    requestedByRole: row.requestedByRole as UserRole,
    districtFilter: row.districtFilter,
    blockOrUlbFilter: row.blockOrUlbFilter,
    stationIds: (row.stationIds as string[]) ?? [],
    parameterCodes: (row.parameterCodes as WaterParameter[] | null) ?? null,
    incidentStatusFilters:
      (row.incidentStatusFilters as IncidentStatus[] | null) ?? null,
    verificationStatusFilter:
      (row.verificationStatusFilter as IncidentVerificationStatus | null) ??
      null,
    fromTimestamp: row.fromTimestamp,
    toTimestamp: row.toTimestamp,
    recordCount: row.recordCount,
    failureReason: row.failureReason,
    requestedAt: row.requestedAt,
    completedAt: row.completedAt,
    expiresAt: row.expiresAt,
  };
}

function mapArtifactRow(
  row: typeof reportExportArtifacts.$inferSelect,
  payloadContent = "",
): ReportExportArtifact {
  return {
    id: row.id,
    exportJobId: row.exportJobId,
    fileName: row.fileName,
    format: row.format as ExportFormat,
    contentChecksum: row.contentChecksum,
    sizeBytes: row.sizeBytes,
    storageReference: row.storageReference,
    payloadContent,
    createdAt: row.createdAt,
  };
}

function mapNarrativeAuditRow(
  row: typeof narrativeAuditRecords.$inferSelect,
): NarrativeAuditRecord {
  return {
    id: row.id,
    auditType: row.auditType as NarrativeAuditType,
    briefType: (row.briefType as NarrativeBriefType | null) ?? null,
    requestedByUserId: row.requestedByUserId,
    requestedByRole: row.requestedByRole as UserRole,
    sanitizedPromptText: row.sanitizedPromptText,
    queryIntent: (row.queryIntent as QueryIntent | null) ?? null,
    executedQueryPlanSummary: row.executedQueryPlanSummary,
    districtFilter: row.districtFilter,
    blockOrUlbFilter: row.blockOrUlbFilter,
    stationIds: (row.stationIds as string[]) ?? [],
    incidentId: row.incidentId,
    fromTimestamp: row.fromTimestamp,
    toTimestamp: row.toTimestamp,
    generationMode: row.generationMode as NarrativeGenerationMode,
    verificationStatus: row.verificationStatus as GroundingVerificationStatus,
    fallbackReason:
      (row.fallbackReason as NarrativeFallbackReason | null) ?? null,
    guardrailOutcome: row.guardrailOutcome,
    citationCount: row.citationCount,
    evidenceRecordCount: row.evidenceRecordCount,
    createdAt: row.createdAt,
  };
}

export class DrizzleReportExportRepository implements IReportExportRepository {
  async saveExportJob(job: ReportExportJob): Promise<ReportExportJob> {
    const db = getDb();
    const [saved] = await db
      .insert(reportExportJobs)
      .values({
        id: job.id,
        reportType: job.reportType,
        format: job.format,
        status: job.status,
        requestedByUserId: job.requestedByUserId,
        requestedByRole: job.requestedByRole,
        districtFilter: job.districtFilter,
        blockOrUlbFilter: job.blockOrUlbFilter,
        stationIds: job.stationIds,
        parameterCodes: job.parameterCodes,
        incidentStatusFilters: job.incidentStatusFilters,
        verificationStatusFilter: job.verificationStatusFilter,
        fromTimestamp: job.fromTimestamp,
        toTimestamp: job.toTimestamp,
        recordCount: job.recordCount,
        failureReason: job.failureReason,
        requestedAt: job.requestedAt,
        completedAt: job.completedAt,
        expiresAt: job.expiresAt,
      })
      .onConflictDoUpdate({
        target: reportExportJobs.id,
        set: {
          status: job.status,
          recordCount: job.recordCount,
          failureReason: job.failureReason,
          completedAt: job.completedAt,
          expiresAt: job.expiresAt,
        },
      })
      .returning();
    return mapExportJobRow(saved);
  }

  async updateExportJob(job: ReportExportJob): Promise<ReportExportJob> {
    return this.saveExportJob(job);
  }

  async findExportJobById(exportId: string): Promise<ReportExportJob | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(reportExportJobs)
      .where(eq(reportExportJobs.id, exportId))
      .limit(1);
    return row ? mapExportJobRow(row) : null;
  }

  async findExportJobs(
    filter: ReportExportFilterCriteria = {},
  ): Promise<ReportExportJob[]> {
    const db = getDb();
    const conditions = [];
    if (filter.reportType) {
      conditions.push(eq(reportExportJobs.reportType, filter.reportType));
    }
    if (filter.status) {
      conditions.push(eq(reportExportJobs.status, filter.status));
    }
    if (filter.fromTimestamp) {
      conditions.push(gte(reportExportJobs.requestedAt, filter.fromTimestamp));
    }
    if (filter.toTimestamp) {
      conditions.push(lte(reportExportJobs.requestedAt, filter.toTimestamp));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(reportExportJobs)
            .where(and(...conditions))
            .orderBy(desc(reportExportJobs.requestedAt))
        : await db
            .select()
            .from(reportExportJobs)
            .orderBy(desc(reportExportJobs.requestedAt));

    return rows.map(mapExportJobRow);
  }

  async saveArtifact(
    artifact: ReportExportArtifact,
  ): Promise<ReportExportArtifact> {
    const db = getDb();
    const [saved] = await db
      .insert(reportExportArtifacts)
      .values({
        id: artifact.id,
        exportJobId: artifact.exportJobId,
        fileName: artifact.fileName,
        format: artifact.format,
        contentChecksum: artifact.contentChecksum,
        sizeBytes: artifact.sizeBytes,
        storageReference: artifact.storageReference,
        createdAt: artifact.createdAt,
      })
      .onConflictDoUpdate({
        target: reportExportArtifacts.exportJobId,
        set: {
          fileName: artifact.fileName,
          format: artifact.format,
          contentChecksum: artifact.contentChecksum,
          sizeBytes: artifact.sizeBytes,
          storageReference: artifact.storageReference,
        },
      })
      .returning();
    return mapArtifactRow(saved);
  }

  async findArtifactByExportJobId(
    exportJobId: string,
  ): Promise<ReportExportArtifact | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(reportExportArtifacts)
      .where(eq(reportExportArtifacts.exportJobId, exportJobId))
      .limit(1);
    return row ? mapArtifactRow(row) : null;
  }
}

export class DrizzleNarrativeAuditRepository
  implements INarrativeAuditRepository
{
  async saveNarrativeAudit(
    record: NarrativeAuditRecord,
  ): Promise<NarrativeAuditRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(narrativeAuditRecords)
      .values({
        id: record.id,
        auditType: record.auditType,
        briefType: record.briefType,
        requestedByUserId: record.requestedByUserId,
        requestedByRole: record.requestedByRole,
        sanitizedPromptText: record.sanitizedPromptText,
        queryIntent: record.queryIntent,
        executedQueryPlanSummary: record.executedQueryPlanSummary,
        districtFilter: record.districtFilter,
        blockOrUlbFilter: record.blockOrUlbFilter,
        stationIds: record.stationIds,
        incidentId: record.incidentId,
        fromTimestamp: record.fromTimestamp,
        toTimestamp: record.toTimestamp,
        generationMode: record.generationMode,
        verificationStatus: record.verificationStatus,
        fallbackReason: record.fallbackReason,
        guardrailOutcome: record.guardrailOutcome,
        citationCount: record.citationCount,
        evidenceRecordCount: record.evidenceRecordCount,
        createdAt: record.createdAt,
      })
      .returning();
    return mapNarrativeAuditRow(saved);
  }

  async findNarrativeAudits(
    filter: NarrativeAuditFilterCriteria = {},
  ): Promise<NarrativeAuditRecord[]> {
    const db = getDb();
    const conditions = [];
    if (filter.auditType) {
      conditions.push(eq(narrativeAuditRecords.auditType, filter.auditType));
    }
    if (filter.requestedByUserId) {
      conditions.push(
        eq(narrativeAuditRecords.requestedByUserId, filter.requestedByUserId),
      );
    }
    if (filter.generationMode) {
      conditions.push(
        eq(narrativeAuditRecords.generationMode, filter.generationMode),
      );
    }
    if (filter.verificationStatus) {
      conditions.push(
        eq(
          narrativeAuditRecords.verificationStatus,
          filter.verificationStatus,
        ),
      );
    }
    if (filter.fromTimestamp) {
      conditions.push(
        gte(narrativeAuditRecords.createdAt, filter.fromTimestamp),
      );
    }
    if (filter.toTimestamp) {
      conditions.push(lte(narrativeAuditRecords.createdAt, filter.toTimestamp));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(narrativeAuditRecords)
            .where(and(...conditions))
            .orderBy(desc(narrativeAuditRecords.createdAt))
        : await db
            .select()
            .from(narrativeAuditRecords)
            .orderBy(desc(narrativeAuditRecords.createdAt));

    return rows.map(mapNarrativeAuditRow);
  }
}
