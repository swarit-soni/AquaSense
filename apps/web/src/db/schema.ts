import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  ACCOUNT_STATUS_VALUES,
  ALERT_DELIVERY_STATE_VALUES,
  ANALYSIS_TIER_VALUES,
  BASELINE_MATURITY_VALUES,
  CONTAMINATION_PATTERN_TYPE_VALUES,
  DEEP_ANALYSIS_STATUS_VALUES,
  DELIVERY_ATTEMPT_STATUS_VALUES,
  DELIVERY_CHANNEL_VALUES,
  DISPATCH_STATUS_VALUES,
  DIURNAL_BUCKET_VALUES,
  DOWNLOAD_ARTIFACT_STATUS_VALUES,
  DRIFT_STATUS_VALUES,
  ESCALATION_REASON_VALUES,
  EVALUATION_MODE_VALUES,
  EXPORT_FORMAT_VALUES,
  EXPORT_STATUS_VALUES,
  FEEDBACK_QUALITY_STATUS_VALUES,
  GROUNDING_VERIFICATION_STATUS_VALUES,
  HARDWARE_FAULT_STATUS_VALUES,
  HARDWARE_FAULT_TYPE_VALUES,
  INCIDENT_STATUS_VALUES,
  INCIDENT_VERIFICATION_STATUS_VALUES,
  LAB_SYNC_STATUS_VALUES,
  LAB_VERDICT_VALUES,
  MODEL_LIFECYCLE_STATUS_VALUES,
  MODEL_MATURITY_STAGE_VALUES,
  MODEL_SCOPE_VALUES,
  NARRATIVE_AUDIT_TYPE_VALUES,
  NARRATIVE_BRIEF_TYPE_VALUES,
  NARRATIVE_FALLBACK_REASON_VALUES,
  NARRATIVE_GENERATION_MODE_VALUES,
  NOTICE_DELIVERY_STATE_VALUES,
  NOTICE_TYPE_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  PUBLIC_DATASET_TYPE_VALUES,
  PUBLIC_EXPORT_FORMAT_VALUES,
  QUERY_INTENT_VALUES,
  READING_VALIDATION_STATUS_VALUES,
  REPORT_TYPE_VALUES,
  RISK_LEVEL_VALUES,
  ROUTING_AUDIENCE_VALUES,
  SEASON_BUCKET_VALUES,
  SESSION_STATUS_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  TREATMENT_ACTION_CATEGORY_VALUES,
  TREND_DIRECTION_VALUES,
  USER_ROLE_VALUES,
  VERIFICATION_STATUS_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
  type DeliveryChannel,
  type IncidentStatus,
  type PublicLanguageCode,
  type WaterParameter,
} from "@/lib/enums";

// ---------------------------------------------------------------------------
// JSONB Value Interfaces
// ---------------------------------------------------------------------------

export interface LocalizedSummaryJson {
  languageCode: PublicLanguageCode;
  summaryText: string;
  templateValidated: boolean;
}

export interface LocalizedPublicTextJson {
  languageCode: PublicLanguageCode;
  text: string;
  templateValidated: boolean;
}

export interface ParameterDeviationJson {
  parameterCode: WaterParameter;
  observedValue: number;
  unit: string;
  baselineMin?: number | null;
  baselineMax?: number | null;
  bisAcceptableMin?: number | null;
  bisAcceptableMax?: number | null;
  bisPermissibleMax?: number | null;
  deviationScore: number;
  deviationDirection: string;
}

export interface RecommendedLabTestJson {
  testCode: string;
  testName: string;
  priority: string;
  rationale: string;
}

export interface RecommendedActionJson {
  actionCategory: string;
  instruction: string;
  priority: string;
}

export interface RootCauseHypothesisJson {
  hypothesisCode: string;
  description: string;
  supportingEvidence: string[];
  likelihoodScore: number;
}

// ---------------------------------------------------------------------------
// PostgreSQL Enums
// ---------------------------------------------------------------------------

export const userRoleEnum = pgEnum("user_role", USER_ROLE_VALUES);
export const accountStatusEnum = pgEnum("account_status", ACCOUNT_STATUS_VALUES);
export const sessionStatusEnum = pgEnum("session_status", SESSION_STATUS_VALUES);

export const waterSourceTypeEnum = pgEnum(
  "water_source_type",
  WATER_SOURCE_TYPE_VALUES,
);
export const prioritySiteTypeEnum = pgEnum(
  "priority_site_type",
  PRIORITY_SITE_TYPE_VALUES,
);
export const stationOperationalStatusEnum = pgEnum(
  "station_operational_status",
  STATION_OPERATIONAL_STATUS_VALUES,
);
export const waterParameterEnum = pgEnum(
  "water_parameter",
  WATER_PARAMETER_VALUES,
);
export const readingValidationStatusEnum = pgEnum(
  "reading_validation_status",
  READING_VALIDATION_STATUS_VALUES,
);
export const hardwareFaultTypeEnum = pgEnum(
  "hardware_fault_type",
  HARDWARE_FAULT_TYPE_VALUES,
);
export const hardwareFaultStatusEnum = pgEnum(
  "hardware_fault_status",
  HARDWARE_FAULT_STATUS_VALUES,
);
export const noticeDeliveryStateEnum = pgEnum(
  "notice_delivery_state",
  NOTICE_DELIVERY_STATE_VALUES,
);

