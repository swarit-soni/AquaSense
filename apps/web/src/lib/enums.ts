/**
 * Canonical AquaSense Domain Enumerations across all 8 Component LLDs.
 * Each enum exports:
 *  - `<NAME>_VALUES` tuple (for Drizzle `pgEnum` and Zod `z.enum`)
 *  - `<Name>` runtime const object (e.g., `UserRole.PLANT_OPERATOR`)
 *  - `<Name>` TypeScript union type
 */

// ---------------------------------------------------------------------------
// 1. Identity & Access Control
// ---------------------------------------------------------------------------

export const USER_ROLE_VALUES = [
  "PLANT_OPERATOR",
  "LAB_TECHNICIAN",
  "WATER_MANAGER",
  "SYSTEM_ADMIN",
] as const;
export const UserRole = {
  PLANT_OPERATOR: "PLANT_OPERATOR",
  LAB_TECHNICIAN: "LAB_TECHNICIAN",
  WATER_MANAGER: "WATER_MANAGER",
  SYSTEM_ADMIN: "SYSTEM_ADMIN",
} as const;
export type UserRole = (typeof USER_ROLE_VALUES)[number];

export const ACCOUNT_STATUS_VALUES = ["ACTIVE", "DISABLED", "LOCKED"] as const;
export const AccountStatus = {
  ACTIVE: "ACTIVE",
  DISABLED: "DISABLED",
  LOCKED: "LOCKED",
} as const;
export type AccountStatus = (typeof ACCOUNT_STATUS_VALUES)[number];

export const SESSION_STATUS_VALUES = ["ACTIVE", "EXPIRED", "REVOKED"] as const;
export const SessionStatus = {
  ACTIVE: "ACTIVE",
  EXPIRED: "EXPIRED",
  REVOKED: "REVOKED",
} as const;
export type SessionStatus = (typeof SESSION_STATUS_VALUES)[number];

export const ACTION_TYPE_VALUES = [
  "MANAGE_USERS_AND_ROLES",
  "MANAGE_STATIONS",
  "CONFIGURE_ALERT_ROUTING",
  "VIEW_INTERNAL_TELEMETRY",
  "ACKNOWLEDGE_AND_ACT_ON_ALERT",
  "REQUEST_LAB_VERIFICATION",
  "RECORD_LAB_OUTCOME",
  "VIEW_ANALYTICS_AND_EXPORT",
] as const;
export const ActionType = {
  MANAGE_USERS_AND_ROLES: "MANAGE_USERS_AND_ROLES",
  MANAGE_STATIONS: "MANAGE_STATIONS",
  CONFIGURE_ALERT_ROUTING: "CONFIGURE_ALERT_ROUTING",
  VIEW_INTERNAL_TELEMETRY: "VIEW_INTERNAL_TELEMETRY",
  ACKNOWLEDGE_AND_ACT_ON_ALERT: "ACKNOWLEDGE_AND_ACT_ON_ALERT",
  REQUEST_LAB_VERIFICATION: "REQUEST_LAB_VERIFICATION",
  RECORD_LAB_OUTCOME: "RECORD_LAB_OUTCOME",
  VIEW_ANALYTICS_AND_EXPORT: "VIEW_ANALYTICS_AND_EXPORT",
} as const;
export type ActionType = (typeof ACTION_TYPE_VALUES)[number];

// ---------------------------------------------------------------------------
// 2. Station & Telemetry Registry
// ---------------------------------------------------------------------------

export const WATER_SOURCE_TYPE_VALUES = [
  "RIVER",
  "BOREWELL",
  "OVERHEAD_TANK",
  "WTP_OUTLET",
  "HANDPUMP",
  "LAKE_RESERVOIR",
] as const;
export const WaterSourceType = {
  RIVER: "RIVER",
  BOREWELL: "BOREWELL",
  OVERHEAD_TANK: "OVERHEAD_TANK",
  WTP_OUTLET: "WTP_OUTLET",
  HANDPUMP: "HANDPUMP",
  LAKE_RESERVOIR: "LAKE_RESERVOIR",
} as const;
export type WaterSourceType = (typeof WATER_SOURCE_TYPE_VALUES)[number];

export const PRIORITY_SITE_TYPE_VALUES = [
  "NONE",
  "SCHOOL",
  "ANGANWADI",
  "HOSPITAL",
  "COMMUNITY_CENTER",
] as const;
export const PrioritySiteType = {
  NONE: "NONE",
  SCHOOL: "SCHOOL",
  ANGANWADI: "ANGANWADI",
  HOSPITAL: "HOSPITAL",
  COMMUNITY_CENTER: "COMMUNITY_CENTER",
} as const;
export type PrioritySiteType = (typeof PRIORITY_SITE_TYPE_VALUES)[number];

