import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import {
  bisParameterResults,
  getDb,
  labOutcomes,
  verificationRequests,
} from "@/db";
import { LabVerdict, RiskLevel, VerificationStatus } from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type { StoredOutcomeBundle } from "./repository";
import type {
  BisParameterResult,
  LabOutcome,
  VerificationRequest,
} from "./types";

const ACTIVE_DEDUP_STATUSES: VerificationStatus[] = [
  VerificationStatus.QUEUED,
  VerificationStatus.SAMPLE_COLLECTED,
  VerificationStatus.IN_TESTING,
  VerificationStatus.COMPLETED,
];

const DEFAULT_OPEN_STATUSES: VerificationStatus[] = [
  VerificationStatus.QUEUED,
  VerificationStatus.SAMPLE_COLLECTED,
  VerificationStatus.IN_TESTING,
];

function mapRequestRow(
  row: typeof verificationRequests.$inferSelect,
): VerificationRequest {
  return {
    id: row.id,
    incidentId: row.incidentId,
    stationId: row.stationId,
    stationName: row.stationName,
    isPrioritySite: row.isPrioritySite,
    riskLevel: row.riskLevel as RiskLevel,
    recommendedTests: (row.recommendedTests as string[]) ?? [],
    priorityScore: row.priorityScore,
    status: row.status as VerificationStatus,
    ...(row.sampleCode !== null ? { sampleCode: row.sampleCode } : {}),
    ...(row.collectedAt !== null ? { collectedAt: row.collectedAt } : {}),
    ...(row.sampleNotes !== null ? { sampleNotes: row.sampleNotes } : {}),
    ...(row.requestedByUserId !== null
      ? { requestedByUserId: row.requestedByUserId }
      : {}),
    ...(row.assignedTechnicianId !== null
      ? { assignedTechnicianId: row.assignedTechnicianId }
      : {}),
    ...(row.cancellationReason !== null
      ? { cancellationReason: row.cancellationReason }
      : {}),
    flaggedAt: row.flaggedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

function mapOutcomeRow(row: typeof labOutcomes.$inferSelect): LabOutcome {
  return {
    id: row.id,
    requestId: row.requestId,
    incidentId: row.incidentId,
    stationId: row.stationId,
    verdict: row.verdict as LabVerdict,
    labReferenceNumber: row.labReferenceNumber,
    verifiedByUserId: row.verifiedByUserId,
    testedAt: row.testedAt,
    recordedAt: row.recordedAt,
    summaryNotes: row.summaryNotes,
  };
}

function mapParamRow(
  row: typeof bisParameterResults.$inferSelect,
): BisParameterResult {
  return {
    id: row.id,
    outcomeId: row.outcomeId,
    parameterName: row.parameterName,
    measuredValue: row.measuredValue,
    unit: row.unit,
    bisAcceptableLimit: row.bisAcceptableLimit,
    ...(row.bisPermissibleLimit !== null
      ? { bisPermissibleLimit: row.bisPermissibleLimit }
      : {}),
    withinAcceptableLimit: row.withinAcceptableLimit,
  };
}

export interface ILabVerificationRepository {
  saveRequest(
    request: VerificationRequest,
    expectedVersion?: number,
  ): Promise<VerificationRequest> | VerificationRequest;
  findRequestById(
    requestId: string,
  ): Promise<VerificationRequest | null> | VerificationRequest | null;
  findActiveRequestByIncidentId(
    incidentId: string,
  ): Promise<VerificationRequest | null> | VerificationRequest | null;
  findLatestRequestByIncidentId(
    incidentId: string,
  ): Promise<VerificationRequest | null> | VerificationRequest | null;
  findOpenRequests(
    statuses?: VerificationStatus[],
  ): Promise<VerificationRequest[]> | VerificationRequest[];
  saveOutcomeWithParameters(
    request: VerificationRequest,
    outcome: LabOutcome,
    parameterResults: BisParameterResult[],
    expectedVersion: number,
  ):
    | Promise<{
        request: VerificationRequest;
        outcome: LabOutcome;
        parameterResults: BisParameterResult[];
      }>
    | {
        request: VerificationRequest;
        outcome: LabOutcome;
        parameterResults: BisParameterResult[];
      };
  findOutcomeByRequestId(
    requestId: string,
  ): Promise<StoredOutcomeBundle | null> | StoredOutcomeBundle | null;
  findOutcomeByIncidentId(
    incidentId: string,
  ): Promise<StoredOutcomeBundle | null> | StoredOutcomeBundle | null;
  findCompletedOutcomes(filter?: {
    recordedAfter?: Date;
    incidentIds?: string[];
  }): Promise<StoredOutcomeBundle[]> | StoredOutcomeBundle[];
}

export class DrizzleLabVerificationRepository
  implements ILabVerificationRepository
{
  async saveRequest(
    request: VerificationRequest,
    expectedVersion?: number,
  ): Promise<VerificationRequest> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.id, request.id))
      .limit(1);

    if (existing) {
      const checkVersion = expectedVersion ?? existing.version;
      if (existing.version !== checkVersion) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Verification request ${request.id} was modified concurrently (expected version ${checkVersion}, actual ${existing.version})`,
          409,
        );
      }

      const [updated] = await db
        .update(verificationRequests)
        .set({
          priorityScore: request.priorityScore,
          status: request.status,
          sampleCode: request.sampleCode ?? null,
          collectedAt: request.collectedAt ?? null,
          sampleNotes: request.sampleNotes ?? null,
          assignedTechnicianId: request.assignedTechnicianId ?? null,
          cancellationReason: request.cancellationReason ?? null,
          updatedAt: request.updatedAt,
          version: request.version,
        })
        .where(
          and(
            eq(verificationRequests.id, request.id),
            eq(verificationRequests.version, checkVersion),
          ),
        )
        .returning();

      if (!updated) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Verification request ${request.id} was modified concurrently.`,
          409,
        );
      }

      return mapRequestRow(updated);
    }

    const activeDuplicate = await this.findActiveRequestByIncidentId(
      request.incidentId,
    );
    if (activeDuplicate) {
      throw new AppError(
        "DUPLICATE_ACTIVE_REQUEST",
        `An active or completed verification request (${activeDuplicate.id}) already exists for incident ${request.incidentId}`,
        409,
      );
    }

    const [created] = await db
      .insert(verificationRequests)
      .values({
        id: request.id,
        incidentId: request.incidentId,
        stationId: request.stationId,
        stationName: request.stationName,
        isPrioritySite: request.isPrioritySite,
        riskLevel: request.riskLevel,
        recommendedTests: request.recommendedTests,
        priorityScore: request.priorityScore,
        status: request.status,
        sampleCode: request.sampleCode ?? null,
        collectedAt: request.collectedAt ?? null,
        sampleNotes: request.sampleNotes ?? null,
        requestedByUserId: request.requestedByUserId ?? null,
        assignedTechnicianId: request.assignedTechnicianId ?? null,
        cancellationReason: request.cancellationReason ?? null,
        flaggedAt: request.flaggedAt,
        createdAt: request.createdAt,
        updatedAt: request.updatedAt,
        version: request.version,
      })
      .returning();

    return mapRequestRow(created);
  }

  async findRequestById(
    requestId: string,
  ): Promise<VerificationRequest | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.id, requestId))
      .limit(1);
    return row ? mapRequestRow(row) : null;
  }

  async findActiveRequestByIncidentId(
    incidentId: string,
  ): Promise<VerificationRequest | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(verificationRequests)
      .where(
        and(
          eq(verificationRequests.incidentId, incidentId),
          inArray(verificationRequests.status, ACTIVE_DEDUP_STATUSES),
        ),
      )
      .limit(1);
    return row ? mapRequestRow(row) : null;
  }

  async findLatestRequestByIncidentId(
    incidentId: string,
  ): Promise<VerificationRequest | null> {
    const active = await this.findActiveRequestByIncidentId(incidentId);
    if (active) return active;

    const db = getDb();
    const [row] = await db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.incidentId, incidentId))
      .orderBy(desc(verificationRequests.createdAt))
      .limit(1);
    return row ? mapRequestRow(row) : null;
  }

  async findOpenRequests(
    statuses?: VerificationStatus[],
  ): Promise<VerificationRequest[]> {
    const db = getDb();
    const allowed =
      statuses && statuses.length > 0 ? statuses : DEFAULT_OPEN_STATUSES;
    const rows = await db
      .select()
      .from(verificationRequests)
      .where(inArray(verificationRequests.status, allowed));
    return rows.map(mapRequestRow);
  }

  async saveOutcomeWithParameters(
    request: VerificationRequest,
    outcome: LabOutcome,
    parameterResults: BisParameterResult[],
    expectedVersion: number,
  ): Promise<{
    request: VerificationRequest;
    outcome: LabOutcome;
    parameterResults: BisParameterResult[];
  }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(verificationRequests)
      .where(eq(verificationRequests.id, request.id))
      .limit(1);

    if (!existing) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `Verification request ${request.id} not found`,
        404,
      );
    }

    const [existingOutcome] = await db
      .select({ id: labOutcomes.id })
      .from(labOutcomes)
      .where(eq(labOutcomes.requestId, request.id))
      .limit(1);

    if (
      existing.status === VerificationStatus.COMPLETED ||
      existingOutcome
    ) {
      throw new AppError(
        "OUTCOME_ALREADY_RECORDED",
        `Lab outcome has already been recorded for verification request ${request.id}`,
        409,
      );
    }

    if (existing.version !== expectedVersion) {
      throw new AppError(
        "CONCURRENT_MODIFICATION",
        `Verification request ${request.id} was modified concurrently (expected version ${expectedVersion}, actual ${existing.version})`,
        409,
      );
    }

    const [updatedRequest] = await db
      .update(verificationRequests)
      .set({
        status: request.status,
        assignedTechnicianId: request.assignedTechnicianId ?? null,
        updatedAt: request.updatedAt,
        version: request.version,
      })
      .where(
        and(
          eq(verificationRequests.id, request.id),
          eq(verificationRequests.version, expectedVersion),
        ),
      )
      .returning();

    if (!updatedRequest) {
      throw new AppError(
        "CONCURRENT_MODIFICATION",
        `Verification request ${request.id} was modified concurrently.`,
        409,
      );
    }

    const [savedOutcome] = await db
      .insert(labOutcomes)
      .values({
        id: outcome.id,
        requestId: outcome.requestId,
        incidentId: outcome.incidentId,
        stationId: outcome.stationId,
        verdict: outcome.verdict,
        labReferenceNumber: outcome.labReferenceNumber,
        verifiedByUserId: outcome.verifiedByUserId,
        testedAt: outcome.testedAt,
        recordedAt: outcome.recordedAt,
        summaryNotes: outcome.summaryNotes,
      })
      .returning();

    let savedParams: Array<typeof bisParameterResults.$inferSelect> = [];
    if (parameterResults.length > 0) {
      savedParams = await db
        .insert(bisParameterResults)
        .values(
          parameterResults.map((p) => ({
            id: p.id,
            outcomeId: savedOutcome.id,
            parameterName: p.parameterName,
            measuredValue: p.measuredValue,
            unit: p.unit,
            bisAcceptableLimit: p.bisAcceptableLimit,
            bisPermissibleLimit: p.bisPermissibleLimit ?? null,
            withinAcceptableLimit: p.withinAcceptableLimit,
          })),
        )
        .returning();
    }

    return {
      request: mapRequestRow(updatedRequest),
      outcome: mapOutcomeRow(savedOutcome),
      parameterResults: savedParams.map(mapParamRow),
    };
  }

  async findOutcomeByRequestId(
    requestId: string,
  ): Promise<StoredOutcomeBundle | null> {
    const db = getDb();
    const [outcomeRow] = await db
      .select()
      .from(labOutcomes)
      .where(eq(labOutcomes.requestId, requestId))
      .limit(1);
    if (!outcomeRow) return null;

    const paramRows = await db
      .select()
      .from(bisParameterResults)
      .where(eq(bisParameterResults.outcomeId, outcomeRow.id));

    return {
      outcome: mapOutcomeRow(outcomeRow),
      parameterResults: paramRows.map(mapParamRow),
    };
  }

  async findOutcomeByIncidentId(
    incidentId: string,
  ): Promise<StoredOutcomeBundle | null> {
    const db = getDb();
    const [outcomeRow] = await db
      .select()
      .from(labOutcomes)
      .where(eq(labOutcomes.incidentId, incidentId))
      .limit(1);
    if (!outcomeRow) return null;

    const paramRows = await db
      .select()
      .from(bisParameterResults)
      .where(eq(bisParameterResults.outcomeId, outcomeRow.id));

    return {
      outcome: mapOutcomeRow(outcomeRow),
      parameterResults: paramRows.map(mapParamRow),
    };
  }

  async findCompletedOutcomes(filter?: {
    recordedAfter?: Date;
    incidentIds?: string[];
  }): Promise<StoredOutcomeBundle[]> {
    const db = getDb();
    const conditions = [];
    if (filter?.recordedAfter) {
      conditions.push(gt(labOutcomes.recordedAt, filter.recordedAfter));
    }
    if (filter?.incidentIds && filter.incidentIds.length > 0) {
      conditions.push(inArray(labOutcomes.incidentId, filter.incidentIds));
    }

    const outcomeRows =
      conditions.length > 0
        ? await db
            .select()
            .from(labOutcomes)
            .where(and(...conditions))
            .orderBy(asc(labOutcomes.recordedAt), asc(labOutcomes.id))
        : await db
            .select()
            .from(labOutcomes)
            .orderBy(asc(labOutcomes.recordedAt), asc(labOutcomes.id));

    if (outcomeRows.length === 0) return [];

    const outcomeIds = outcomeRows.map((o) => o.id);
    const paramRows = await db
      .select()
      .from(bisParameterResults)
      .where(inArray(bisParameterResults.outcomeId, outcomeIds));

    const paramsByOutcomeId = new Map<string, BisParameterResult[]>();
    for (const p of paramRows) {
      const list = paramsByOutcomeId.get(p.outcomeId) ?? [];
      list.push(mapParamRow(p));
      paramsByOutcomeId.set(p.outcomeId, list);
    }

    return outcomeRows.map((o) => ({
      outcome: mapOutcomeRow(o),
      parameterResults: paramsByOutcomeId.get(o.id) ?? [],
    }));
  }
}