export const noticeTypeEnum = pgEnum("notice_type", NOTICE_TYPE_VALUES);
export const routingAudienceEnum = pgEnum(
  "routing_audience",
  ROUTING_AUDIENCE_VALUES,
);
export const deliveryChannelEnum = pgEnum(
  "delivery_channel",
  DELIVERY_CHANNEL_VALUES,
);
export const dispatchStatusEnum = pgEnum(
  "dispatch_status",
  DISPATCH_STATUS_VALUES,
);
export const deliveryAttemptStatusEnum = pgEnum(
  "delivery_attempt_status",
  DELIVERY_ATTEMPT_STATUS_VALUES,
);
export const escalationReasonEnum = pgEnum(
  "escalation_reason",
  ESCALATION_REASON_VALUES,
);

export const riskLevelEnum = pgEnum("risk_level", RISK_LEVEL_VALUES);
export const trendDirectionEnum = pgEnum(
  "trend_direction",
  TREND_DIRECTION_VALUES,
);
export const baselineMaturityEnum = pgEnum(
  "baseline_maturity",
  BASELINE_MATURITY_VALUES,
);
export const contaminationPatternTypeEnum = pgEnum(
  "contamination_pattern_type",
  CONTAMINATION_PATTERN_TYPE_VALUES,
);
export const analysisTierEnum = pgEnum("analysis_tier", ANALYSIS_TIER_VALUES);
export const evaluationModeEnum = pgEnum(
  "evaluation_mode",
  EVALUATION_MODE_VALUES,
);
export const deepAnalysisStatusEnum = pgEnum(
  "deep_analysis_status",
  DEEP_ANALYSIS_STATUS_VALUES,
);
export const seasonBucketEnum = pgEnum("season_bucket", SEASON_BUCKET_VALUES);
export const diurnalBucketEnum = pgEnum("diurnal_bucket", DIURNAL_BUCKET_VALUES);
export const modelScopeEnum = pgEnum("model_scope", MODEL_SCOPE_VALUES);
export const modelMaturityStageEnum = pgEnum(
  "model_maturity_stage",
  MODEL_MATURITY_STAGE_VALUES,
);
export const modelLifecycleStatusEnum = pgEnum(
  "model_lifecycle_status",
  MODEL_LIFECYCLE_STATUS_VALUES,
);
export const driftStatusEnum = pgEnum("drift_status", DRIFT_STATUS_VALUES);
export const feedbackQualityStatusEnum = pgEnum(
  "feedback_quality_status",
  FEEDBACK_QUALITY_STATUS_VALUES,
);

export const incidentStatusEnum = pgEnum(
  "incident_status",
  INCIDENT_STATUS_VALUES,
);
export const incidentVerificationStatusEnum = pgEnum(
  "incident_verification_status",
  INCIDENT_VERIFICATION_STATUS_VALUES,
);
export const labSyncStatusEnum = pgEnum("lab_sync_status", LAB_SYNC_STATUS_VALUES);
export const alertDeliveryStateEnum = pgEnum(
  "alert_delivery_state",
  ALERT_DELIVERY_STATE_VALUES,
);
export const treatmentActionCategoryEnum = pgEnum(
  "treatment_action_category",
  TREATMENT_ACTION_CATEGORY_VALUES,
);

export const labVerdictEnum = pgEnum("lab_verdict", LAB_VERDICT_VALUES);
export const verificationStatusEnum = pgEnum(
  "verification_status",
  VERIFICATION_STATUS_VALUES,
);

export const reportTypeEnum = pgEnum("report_type", REPORT_TYPE_VALUES);
export const exportFormatEnum = pgEnum("export_format", EXPORT_FORMAT_VALUES);
export const exportStatusEnum = pgEnum("export_status", EXPORT_STATUS_VALUES);
export const narrativeAuditTypeEnum = pgEnum(
  "narrative_audit_type",
  NARRATIVE_AUDIT_TYPE_VALUES,
);
export const narrativeBriefTypeEnum = pgEnum(
  "narrative_brief_type",
  NARRATIVE_BRIEF_TYPE_VALUES,
);
export const queryIntentEnum = pgEnum("query_intent", QUERY_INTENT_VALUES);
export const narrativeGenerationModeEnum = pgEnum(
  "narrative_generation_mode",
  NARRATIVE_GENERATION_MODE_VALUES,
);
export const groundingVerificationStatusEnum = pgEnum(
  "grounding_verification_status",
  GROUNDING_VERIFICATION_STATUS_VALUES,
);
export const narrativeFallbackReasonEnum = pgEnum(
  "narrative_fallback_reason",
  NARRATIVE_FALLBACK_REASON_VALUES,
);