export const STATION_OPERATIONAL_STATUS_VALUES = [
  "ACTIVE",
  "MAINTENANCE",
  "DECOMMISSIONED",
] as const;
export const StationOperationalStatus = {
  ACTIVE: "ACTIVE",
  MAINTENANCE: "MAINTENANCE",
  DECOMMISSIONED: "DECOMMISSIONED",
} as const;
export type StationOperationalStatus =
  (typeof STATION_OPERATIONAL_STATUS_VALUES)[number];

export const WATER_PARAMETER_VALUES = [
  "PH",
  "TURBIDITY",
  "DISSOLVED_OXYGEN",
  "TEMPERATURE",
  "TDS",
  "RESIDUAL_CHLORINE",
  "CONDUCTIVITY",
] as const;
export const WaterParameter = {
  PH: "PH",
  TURBIDITY: "TURBIDITY",
  DISSOLVED_OXYGEN: "DISSOLVED_OXYGEN",
  TEMPERATURE: "TEMPERATURE",
  TDS: "TDS",
  RESIDUAL_CHLORINE: "RESIDUAL_CHLORINE",
  CONDUCTIVITY: "CONDUCTIVITY",
} as const;
export type WaterParameter = (typeof WATER_PARAMETER_VALUES)[number];

export const READING_VALIDATION_STATUS_VALUES = [
  "VALIDATED",
  "QUARANTINED_INVALID",
  "QUARANTINED_FLATLINED",
] as const;
export const ReadingValidationStatus = {
  VALIDATED: "VALIDATED",
  QUARANTINED_INVALID: "QUARANTINED_INVALID",
  QUARANTINED_FLATLINED: "QUARANTINED_FLATLINED",
} as const;
export type ReadingValidationStatus =
  (typeof READING_VALIDATION_STATUS_VALUES)[number];

export const HARDWARE_FAULT_TYPE_VALUES = [
  "STATION_OFFLINE",
  "PROBE_FLATLINED",
  "PROBE_INVALID_READING",
] as const;
export const HardwareFaultType = {
  STATION_OFFLINE: "STATION_OFFLINE",
  PROBE_FLATLINED: "PROBE_FLATLINED",
  PROBE_INVALID_READING: "PROBE_INVALID_READING",
} as const;
export type HardwareFaultType = (typeof HARDWARE_FAULT_TYPE_VALUES)[number];

export const HARDWARE_FAULT_STATUS_VALUES = ["OPEN", "RESOLVED"] as const;
export const HardwareFaultStatus = {
  OPEN: "OPEN",
  RESOLVED: "RESOLVED",
} as const;
export type HardwareFaultStatus = (typeof HARDWARE_FAULT_STATUS_VALUES)[number];

export const NOTICE_DELIVERY_STATE_VALUES = [
  "PENDING",
  "DISPATCHED",
  "DELIVERY_FAILED",
] as const;
export const NoticeDeliveryState = {
  PENDING: "PENDING",
  DISPATCHED: "DISPATCHED",
  DELIVERY_FAILED: "DELIVERY_FAILED",
} as const;
export type NoticeDeliveryState = (typeof NOTICE_DELIVERY_STATE_VALUES)[number];

// ---------------------------------------------------------------------------
// 3. Notification & Escalation Service
// ---------------------------------------------------------------------------

export const NOTICE_TYPE_VALUES = [
  "CONTAMINATION_ALERT",
  "MANAGER_ESCALATION",
  "HARDWARE_MAINTENANCE",
] as const;
export const NoticeType = {
  CONTAMINATION_ALERT: "CONTAMINATION_ALERT",
  MANAGER_ESCALATION: "MANAGER_ESCALATION",
  HARDWARE_MAINTENANCE: "HARDWARE_MAINTENANCE",
} as const;
export type NoticeType = (typeof NOTICE_TYPE_VALUES)[number];

export const ROUTING_AUDIENCE_VALUES = [
  "OPERATOR_ALERT",
  "MANAGER_ESCALATION",
  "HARDWARE_ADMIN",
] as const;
export const RoutingAudience = {
  OPERATOR_ALERT: "OPERATOR_ALERT",
  MANAGER_ESCALATION: "MANAGER_ESCALATION",
  HARDWARE_ADMIN: "HARDWARE_ADMIN",
} as const;
export type RoutingAudience = (typeof ROUTING_AUDIENCE_VALUES)[number];

