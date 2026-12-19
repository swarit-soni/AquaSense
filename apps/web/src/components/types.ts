import type {
  BisComplianceStatus,
  DeliveryChannel,
  DispatchStatus,
  HardwareFaultStatus,
  HardwareFaultType,
  IncidentStatus,
  IncidentVerificationStatus,
  LabSyncStatus,
  LabVerdict,
  NoticeType,
  PrioritySiteType,
  PublicConfidenceBand,
  PublicSafetyBanner,
  PublicVerificationStatus,
  RiskLevel,
  StationOperationalStatus,
  StationSafetyStatus,
  TreatmentActionCategory,
  TrendDirection,
  UserRole,
  VerificationStatus,
  WaterParameter,
  WaterSourceType,
} from "@/lib/enums";

// ---------------------------------------------------------------------------
// App Navigation & Auth Session
// ---------------------------------------------------------------------------

export type ActiveRoleTab =
  | "PUBLIC"
  | "OPERATOR"
  | "LAB"
  | "ANALYTICS"
  | "ADMIN";

export type DemoScenario =
  | "MONSOON_RUNOFF"
  | "CHEMICAL_SPIKE"
  | "FLATLINED_PROBE"
  | "RESET";

export interface AuthUser {
  userId: string;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  role: UserRole;
  assignedStationIds?: string[];
}

export interface AuthSession {
  sessionToken: string;
  expiresAt?: string;
  user: AuthUser;
}

export interface DemoAccount {
  role: UserRole;
  tab: ActiveRoleTab;
  label: string;
  email: string;
  description: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    role: "PLANT_OPERATOR",
    tab: "OPERATOR",
    label: "Plant Operator",
    email: "operator@aquasense.in",
    description: "Acknowledge alerts, log treatment actions & request lab tests",
  },
  {
    role: "LAB_TECHNICIAN",
    tab: "LAB",
    label: "Lab Chemist",
    email: "lab@aquasense.in",
    description: "Review priority queue & record BIS IS 10500 lab outcomes",
  },
  {
    role: "WATER_MANAGER",
    tab: "ANALYTICS",
    label: "Water Manager",
    email: "manager@aquasense.in",
    description: "Regional risk analytics, exports & Grounded AI Assistant",
  },
  {
    role: "SYSTEM_ADMIN",
    tab: "ADMIN",
    label: "System Admin",
    email: "admin@aquasense.in",
    description: "WQMS registry, isolated hardware faults & dispatch history",
  },
];

// ---------------------------------------------------------------------------
// Public Portal DTOs (JSON-serialized)
// ---------------------------------------------------------------------------

export interface PublicStationCardDto {
  stationId: string;
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  latitude?: number;
  longitude?: number;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyBanner: PublicSafetyBanner;
  verificationStatus: PublicVerificationStatus;
  verificationBadgeLabel: string;
  riskLevel: RiskLevel | null;
  trendDirection: TrendDirection | null;
  confidenceBand: PublicConfidenceBand | null;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  summaryLanguage: "EN" | "HI" | "MR" | string;
  isFallbackLanguage?: boolean;
  localizedSummary: string | null;
  lastUpdatedAt: string | null;
}

export interface PublicParameterReadingDto {
  parameterCode: WaterParameter;
  value: number;
  unit: string;
  recordedAt: string;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  bisComplianceStatus: BisComplianceStatus;
}

export interface PublicRiskSummaryDto {
  assessmentId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  trendDirection: TrendDirection;
  baselineMaturity?: string;
  confidenceScore: number;
  confidenceBand: PublicConfidenceBand;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  detectedPatternType: string;
  plainLanguageExplanation: string;
  summaryLanguage: string;
  evaluatedAt: string;
}

export interface PublicParameterTrendSeriesDto {
  parameterCode: WaterParameter;
  unit: string;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  points: Array<{
    recordedAt: string;
    value: number;
    bisComplianceStatus: BisComplianceStatus;
  }>;
}

export interface PublicStationTrendsDto {
  stationId: string;
  fromTimestamp: string;
  toTimestamp: string;
  parameterSeries: PublicParameterTrendSeriesDto[];
  riskTimeline: Array<{
    evaluatedAt: string;
    riskLevel: RiskLevel;
    riskScore: number;
    trendDirection: TrendDirection;
  }>;
}

export interface PublicStationOverviewDto {
  stationId: string;
  stationCode: string;
  stationName: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyBanner: PublicSafetyBanner;
  verificationStatus: PublicVerificationStatus;
  verificationBadgeLabel: string;
  publicGuidance: string | null;
  summaryLanguage: string;
  latestReadings: PublicParameterReadingDto[];
  lastValidatedAt: string | null;
  riskPrediction: PublicRiskSummaryDto | null;
  trends?: PublicStationTrendsDto;
  degradedSources?: string[];
  asOfTimestamp?: string;
}