export const publicDatasetTypeEnum = pgEnum(
  "public_dataset_type",
  PUBLIC_DATASET_TYPE_VALUES,
);
export const publicExportFormatEnum = pgEnum(
  "public_export_format",
  PUBLIC_EXPORT_FORMAT_VALUES,
);
export const downloadArtifactStatusEnum = pgEnum(
  "download_artifact_status",
  DOWNLOAD_ARTIFACT_STATUS_VALUES,
);

// ===========================================================================
// 1. Identity & Access Control Tables
// ===========================================================================

export const userAccounts = pgTable(
  "user_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phoneNumber: text("phone_number"),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull(),
    status: accountStatusEnum("status").notNull().default("ACTIVE"),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("user_accounts_email_uidx").on(table.email)],
);

export const stationAssignments = pgTable(
  "station_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userAccounts.id, { onDelete: "cascade" }),
    stationId: uuid("station_id").notNull(),
    assignedByUserId: uuid("assigned_by_user_id").notNull(),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [
    index("station_assignments_user_active_idx").on(
      table.userId,
      table.isActive,
    ),
  ],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => userAccounts.id, { onDelete: "cascade" }),
    sessionToken: text("session_token").notNull(),
    status: sessionStatusEnum("status").notNull().default("ACTIVE"),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("auth_sessions_token_uidx").on(table.sessionToken),
    index("auth_sessions_user_status_idx").on(table.userId, table.status),
  ],
);

// ===========================================================================
// 2. Notification & Escalation Service Tables
// ===========================================================================

export const stationRoutingRules = pgTable(
  "station_routing_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    enabledChannels: jsonb("enabled_channels")
      .$type<DeliveryChannel[]>()
      .notNull(),
    isActive: boolean("is_active").notNull().default(true),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("station_routing_rules_station_active_idx").on(
      table.stationId,
      table.isActive,
    ),
  ],
);

export const routingContacts = pgTable(
  "routing_contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    routingRuleId: uuid("routing_rule_id")
      .notNull()
      .references(() => stationRoutingRules.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    audienceType: routingAudienceEnum("audience_type").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("routing_contacts_rule_audience_idx").on(
      table.routingRuleId,
      table.audienceType,
      table.isActive,
    ),
  ],
);

export const notificationRecords = pgTable(
  "notification_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    deduplicationKey: text("deduplication_key").notNull(),
    stationId: uuid("station_id").notNull(),
    sourceEventId: uuid("source_event_id").notNull(),
    noticeType: noticeTypeEnum("notice_type").notNull(),
    subject: text("subject").notNull(),
    messageBody: text("message_body").notNull(),
    overallStatus: dispatchStatusEnum("overall_status")
      .notNull()
      .default("PENDING"),
    triggeredAt: timestamp("triggered_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("notification_records_dedup_uidx").on(table.deduplicationKey),
    index("notification_records_station_type_idx").on(
      table.stationId,
      table.noticeType,
      table.createdAt,
    ),
  ],
);

export const deliveryAttempts = pgTable(
  "delivery_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    notificationId: uuid("notification_id")
      .notNull()
      .references(() => notificationRecords.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id").notNull(),
    channel: deliveryChannelEnum("channel").notNull(),
    status: deliveryAttemptStatusEnum("status").notNull(),
    attemptCount: integer("attempt_count").notNull().default(1),
    failureReason: text("failure_reason"),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("delivery_attempts_notification_idx").on(table.notificationId),
  ],
);

// ===========================================================================
// 3. Lab Verification Tables
// ===========================================================================

export const verificationRequests = pgTable(
  "verification_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    incidentId: uuid("incident_id").notNull(),
    stationId: uuid("station_id").notNull(),
    stationName: text("station_name").notNull(),
    isPrioritySite: boolean("is_priority_site").notNull().default(false),
    riskLevel: riskLevelEnum("risk_level").notNull(),
    recommendedTests: jsonb("recommended_tests").$type<string[]>().notNull(),
    priorityScore: doublePrecision("priority_score").notNull().default(0),
    status: verificationStatusEnum("status").notNull().default("QUEUED"),
    sampleCode: text("sample_code"),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    sampleNotes: text("sample_notes"),
    requestedByUserId: uuid("requested_by_user_id"),
    assignedTechnicianId: uuid("assigned_technician_id"),
    cancellationReason: text("cancellation_reason"),
    flaggedAt: timestamp("flagged_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    version: integer("version").notNull().default(1),
  },
  (table) => [
    index("verification_requests_incident_idx").on(table.incidentId),
    index("verification_requests_status_priority_idx").on(
      table.status,
      table.priorityScore,
    ),
  ],
);