export const DELIVERY_CHANNEL_VALUES = ["SMS", "EMAIL", "IN_APP"] as const;
export const DeliveryChannel = {
  SMS: "SMS",
  EMAIL: "EMAIL",
  IN_APP: "IN_APP",
} as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNEL_VALUES)[number];

export const DISPATCH_STATUS_VALUES = [
  "PENDING",
  "DELIVERED",
  "PARTIALLY_DELIVERED",
  "FAILED",
] as const;
export const DispatchStatus = {
  PENDING: "PENDING",
  DELIVERED: "DELIVERED",
  PARTIALLY_DELIVERED: "PARTIALLY_DELIVERED",
  FAILED: "FAILED",
} as const;
export type DispatchStatus = (typeof DISPATCH_STATUS_VALUES)[number];

export const DELIVERY_ATTEMPT_STATUS_VALUES = [
  "SENT",
  "FAILED",
  "SKIPPED_NO_CHANNEL_ADDRESS",
] as const;
export const DeliveryAttemptStatus = {
  SENT: "SENT",
  FAILED: "FAILED",
  SKIPPED_NO_CHANNEL_ADDRESS: "SKIPPED_NO_CHANNEL_ADDRESS",
} as const;
export type DeliveryAttemptStatus =
  (typeof DELIVERY_ATTEMPT_STATUS_VALUES)[number];

export const ESCALATION_REASON_VALUES = [
  "UNACKNOWLEDGED_CRITICAL",
  "PRIORITY_SITE_ALERT",
] as const;
export const EscalationReason = {
  UNACKNOWLEDGED_CRITICAL: "UNACKNOWLEDGED_CRITICAL",
  PRIORITY_SITE_ALERT: "PRIORITY_SITE_ALERT",
} as const;
export type EscalationReason = (typeof ESCALATION_REASON_VALUES)[number];

// ---------------------------------------------------------------------------
// 4. Contamination Risk Intelligence
// ---------------------------------------------------------------------------

export const RISK_LEVEL_VALUES = [
  "LOW",
  "MODERATE",
  "HIGH",
  "CRITICAL",
] as const;
export const RiskLevel = {
  LOW: "LOW",
  MODERATE: "MODERATE",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL",
} as const;
export type RiskLevel = (typeof RISK_LEVEL_VALUES)[number];

export const TREND_DIRECTION_VALUES = [
  "IMPROVING",
  "STABLE",
  "WORSENING",
  "RAPIDLY_WORSENING",
] as const;
export const TrendDirection = {
  IMPROVING: "IMPROVING",
  STABLE: "STABLE",
  WORSENING: "WORSENING",
  RAPIDLY_WORSENING: "RAPIDLY_WORSENING",
} as const;
export type TrendDirection = (typeof TREND_DIRECTION_VALUES)[number];

export const BASELINE_MATURITY_VALUES = ["PROVISIONAL", "ESTABLISHED"] as const;
export const BaselineMaturity = {
  PROVISIONAL: "PROVISIONAL",
  ESTABLISHED: "ESTABLISHED",
} as const;
export type BaselineMaturity = (typeof BASELINE_MATURITY_VALUES)[number];

export const CONTAMINATION_PATTERN_TYPE_VALUES = [
  "NONE",
  "MICROBIAL_RUNOFF",
  "INDUSTRIAL_CHEMICAL_DISCHARGE",
  "ACIDIFICATION_SHIFT",
  "ALKALINE_SPIKE",
  "ORGANIC_OXYGEN_DEPLETION",
  "DISINFECTION_LOSS",
  "MULTI_PARAMETER_ANOMALY",
] as const;
export const ContaminationPatternType = {
  NONE: "NONE",
  MICROBIAL_RUNOFF: "MICROBIAL_RUNOFF",
  INDUSTRIAL_CHEMICAL_DISCHARGE: "INDUSTRIAL_CHEMICAL_DISCHARGE",
  ACIDIFICATION_SHIFT: "ACIDIFICATION_SHIFT",
  ALKALINE_SPIKE: "ALKALINE_SPIKE",
  ORGANIC_OXYGEN_DEPLETION: "ORGANIC_OXYGEN_DEPLETION",
  DISINFECTION_LOSS: "DISINFECTION_LOSS",
  MULTI_PARAMETER_ANOMALY: "MULTI_PARAMETER_ANOMALY",
} as const;
export type ContaminationPatternType =
  (typeof CONTAMINATION_PATTERN_TYPE_VALUES)[number];

