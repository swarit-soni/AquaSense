import { VerificationStatus } from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  BisParameterResult,
  LabOutcome,
  VerificationRequest,
} from "./types";

export interface LabVerificationStore {
  requests: Map<string, VerificationRequest>;
  outcomes: Map<string, LabOutcome>;
  outcomeByRequestId: Map<string, string>;
  parametersByOutcomeId: Map<string, BisParameterResult[]>;
}

const GLOBAL_STORE_KEY = "__aquasense_lab_verification_store__" as const;

type GlobalWithLabStore = typeof globalThis & {
  [GLOBAL_STORE_KEY]?: LabVerificationStore;
};

export function createEmptyLabVerificationStore(): LabVerificationStore {
  return {
    requests: new Map<string, VerificationRequest>(),
    outcomes: new Map<string, LabOutcome>(),
    outcomeByRequestId: new Map<string, string>(),
    parametersByOutcomeId: new Map<string, BisParameterResult[]>(),
  };
}

export function getGlobalLabVerificationStore(): LabVerificationStore {
  const g = globalThis as GlobalWithLabStore;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = createEmptyLabVerificationStore();
  }
  return g[GLOBAL_STORE_KEY];
}

const ACTIVE_DEDUP_STATUSES = new Set<VerificationStatus>([
  VerificationStatus.QUEUED,
  VerificationStatus.SAMPLE_COLLECTED,
  VerificationStatus.IN_TESTING,
  VerificationStatus.COMPLETED,
]);

const DEFAULT_OPEN_STATUSES: readonly VerificationStatus[] = [
  VerificationStatus.QUEUED,
  VerificationStatus.SAMPLE_COLLECTED,
  VerificationStatus.IN_TESTING,
];

function cloneRequest(req: VerificationRequest): VerificationRequest {
  return {
    ...req,
    recommendedTests: [...req.recommendedTests],
    flaggedAt: new Date(req.flaggedAt.getTime()),
    createdAt: new Date(req.createdAt.getTime()),
    updatedAt: new Date(req.updatedAt.getTime()),
    ...(req.collectedAt !== undefined
      ? { collectedAt: new Date(req.collectedAt.getTime()) }
      : {}),
  };
}

function cloneOutcome(outcome: LabOutcome): LabOutcome {
  return {
    ...outcome,
    testedAt: new Date(outcome.testedAt.getTime()),
    recordedAt: new Date(outcome.recordedAt.getTime()),
  };
}

function cloneParameterResult(param: BisParameterResult): BisParameterResult {
  return { ...param };
}

export interface StoredOutcomeBundle {
  outcome: LabOutcome;
  parameterResults: BisParameterResult[];
}

export class LabVerificationRepository {
  private readonly store: LabVerificationStore;

  constructor(store?: LabVerificationStore) {
    this.store = store ?? getGlobalLabVerificationStore();
  }

  saveRequest(
    request: VerificationRequest,
    expectedVersion?: number,
  ): VerificationRequest {
    const existing = this.store.requests.get(request.id);

    if (existing) {
      const checkVersion = expectedVersion ?? existing.version;
      if (existing.version !== checkVersion) {
        throw new AppError(
          "CONCURRENT_MODIFICATION",
          `Verification request ${request.id} was modified concurrently (expected version ${checkVersion}, actual ${existing.version})`,
          409,
        );
      }
      const next = cloneRequest(request);
      this.store.requests.set(next.id, next);
      return cloneRequest(next);
    }

    // New request: enforce single active request per incidentId
    const activeDuplicate = this.findActiveRequestByIncidentId(
      request.incidentId,
    );
    if (activeDuplicate) {
      throw new AppError(
        "DUPLICATE_ACTIVE_REQUEST",
        `An active or completed verification request (${activeDuplicate.id}) already exists for incident ${request.incidentId}`,
        409,
      );
    }

    const created = cloneRequest(request);
    this.store.requests.set(created.id, created);
    return cloneRequest(created);
  }

  findRequestById(requestId: string): VerificationRequest | null {
    const req = this.store.requests.get(requestId);
    return req ? cloneRequest(req) : null;
  }

  findActiveRequestByIncidentId(
    incidentId: string,
  ): VerificationRequest | null {
    for (const req of this.store.requests.values()) {
      if (
        req.incidentId === incidentId &&
        ACTIVE_DEDUP_STATUSES.has(req.status)
      ) {
        return cloneRequest(req);
      }
    }
    return null;
  }