export const labOutcomes = pgTable(
  "lab_outcomes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => verificationRequests.id, { onDelete: "restrict" }),
    incidentId: uuid("incident_id").notNull(),
    stationId: uuid("station_id").notNull(),
    verdict: labVerdictEnum("verdict").notNull(),
    labReferenceNumber: text("lab_reference_number").notNull(),
    verifiedByUserId: uuid("verified_by_user_id").notNull(),
    testedAt: timestamp("tested_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    summaryNotes: text("summary_notes").notNull(),
  },
  (table) => [
    uniqueIndex("lab_outcomes_request_uidx").on(table.requestId),
    index("lab_outcomes_incident_idx").on(table.incidentId),
    index("lab_outcomes_recorded_at_idx").on(table.recordedAt),
  ],
);

export const bisParameterResults = pgTable(
  "bis_parameter_results",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    outcomeId: uuid("outcome_id")
      .notNull()
      .references(() => labOutcomes.id, { onDelete: "cascade" }),
    parameterName: text("parameter_name").notNull(),
    measuredValue: doublePrecision("measured_value").notNull(),
    unit: text("unit").notNull(),
    bisAcceptableLimit: doublePrecision("bis_acceptable_limit").notNull(),
    bisPermissibleLimit: doublePrecision("bis_permissible_limit"),
    withinAcceptableLimit: boolean("within_acceptable_limit").notNull(),
  },
  (table) => [
    index("bis_parameter_results_outcome_idx").on(table.outcomeId),
  ],
);

// ===========================================================================
// 4. Station & Telemetry Registry Tables
// ===========================================================================

export const monitoringStations = pgTable(
  "monitoring_stations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationCode: text("station_code").notNull(),
    name: text("name").notNull(),
    district: text("district").notNull(),
    blockOrUlb: text("block_or_ulb").notNull(),
    villageOrWard: text("village_or_ward").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    sourceType: waterSourceTypeEnum("source_type").notNull(),
    isPrioritySite: boolean("is_priority_site").notNull().default(false),
    prioritySiteType: prioritySiteTypeEnum("priority_site_type")
      .notNull()
      .default("NONE"),
    operationalStatus: stationOperationalStatusEnum("operational_status")
      .notNull()
      .default("ACTIVE"),
    expectedReportingIntervalMinutes: integer(
      "expected_reporting_interval_minutes",
    )
      .notNull()
      .default(15),
    deviceKeyHash: text("device_key_hash").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull(),
    updatedByUserId: uuid("updated_by_user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("monitoring_stations_code_uidx").on(table.stationCode),
    index("monitoring_stations_district_idx").on(
      table.district,
      table.operationalStatus,
    ),
  ],
);

export const parameterLimits = pgTable(
  "parameter_limits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id")
      .notNull()
      .references(() => monitoringStations.id, { onDelete: "cascade" }),
    parameterCode: waterParameterEnum("parameter_code").notNull(),
    unit: text("unit").notNull(),
    bisAcceptableMin: doublePrecision("bis_acceptable_min"),
    bisAcceptableMax: doublePrecision("bis_acceptable_max"),
    bisPermissibleMax: doublePrecision("bis_permissible_max"),
    physicalMin: doublePrecision("physical_min").notNull(),
    physicalMax: doublePrecision("physical_max").notNull(),
    flatlineWindowCount: integer("flatline_window_count").notNull().default(6),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("parameter_limits_station_param_idx").on(
      table.stationId,
      table.parameterCode,
      table.isActive,
    ),
  ],
);

export const telemetryReadings = pgTable(
  "telemetry_readings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id")
      .notNull()
      .references(() => monitoringStations.id, { onDelete: "cascade" }),
    packetId: text("packet_id").notNull(),
    parameterCode: waterParameterEnum("parameter_code").notNull(),
    value: doublePrecision("value").notNull(),
    unit: text("unit").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    validationStatus: readingValidationStatusEnum("validation_status").notNull(),
    quarantineReason: text("quarantine_reason"),
  },
  (table) => [
    index("telemetry_readings_station_param_recorded_idx").on(
      table.stationId,
      table.parameterCode,
      table.recordedAt,
    ),
    index("telemetry_readings_station_packet_idx").on(
      table.stationId,
      table.packetId,
    ),
  ],
);

export const hardwareFaults = pgTable(
  "hardware_faults",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id")
      .notNull()
      .references(() => monitoringStations.id, { onDelete: "cascade" }),
    faultType: hardwareFaultTypeEnum("fault_type").notNull(),
    affectedParameter: waterParameterEnum("affected_parameter"),
    status: hardwareFaultStatusEnum("status").notNull().default("OPEN"),
    diagnosticSummary: text("diagnostic_summary").notNull(),
    noticeDeduplicationKey: text("notice_deduplication_key").notNull(),
    noticeDeliveryStatus: noticeDeliveryStateEnum("notice_delivery_status")
      .notNull()
      .default("PENDING"),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedByUserId: uuid("resolved_by_user_id"),
    resolutionNote: text("resolution_note"),
  },
  (table) => [
    uniqueIndex("hardware_faults_notice_dedup_uidx").on(
      table.noticeDeduplicationKey,
    ),
    index("hardware_faults_station_status_idx").on(
      table.stationId,
      table.status,
      table.faultType,
    ),
  ],
);