export const DEVIATION_DIRECTION_VALUES = [
  "NORMAL",
  "BELOW_BASELINE",
  "ABOVE_BASELINE",
  "APPROACHING_BIS_LIMIT",
  "BREACHING_BIS_LIMIT",
] as const;
export const DeviationDirection = {
  NORMAL: "NORMAL",
  BELOW_BASELINE: "BELOW_BASELINE",
  ABOVE_BASELINE: "ABOVE_BASELINE",
  APPROACHING_BIS_LIMIT: "APPROACHING_BIS_LIMIT",
  BREACHING_BIS_LIMIT: "BREACHING_BIS_LIMIT",
} as const;
export type DeviationDirection = (typeof DEVIATION_DIRECTION_VALUES)[number];

export const RECOMMENDATION_PRIORITY_VALUES = [
  "ROUTINE",
  "URGENT",
  "IMMEDIATE",
] as const;
export const RecommendationPriority = {
  ROUTINE: "ROUTINE",
  URGENT: "URGENT",
  IMMEDIATE: "IMMEDIATE",
} as const;
export type RecommendationPriority =
  (typeof RECOMMENDATION_PRIORITY_VALUES)[number];

export const ACTION_CATEGORY_VALUES = [
  "TREATMENT_ADJUSTMENT",
  "CONTAINMENT_ISOLATION",
  "SOURCE_INSPECTION",
  "PUBLIC_PRECAUTION",
] as const;
export const ActionCategory = {
  TREATMENT_ADJUSTMENT: "TREATMENT_ADJUSTMENT",
  CONTAINMENT_ISOLATION: "CONTAINMENT_ISOLATION",
  SOURCE_INSPECTION: "SOURCE_INSPECTION",
  PUBLIC_PRECAUTION: "PUBLIC_PRECAUTION",
} as const;
export type ActionCategory = (typeof ACTION_CATEGORY_VALUES)[number];

export const ANALYSIS_TIER_VALUES = [
  "SYSTEM_1_FAST",
  "SYSTEM_2_DEEP",
] as const;
export const AnalysisTier = {
  SYSTEM_1_FAST: "SYSTEM_1_FAST",
  SYSTEM_2_DEEP: "SYSTEM_2_DEEP",
} as const;
export type AnalysisTier = (typeof ANALYSIS_TIER_VALUES)[number];

export const EVALUATION_MODE_VALUES = [
  "ML_PRIMARY",
  "FALLBACK_DETERMINISTIC",
  "RULE_ONLY",
] as const;
export const EvaluationMode = {
  ML_PRIMARY: "ML_PRIMARY",
  FALLBACK_DETERMINISTIC: "FALLBACK_DETERMINISTIC",
  RULE_ONLY: "RULE_ONLY",
} as const;
export type EvaluationMode = (typeof EVALUATION_MODE_VALUES)[number];

export const DEEP_ANALYSIS_STATUS_VALUES = [
  "NOT_REQUIRED",
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "FAILED",
] as const;
export const DeepAnalysisStatus = {
  NOT_REQUIRED: "NOT_REQUIRED",
  PENDING: "PENDING",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
} as const;
export type DeepAnalysisStatus = (typeof DEEP_ANALYSIS_STATUS_VALUES)[number];

export const SEASON_BUCKET_VALUES = [
  "WINTER",
  "PRE_MONSOON",
  "MONSOON",
  "POST_MONSOON",
] as const;
export const SeasonBucket = {
  WINTER: "WINTER",
  PRE_MONSOON: "PRE_MONSOON",
  MONSOON: "MONSOON",
  POST_MONSOON: "POST_MONSOON",
} as const;
export type SeasonBucket = (typeof SEASON_BUCKET_VALUES)[number];

export const DIURNAL_BUCKET_VALUES = [
  "NIGHT",
  "MORNING_PEAK",
  "MIDDAY",
  "EVENING_PEAK",
] as const;
export const DiurnalBucket = {
  NIGHT: "NIGHT",
  MORNING_PEAK: "MORNING_PEAK",
  MIDDAY: "MIDDAY",
  EVENING_PEAK: "EVENING_PEAK",
} as const;
export type DiurnalBucket = (typeof DIURNAL_BUCKET_VALUES)[number];

export const MODEL_SCOPE_VALUES = [
  "GLOBAL",
  "SOURCE_TYPE",
  "DISTRICT",
  "STATION",
] as const;
export const ModelScope = {
  GLOBAL: "GLOBAL",
  SOURCE_TYPE: "SOURCE_TYPE",
  DISTRICT: "DISTRICT",
  STATION: "STATION",
} as const;
export type ModelScope = (typeof MODEL_SCOPE_VALUES)[number];