export interface PublicResolvedAdvisoryDto {
  advisoryId: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  verificationStatus: "AI_PREDICTED" | "LAB_CONFIRMED";
  verificationBadgeLabel?: string;
  peakRiskLevel: RiskLevel;
  openedAt: string;
  resolvedAt: string;
  publicAdvisorySummary: string;
  labReferenceNumber: string | null;
}

// ---------------------------------------------------------------------------
// Operator & Incident DTOs
// ---------------------------------------------------------------------------

export interface RootCauseHypothesisDto {
  hypothesisCode: string;
  description: string;
  supportingEvidence: string[];
  likelihoodScore: number;
}

export interface DeepAnalysisEnrichmentDto {
  enrichmentId: string;
  incidentId?: string;
  assessmentId?: string;
  rootCauseHypotheses: RootCauseHypothesisDto[];
  correlatedStationIds: string[];
  regionalCorrelationSummary: string;
  enrichedExplanation: string;
  refinedLabTests: string[];
  refinedActions: string[];
  analysisConfidence: number;
  analysisModelTag: string;
  completedAt: string;
}

export interface TreatmentActionDto {
  actionId: string;
  incidentId: string;
  actionCategory: TreatmentActionCategory;
  actionDescription: string;
  performedByUserId: string;
  performedAt: string;
  loggedAt?: string;
}

export interface IncidentDto {
  incidentId: string;
  id?: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  riskLevel: RiskLevel;
  peakRiskLevel: RiskLevel;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  confidenceScore: number;
  modelVersionTag?: string;
  evaluationMode?: string;
  analysisTier?: string;
  safetyFloorOverrideApplied?: boolean;
  plainLanguageSummary: string;
  recommendedLabTests: string[];
  recommendedActions: string[];
  status: IncidentStatus;
  verificationStatus: IncidentVerificationStatus;
  labRequestId: string | null;
  labSyncStatus: LabSyncStatus;
  labReferenceNumber?: string | null;
  acknowledgementNote?: string | null;
  acknowledgedAt?: string | null;
  resolutionSummary?: string | null;
  publicAdvisorySummary?: string | null;
  hasDeepEnrichment?: boolean;
  treatmentActionCount?: number;
  escalationCount?: number;
  deepAnalysisEnrichment?: DeepAnalysisEnrichmentDto | null;
  treatmentActions?: TreatmentActionDto[];
  openedAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Lab Queue DTOs
// ---------------------------------------------------------------------------

export interface LabQueueItemDto {
  requestId: string;
  id?: string;
  incidentId: string;
  stationId: string;
  stationName: string;
  isPrioritySite: boolean;
  riskLevel: RiskLevel;
  status: VerificationStatus;
  priorityScore: number;
  recommendedTests: string[];
  flaggedAt: string;
  sampleCode?: string;
  collectedAt?: string;
  updatedAt?: string;
}

export interface LabOutcomePayload {
  verdict: LabVerdict;
  labReferenceNumber: string;
  summaryNotes: string;
  parameterResults: Array<{
    parameterName: string;
    measuredValue: number;
    unit: string;
    bisAcceptableLimit: number;
    bisPermissibleLimit?: number;
  }>;
}

// ---------------------------------------------------------------------------
// Analytics & Grounded LLM DTOs
// ---------------------------------------------------------------------------

export interface StationOverviewRowDto {
  stationId: string;
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  safetyStatus: StationSafetyStatus;
  riskLevel: RiskLevel | null;
  riskScore: number | null;
  trendDirection: TrendDirection | null;
  detectedPatternType: string | null;
  confidenceScore: number | null;
  predictedTimeToBreachMinutes: number | null;
  projectedBreachParameter: WaterParameter | null;
  hasActiveIncident: boolean;
  activeIncidentId: string | null;
  incidentStatus: IncidentStatus | null;
  verificationStatus: IncidentVerificationStatus | null;
  lastSeenAt: string | null;
}

export interface RegionalOverviewDto {
  generatedAt: string;
  totals: {
    totalStations: number;
    prioritySiteCount: number;
    criticalCount: number;
    warningCount: number;
    watchCount: number;
    safeCount: number;
    noDataCount: number;
    activeIncidentCount: number;
    labConfirmedActiveCount: number;
  };
  stations: StationOverviewRowDto[];
  dataCompleteness: string;
}

export interface GroundedClaimDto {
  claimId: string;
  statementText: string;
  citationIds: string[];
  numericValuesVerified: boolean;
}

export interface EvidenceCitationDto {
  citationId: string;
  sourceComponent: string;
  entityType: string;
  entityId: string;
  stationCode: string | null;
  observedAt: string | null;
  excerptLabel: string;
}

export interface GroundedNarrativeResponseDto {
  auditId?: string;
  title?: string;
  executiveSummary?: string;
  answerSummary?: string;
  questionText?: string;
  claims: GroundedClaimDto[];
  citations: EvidenceCitationDto[];
  dataCompleteness?: string;
  generationMode: string;
  verificationStatus: string;
  fallbackReason?: string | null;
  disclaimer?: string;
  generatedAt?: string;
  answeredAt?: string;
}

// ---------------------------------------------------------------------------
// Admin DTOs
// ---------------------------------------------------------------------------

export interface AdminStationDto {
  stationId: string;
  stationCode: string;
  name: string;
  district: string;
  blockOrUlb: string;
  villageOrWard: string;
  sourceType: WaterSourceType;
  isPrioritySite: boolean;
  prioritySiteType: PrioritySiteType;
  operationalStatus: StationOperationalStatus;
  lastSeenAt: string | null;
}

export interface HardwareFaultDto {
  faultId: string;
  stationId: string;
  stationCode: string;
  faultType: HardwareFaultType;
  affectedParameter: WaterParameter | null;
  status: HardwareFaultStatus;
  diagnosticSummary: string;
  noticeDeliveryStatus: string;
  detectedAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface NotificationHistoryDto {
  notificationId: string;
  stationId: string;
  noticeType: NoticeType;
  sourceEventId: string;
  subject: string;
  messageBody: string;
  overallStatus: DispatchStatus;
  deliveredCount: number;
  failedCount: number;
  channels?: DeliveryChannel[];
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Shared API & Formatting Helpers
// ---------------------------------------------------------------------------

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    cache: "no-store",
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    const errObj = parsed as {
      error?: string | { message?: string; code?: string };
      message?: string;
      code?: string;
    } | null;
    const msg =
      (typeof errObj?.error === "string"
        ? errObj.error
        : errObj?.error?.message) ||
      errObj?.message ||
      `Request failed (${res.status})`;
    const error = new Error(msg) as Error & { status?: number; code?: string };
    error.status = res.status;
    error.code =
      (typeof errObj?.error === "object" ? errObj.error?.code : undefined) ??
      errObj?.code;
    throw error;
  }