// ===========================================================================
// 5. Contamination Risk Intelligence Tables
// ===========================================================================

export const stationBaselines = pgTable(
  "station_baselines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    parameterCode: waterParameterEnum("parameter_code").notNull(),
    unit: text("unit").notNull(),
    normalMean: doublePrecision("normal_mean").notNull(),
    normalStdDev: doublePrecision("normal_std_dev").notNull(),
    normalMin: doublePrecision("normal_min").notNull(),
    normalMax: doublePrecision("normal_max").notNull(),
    sampleCount: integer("sample_count").notNull(),
    maturityStatus: baselineMaturityEnum("maturity_status").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("station_baselines_station_param_active_idx").on(
      table.stationId,
      table.parameterCode,
      table.isActive,
    ),
  ],
);

export const seasonalBaselineBuckets = pgTable(
  "seasonal_baseline_buckets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    parameterCode: waterParameterEnum("parameter_code").notNull(),
    seasonBucket: seasonBucketEnum("season_bucket").notNull(),
    diurnalBucket: diurnalBucketEnum("diurnal_bucket").notNull(),
    unit: text("unit").notNull(),
    normalMean: doublePrecision("normal_mean").notNull(),
    normalStdDev: doublePrecision("normal_std_dev").notNull(),
    normalMin: doublePrecision("normal_min").notNull(),
    normalMax: doublePrecision("normal_max").notNull(),
    sampleCount: integer("sample_count").notNull(),
    maturityStatus: baselineMaturityEnum("maturity_status").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("seasonal_buckets_station_context_idx").on(
      table.stationId,
      table.parameterCode,
      table.seasonBucket,
      table.diurnalBucket,
      table.isActive,
    ),
  ],
);

export const modelVersions = pgTable(
  "model_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    modelVersionTag: text("model_version_tag").notNull(),
    scope: modelScopeEnum("scope").notNull(),
    scopeKey: text("scope_key").notNull(),
    maturityStage: modelMaturityStageEnum("maturity_stage").notNull(),
    lifecycleStatus: modelLifecycleStatusEnum("lifecycle_status").notNull(),
    driftStatus: driftStatusEnum("drift_status").notNull().default("NOMINAL"),
    labeledSampleCount: integer("labeled_sample_count").notNull().default(0),
    falseAlarmRate: doublePrecision("false_alarm_rate"),
    confirmedDetectionRecall: doublePrecision("confirmed_detection_recall"),
    brierCalibrationScore: doublePrecision("brier_calibration_score"),
    shadowEvaluationsCount: integer("shadow_evaluations_count")
      .notNull()
      .default(0),
    promotionGatePassed: boolean("promotion_gate_passed")
      .notNull()
      .default(false),
    previousActiveModelId: uuid("previous_active_model_id"),
    rollbackReason: text("rollback_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    retiredOrRolledBackAt: timestamp("retired_or_rolled_back_at", {
      withTimezone: true,
    }),
    lastEvaluatedAt: timestamp("last_evaluated_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
  },
  (table) => [
    uniqueIndex("model_versions_tag_uidx").on(table.modelVersionTag),
    index("model_versions_scope_status_idx").on(
      table.scope,
      table.scopeKey,
      table.lifecycleStatus,
    ),
  ],
);

export const riskAssessments = pgTable(
  "risk_assessments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    stationCode: text("station_code").notNull(),
    evaluatedAt: timestamp("evaluated_at", { withTimezone: true }).notNull(),
    telemetryTimestamp: timestamp("telemetry_timestamp", {
      withTimezone: true,
    }).notNull(),
    riskLevel: riskLevelEnum("risk_level").notNull(),
    riskScore: doublePrecision("risk_score").notNull(),
    trendDirection: trendDirectionEnum("trend_direction").notNull(),
    baselineMaturity: baselineMaturityEnum("baseline_maturity").notNull(),
    warningCriteriaMet: boolean("warning_criteria_met").notNull(),
    detectedPatternType: contaminationPatternTypeEnum(
      "detected_pattern_type",
    ).notNull(),
    predictedTimeToBreachMinutes: integer("predicted_time_to_breach_minutes"),
    projectedBreachParameter: waterParameterEnum("projected_breach_parameter"),
    confidenceScore: doublePrecision("confidence_score").notNull(),
    modelVersionId: uuid("model_version_id"),
    modelVersionTag: text("model_version_tag").notNull(),
    evaluationMode: evaluationModeEnum("evaluation_mode").notNull(),
    analysisTier: analysisTierEnum("analysis_tier")
      .notNull()
      .default("SYSTEM_1_FAST"),
    safetyFloorOverrideApplied: boolean("safety_floor_override_applied")
      .notNull()
      .default(false),
    deepAnalysisStatus: deepAnalysisStatusEnum("deep_analysis_status")
      .notNull()
      .default("NOT_REQUIRED"),
    plainLanguageExplanation: text("plain_language_explanation").notNull(),
    localizedSummaries: jsonb("localized_summaries").$type<
      LocalizedSummaryJson[]
    >(),
    parameterDeviations: jsonb("parameter_deviations")
      .$type<ParameterDeviationJson[]>()
      .notNull(),
    recommendedLabTests: jsonb("recommended_lab_tests")
      .$type<RecommendedLabTestJson[]>()
      .notNull(),
    recommendedActions: jsonb("recommended_actions")
      .$type<RecommendedActionJson[]>()
      .notNull(),
  },
  (table) => [
    uniqueIndex("risk_assessments_station_telemetry_ts_uidx").on(
      table.stationId,
      table.telemetryTimestamp,
    ),
    index("risk_assessments_station_evaluated_idx").on(
      table.stationId,
      table.evaluatedAt,
    ),
  ],
);