export const MODEL_MATURITY_STAGE_VALUES = [
  "RULE_ONLY",
  "UNSUPERVISED_MATURING",
  "SUPERVISED_CALIBRATED",
] as const;
export const ModelMaturityStage = {
  RULE_ONLY: "RULE_ONLY",
  UNSUPERVISED_MATURING: "UNSUPERVISED_MATURING",
  SUPERVISED_CALIBRATED: "SUPERVISED_CALIBRATED",
} as const;
export type ModelMaturityStage = (typeof MODEL_MATURITY_STAGE_VALUES)[number];

export const MODEL_LIFECYCLE_STATUS_VALUES = [
  "SHADOW",
  "ACTIVE",
  "RETIRED",
  "ROLLED_BACK",
] as const;
export const ModelLifecycleStatus = {
  SHADOW: "SHADOW",
  ACTIVE: "ACTIVE",
  RETIRED: "RETIRED",
  ROLLED_BACK: "ROLLED_BACK",
} as const;
export type ModelLifecycleStatus =
  (typeof MODEL_LIFECYCLE_STATUS_VALUES)[number];

export const DRIFT_STATUS_VALUES = [
  "NOMINAL",
  "DATA_DRIFT_WARNING",
  "PERFORMANCE_DRIFT_CRITICAL",
] as const;
export const DriftStatus = {
  NOMINAL: "NOMINAL",
  DATA_DRIFT_WARNING: "DATA_DRIFT_WARNING",
  PERFORMANCE_DRIFT_CRITICAL: "PERFORMANCE_DRIFT_CRITICAL",
} as const;
export type DriftStatus = (typeof DRIFT_STATUS_VALUES)[number];

export const FEEDBACK_QUALITY_STATUS_VALUES = [
  "ACCEPTED",
  "EXCESSIVE_SAMPLING_LAG",
  "QUARANTINED_SUSPECT",
  "UNMATCHED_ASSESSMENT",
] as const;
export const FeedbackQualityStatus = {
  ACCEPTED: "ACCEPTED",
  EXCESSIVE_SAMPLING_LAG: "EXCESSIVE_SAMPLING_LAG",
  QUARANTINED_SUSPECT: "QUARANTINED_SUSPECT",
  UNMATCHED_ASSESSMENT: "UNMATCHED_ASSESSMENT",
} as const;
export type FeedbackQualityStatus =
  (typeof FEEDBACK_QUALITY_STATUS_VALUES)[number];

// ---------------------------------------------------------------------------
// 5. Incident & Alert Management
// ---------------------------------------------------------------------------

export const INCIDENT_STATUS_VALUES = [
  "OPEN",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED_FALSE_ALARM",
] as const;
export const IncidentStatus = {
  OPEN: "OPEN",
  ACKNOWLEDGED: "ACKNOWLEDGED",
  IN_PROGRESS: "IN_PROGRESS",
  RESOLVED: "RESOLVED",
  CLOSED_FALSE_ALARM: "CLOSED_FALSE_ALARM",
} as const;
export type IncidentStatus = (typeof INCIDENT_STATUS_VALUES)[number];

export const INCIDENT_VERIFICATION_STATUS_VALUES = [
  "AI_PREDICTED",
  "LAB_CONFIRMED",
  "FALSE_ALARM",
] as const;
export const IncidentVerificationStatus = {
  AI_PREDICTED: "AI_PREDICTED",
  LAB_CONFIRMED: "LAB_CONFIRMED",
  FALSE_ALARM: "FALSE_ALARM",
} as const;
export type IncidentVerificationStatus =
  (typeof INCIDENT_VERIFICATION_STATUS_VALUES)[number];

export const PUBLIC_VERIFICATION_STATUS_VALUES = [
  "NONE",
  "AI_PREDICTED",
  "LAB_CONFIRMED",
] as const;
export const PublicVerificationStatus = {
  NONE: "NONE",
  AI_PREDICTED: "AI_PREDICTED",
  LAB_CONFIRMED: "LAB_CONFIRMED",
} as const;
export type PublicVerificationStatus =
  (typeof PUBLIC_VERIFICATION_STATUS_VALUES)[number];

export const LAB_SYNC_STATUS_VALUES = [
  "NOT_REQUESTED",
  "ENQUEUED",
  "OUTCOME_SYNCED",
  "CANCELLED",
] as const;
export const LabSyncStatus = {
  NOT_REQUESTED: "NOT_REQUESTED",
  ENQUEUED: "ENQUEUED",
  OUTCOME_SYNCED: "OUTCOME_SYNCED",
  CANCELLED: "CANCELLED",
} as const;
export type LabSyncStatus = (typeof LAB_SYNC_STATUS_VALUES)[number];

