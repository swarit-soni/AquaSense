import {
  EscalationReason,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  RiskLevel,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  ContaminationIncidentRecord,
  EscalationRecord,
  IncidentDeepEnrichmentRecord,
  TreatmentActionLogRecord,
} from "./types";

const ACTIVE_STATUSES = new Set<IncidentStatus>([
  IncidentStatus.OPEN,
  IncidentStatus.ACKNOWLEDGED,
  IncidentStatus.IN_PROGRESS,
]);

export function isIncidentActiveStatus(status: IncidentStatus): boolean {
  return ACTIVE_STATUSES.has(status);
}

export function isIncidentTerminalStatus(status: IncidentStatus): boolean {
  return (
    status === IncidentStatus.RESOLVED ||
    status === IncidentStatus.CLOSED_FALSE_ALARM
  );
}

export interface IncidentFilterCriteria {
  stationId?: string;
  stationIds?: string[];
  statusFilter?: IncidentStatus[];
  verificationStatusFilter?: IncidentVerificationStatus;
  riskLevelFilter?: RiskLevel;
  isPrioritySite?: boolean;
  fromTimestamp?: Date;
  toTimestamp?: Date;
}

export interface ResolvedPublicAdvisoryFilter {
  stationId?: string;
  fromTimestamp?: Date;
  toTimestamp?: Date;
}

export interface IncidentStoreState {
  incidentsById: Map<string, ContaminationIncidentRecord>;
  enrichmentsByIncidentId: Map<string, IncidentDeepEnrichmentRecord[]>;
  treatmentActionsByIncidentId: Map<string, TreatmentActionLogRecord[]>;
  escalationsByIncidentId: Map<string, EscalationRecord[]>;
}

const globalForIncident = globalThis as typeof globalThis & {
  __aquasenseIncidentStore?: IncidentStoreState;
};

export function createEmptyIncidentStore(): IncidentStoreState {
  return {
    incidentsById: new Map(),
    enrichmentsByIncidentId: new Map(),
    treatmentActionsByIncidentId: new Map(),
    escalationsByIncidentId: new Map(),
  };
}

export function getGlobalIncidentStore(): IncidentStoreState {
  if (!globalForIncident.__aquasenseIncidentStore) {
    globalForIncident.__aquasenseIncidentStore = createEmptyIncidentStore();
  }
  return globalForIncident.__aquasenseIncidentStore;
}

export function resetIncidentStore(): void {
  const store = getGlobalIncidentStore();
  store.incidentsById.clear();
  store.enrichmentsByIncidentId.clear();
  store.treatmentActionsByIncidentId.clear();
  store.escalationsByIncidentId.clear();
}

function cloneIncident(
  record: ContaminationIncidentRecord,
): ContaminationIncidentRecord {
  return {
    ...record,
    localizedPublicGuidance: record.localizedPublicGuidance
      ? record.localizedPublicGuidance.map((item) => ({ ...item }))
      : null,
    recommendedLabTests: [...record.recommendedLabTests],
    recommendedActions: [...record.recommendedActions],
    labVerdictRecordedAt: record.labVerdictRecordedAt
      ? new Date(record.labVerdictRecordedAt.getTime())
      : null,
    acknowledgedAt: record.acknowledgedAt
      ? new Date(record.acknowledgedAt.getTime())
      : null,
    resolvedAt: record.resolvedAt ? new Date(record.resolvedAt.getTime()) : null,
    localizedAdvisorySummaries: record.localizedAdvisorySummaries
      ? record.localizedAdvisorySummaries.map((item) => ({ ...item }))
      : null,
    openedAt: new Date(record.openedAt.getTime()),
    updatedAt: new Date(record.updatedAt.getTime()),
  };
}

function cloneEnrichment(
  record: IncidentDeepEnrichmentRecord,
): IncidentDeepEnrichmentRecord {
  return {
    ...record,
    rootCauseHypotheses: record.rootCauseHypotheses.map((h) => ({
      ...h,
      supportingEvidence: [...h.supportingEvidence],
    })),
    correlatedStationIds: [...record.correlatedStationIds],
    refinedLabTests: [...record.refinedLabTests],
    refinedActions: [...record.refinedActions],
    completedAt: new Date(record.completedAt.getTime()),
    attachedAt: new Date(record.attachedAt.getTime()),
  };
}

