import type {
  ExportStatus,
  GroundingVerificationStatus,
  NarrativeAuditRecord,
  NarrativeAuditType,
  NarrativeGenerationMode,
  ReportExportArtifact,
  ReportExportJob,
  ReportType,
} from "./types";

export interface ReportExportFilterCriteria {
  reportType?: ReportType;
  status?: ExportStatus;
  fromTimestamp?: Date;
  toTimestamp?: Date;
}

export interface NarrativeAuditFilterCriteria {
  auditType?: NarrativeAuditType;
  requestedByUserId?: string;
  generationMode?: NarrativeGenerationMode;
  verificationStatus?: GroundingVerificationStatus;
  fromTimestamp?: Date;
  toTimestamp?: Date;
}

export interface IReportExportRepository {
  saveExportJob(job: ReportExportJob): Promise<ReportExportJob>;
  updateExportJob(job: ReportExportJob): Promise<ReportExportJob>;
  findExportJobById(exportId: string): Promise<ReportExportJob | null>;
  findExportJobs(
    filter?: ReportExportFilterCriteria,
  ): Promise<ReportExportJob[]>;
  saveArtifact(artifact: ReportExportArtifact): Promise<ReportExportArtifact>;
  findArtifactByExportJobId(
    exportJobId: string,
  ): Promise<ReportExportArtifact | null>;
}

export interface INarrativeAuditRepository {
  saveNarrativeAudit(
    record: NarrativeAuditRecord,
  ): Promise<NarrativeAuditRecord>;
  findNarrativeAudits(
    filter?: NarrativeAuditFilterCriteria,
  ): Promise<NarrativeAuditRecord[]>;
}

export interface AnalyticsStoreState {
  exportJobsById: Map<string, ReportExportJob>;
  artifactsByExportJobId: Map<string, ReportExportArtifact>;
  narrativeAudits: NarrativeAuditRecord[];
}

const globalForAnalytics = globalThis as typeof globalThis & {
  __aquasenseAnalyticsStore?: AnalyticsStoreState;
};

export function createEmptyAnalyticsStore(): AnalyticsStoreState {
  return {
    exportJobsById: new Map(),
    artifactsByExportJobId: new Map(),
    narrativeAudits: [],
  };
}

export function getGlobalAnalyticsStore(): AnalyticsStoreState {
  if (!globalForAnalytics.__aquasenseAnalyticsStore) {
    globalForAnalytics.__aquasenseAnalyticsStore = createEmptyAnalyticsStore();
  }
  return globalForAnalytics.__aquasenseAnalyticsStore;
}

export function resetAnalyticsStore(): void {
  const store = getGlobalAnalyticsStore();
  store.exportJobsById.clear();
  store.artifactsByExportJobId.clear();
  store.narrativeAudits.length = 0;
}

function cloneExportJob(job: ReportExportJob): ReportExportJob {
  return {
    ...job,
    stationIds: [...job.stationIds],
    parameterCodes: job.parameterCodes ? [...job.parameterCodes] : null,
    incidentStatusFilters: job.incidentStatusFilters
      ? [...job.incidentStatusFilters]
      : null,
    fromTimestamp: new Date(job.fromTimestamp.getTime()),
    toTimestamp: new Date(job.toTimestamp.getTime()),
    requestedAt: new Date(job.requestedAt.getTime()),
    completedAt: job.completedAt ? new Date(job.completedAt.getTime()) : null,
    expiresAt: job.expiresAt ? new Date(job.expiresAt.getTime()) : null,
  };
}

function cloneArtifact(artifact: ReportExportArtifact): ReportExportArtifact {
  return {
    ...artifact,
    createdAt: new Date(artifact.createdAt.getTime()),
  };
}

function cloneNarrativeAudit(
  record: NarrativeAuditRecord,
): NarrativeAuditRecord {
  return {
    ...record,
    stationIds: [...record.stationIds],
    fromTimestamp: record.fromTimestamp
      ? new Date(record.fromTimestamp.getTime())
      : null,
    toTimestamp: record.toTimestamp
      ? new Date(record.toTimestamp.getTime())
      : null,
    createdAt: new Date(record.createdAt.getTime()),
  };
}