export const deepAnalysisEnrichments = pgTable(
  "deep_analysis_enrichments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => riskAssessments.id, { onDelete: "cascade" }),
    stationId: uuid("station_id").notNull(),
    status: deepAnalysisStatusEnum("status").notNull().default("PENDING"),
    rootCauseHypotheses: jsonb("root_cause_hypotheses")
      .$type<RootCauseHypothesisJson[]>()
      .notNull()
      .default([]),
    correlatedStationIds: jsonb("correlated_station_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    regionalCorrelationSummary: text("regional_correlation_summary")
      .notNull()
      .default(""),
    enrichedExplanation: text("enriched_explanation").notNull().default(""),
    refinedSopGuidance: jsonb("refined_sop_guidance")
      .$type<RecommendedActionJson[]>()
      .notNull()
      .default([]),
    analysisModelTag: text("analysis_model_tag").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    failureReason: text("failure_reason"),
  },
  (table) => [
    uniqueIndex("deep_analysis_enrichments_assessment_uidx").on(
      table.assessmentId,
    ),
    index("deep_analysis_enrichments_station_idx").on(table.stationId),
  ],
);

export const calibrationFeedbackRecords = pgTable(
  "calibration_feedback_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    labOutcomeId: uuid("lab_outcome_id").notNull(),
    incidentId: uuid("incident_id").notNull(),
    stationId: uuid("station_id").notNull(),
    matchedAssessmentId: uuid("matched_assessment_id"),
    modelVersionId: uuid("model_version_id"),
    labVerdict: labVerdictEnum("lab_verdict").notNull(),
    predictedRiskLevel: riskLevelEnum("predicted_risk_level"),
    telemetryTimestamp: timestamp("telemetry_timestamp", {
      withTimezone: true,
    }),
    labTestedAt: timestamp("lab_tested_at", { withTimezone: true }).notNull(),
    labRecordedAt: timestamp("lab_recorded_at", {
      withTimezone: true,
    }).notNull(),
    samplingLagHours: doublePrecision("sampling_lag_hours"),
    qualityStatus: feedbackQualityStatusEnum("quality_status").notNull(),
    qualityNotes: text("quality_notes").notNull(),
    ingestedAt: timestamp("ingested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("calibration_feedback_lab_outcome_uidx").on(table.labOutcomeId),
    index("calibration_feedback_model_idx").on(table.modelVersionId),
  ],
);

export const recurringPatterns = pgTable(
  "recurring_patterns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    patternType: contaminationPatternTypeEnum("pattern_type").notNull(),
    affectedParameters: jsonb("affected_parameters")
      .$type<WaterParameter[]>()
      .notNull(),
    occurrenceCount: integer("occurrence_count").notNull().default(1),
    peakRiskLevel: riskLevelEnum("peak_risk_level").notNull(),
    typicalTimeWindow: text("typical_time_window").notNull(),
    firstObservedAt: timestamp("first_observed_at", {
      withTimezone: true,
    }).notNull(),
    lastObservedAt: timestamp("last_observed_at", {
      withTimezone: true,
    }).notNull(),
    summaryDescription: text("summary_description").notNull(),
  },
  (table) => [
    uniqueIndex("recurring_patterns_station_pattern_uidx").on(
      table.stationId,
      table.patternType,
    ),
  ],
);

// ===========================================================================
// 6. Incident & Alert Management Tables
// ===========================================================================

