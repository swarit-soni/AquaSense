import type {
  ActionType,
  LabVerdict,
  RiskLevel,
  UserRole,
  VerificationStatus,
} from "@/lib/enums";

// ---------------------------------------------------------------------------
// Outbound Port: Identity & Access Control (Auth & Roles)
// ---------------------------------------------------------------------------

export interface AuthorizationResult {
  allowed: boolean;
  userId: string;
  role: UserRole;
  assignedStationIds: string[];
}

export interface AuthPort {
  authorizeAction(
    sessionToken: string,
    action: ActionType,
    stationId?: string,
  ): Promise<AuthorizationResult>;
}

// ---------------------------------------------------------------------------
// Core Domain Entities (LLD Section 4)
// ---------------------------------------------------------------------------

export interface VerificationRequest {
  id: string;
  incidentId: string;
  stationId: string;
  stationName: string;
  isPrioritySite: boolean;
  riskLevel: RiskLevel;
  recommendedTests: string[];
  priorityScore: number;
  status: VerificationStatus;
  sampleCode?: string;
  collectedAt?: Date;
  sampleNotes?: string;
  requestedByUserId?: string;
  assignedTechnicianId?: string;
  cancellationReason?: string;
  flaggedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  version: number;
}

export interface LabOutcome {
  id: string;
  requestId: string;
  incidentId: string;
  stationId: string;
  verdict: LabVerdict;
  labReferenceNumber: string;
  verifiedByUserId: string;
  testedAt: Date;
  recordedAt: Date;
  summaryNotes: string;
}

export interface BisParameterResult {
  id: string;
  outcomeId: string;
  parameterName: string;
  measuredValue: number;
  unit: string;
  bisAcceptableLimit: number;
  bisPermissibleLimit?: number;
  withinAcceptableLimit: boolean;
}

// ---------------------------------------------------------------------------
// Operation Inputs & Outputs (LLD Section 3)
// ---------------------------------------------------------------------------

export interface VerificationRequestSummary {
  requestId: string;
  incidentId: string;
  stationId: string;
  stationName: string;
  isPrioritySite: boolean;
  riskLevel: RiskLevel;
  status: VerificationStatus;
  priorityScore: number;
  recommendedTests: string[];
  flaggedAt: Date;
  sampleCode?: string;
  collectedAt?: Date;
  sampleNotes?: string;
  requestedByUserId?: string;
  assignedTechnicianId?: string;
  cancellationReason?: string;
  updatedAt: Date;
  version: number;
}

export interface LabOutcomeRecord {
  outcomeId: string;
  requestId: string;
  incidentId: string;
  stationId: string;
  verdict: LabVerdict;
  labReferenceNumber: string;
  verifiedByUserId: string;
  testedAt: Date;
  recordedAt: Date;
  parameterResults: BisParameterResult[];
  summaryNotes: string;
}

export interface VerificationRequestDetail extends VerificationRequest {
  outcome?: LabOutcomeRecord;
}

export interface IncidentVerificationResult {
  requestId: string;
  incidentId: string;
  status: VerificationStatus;
  outcome?: LabOutcomeRecord;
}

export interface EnqueueVerificationRequestInput {
  incidentId: string;
  stationId: string;
  stationName: string;
  isPrioritySite: boolean;
  riskLevel: RiskLevel;
  recommendedTests?: string[];
  requestedByUserId?: string;
  flaggedAt: Date | string;
}

export interface GetTestingQueueInput {
  sessionToken: string;
  statusFilter?: VerificationStatus[];
  prioritySiteOnly?: boolean;
  riskLevelFilter?: RiskLevel;
}

export interface GetVerificationRequestInput {
  sessionToken: string;
  requestId: string;
}

export interface UpdateSampleStatusInput {
  sessionToken: string;
  requestId: string;
  newStatus: VerificationStatus;
  sampleCode?: string;
  collectedAt?: Date | string;
  notes?: string;
  expectedVersion?: number;
}

export interface BisParameterInput {
  parameterName: string;
  measuredValue: number;
  unit: string;
  bisAcceptableLimit: number;
  bisPermissibleLimit?: number;
}

export interface RecordLabOutcomeInput {
  sessionToken: string;
  requestId: string;
  verdict: LabVerdict;
  labReferenceNumber: string;
  testedAt: Date | string;
  parameterResults: BisParameterInput[];
  summaryNotes: string;
  expectedVersion?: number;
}

export interface CancelVerificationRequestInput {
  incidentId: string;
  reason: string;
}

export interface GetLabOutcomeByIncidentInput {
  incidentId: string;
}

export interface ListCompletedOutcomesInput {
  recordedAfter?: Date | string;
  incidentIds?: string[];
}