export class InMemoryReportExportRepository implements IReportExportRepository {
  private readonly store: AnalyticsStoreState;

  constructor(store?: AnalyticsStoreState) {
    this.store = store ?? getGlobalAnalyticsStore();
  }

  async saveExportJob(job: ReportExportJob): Promise<ReportExportJob> {
    const copy = cloneExportJob(job);
    this.store.exportJobsById.set(copy.id, copy);
    return cloneExportJob(copy);
  }

  async updateExportJob(job: ReportExportJob): Promise<ReportExportJob> {
    const copy = cloneExportJob(job);
    this.store.exportJobsById.set(copy.id, copy);
    return cloneExportJob(copy);
  }

  async findExportJobById(exportId: string): Promise<ReportExportJob | null> {
    const found = this.store.exportJobsById.get(exportId);
    return found ? cloneExportJob(found) : null;
  }

  async findExportJobs(
    filter: ReportExportFilterCriteria = {},
  ): Promise<ReportExportJob[]> {
    const results: ReportExportJob[] = [];
    for (const job of this.store.exportJobsById.values()) {
      if (filter.reportType && job.reportType !== filter.reportType) {
        continue;
      }
      if (filter.status && job.status !== filter.status) {
        continue;
      }
      if (
        filter.fromTimestamp &&
        job.requestedAt.getTime() < filter.fromTimestamp.getTime()
      ) {
        continue;
      }
      if (
        filter.toTimestamp &&
        job.requestedAt.getTime() > filter.toTimestamp.getTime()
      ) {
        continue;
      }
      results.push(cloneExportJob(job));
    }

    results.sort((a, b) => b.requestedAt.getTime() - a.requestedAt.getTime());
    return results;
  }

  async saveArtifact(
    artifact: ReportExportArtifact,
  ): Promise<ReportExportArtifact> {
    const copy = cloneArtifact(artifact);
    this.store.artifactsByExportJobId.set(copy.exportJobId, copy);
    return cloneArtifact(copy);
  }

  async findArtifactByExportJobId(
    exportJobId: string,
  ): Promise<ReportExportArtifact | null> {
    const found = this.store.artifactsByExportJobId.get(exportJobId);
    return found ? cloneArtifact(found) : null;
  }
}

export class InMemoryNarrativeAuditRepository
  implements INarrativeAuditRepository
{
  private readonly store: AnalyticsStoreState;

  constructor(store?: AnalyticsStoreState) {
    this.store = store ?? getGlobalAnalyticsStore();
  }

  async saveNarrativeAudit(
    record: NarrativeAuditRecord,
  ): Promise<NarrativeAuditRecord> {
    const copy = cloneNarrativeAudit(record);
    this.store.narrativeAudits.push(copy);
    return cloneNarrativeAudit(copy);
  }

  async findNarrativeAudits(
    filter: NarrativeAuditFilterCriteria = {},
  ): Promise<NarrativeAuditRecord[]> {
    const results: NarrativeAuditRecord[] = [];
    for (const record of this.store.narrativeAudits) {
      if (filter.auditType && record.auditType !== filter.auditType) {
        continue;
      }
      if (
        filter.requestedByUserId &&
        record.requestedByUserId !== filter.requestedByUserId
      ) {
        continue;
      }
      if (
        filter.generationMode &&
        record.generationMode !== filter.generationMode
      ) {
        continue;
      }
      if (
        filter.verificationStatus &&
        record.verificationStatus !== filter.verificationStatus
      ) {
        continue;
      }
      if (
        filter.fromTimestamp &&
        record.createdAt.getTime() < filter.fromTimestamp.getTime()
      ) {
        continue;
      }
      if (
        filter.toTimestamp &&
        record.createdAt.getTime() > filter.toTimestamp.getTime()
      ) {
        continue;
      }
      results.push(cloneNarrativeAudit(record));
    }

    results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return results;
  }
}