export const contaminationIncidents = pgTable(
  "contamination_incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    stationId: uuid("station_id").notNull(),
    stationCode: text("station_code").notNull(),
    stationName: text("station_name").notNull(),
    isPrioritySite: boolean("is_priority_site").notNull().default(false),
    prioritySiteType: prioritySiteTypeEnum("priority_site_type")
      .notNull()
      .default("NONE"),
    triggerRiskAssessmentId: uuid("trigger_risk_assessment_id").notNull(),
    latestRiskAssessmentId: uuid("latest_risk_assessment_id").notNull(),
    riskLevel: riskLevelEnum("risk_level").notNull(),
    peakRiskLevel: riskLevelEnum("peak_risk_level").notNull(),
    predictedTimeToBreachMinutes: integer("predicted_time_to_breach_minutes"),
    projectedBreachParameter: waterParameterEnum("projected_breach_parameter"),
    confidenceScore: doublePrecision("confidence_score").notNull(),
    modelVersionId: uuid("model_version_id"),
    modelVersionTag: text("model_version_tag").notNull(),
    evaluationMode: evaluationModeEnum("evaluation_mode").notNull(),
    analysisTier: analysisTierEnum("analysis_tier")
      .notNull()
      .default("SYSTEM_1_FAST"),
    safetyFloorOverrideApplied: boolean("safety_floor_override_applied")
      .notNull()
      .default(false),
    plainLanguageSummary: text("plain_language_summary").notNull(),
    localizedPublicGuidance: jsonb("localized_public_guidance").$type<
      LocalizedPublicTextJson[]
    >(),
    recommendedLabTests: jsonb("recommended_lab_tests")
      .$type<string[]>()
      .notNull(),
    recommendedActions: jsonb("recommended_actions")
      .$type<string[]>()
      .notNull(),
    latestEnrichmentId: uuid("latest_enrichment_id"),
    status: incidentStatusEnum("status").notNull().default("OPEN"),
    verificationStatus: incidentVerificationStatusEnum("verification_status")
      .notNull()
      .default("AI_PREDICTED"),
    labRequestId: uuid("lab_request_id"),
    labSyncStatus: labSyncStatusEnum("lab_sync_status")
      .notNull()
      .default("NOT_REQUESTED"),
    labOutcomeId: uuid("lab_outcome_id"),
    labReferenceNumber: text("lab_reference_number"),
    labSummaryNotes: text("lab_summary_notes"),
    labVerdictRecordedAt: timestamp("lab_verdict_recorded_at", {
      withTimezone: true,
    }),
    alertDeliveryStatus: alertDeliveryStateEnum("alert_delivery_status")
      .notNull()
      .default("PENDING"),
    acknowledgedByUserId: uuid("acknowledged_by_user_id"),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgementNote: text("acknowledgement_note"),
    resolvedByUserId: uuid("resolved_by_user_id"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolutionSummary: text("resolution_summary"),
    publicAdvisorySummary: text("public_advisory_summary"),
    localizedAdvisorySummaries: jsonb("localized_advisory_summaries").$type<
      LocalizedPublicTextJson[]
    >(),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    version: integer("version").notNull().default(1),
  },
  (table) => [
    index("contamination_incidents_station_status_idx").on(
      table.stationId,
      table.status,
    ),
    index("contamination_incidents_opened_at_idx").on(table.openedAt),
  ],
);

export const incidentDeepEnrichments = pgTable(
  "incident_deep_enrichments",
  {
    enrichmentId: uuid("enrichment_id").primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => contaminationIncidents.id, { onDelete: "cascade" }),
    assessmentId: uuid("assessment_id").notNull(),
    rootCauseHypotheses: jsonb("root_cause_hypotheses")
      .$type<RootCauseHypothesisJson[]>()
      .notNull(),
    correlatedStationIds: jsonb("correlated_station_ids")
      .$type<string[]>()
      .notNull(),
    regionalCorrelationSummary: text("regional_correlation_summary").notNull(),
    enrichedExplanation: text("enriched_explanation").notNull(),
    refinedLabTests: jsonb("refined_lab_tests").$type<string[]>().notNull(),
    refinedActions: jsonb("refined_actions").$type<string[]>().notNull(),
    analysisConfidence: doublePrecision("analysis_confidence").notNull(),
    analysisModelTag: text("analysis_model_tag").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    attachedAt: timestamp("attached_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("incident_deep_enrichments_incident_assessment_uidx").on(
      table.incidentId,
      table.assessmentId,
    ),
  ],
);

export const treatmentActionLogs = pgTable(
  "treatment_action_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => contaminationIncidents.id, { onDelete: "cascade" }),
    actionCategory: treatmentActionCategoryEnum("action_category").notNull(),
    actionDescription: text("action_description").notNull(),
    performedByUserId: uuid("performed_by_user_id").notNull(),
    performedAt: timestamp("performed_at", { withTimezone: true }).notNull(),
    loggedAt: timestamp("logged_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("treatment_action_logs_incident_idx").on(table.incidentId),
  ],
);