export const ALERT_DELIVERY_STATE_VALUES = [
  "PENDING",
  "DISPATCHED",
  "PARTIALLY_DELIVERED",
  "DELIVERY_FAILED",
] as const;
export const AlertDeliveryState = {
  PENDING: "PENDING",
  DISPATCHED: "DISPATCHED",
  PARTIALLY_DELIVERED: "PARTIALLY_DELIVERED",
  DELIVERY_FAILED: "DELIVERY_FAILED",
} as const;
export type AlertDeliveryState = (typeof ALERT_DELIVERY_STATE_VALUES)[number];

export const TREATMENT_ACTION_CATEGORY_VALUES = [
  "TREATMENT_ADJUSTMENT",
  "CONTAINMENT_ISOLATION",
  "SOURCE_INSPECTION",
  "PUBLIC_PRECAUTION",
  "OTHER",
] as const;
export const TreatmentActionCategory = {
  TREATMENT_ADJUSTMENT: "TREATMENT_ADJUSTMENT",
  CONTAINMENT_ISOLATION: "CONTAINMENT_ISOLATION",
  SOURCE_INSPECTION: "SOURCE_INSPECTION",
  PUBLIC_PRECAUTION: "PUBLIC_PRECAUTION",
  OTHER: "OTHER",
} as const;
export type TreatmentActionCategory =
  (typeof TREATMENT_ACTION_CATEGORY_VALUES)[number];

// ---------------------------------------------------------------------------
// 6. Lab Verification
// ---------------------------------------------------------------------------

export const LAB_VERDICT_VALUES = ["LAB_CONFIRMED", "FALSE_ALARM"] as const;
export const LabVerdict = {
  LAB_CONFIRMED: "LAB_CONFIRMED",
  FALSE_ALARM: "FALSE_ALARM",
} as const;
export type LabVerdict = (typeof LAB_VERDICT_VALUES)[number];