function cloneTreatmentAction(
  record: TreatmentActionLogRecord,
): TreatmentActionLogRecord {
  return {
    ...record,
    performedAt: new Date(record.performedAt.getTime()),
    loggedAt: new Date(record.loggedAt.getTime()),
  };
}

function cloneEscalation(record: EscalationRecord): EscalationRecord {
  return {
    ...record,
    triggeredAt: new Date(record.triggeredAt.getTime()),
    completedAt: record.completedAt
      ? new Date(record.completedAt.getTime())
      : null,
  };
}

export interface IIncidentRepository {
  saveIncident(
    incident: ContaminationIncidentRecord,
    expectedVersion?: number,
  ): Promise<ContaminationIncidentRecord>;
  findById(incidentId: string): Promise<ContaminationIncidentRecord | null>;
  findActiveByStationId(
    stationId: string,
  ): Promise<ContaminationIncidentRecord | null>;
  findActiveByStationIds(
    stationIds: string[],
  ): Promise<Map<string, ContaminationIncidentRecord>>;
  findUnacknowledgedCriticalBefore(
    cutoffTime: Date,
  ): Promise<ContaminationIncidentRecord[]>;
  findIncidentsPendingLabSync(): Promise<ContaminationIncidentRecord[]>;
  findByFilters(
    filters: IncidentFilterCriteria,
  ): Promise<ContaminationIncidentRecord[]>;
  findResolvedPublicAdvisories(
    filters: ResolvedPublicAdvisoryFilter,
  ): Promise<ContaminationIncidentRecord[]>;
  saveDeepEnrichment(
    enrichment: IncidentDeepEnrichmentRecord,
  ): Promise<IncidentDeepEnrichmentRecord>;
  findDeepEnrichmentByIncidentId(
    incidentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null>;
  findDeepEnrichmentByIncidentAndAssessment(
    incidentId: string,
    assessmentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null>;
  saveTreatmentAction(
    action: TreatmentActionLogRecord,
  ): Promise<TreatmentActionLogRecord>;
  findTreatmentActionsByIncident(
    incidentId: string,
  ): Promise<TreatmentActionLogRecord[]>;
  saveEscalationRecord(record: EscalationRecord): Promise<EscalationRecord>;
  findEscalationByIncidentAndReason(
    incidentId: string,
    reason: EscalationReason,
  ): Promise<EscalationRecord | null>;
  findEscalationsByIncident(incidentId: string): Promise<EscalationRecord[]>;
}

export class InMemoryIncidentRepository implements IIncidentRepository {
  private readonly store: IncidentStoreState;

  constructor(store: IncidentStoreState = getGlobalIncidentStore()) {
    this.store = store;
  }

  async saveIncident(
    incident: ContaminationIncidentRecord,
    expectedVersion?: number,
  ): Promise<ContaminationIncidentRecord> {
    const existing = this.store.incidentsById.get(incident.id);

    if (existing) {
      if (
        expectedVersion !== undefined &&
        existing.version !== expectedVersion
      ) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Incident ${incident.id} was modified concurrently (expected version ${expectedVersion}, found ${existing.version}).`,
          409,
        );
      }

      if (isIncidentActiveStatus(incident.status)) {
        for (const other of this.store.incidentsById.values()) {
          if (
            other.id !== incident.id &&
            other.stationId === incident.stationId &&
            isIncidentActiveStatus(other.status)
          ) {
            throw new AppError(
              "CONCURRENT_MODIFICATION",
              `Station ${incident.stationId} already has an active incident (${other.id}).`,
              409,
            );
          }
        }
      }

      const updated: ContaminationIncidentRecord = cloneIncident({
        ...incident,
        version: existing.version + 1,
      });
      this.store.incidentsById.set(updated.id, updated);
      return cloneIncident(updated);
    }

    // Creating a new incident
    if (isIncidentActiveStatus(incident.status)) {
      for (const other of this.store.incidentsById.values()) {
        if (
          other.stationId === incident.stationId &&
          isIncidentActiveStatus(other.status)
        ) {
          throw new AppError(
            "CONCURRENT_MODIFICATION",
            `Station ${incident.stationId} already has an active incident (${other.id}).`,
            409,
          );
        }
      }
    }

    const created: ContaminationIncidentRecord = cloneIncident({
      ...incident,
      version: Math.max(1, incident.version),
    });
    this.store.incidentsById.set(created.id, created);
    return cloneIncident(created);
  }

  async findById(
    incidentId: string,
  ): Promise<ContaminationIncidentRecord | null> {
    const record = this.store.incidentsById.get(incidentId);
    return record ? cloneIncident(record) : null;
  }

  async findActiveByStationId(
    stationId: string,
  ): Promise<ContaminationIncidentRecord | null> {
    for (const incident of this.store.incidentsById.values()) {
      if (
        incident.stationId === stationId &&
        isIncidentActiveStatus(incident.status)
      ) {
        return cloneIncident(incident);
      }
    }
    return null;
  }

  async findActiveByStationIds(
    stationIds: string[],
  ): Promise<Map<string, ContaminationIncidentRecord>> {
    const targetSet = new Set(stationIds);
    const result = new Map<string, ContaminationIncidentRecord>();
    for (const incident of this.store.incidentsById.values()) {
      if (
        targetSet.has(incident.stationId) &&
        isIncidentActiveStatus(incident.status)
      ) {
        result.set(incident.stationId, cloneIncident(incident));
      }
    }
    return result;
  }

  async findUnacknowledgedCriticalBefore(
    cutoffTime: Date,
  ): Promise<ContaminationIncidentRecord[]> {
    const matches: ContaminationIncidentRecord[] = [];
    for (const incident of this.store.incidentsById.values()) {
      if (
        incident.status === IncidentStatus.OPEN &&
        incident.riskLevel === RiskLevel.CRITICAL &&
        incident.openedAt.getTime() <= cutoffTime.getTime()
      ) {
        matches.push(cloneIncident(incident));
      }
    }
    matches.sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime());
    return matches;
  }

  async findIncidentsPendingLabSync(): Promise<ContaminationIncidentRecord[]> {
    const matches: ContaminationIncidentRecord[] = [];
    for (const incident of this.store.incidentsById.values()) {
      if (incident.labSyncStatus === LabSyncStatus.ENQUEUED) {
        matches.push(cloneIncident(incident));
      }
    }
    return matches;
  }

  async findByFilters(
    filters: IncidentFilterCriteria,
  ): Promise<ContaminationIncidentRecord[]> {
    const stationSet =
      filters.stationIds && filters.stationIds.length > 0
        ? new Set(filters.stationIds)
        : null;
    const statusSet =
      filters.statusFilter && filters.statusFilter.length > 0
        ? new Set(filters.statusFilter)
        : null;

    const results: ContaminationIncidentRecord[] = [];

    for (const incident of this.store.incidentsById.values()) {
      if (filters.stationId && incident.stationId !== filters.stationId) {
        continue;
      }
      if (stationSet && !stationSet.has(incident.stationId)) {
        continue;
      }
      if (statusSet && !statusSet.has(incident.status)) {
        continue;
      }
      if (
        filters.verificationStatusFilter &&
        incident.verificationStatus !== filters.verificationStatusFilter
      ) {
        continue;
      }
      if (
        filters.riskLevelFilter &&
        incident.riskLevel !== filters.riskLevelFilter
      ) {
        continue;
      }
      if (
        filters.isPrioritySite !== undefined &&
        incident.isPrioritySite !== filters.isPrioritySite
      ) {
        continue;
      }
      if (
        filters.fromTimestamp &&
        incident.openedAt.getTime() < filters.fromTimestamp.getTime()
      ) {
        continue;
      }
      if (
        filters.toTimestamp &&
        incident.openedAt.getTime() > filters.toTimestamp.getTime()
      ) {
        continue;
      }
      results.push(cloneIncident(incident));
    }

    results.sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime());
    return results;
  }

  async findResolvedPublicAdvisories(
    filters: ResolvedPublicAdvisoryFilter,
  ): Promise<ContaminationIncidentRecord[]> {
    const results: ContaminationIncidentRecord[] = [];

    for (const incident of this.store.incidentsById.values()) {
      // Strictly exclude CLOSED_FALSE_ALARM and any non-RESOLVED incident
      if (
        incident.status !== IncidentStatus.RESOLVED ||
        incident.verificationStatus === IncidentVerificationStatus.FALSE_ALARM ||
        !incident.resolvedAt ||
        !incident.publicAdvisorySummary
      ) {
        continue;
      }
      if (filters.stationId && incident.stationId !== filters.stationId) {
        continue;
      }
      if (
        filters.fromTimestamp &&
        incident.resolvedAt.getTime() < filters.fromTimestamp.getTime()
      ) {
        continue;
      }
      if (
        filters.toTimestamp &&
        incident.resolvedAt.getTime() > filters.toTimestamp.getTime()
      ) {
        continue;
      }
      results.push(cloneIncident(incident));
    }

    results.sort(
      (a, b) =>
        (b.resolvedAt?.getTime() ?? 0) - (a.resolvedAt?.getTime() ?? 0),
    );
    return results;
  }

  async saveDeepEnrichment(
    enrichment: IncidentDeepEnrichmentRecord,
  ): Promise<IncidentDeepEnrichmentRecord> {
    const existingList =
      this.store.enrichmentsByIncidentId.get(enrichment.incidentId) ?? [];
    const cloned = cloneEnrichment(enrichment);
    const idx = existingList.findIndex(
      (item) => item.assessmentId === cloned.assessmentId,
    );
    if (idx >= 0) {
      existingList[idx] = cloned;
    } else {
      existingList.push(cloned);
    }
    this.store.enrichmentsByIncidentId.set(enrichment.incidentId, existingList);
    return cloneEnrichment(cloned);
  }

  async findDeepEnrichmentByIncidentId(
    incidentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null> {
    const list = this.store.enrichmentsByIncidentId.get(incidentId);
    if (!list || list.length === 0) {
      return null;
    }
    // Return the enrichment with the latest completedAt (or most recently attached)
    const sorted = [...list].sort((a, b) => {
      const cmp = b.completedAt.getTime() - a.completedAt.getTime();
      if (cmp !== 0) return cmp;
      return b.attachedAt.getTime() - a.attachedAt.getTime();
    });
    return cloneEnrichment(sorted[0]);
  }

  async findDeepEnrichmentByIncidentAndAssessment(
    incidentId: string,
    assessmentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null> {
    const list = this.store.enrichmentsByIncidentId.get(incidentId);
    if (!list) return null;
    const match = list.find((item) => item.assessmentId === assessmentId);
    return match ? cloneEnrichment(match) : null;
  }

  async saveTreatmentAction(
    action: TreatmentActionLogRecord,
  ): Promise<TreatmentActionLogRecord> {
    const list =
      this.store.treatmentActionsByIncidentId.get(action.incidentId) ?? [];
    const cloned = cloneTreatmentAction(action);
    list.push(cloned);
    this.store.treatmentActionsByIncidentId.set(action.incidentId, list);
    return cloneTreatmentAction(cloned);
  }

  async findTreatmentActionsByIncident(
    incidentId: string,
  ): Promise<TreatmentActionLogRecord[]> {
    const list = this.store.treatmentActionsByIncidentId.get(incidentId) ?? [];
    return list
      .map(cloneTreatmentAction)
      .sort((a, b) => a.performedAt.getTime() - b.performedAt.getTime());
  }

  async saveEscalationRecord(
    record: EscalationRecord,
  ): Promise<EscalationRecord> {
    const list =
      this.store.escalationsByIncidentId.get(record.incidentId) ?? [];
    const cloned = cloneEscalation(record);
    const idx = list.findIndex((item) => item.id === cloned.id);
    if (idx >= 0) {
      list[idx] = cloned;
    } else {
      list.push(cloned);
    }
    this.store.escalationsByIncidentId.set(record.incidentId, list);
    return cloneEscalation(cloned);
  }

  async findEscalationByIncidentAndReason(
    incidentId: string,
    reason: EscalationReason,
  ): Promise<EscalationRecord | null> {
    const list = this.store.escalationsByIncidentId.get(incidentId);
    if (!list) return null;
    // Return the most recent escalation for this reason
    const matches = list
      .filter((item) => item.escalationReason === reason)
      .sort((a, b) => b.triggeredAt.getTime() - a.triggeredAt.getTime());
    return matches.length > 0 ? cloneEscalation(matches[0]) : null;
  }

  async findEscalationsByIncident(
    incidentId: string,
  ): Promise<EscalationRecord[]> {
    const list = this.store.escalationsByIncidentId.get(incidentId) ?? [];
    return list
      .map(cloneEscalation)
      .sort((a, b) => a.triggeredAt.getTime() - b.triggeredAt.getTime());
  }
}