  return parsed as T;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "No recent reading";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatLabel(raw?: string | null): string {
  if (!raw) return "—";
  return raw
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function triggerFileDownload(
  content: string,
  fileName: string,
  format: "CSV" | "JSON" | string,
): void {
  const mime =
    format === "CSV" ? "text/csv;charset=utf-8;" : "application/json;charset=utf-8;";
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function getSafetyBannerStyle(banner: PublicSafetyBanner): {
  bg: string;
  fg: string;
  accent: string;
  labelEn: string;
  labelHi: string;
  labelMr: string;
} {
  switch (banner) {
    case "SAFE":
      return {
        bg: "bg-[#E7F6EE]",
        fg: "text-[#0D4A2B]",
        accent: "bg-[#1B7F4C]",
        labelEn: "Safe to Drink",
        labelHi: "पीने के लिए सुरक्षित",
        labelMr: "पिण्यासाठी सुरक्षित",
      };
    case "CAUTION_ELEVATED_RISK":
      return {
        bg: "bg-[#FEF6DC]",
        fg: "text-[#78350F]",
        accent: "bg-[#B45309]",
        labelEn: "Elevated Risk",
        labelHi: "बढ़ा जोखिम",
        labelMr: "वाढलेला धोका",
      };
    case "ADVISORY_AI_PREDICTED":
      return {
        bg: "bg-[#FFF0E3]",
        fg: "text-[#7C2D12]",
        accent: "bg-[#C2410C]",
        labelEn: "AI-Predicted Advisory",
        labelHi: "एआई-पूर्वानुमानित सलाह",
        labelMr: "एआय-अंदाजित सूचना",
      };
    case "CONFIRMED_CONTAMINATION":
      return {
        bg: "bg-[#FDE8E6]",
        fg: "text-[#7F1D1D]",
        accent: "bg-[#BA1A1A]",
        labelEn: "Lab-Confirmed Contamination",
        labelHi: "प्रयोगशाला-पुष्ट संदूषण",
        labelMr: "प्रयोगशाळा-पुष्ट दूषितता",
      };
    default:
      return {
        bg: "bg-[#EEF2F6]",
        fg: "text-[#334155]",
        accent: "bg-[#475569]",
        labelEn: "Data Unavailable",
        labelHi: "डेटा उपलब्ध नहीं",
        labelMr: "डेटा उपलब्ध नाही",
      };
  }
}

export function getRiskLevelStyle(level?: RiskLevel | null): {
  bg: string;
  fg: string;
  dot: string;
} {
  switch (level) {
    case "CRITICAL":
      return { bg: "bg-[#FDE8E6]", fg: "text-[#7F1D1D]", dot: "bg-[#BA1A1A]" };
    case "HIGH":
      return { bg: "bg-[#FFF0E3]", fg: "text-[#7C2D12]", dot: "bg-[#C2410C]" };
    case "MODERATE":
      return { bg: "bg-[#FEF6DC]", fg: "text-[#78350F]", dot: "bg-[#B45309]" };
    case "LOW":
      return { bg: "bg-[#E7F6EE]", fg: "text-[#0D4A2B]", dot: "bg-[#1B7F4C]" };
    default:
      return { bg: "bg-[#F2F4F6]", fg: "text-[#525866]", dot: "bg-[#94A3B8]" };
  }
}