export const VERIFICATION_STATUS_VALUES = [
  "QUEUED",
  "SAMPLE_COLLECTED",
  "IN_TESTING",
  "COMPLETED",
  "CANCELLED",
] as const;
export const VerificationStatus = {
  QUEUED: "QUEUED",
  SAMPLE_COLLECTED: "SAMPLE_COLLECTED",
  IN_TESTING: "IN_TESTING",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;
export type VerificationStatus = (typeof VERIFICATION_STATUS_VALUES)[number];

// ---------------------------------------------------------------------------
// 7. Public Water Safety Portal
// ---------------------------------------------------------------------------

export const PUBLIC_CONFIDENCE_BAND_VALUES = [
  "HIGH",
  "MODERATE",
  "LOW_PROVISIONAL",
] as const;
export const PublicConfidenceBand = {
  HIGH: "HIGH",
  MODERATE: "MODERATE",
  LOW_PROVISIONAL: "LOW_PROVISIONAL",
} as const;
export type PublicConfidenceBand =
  (typeof PUBLIC_CONFIDENCE_BAND_VALUES)[number];

export const PUBLIC_LANGUAGE_CODE_VALUES = [
  "EN",
  "HI",
  "KN",
  "TA",
  "TE",
  "MR",
  "BN",
] as const;
export const PublicLanguageCode = {
  EN: "EN",
  HI: "HI",
  KN: "KN",
  TA: "TA",
  TE: "TE",
  MR: "MR",
  BN: "BN",
} as const;
export type PublicLanguageCode = (typeof PUBLIC_LANGUAGE_CODE_VALUES)[number];

export const PUBLIC_SAFETY_BANNER_VALUES = [
  "SAFE",
  "CAUTION_ELEVATED_RISK",
  "ADVISORY_AI_PREDICTED",
  "CONFIRMED_CONTAMINATION",
  "DATA_UNAVAILABLE",
] as const;
export const PublicSafetyBanner = {
  SAFE: "SAFE",
  CAUTION_ELEVATED_RISK: "CAUTION_ELEVATED_RISK",
  ADVISORY_AI_PREDICTED: "ADVISORY_AI_PREDICTED",
  CONFIRMED_CONTAMINATION: "CONFIRMED_CONTAMINATION",
  DATA_UNAVAILABLE: "DATA_UNAVAILABLE",
} as const;
export type PublicSafetyBanner = (typeof PUBLIC_SAFETY_BANNER_VALUES)[number];

export const BIS_COMPLIANCE_STATUS_VALUES = [
  "WITHIN_ACCEPTABLE",
  "WITHIN_PERMISSIBLE",
  "EXCEEDS_PERMISSIBLE",
  "NO_BIS_LIMIT",
] as const;
export const BisComplianceStatus = {
  WITHIN_ACCEPTABLE: "WITHIN_ACCEPTABLE",
  WITHIN_PERMISSIBLE: "WITHIN_PERMISSIBLE",
  EXCEEDS_PERMISSIBLE: "EXCEEDS_PERMISSIBLE",
  NO_BIS_LIMIT: "NO_BIS_LIMIT",
} as const;
export type BisComplianceStatus = (typeof BIS_COMPLIANCE_STATUS_VALUES)[number];

export const PUBLIC_DATASET_TYPE_VALUES = [
  "VALIDATED_MEASUREMENTS",
  "RESOLVED_ADVISORIES",
] as const;
export const PublicDatasetType = {
  VALIDATED_MEASUREMENTS: "VALIDATED_MEASUREMENTS",
  RESOLVED_ADVISORIES: "RESOLVED_ADVISORIES",
} as const;
export type PublicDatasetType = (typeof PUBLIC_DATASET_TYPE_VALUES)[number];

export const PUBLIC_EXPORT_FORMAT_VALUES = ["CSV", "JSON"] as const;
export const PublicExportFormat = {
  CSV: "CSV",
  JSON: "JSON",
} as const;
export type PublicExportFormat = (typeof PUBLIC_EXPORT_FORMAT_VALUES)[number];

export const DOWNLOAD_ARTIFACT_STATUS_VALUES = ["READY", "EXPIRED"] as const;
export const DownloadArtifactStatus = {
  READY: "READY",
  EXPIRED: "EXPIRED",
} as const;
export type DownloadArtifactStatus =
  (typeof DOWNLOAD_ARTIFACT_STATUS_VALUES)[number];

export const UPSTREAM_SOURCE_VALUES = [
  "STATION_TELEMETRY",
  "RISK_INTELLIGENCE",
  "PUBLIC_STATUS",
] as const;
export const UpstreamSource = {
  STATION_TELEMETRY: "STATION_TELEMETRY",
  RISK_INTELLIGENCE: "RISK_INTELLIGENCE",
  PUBLIC_STATUS: "PUBLIC_STATUS",
} as const;
export type UpstreamSource = (typeof UPSTREAM_SOURCE_VALUES)[number];

// ---------------------------------------------------------------------------
// 8. Analytics & Reporting
// ---------------------------------------------------------------------------

export const REPORT_TYPE_VALUES = [
  "STATION_MEASUREMENT_HISTORY",
  "INCIDENT_RESOLUTION_REPORT",
] as const;
export const ReportType = {
  STATION_MEASUREMENT_HISTORY: "STATION_MEASUREMENT_HISTORY",
  INCIDENT_RESOLUTION_REPORT: "INCIDENT_RESOLUTION_REPORT",
} as const;
export type ReportType = (typeof REPORT_TYPE_VALUES)[number];

export const EXPORT_FORMAT_VALUES = ["CSV", "PDF", "JSON"] as const;
export const ExportFormat = {
  CSV: "CSV",
  PDF: "PDF",
  JSON: "JSON",
} as const;
export type ExportFormat = (typeof EXPORT_FORMAT_VALUES)[number];

export const EXPORT_STATUS_VALUES = [
  "PENDING",
  "COMPLETED",
  "FAILED",
  "EXPIRED",
] as const;
export const ExportStatus = {
  PENDING: "PENDING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  EXPIRED: "EXPIRED",
} as const;
export type ExportStatus = (typeof EXPORT_STATUS_VALUES)[number];

export const STATION_SAFETY_STATUS_VALUES = [
  "SAFE",
  "WATCH",
  "WARNING",
  "CRITICAL",
  "NO_DATA",
] as const;
export const StationSafetyStatus = {
  SAFE: "SAFE",
  WATCH: "WATCH",
  WARNING: "WARNING",
  CRITICAL: "CRITICAL",
  NO_DATA: "NO_DATA",
} as const;
export type StationSafetyStatus = (typeof STATION_SAFETY_STATUS_VALUES)[number];

export const DATA_COMPLETENESS_STATUS_VALUES = [
  "COMPLETE",
  "PARTIAL_RISK_UNAVAILABLE",
  "PARTIAL_INCIDENTS_UNAVAILABLE",
  "PARTIAL_BASELINES_UNAVAILABLE",
] as const;
export const DataCompletenessStatus = {
  COMPLETE: "COMPLETE",
  PARTIAL_RISK_UNAVAILABLE: "PARTIAL_RISK_UNAVAILABLE",
  PARTIAL_INCIDENTS_UNAVAILABLE: "PARTIAL_INCIDENTS_UNAVAILABLE",
  PARTIAL_BASELINES_UNAVAILABLE: "PARTIAL_BASELINES_UNAVAILABLE",
} as const;
export type DataCompletenessStatus =
  (typeof DATA_COMPLETENESS_STATUS_VALUES)[number];

export const NARRATIVE_BRIEF_TYPE_VALUES = [
  "REGIONAL_EXECUTIVE_BRIEF",
  "RECURRING_PATTERNS_BRIEF",
  "INCIDENT_REGULATORY_BRIEF",
] as const;
export const NarrativeBriefType = {
  REGIONAL_EXECUTIVE_BRIEF: "REGIONAL_EXECUTIVE_BRIEF",
  RECURRING_PATTERNS_BRIEF: "RECURRING_PATTERNS_BRIEF",
  INCIDENT_REGULATORY_BRIEF: "INCIDENT_REGULATORY_BRIEF",
} as const;
export type NarrativeBriefType = (typeof NARRATIVE_BRIEF_TYPE_VALUES)[number];

export const NARRATIVE_AUDIT_TYPE_VALUES = [
  "EXECUTIVE_BRIEF",
  "ANALYTICS_QA",
] as const;
export const NarrativeAuditType = {
  EXECUTIVE_BRIEF: "EXECUTIVE_BRIEF",
  ANALYTICS_QA: "ANALYTICS_QA",
} as const;
export type NarrativeAuditType = (typeof NARRATIVE_AUDIT_TYPE_VALUES)[number];

export const QUERY_INTENT_VALUES = [
  "REGIONAL_RISK_SUMMARY",
  "PRIORITY_SITE_EXPOSURE",
  "STATION_TIMELINE_SUMMARY",
  "RECURRING_PATTERN_ANALYSIS",
  "INCIDENT_STATUS_AND_HISTORY",
  "BREACH_FORECAST_TRIAGE",
] as const;
export const QueryIntent = {
  REGIONAL_RISK_SUMMARY: "REGIONAL_RISK_SUMMARY",
  PRIORITY_SITE_EXPOSURE: "PRIORITY_SITE_EXPOSURE",
  STATION_TIMELINE_SUMMARY: "STATION_TIMELINE_SUMMARY",
  RECURRING_PATTERN_ANALYSIS: "RECURRING_PATTERN_ANALYSIS",
  INCIDENT_STATUS_AND_HISTORY: "INCIDENT_STATUS_AND_HISTORY",
  BREACH_FORECAST_TRIAGE: "BREACH_FORECAST_TRIAGE",
} as const;
export type QueryIntent = (typeof QUERY_INTENT_VALUES)[number];

export const NARRATIVE_GENERATION_MODE_VALUES = [
  "GROUNDED_LLM",
  "DETERMINISTIC_FALLBACK",
  "DETERMINISTIC_REQUESTED",
] as const;
export const NarrativeGenerationMode = {
  GROUNDED_LLM: "GROUNDED_LLM",
  DETERMINISTIC_FALLBACK: "DETERMINISTIC_FALLBACK",
  DETERMINISTIC_REQUESTED: "DETERMINISTIC_REQUESTED",
} as const;
export type NarrativeGenerationMode =
  (typeof NARRATIVE_GENERATION_MODE_VALUES)[number];

export const GROUNDING_VERIFICATION_STATUS_VALUES = [
  "VERIFIED",
  "FAILED_FALLBACK_APPLIED",
  "NOT_APPLICABLE_DETERMINISTIC",
] as const;
export const GroundingVerificationStatus = {
  VERIFIED: "VERIFIED",
  FAILED_FALLBACK_APPLIED: "FAILED_FALLBACK_APPLIED",
  NOT_APPLICABLE_DETERMINISTIC: "NOT_APPLICABLE_DETERMINISTIC",
} as const;
export type GroundingVerificationStatus =
  (typeof GROUNDING_VERIFICATION_STATUS_VALUES)[number];

export const NARRATIVE_FALLBACK_REASON_VALUES = [
  "LLM_UNAVAILABLE",
  "LLM_TIMEOUT",
  "SAFETY_POLICY_BLOCKED",
  "GROUNDING_VERIFICATION_FAILED",
  "CALLER_PREFERS_DETERMINISTIC",
] as const;
export const NarrativeFallbackReason = {
  LLM_UNAVAILABLE: "LLM_UNAVAILABLE",
  LLM_TIMEOUT: "LLM_TIMEOUT",
  SAFETY_POLICY_BLOCKED: "SAFETY_POLICY_BLOCKED",
  GROUNDING_VERIFICATION_FAILED: "GROUNDING_VERIFICATION_FAILED",
  CALLER_PREFERS_DETERMINISTIC: "CALLER_PREFERS_DETERMINISTIC",
} as const;
export type NarrativeFallbackReason =
  (typeof NARRATIVE_FALLBACK_REASON_VALUES)[number];
