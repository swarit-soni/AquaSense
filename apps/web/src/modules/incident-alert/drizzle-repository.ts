import { and, asc, desc, eq, gte, inArray, isNotNull, lte, ne } from "drizzle-orm";
import {
  contaminationIncidents,
  escalationRecords,
  getDb,
  incidentDeepEnrichments,
  treatmentActionLogs,
} from "@/db";
import {
  AlertDeliveryState,
  AnalysisTier,
  EscalationReason,
  EvaluationMode,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  PrioritySiteType,
  RiskLevel,
  TreatmentActionCategory,
  WaterParameter,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import {
  isIncidentActiveStatus,
  type IIncidentRepository,
  type IncidentFilterCriteria,
  type ResolvedPublicAdvisoryFilter,
} from "./repository";
import type {
  ContaminationIncidentRecord,
  EscalationRecord,
  IncidentDeepEnrichmentRecord,
  IncidentRiskLevel,
  IncidentRootCauseHypothesis,
  LocalizedPublicText,
  TreatmentActionLogRecord,
} from "./types";

const ACTIVE_STATUS_LIST: IncidentStatus[] = [
  IncidentStatus.OPEN,
  IncidentStatus.ACKNOWLEDGED,
  IncidentStatus.IN_PROGRESS,
];

function mapIncidentRow(
  row: typeof contaminationIncidents.$inferSelect,
): ContaminationIncidentRecord {
  return {
    id: row.id,
    stationId: row.stationId,
    stationCode: row.stationCode,
    stationName: row.stationName,
    isPrioritySite: row.isPrioritySite,
    prioritySiteType: row.prioritySiteType as PrioritySiteType,
    triggerRiskAssessmentId: row.triggerRiskAssessmentId,
    latestRiskAssessmentId: row.latestRiskAssessmentId,
    riskLevel: row.riskLevel as IncidentRiskLevel,
    peakRiskLevel: row.peakRiskLevel as IncidentRiskLevel,
    predictedTimeToBreachMinutes: row.predictedTimeToBreachMinutes,
    projectedBreachParameter:
      (row.projectedBreachParameter as WaterParameter | null) ?? null,
    confidenceScore: row.confidenceScore,
    modelVersionId: row.modelVersionId,
    modelVersionTag: row.modelVersionTag,
    evaluationMode: row.evaluationMode as EvaluationMode,
    analysisTier: row.analysisTier as AnalysisTier,
    safetyFloorOverrideApplied: row.safetyFloorOverrideApplied,
    plainLanguageSummary: row.plainLanguageSummary,
    localizedPublicGuidance:
      (row.localizedPublicGuidance as LocalizedPublicText[] | null) ?? null,
    recommendedLabTests: (row.recommendedLabTests as string[]) ?? [],
    recommendedActions: (row.recommendedActions as string[]) ?? [],
    latestEnrichmentId: row.latestEnrichmentId,
    status: row.status as IncidentStatus,
    verificationStatus: row.verificationStatus as IncidentVerificationStatus,
    labRequestId: row.labRequestId,
    labSyncStatus: row.labSyncStatus as LabSyncStatus,
    labOutcomeId: row.labOutcomeId,
    labReferenceNumber: row.labReferenceNumber,
    labSummaryNotes: row.labSummaryNotes,
    labVerdictRecordedAt: row.labVerdictRecordedAt,
    alertDeliveryStatus: row.alertDeliveryStatus as AlertDeliveryState,
    acknowledgedByUserId: row.acknowledgedByUserId,
    acknowledgedAt: row.acknowledgedAt,
    acknowledgementNote: row.acknowledgementNote,
    resolvedByUserId: row.resolvedByUserId,
    resolvedAt: row.resolvedAt,
    resolutionSummary: row.resolutionSummary,
    publicAdvisorySummary: row.publicAdvisorySummary,
    localizedAdvisorySummaries:
      (row.localizedAdvisorySummaries as LocalizedPublicText[] | null) ?? null,
    openedAt: row.openedAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

function mapEnrichmentRow(
  row: typeof incidentDeepEnrichments.$inferSelect,
): IncidentDeepEnrichmentRecord {
  return {
    enrichmentId: row.enrichmentId,
    incidentId: row.incidentId,
    assessmentId: row.assessmentId,
    rootCauseHypotheses:
      (row.rootCauseHypotheses as IncidentRootCauseHypothesis[]) ?? [],
    correlatedStationIds: (row.correlatedStationIds as string[]) ?? [],
    regionalCorrelationSummary: row.regionalCorrelationSummary,
    enrichedExplanation: row.enrichedExplanation,
    refinedLabTests: (row.refinedLabTests as string[]) ?? [],
    refinedActions: (row.refinedActions as string[]) ?? [],
    analysisConfidence: row.analysisConfidence,
    analysisModelTag: row.analysisModelTag,
    completedAt: row.completedAt,
    attachedAt: row.attachedAt,
  };
}

function mapTreatmentActionRow(
  row: typeof treatmentActionLogs.$inferSelect,
): TreatmentActionLogRecord {
  return {
    id: row.id,
    incidentId: row.incidentId,
    actionCategory: row.actionCategory as TreatmentActionCategory,
    actionDescription: row.actionDescription,
    performedByUserId: row.performedByUserId,
    performedAt: row.performedAt,
    loggedAt: row.loggedAt,
  };
}

function mapEscalationRow(
  row: typeof escalationRecords.$inferSelect,
): EscalationRecord {
  return {
    id: row.id,
    incidentId: row.incidentId,
    stationId: row.stationId,
    escalationReason: row.escalationReason as EscalationReason,
    deduplicationKey: row.deduplicationKey,
    notificationId: row.notificationId,
    deliveryStatus: row.deliveryStatus as AlertDeliveryState,
    unacknowledgedDurationMinutes: row.unacknowledgedDurationMinutes,
    triggeredAt: row.triggeredAt,
    completedAt: row.completedAt,
  };
}

export class DrizzleIncidentRepository implements IIncidentRepository {
  async saveIncident(
    incident: ContaminationIncidentRecord,
    expectedVersion?: number,
  ): Promise<ContaminationIncidentRecord> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(contaminationIncidents)
      .where(eq(contaminationIncidents.id, incident.id))
      .limit(1);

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
        const [otherActive] = await db
          .select({ id: contaminationIncidents.id })
          .from(contaminationIncidents)
          .where(
            and(
              ne(contaminationIncidents.id, incident.id),
              eq(contaminationIncidents.stationId, incident.stationId),
              inArray(contaminationIncidents.status, ACTIVE_STATUS_LIST),
            ),
          )
          .limit(1);
        if (otherActive) {
          throw new AppError(
            "CONCURRENT_MODIFICATION",
            `Station ${incident.stationId} already has an active incident (${otherActive.id}).`,
            409,
          );
        }
      }

      const [updated] = await db
        .update(contaminationIncidents)
        .set({
          stationCode: incident.stationCode,
          stationName: incident.stationName,
          isPrioritySite: incident.isPrioritySite,
          prioritySiteType: incident.prioritySiteType,
          latestRiskAssessmentId: incident.latestRiskAssessmentId,
          riskLevel: incident.riskLevel,
          peakRiskLevel: incident.peakRiskLevel,
          predictedTimeToBreachMinutes: incident.predictedTimeToBreachMinutes,
          projectedBreachParameter: incident.projectedBreachParameter,
          confidenceScore: incident.confidenceScore,
          modelVersionId: incident.modelVersionId,
          modelVersionTag: incident.modelVersionTag,
          evaluationMode: incident.evaluationMode,
          analysisTier: incident.analysisTier,
          safetyFloorOverrideApplied: incident.safetyFloorOverrideApplied,
          plainLanguageSummary: incident.plainLanguageSummary,
          localizedPublicGuidance: incident.localizedPublicGuidance,
          recommendedLabTests: incident.recommendedLabTests,
          recommendedActions: incident.recommendedActions,
          latestEnrichmentId: incident.latestEnrichmentId,
          status: incident.status,
          verificationStatus: incident.verificationStatus,
          labRequestId: incident.labRequestId,
          labSyncStatus: incident.labSyncStatus,
          labOutcomeId: incident.labOutcomeId,
          labReferenceNumber: incident.labReferenceNumber,
          labSummaryNotes: incident.labSummaryNotes,
          labVerdictRecordedAt: incident.labVerdictRecordedAt,
          alertDeliveryStatus: incident.alertDeliveryStatus,
          acknowledgedByUserId: incident.acknowledgedByUserId,
          acknowledgedAt: incident.acknowledgedAt,
          acknowledgementNote: incident.acknowledgementNote,
          resolvedByUserId: incident.resolvedByUserId,
          resolvedAt: incident.resolvedAt,
          resolutionSummary: incident.resolutionSummary,
          publicAdvisorySummary: incident.publicAdvisorySummary,
          localizedAdvisorySummaries: incident.localizedAdvisorySummaries,
          updatedAt: incident.updatedAt,
          version: existing.version + 1,
        })
        .where(
          and(
            eq(contaminationIncidents.id, incident.id),
            eq(contaminationIncidents.version, existing.version),
          ),
        )
        .returning();

      if (!updated) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Incident ${incident.id} was modified concurrently.`,
          409,
        );
      }

      return mapIncidentRow(updated);
    }

    if (isIncidentActiveStatus(incident.status)) {
      const [otherActive] = await db
        .select({ id: contaminationIncidents.id })
        .from(contaminationIncidents)
        .where(
          and(
            eq(contaminationIncidents.stationId, incident.stationId),
            inArray(contaminationIncidents.status, ACTIVE_STATUS_LIST),
          ),
        )
        .limit(1);
      if (otherActive) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Station ${incident.stationId} already has an active incident (${otherActive.id}).`,
          409,
        );
      }
    }

    const [created] = await db
      .insert(contaminationIncidents)
      .values({
        id: incident.id,
        stationId: incident.stationId,
        stationCode: incident.stationCode,
        stationName: incident.stationName,
        isPrioritySite: incident.isPrioritySite,
        prioritySiteType: incident.prioritySiteType,
        triggerRiskAssessmentId: incident.triggerRiskAssessmentId,
        latestRiskAssessmentId: incident.latestRiskAssessmentId,
        riskLevel: incident.riskLevel,
        peakRiskLevel: incident.peakRiskLevel,
        predictedTimeToBreachMinutes: incident.predictedTimeToBreachMinutes,
        projectedBreachParameter: incident.projectedBreachParameter,
        confidenceScore: incident.confidenceScore,
        modelVersionId: incident.modelVersionId,
        modelVersionTag: incident.modelVersionTag,
        evaluationMode: incident.evaluationMode,
        analysisTier: incident.analysisTier,
        safetyFloorOverrideApplied: incident.safetyFloorOverrideApplied,
        plainLanguageSummary: incident.plainLanguageSummary,
        localizedPublicGuidance: incident.localizedPublicGuidance,
        recommendedLabTests: incident.recommendedLabTests,
        recommendedActions: incident.recommendedActions,
        latestEnrichmentId: incident.latestEnrichmentId,
        status: incident.status,
        verificationStatus: incident.verificationStatus,
        labRequestId: incident.labRequestId,
        labSyncStatus: incident.labSyncStatus,
        labOutcomeId: incident.labOutcomeId,
        labReferenceNumber: incident.labReferenceNumber,
        labSummaryNotes: incident.labSummaryNotes,
        labVerdictRecordedAt: incident.labVerdictRecordedAt,
        alertDeliveryStatus: incident.alertDeliveryStatus,
        acknowledgedByUserId: incident.acknowledgedByUserId,
        acknowledgedAt: incident.acknowledgedAt,
        acknowledgementNote: incident.acknowledgementNote,
        resolvedByUserId: incident.resolvedByUserId,
        resolvedAt: incident.resolvedAt,
        resolutionSummary: incident.resolutionSummary,
        publicAdvisorySummary: incident.publicAdvisorySummary,
        localizedAdvisorySummaries: incident.localizedAdvisorySummaries,
        openedAt: incident.openedAt,
        updatedAt: incident.updatedAt,
        version: Math.max(1, incident.version),
      })
      .returning();

    return mapIncidentRow(created);
  }

  async findById(
    incidentId: string,
  ): Promise<ContaminationIncidentRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(contaminationIncidents)
      .where(eq(contaminationIncidents.id, incidentId))
      .limit(1);
    return row ? mapIncidentRow(row) : null;
  }

  async findActiveByStationId(
    stationId: string,
  ): Promise<ContaminationIncidentRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(contaminationIncidents)
      .where(
        and(
          eq(contaminationIncidents.stationId, stationId),
          inArray(contaminationIncidents.status, ACTIVE_STATUS_LIST),
        ),
      )
      .limit(1);
    return row ? mapIncidentRow(row) : null;
  }

  async findActiveByStationIds(
    stationIds: string[],
  ): Promise<Map<string, ContaminationIncidentRecord>> {
    const result = new Map<string, ContaminationIncidentRecord>();
    if (stationIds.length === 0) return result;
    const db = getDb();
    const rows = await db
      .select()
      .from(contaminationIncidents)
      .where(
        and(
          inArray(contaminationIncidents.stationId, stationIds),
          inArray(contaminationIncidents.status, ACTIVE_STATUS_LIST),
        ),
      );
    for (const row of rows) {
      result.set(row.stationId, mapIncidentRow(row));
    }
    return result;
  }

  async findUnacknowledgedCriticalBefore(
    cutoffTime: Date,
  ): Promise<ContaminationIncidentRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(contaminationIncidents)
      .where(
        and(
          eq(contaminationIncidents.status, IncidentStatus.OPEN),
          eq(contaminationIncidents.riskLevel, RiskLevel.CRITICAL),
          lte(contaminationIncidents.openedAt, cutoffTime),
        ),
      )
      .orderBy(asc(contaminationIncidents.openedAt));
    return rows.map(mapIncidentRow);
  }

  async findIncidentsPendingLabSync(): Promise<ContaminationIncidentRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(contaminationIncidents)
      .where(eq(contaminationIncidents.labSyncStatus, LabSyncStatus.ENQUEUED));
    return rows.map(mapIncidentRow);
  }

  async findByFilters(
    filters: IncidentFilterCriteria,
  ): Promise<ContaminationIncidentRecord[]> {
    const db = getDb();
    const conditions = [];

    if (filters.stationId) {
      conditions.push(eq(contaminationIncidents.stationId, filters.stationId));
    }
    if (filters.stationIds && filters.stationIds.length > 0) {
      conditions.push(
        inArray(contaminationIncidents.stationId, filters.stationIds),
      );
    }
    if (filters.statusFilter && filters.statusFilter.length > 0) {
      conditions.push(
        inArray(contaminationIncidents.status, filters.statusFilter),
      );
    }
    if (filters.verificationStatusFilter) {
      conditions.push(
        eq(
          contaminationIncidents.verificationStatus,
          filters.verificationStatusFilter,
        ),
      );
    }
    if (filters.riskLevelFilter) {
      conditions.push(
        eq(contaminationIncidents.riskLevel, filters.riskLevelFilter),
      );
    }
    if (filters.isPrioritySite !== undefined) {
      conditions.push(
        eq(contaminationIncidents.isPrioritySite, filters.isPrioritySite),
      );
    }
    if (filters.fromTimestamp) {
      conditions.push(
        gte(contaminationIncidents.openedAt, filters.fromTimestamp),
      );
    }
    if (filters.toTimestamp) {
      conditions.push(lte(contaminationIncidents.openedAt, filters.toTimestamp));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(contaminationIncidents)
            .where(and(...conditions))
            .orderBy(desc(contaminationIncidents.openedAt))
        : await db
            .select()
            .from(contaminationIncidents)
            .orderBy(desc(contaminationIncidents.openedAt));

    return rows.map(mapIncidentRow);
  }

  async findResolvedPublicAdvisories(
    filters: ResolvedPublicAdvisoryFilter,
  ): Promise<ContaminationIncidentRecord[]> {
    const db = getDb();
    const conditions = [
      eq(contaminationIncidents.status, IncidentStatus.RESOLVED),
      ne(
        contaminationIncidents.verificationStatus,
        IncidentVerificationStatus.FALSE_ALARM,
      ),
      isNotNull(contaminationIncidents.resolvedAt),
      isNotNull(contaminationIncidents.publicAdvisorySummary),
    ];

    if (filters.stationId) {
      conditions.push(eq(contaminationIncidents.stationId, filters.stationId));
    }
    if (filters.fromTimestamp) {
      conditions.push(
        gte(contaminationIncidents.resolvedAt, filters.fromTimestamp),
      );
    }
    if (filters.toTimestamp) {
      conditions.push(
        lte(contaminationIncidents.resolvedAt, filters.toTimestamp),
      );
    }

    const rows = await db
      .select()
      .from(contaminationIncidents)
      .where(and(...conditions))
      .orderBy(desc(contaminationIncidents.resolvedAt));

    return rows.map(mapIncidentRow);
  }

  async saveDeepEnrichment(
    enrichment: IncidentDeepEnrichmentRecord,
  ): Promise<IncidentDeepEnrichmentRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(incidentDeepEnrichments)
      .values({
        enrichmentId: enrichment.enrichmentId,
        incidentId: enrichment.incidentId,
        assessmentId: enrichment.assessmentId,
        rootCauseHypotheses: enrichment.rootCauseHypotheses,
        correlatedStationIds: enrichment.correlatedStationIds,
        regionalCorrelationSummary: enrichment.regionalCorrelationSummary,
        enrichedExplanation: enrichment.enrichedExplanation,
        refinedLabTests: enrichment.refinedLabTests,
        refinedActions: enrichment.refinedActions,
        analysisConfidence: enrichment.analysisConfidence,
        analysisModelTag: enrichment.analysisModelTag,
        completedAt: enrichment.completedAt,
        attachedAt: enrichment.attachedAt,
      })
      .onConflictDoUpdate({
        target: [
          incidentDeepEnrichments.incidentId,
          incidentDeepEnrichments.assessmentId,
        ],
        set: {
          rootCauseHypotheses: enrichment.rootCauseHypotheses,
          correlatedStationIds: enrichment.correlatedStationIds,
          regionalCorrelationSummary: enrichment.regionalCorrelationSummary,
          enrichedExplanation: enrichment.enrichedExplanation,
          refinedLabTests: enrichment.refinedLabTests,
          refinedActions: enrichment.refinedActions,
          analysisConfidence: enrichment.analysisConfidence,
          analysisModelTag: enrichment.analysisModelTag,
          completedAt: enrichment.completedAt,
          attachedAt: enrichment.attachedAt,
        },
      })
      .returning();

    return mapEnrichmentRow(saved);
  }

  async findDeepEnrichmentByIncidentId(
    incidentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(incidentDeepEnrichments)
      .where(eq(incidentDeepEnrichments.incidentId, incidentId))
      .orderBy(
        desc(incidentDeepEnrichments.completedAt),
        desc(incidentDeepEnrichments.attachedAt),
      )
      .limit(1);
    return row ? mapEnrichmentRow(row) : null;
  }

  async findDeepEnrichmentByIncidentAndAssessment(
    incidentId: string,
    assessmentId: string,
  ): Promise<IncidentDeepEnrichmentRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(incidentDeepEnrichments)
      .where(
        and(
          eq(incidentDeepEnrichments.incidentId, incidentId),
          eq(incidentDeepEnrichments.assessmentId, assessmentId),
        ),
      )
      .limit(1);
    return row ? mapEnrichmentRow(row) : null;
  }

  async saveTreatmentAction(
    action: TreatmentActionLogRecord,
  ): Promise<TreatmentActionLogRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(treatmentActionLogs)
      .values({
        id: action.id,
        incidentId: action.incidentId,
        actionCategory: action.actionCategory,
        actionDescription: action.actionDescription,
        performedByUserId: action.performedByUserId,
        performedAt: action.performedAt,
        loggedAt: action.loggedAt,
      })
      .returning();
    return mapTreatmentActionRow(saved);
  }

  async findTreatmentActionsByIncident(
    incidentId: string,
  ): Promise<TreatmentActionLogRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(treatmentActionLogs)
      .where(eq(treatmentActionLogs.incidentId, incidentId))
      .orderBy(asc(treatmentActionLogs.performedAt));
    return rows.map(mapTreatmentActionRow);
  }

  async saveEscalationRecord(
    record: EscalationRecord,
  ): Promise<EscalationRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(escalationRecords)
      .values({
        id: record.id,
        incidentId: record.incidentId,
        stationId: record.stationId,
        escalationReason: record.escalationReason,
        deduplicationKey: record.deduplicationKey,
        notificationId: record.notificationId,
        deliveryStatus: record.deliveryStatus,
        unacknowledgedDurationMinutes: record.unacknowledgedDurationMinutes,
        triggeredAt: record.triggeredAt,
        completedAt: record.completedAt,
      })
      .onConflictDoUpdate({
        target: escalationRecords.id,
        set: {
          notificationId: record.notificationId,
          deliveryStatus: record.deliveryStatus,
          completedAt: record.completedAt,
        },
      })
      .returning();
    return mapEscalationRow(saved);
  }

  async findEscalationByIncidentAndReason(
    incidentId: string,
    reason: EscalationReason,
  ): Promise<EscalationRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(escalationRecords)
      .where(
        and(
          eq(escalationRecords.incidentId, incidentId),
          eq(escalationRecords.escalationReason, reason),
        ),
      )
      .orderBy(desc(escalationRecords.triggeredAt))
      .limit(1);
    return row ? mapEscalationRow(row) : null;
  }

  async findEscalationsByIncident(
    incidentId: string,
  ): Promise<EscalationRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(escalationRecords)
      .where(eq(escalationRecords.incidentId, incidentId))
      .orderBy(asc(escalationRecords.triggeredAt));
    return rows.map(mapEscalationRow);
  }
}