  findLatestRequestByIncidentId(
    incidentId: string,
  ): VerificationRequest | null {
    const active = this.findActiveRequestByIncidentId(incidentId);
    if (active) {
      return active;
    }

    let latest: VerificationRequest | null = null;
    for (const req of this.store.requests.values()) {
      if (req.incidentId !== incidentId) continue;
      if (!latest || req.createdAt.getTime() > latest.createdAt.getTime()) {
        latest = req;
      }
    }
    return latest ? cloneRequest(latest) : null;
  }

  findOpenRequests(statuses?: VerificationStatus[]): VerificationRequest[] {
    const allowed = new Set<VerificationStatus>(
      statuses && statuses.length > 0 ? statuses : DEFAULT_OPEN_STATUSES,
    );
    const results: VerificationRequest[] = [];
    for (const req of this.store.requests.values()) {
      if (allowed.has(req.status)) {
        results.push(cloneRequest(req));
      }
    }
    return results;
  }

  saveOutcomeWithParameters(
    request: VerificationRequest,
    outcome: LabOutcome,
    parameterResults: BisParameterResult[],
    expectedVersion: number,
  ): {
    request: VerificationRequest;
    outcome: LabOutcome;
    parameterResults: BisParameterResult[];
  } {
    const existing = this.store.requests.get(request.id);
    if (!existing) {
      throw new AppError(
        "REQUEST_NOT_FOUND",
        `Verification request ${request.id} not found`,
        404,
      );
    }

    if (
      existing.status === VerificationStatus.COMPLETED ||
      this.store.outcomeByRequestId.has(request.id)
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

    const storedRequest = cloneRequest(request);
    const storedOutcome = cloneOutcome(outcome);
    const storedParams = parameterResults.map(cloneParameterResult);

    this.store.requests.set(storedRequest.id, storedRequest);
    this.store.outcomes.set(storedOutcome.id, storedOutcome);
    this.store.outcomeByRequestId.set(storedRequest.id, storedOutcome.id);
    this.store.parametersByOutcomeId.set(storedOutcome.id, storedParams);

    return {
      request: cloneRequest(storedRequest),
      outcome: cloneOutcome(storedOutcome),
      parameterResults: storedParams.map(cloneParameterResult),
    };
  }

  findOutcomeByRequestId(requestId: string): StoredOutcomeBundle | null {
    const outcomeId = this.store.outcomeByRequestId.get(requestId);
    if (!outcomeId) return null;
    const outcome = this.store.outcomes.get(outcomeId);
    if (!outcome) return null;
    const params = this.store.parametersByOutcomeId.get(outcomeId) ?? [];
    return {
      outcome: cloneOutcome(outcome),
      parameterResults: params.map(cloneParameterResult),
    };
  }

  findOutcomeByIncidentId(incidentId: string): StoredOutcomeBundle | null {
    for (const outcome of this.store.outcomes.values()) {
      if (outcome.incidentId === incidentId) {
        const params =
          this.store.parametersByOutcomeId.get(outcome.id) ?? [];
        return {
          outcome: cloneOutcome(outcome),
          parameterResults: params.map(cloneParameterResult),
        };
      }
    }
    return null;
  }

  findCompletedOutcomes(filter?: {
    recordedAfter?: Date;
    incidentIds?: string[];
  }): StoredOutcomeBundle[] {
    const incidentIdSet =
      filter?.incidentIds && filter.incidentIds.length > 0
        ? new Set(filter.incidentIds)
        : null;
    const recordedAfterMs = filter?.recordedAfter?.getTime();

    const matched: LabOutcome[] = [];
    for (const outcome of this.store.outcomes.values()) {
      if (
        recordedAfterMs !== undefined &&
        outcome.recordedAt.getTime() <= recordedAfterMs
      ) {
        continue;
      }
      if (incidentIdSet && !incidentIdSet.has(outcome.incidentId)) {
        continue;
      }
      matched.push(outcome);
    }

    // Chronological ascending by recordedAt (deterministic tie-breaker on id)
    matched.sort((a, b) => {
      const diff = a.recordedAt.getTime() - b.recordedAt.getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

    return matched.map((outcome) => {
      const params = this.store.parametersByOutcomeId.get(outcome.id) ?? [];
      return {
        outcome: cloneOutcome(outcome),
        parameterResults: params.map(cloneParameterResult),
      };
    });
  }

  reset(): void {
    this.store.requests.clear();
    this.store.outcomes.clear();
    this.store.outcomeByRequestId.clear();
    this.store.parametersByOutcomeId.clear();
  }
}

export function getGlobalLabVerificationRepository(): LabVerificationRepository {
  return new LabVerificationRepository(getGlobalLabVerificationStore());
}