export const escalationRecords = pgTable(
  "escalation_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => contaminationIncidents.id, { onDelete: "cascade" }),
    stationId: uuid("station_id").notNull(),
    escalationReason: escalationReasonEnum("escalation_reason").notNull(),
    deduplicationKey: text("deduplication_key").notNull(),
    notificationId: uuid("notification_id"),
    deliveryStatus: alertDeliveryStateEnum("delivery_status")
      .notNull()
      .default("PENDING"),
    unacknowledgedDurationMinutes: integer("unacknowledged_duration_minutes"),
    triggeredAt: timestamp("triggered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("escalation_records_dedup_uidx").on(table.deduplicationKey),
    index("escalation_records_incident_reason_idx").on(
      table.incidentId,
      table.escalationReason,
    ),
  ],
);

// ===========================================================================
// 7. Analytics & Reporting Tables
// ===========================================================================

export const reportExportJobs = pgTable(
  "report_export_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reportType: reportTypeEnum("report_type").notNull(),
    format: exportFormatEnum("format").notNull(),
    status: exportStatusEnum("status").notNull().default("PENDING"),
    requestedByUserId: uuid("requested_by_user_id").notNull(),
    requestedByRole: userRoleEnum("requested_by_role").notNull(),
    districtFilter: text("district_filter"),
    blockOrUlbFilter: text("block_or_ulb_filter"),
    stationIds: jsonb("station_ids").$type<string[]>().notNull().default([]),
    parameterCodes: jsonb("parameter_codes").$type<WaterParameter[]>(),
    incidentStatusFilters: jsonb("incident_status_filters").$type<
      IncidentStatus[]
    >(),
    verificationStatusFilter: incidentVerificationStatusEnum(
      "verification_status_filter",
    ),
    fromTimestamp: timestamp("from_timestamp", {
      withTimezone: true,
    }).notNull(),
    toTimestamp: timestamp("to_timestamp", { withTimezone: true }).notNull(),
    recordCount: integer("record_count").notNull().default(0),
    failureReason: text("failure_reason"),
    requestedAt: timestamp("requested_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    index("report_export_jobs_requested_at_idx").on(table.requestedAt),
  ],
);

export const reportExportArtifacts = pgTable(
  "report_export_artifacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    exportJobId: uuid("export_job_id")
      .notNull()
      .references(() => reportExportJobs.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    format: exportFormatEnum("format").notNull(),
    contentChecksum: text("content_checksum").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageReference: text("storage_reference").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("report_export_artifacts_job_uidx").on(table.exportJobId),
  ],
);

export const narrativeAuditRecords = pgTable(
  "narrative_audit_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    auditType: narrativeAuditTypeEnum("audit_type").notNull(),
    briefType: narrativeBriefTypeEnum("brief_type"),
    requestedByUserId: uuid("requested_by_user_id").notNull(),
    requestedByRole: userRoleEnum("requested_by_role").notNull(),
    sanitizedPromptText: text("sanitized_prompt_text"),
    queryIntent: queryIntentEnum("query_intent"),
    executedQueryPlanSummary: text("executed_query_plan_summary"),
    districtFilter: text("district_filter"),
    blockOrUlbFilter: text("block_or_ulb_filter"),
    stationIds: jsonb("station_ids").$type<string[]>().notNull().default([]),
    incidentId: uuid("incident_id"),
    fromTimestamp: timestamp("from_timestamp", { withTimezone: true }),
    toTimestamp: timestamp("to_timestamp", { withTimezone: true }),
    generationMode: narrativeGenerationModeEnum("generation_mode").notNull(),
    verificationStatus: groundingVerificationStatusEnum(
      "verification_status",
    ).notNull(),
    fallbackReason: narrativeFallbackReasonEnum("fallback_reason"),
    guardrailOutcome: text("guardrail_outcome").notNull(),
    citationCount: integer("citation_count").notNull().default(0),
    evidenceRecordCount: integer("evidence_record_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("narrative_audit_records_created_at_idx").on(table.createdAt),
    index("narrative_audit_records_user_idx").on(table.requestedByUserId),
  ],
);

// ===========================================================================
// 8. Public Water Safety Portal Tables
// ===========================================================================

export const publicDownloadRecords = pgTable(
  "public_download_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    queryFingerprint: text("query_fingerprint").notNull(),
    datasetType: publicDatasetTypeEnum("dataset_type").notNull(),
    format: publicExportFormatEnum("format").notNull(),
    stationId: uuid("station_id"),
    stationCode: text("station_code"),
    fromTimestamp: timestamp("from_timestamp", {
      withTimezone: true,
    }).notNull(),
    toTimestamp: timestamp("to_timestamp", { withTimezone: true }).notNull(),
    parameterCodes: jsonb("parameter_codes").$type<WaterParameter[]>(),
    recordCount: integer("record_count").notNull().default(0),
    fileName: text("file_name").notNull(),
    contentPayload: text("content_payload").notNull(),
    provenanceSummary: text("provenance_summary").notNull(),
    status: downloadArtifactStatusEnum("status").notNull().default("READY"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("public_download_records_fingerprint_status_idx").on(
      table.queryFingerprint,
      table.status,
    ),
  ],
);
