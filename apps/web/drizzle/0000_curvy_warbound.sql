CREATE TYPE "public"."account_status" AS ENUM('ACTIVE', 'DISABLED', 'LOCKED');--> statement-breakpoint
CREATE TYPE "public"."alert_delivery_state" AS ENUM('PENDING', 'DISPATCHED', 'PARTIALLY_DELIVERED', 'DELIVERY_FAILED');--> statement-breakpoint
CREATE TYPE "public"."analysis_tier" AS ENUM('SYSTEM_1_FAST', 'SYSTEM_2_DEEP');--> statement-breakpoint
CREATE TYPE "public"."baseline_maturity" AS ENUM('PROVISIONAL', 'ESTABLISHED');--> statement-breakpoint
CREATE TYPE "public"."contamination_pattern_type" AS ENUM('NONE', 'MICROBIAL_RUNOFF', 'INDUSTRIAL_CHEMICAL_DISCHARGE', 'ACIDIFICATION_SHIFT', 'ALKALINE_SPIKE', 'ORGANIC_OXYGEN_DEPLETION', 'DISINFECTION_LOSS', 'MULTI_PARAMETER_ANOMALY');--> statement-breakpoint
CREATE TYPE "public"."deep_analysis_status" AS ENUM('NOT_REQUIRED', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."delivery_attempt_status" AS ENUM('SENT', 'FAILED', 'SKIPPED_NO_CHANNEL_ADDRESS');--> statement-breakpoint
CREATE TYPE "public"."delivery_channel" AS ENUM('SMS', 'EMAIL', 'IN_APP');--> statement-breakpoint
CREATE TYPE "public"."dispatch_status" AS ENUM('PENDING', 'DELIVERED', 'PARTIALLY_DELIVERED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."diurnal_bucket" AS ENUM('NIGHT', 'MORNING_PEAK', 'MIDDAY', 'EVENING_PEAK');--> statement-breakpoint
CREATE TYPE "public"."download_artifact_status" AS ENUM('READY', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."drift_status" AS ENUM('NOMINAL', 'DATA_DRIFT_WARNING', 'PERFORMANCE_DRIFT_CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."escalation_reason" AS ENUM('UNACKNOWLEDGED_CRITICAL', 'PRIORITY_SITE_ALERT');--> statement-breakpoint
CREATE TYPE "public"."evaluation_mode" AS ENUM('ML_PRIMARY', 'FALLBACK_DETERMINISTIC', 'RULE_ONLY');--> statement-breakpoint
CREATE TYPE "public"."export_format" AS ENUM('CSV', 'PDF', 'JSON');--> statement-breakpoint
CREATE TYPE "public"."export_status" AS ENUM('PENDING', 'COMPLETED', 'FAILED', 'EXPIRED');--> statement-breakpoint
CREATE TYPE "public"."feedback_quality_status" AS ENUM('ACCEPTED', 'EXCESSIVE_SAMPLING_LAG', 'QUARANTINED_SUSPECT', 'UNMATCHED_ASSESSMENT');--> statement-breakpoint
CREATE TYPE "public"."grounding_verification_status" AS ENUM('VERIFIED', 'FAILED_FALLBACK_APPLIED', 'NOT_APPLICABLE_DETERMINISTIC');--> statement-breakpoint
CREATE TYPE "public"."hardware_fault_status" AS ENUM('OPEN', 'RESOLVED');--> statement-breakpoint
CREATE TYPE "public"."hardware_fault_type" AS ENUM('STATION_OFFLINE', 'PROBE_FLATLINED', 'PROBE_INVALID_READING');--> statement-breakpoint
CREATE TYPE "public"."incident_status" AS ENUM('OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED_FALSE_ALARM');--> statement-breakpoint
CREATE TYPE "public"."incident_verification_status" AS ENUM('AI_PREDICTED', 'LAB_CONFIRMED', 'FALSE_ALARM');--> statement-breakpoint
CREATE TYPE "public"."lab_sync_status" AS ENUM('NOT_REQUESTED', 'ENQUEUED', 'OUTCOME_SYNCED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."lab_verdict" AS ENUM('LAB_CONFIRMED', 'FALSE_ALARM');--> statement-breakpoint
CREATE TYPE "public"."model_lifecycle_status" AS ENUM('SHADOW', 'ACTIVE', 'RETIRED', 'ROLLED_BACK');--> statement-breakpoint
CREATE TYPE "public"."model_maturity_stage" AS ENUM('RULE_ONLY', 'UNSUPERVISED_MATURING', 'SUPERVISED_CALIBRATED');--> statement-breakpoint
CREATE TYPE "public"."model_scope" AS ENUM('GLOBAL', 'SOURCE_TYPE', 'DISTRICT', 'STATION');--> statement-breakpoint
CREATE TYPE "public"."narrative_audit_type" AS ENUM('EXECUTIVE_BRIEF', 'ANALYTICS_QA');--> statement-breakpoint
CREATE TYPE "public"."narrative_brief_type" AS ENUM('REGIONAL_EXECUTIVE_BRIEF', 'RECURRING_PATTERNS_BRIEF', 'INCIDENT_REGULATORY_BRIEF');--> statement-breakpoint
CREATE TYPE "public"."narrative_fallback_reason" AS ENUM('LLM_UNAVAILABLE', 'LLM_TIMEOUT', 'SAFETY_POLICY_BLOCKED', 'GROUNDING_VERIFICATION_FAILED', 'CALLER_PREFERS_DETERMINISTIC');--> statement-breakpoint
CREATE TYPE "public"."narrative_generation_mode" AS ENUM('GROUNDED_LLM', 'DETERMINISTIC_FALLBACK', 'DETERMINISTIC_REQUESTED');--> statement-breakpoint
CREATE TYPE "public"."notice_delivery_state" AS ENUM('PENDING', 'DISPATCHED', 'DELIVERY_FAILED');--> statement-breakpoint
CREATE TYPE "public"."notice_type" AS ENUM('CONTAMINATION_ALERT', 'MANAGER_ESCALATION', 'HARDWARE_MAINTENANCE');--> statement-breakpoint
CREATE TYPE "public"."priority_site_type" AS ENUM('NONE', 'SCHOOL', 'ANGANWADI', 'HOSPITAL', 'COMMUNITY_CENTER');--> statement-breakpoint
CREATE TYPE "public"."public_dataset_type" AS ENUM('VALIDATED_MEASUREMENTS', 'RESOLVED_ADVISORIES');--> statement-breakpoint
CREATE TYPE "public"."public_export_format" AS ENUM('CSV', 'JSON');--> statement-breakpoint
CREATE TYPE "public"."query_intent" AS ENUM('REGIONAL_RISK_SUMMARY', 'PRIORITY_SITE_EXPOSURE', 'STATION_TIMELINE_SUMMARY', 'RECURRING_PATTERN_ANALYSIS', 'INCIDENT_STATUS_AND_HISTORY', 'BREACH_FORECAST_TRIAGE');--> statement-breakpoint
CREATE TYPE "public"."reading_validation_status" AS ENUM('VALIDATED', 'QUARANTINED_INVALID', 'QUARANTINED_FLATLINED');--> statement-breakpoint
CREATE TYPE "public"."report_type" AS ENUM('STATION_MEASUREMENT_HISTORY', 'INCIDENT_RESOLUTION_REPORT');--> statement-breakpoint
CREATE TYPE "public"."risk_level" AS ENUM('LOW', 'MODERATE', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."routing_audience" AS ENUM('OPERATOR_ALERT', 'MANAGER_ESCALATION', 'HARDWARE_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."season_bucket" AS ENUM('WINTER', 'PRE_MONSOON', 'MONSOON', 'POST_MONSOON');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('ACTIVE', 'EXPIRED', 'REVOKED');--> statement-breakpoint
CREATE TYPE "public"."station_operational_status" AS ENUM('ACTIVE', 'MAINTENANCE', 'DECOMMISSIONED');--> statement-breakpoint
CREATE TYPE "public"."treatment_action_category" AS ENUM('TREATMENT_ADJUSTMENT', 'CONTAINMENT_ISOLATION', 'SOURCE_INSPECTION', 'PUBLIC_PRECAUTION', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."trend_direction" AS ENUM('IMPROVING', 'STABLE', 'WORSENING', 'RAPIDLY_WORSENING');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('PLANT_OPERATOR', 'LAB_TECHNICIAN', 'WATER_MANAGER', 'SYSTEM_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('QUEUED', 'SAMPLE_COLLECTED', 'IN_TESTING', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."water_parameter" AS ENUM('PH', 'TURBIDITY', 'DISSOLVED_OXYGEN', 'TEMPERATURE', 'TDS', 'RESIDUAL_CHLORINE', 'CONDUCTIVITY');--> statement-breakpoint
CREATE TYPE "public"."water_source_type" AS ENUM('RIVER', 'BOREWELL', 'OVERHEAD_TANK', 'WTP_OUTLET', 'HANDPUMP', 'LAKE_RESERVOIR');--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_token" text NOT NULL,
	"status" "session_status" DEFAULT 'ACTIVE' NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bis_parameter_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"outcome_id" uuid NOT NULL,
	"parameter_name" text NOT NULL,
	"measured_value" double precision NOT NULL,
	"unit" text NOT NULL,
	"bis_acceptable_limit" double precision NOT NULL,
	"bis_permissible_limit" double precision,
	"within_acceptable_limit" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calibration_feedback_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lab_outcome_id" uuid NOT NULL,
	"incident_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"matched_assessment_id" uuid,
	"model_version_id" uuid,
	"lab_verdict" "lab_verdict" NOT NULL,
	"predicted_risk_level" "risk_level",
	"telemetry_timestamp" timestamp with time zone,
	"lab_tested_at" timestamp with time zone NOT NULL,
	"lab_recorded_at" timestamp with time zone NOT NULL,
	"sampling_lag_hours" double precision,
	"quality_status" "feedback_quality_status" NOT NULL,
	"quality_notes" text NOT NULL,
	"ingested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contamination_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"station_code" text NOT NULL,
	"station_name" text NOT NULL,
	"is_priority_site" boolean DEFAULT false NOT NULL,
	"priority_site_type" "priority_site_type" DEFAULT 'NONE' NOT NULL,
	"trigger_risk_assessment_id" uuid NOT NULL,
	"latest_risk_assessment_id" uuid NOT NULL,
	"risk_level" "risk_level" NOT NULL,
	"peak_risk_level" "risk_level" NOT NULL,
	"predicted_time_to_breach_minutes" integer,
	"projected_breach_parameter" "water_parameter",
	"confidence_score" double precision NOT NULL,
	"model_version_id" uuid,
	"model_version_tag" text NOT NULL,
	"evaluation_mode" "evaluation_mode" NOT NULL,
	"analysis_tier" "analysis_tier" DEFAULT 'SYSTEM_1_FAST' NOT NULL,
	"safety_floor_override_applied" boolean DEFAULT false NOT NULL,
	"plain_language_summary" text NOT NULL,
	"localized_public_guidance" jsonb,
	"recommended_lab_tests" jsonb NOT NULL,
	"recommended_actions" jsonb NOT NULL,
	"latest_enrichment_id" uuid,
	"status" "incident_status" DEFAULT 'OPEN' NOT NULL,
	"verification_status" "incident_verification_status" DEFAULT 'AI_PREDICTED' NOT NULL,
	"lab_request_id" uuid,
	"lab_sync_status" "lab_sync_status" DEFAULT 'NOT_REQUESTED' NOT NULL,
	"lab_outcome_id" uuid,
	"lab_reference_number" text,
	"lab_summary_notes" text,
	"lab_verdict_recorded_at" timestamp with time zone,
	"alert_delivery_status" "alert_delivery_state" DEFAULT 'PENDING' NOT NULL,
	"acknowledged_by_user_id" uuid,
	"acknowledged_at" timestamp with time zone,
	"acknowledgement_note" text,
	"resolved_by_user_id" uuid,
	"resolved_at" timestamp with time zone,
	"resolution_summary" text,
	"public_advisory_summary" text,
	"localized_advisory_summaries" jsonb,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deep_analysis_enrichments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"status" "deep_analysis_status" DEFAULT 'PENDING' NOT NULL,
	"root_cause_hypotheses" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"correlated_station_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"regional_correlation_summary" text DEFAULT '' NOT NULL,
	"enriched_explanation" text DEFAULT '' NOT NULL,
	"refined_sop_guidance" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"analysis_model_tag" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"failure_reason" text
);
--> statement-breakpoint
CREATE TABLE "delivery_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_id" uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"channel" "delivery_channel" NOT NULL,
	"status" "delivery_attempt_status" NOT NULL,
	"attempt_count" integer DEFAULT 1 NOT NULL,
	"failure_reason" text,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escalation_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"escalation_reason" "escalation_reason" NOT NULL,
	"deduplication_key" text NOT NULL,
	"notification_id" uuid,
	"delivery_status" "alert_delivery_state" DEFAULT 'PENDING' NOT NULL,
	"unacknowledged_duration_minutes" integer,
	"triggered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "hardware_faults" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"fault_type" "hardware_fault_type" NOT NULL,
	"affected_parameter" "water_parameter",
	"status" "hardware_fault_status" DEFAULT 'OPEN' NOT NULL,
	"diagnostic_summary" text NOT NULL,
	"notice_deduplication_key" text NOT NULL,
	"notice_delivery_status" "notice_delivery_state" DEFAULT 'PENDING' NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by_user_id" uuid,
	"resolution_note" text
);
--> statement-breakpoint
CREATE TABLE "incident_deep_enrichments" (
	"enrichment_id" uuid PRIMARY KEY NOT NULL,
	"incident_id" uuid NOT NULL,
	"assessment_id" uuid NOT NULL,
	"root_cause_hypotheses" jsonb NOT NULL,
	"correlated_station_ids" jsonb NOT NULL,
	"regional_correlation_summary" text NOT NULL,
	"enriched_explanation" text NOT NULL,
	"refined_lab_tests" jsonb NOT NULL,
	"refined_actions" jsonb NOT NULL,
	"analysis_confidence" double precision NOT NULL,
	"analysis_model_tag" text NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"attached_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lab_outcomes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"incident_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"verdict" "lab_verdict" NOT NULL,
	"lab_reference_number" text NOT NULL,
	"verified_by_user_id" uuid NOT NULL,
	"tested_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary_notes" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "model_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"model_version_tag" text NOT NULL,
	"scope" "model_scope" NOT NULL,
	"scope_key" text NOT NULL,
	"maturity_stage" "model_maturity_stage" NOT NULL,
	"lifecycle_status" "model_lifecycle_status" NOT NULL,
	"drift_status" "drift_status" DEFAULT 'NOMINAL' NOT NULL,
	"labeled_sample_count" integer DEFAULT 0 NOT NULL,
	"false_alarm_rate" double precision,
	"confirmed_detection_recall" double precision,
	"brier_calibration_score" double precision,
	"shadow_evaluations_count" integer DEFAULT 0 NOT NULL,
	"promotion_gate_passed" boolean DEFAULT false NOT NULL,
	"previous_active_model_id" uuid,
	"rollback_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"retired_or_rolled_back_at" timestamp with time zone,
	"last_evaluated_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitoring_stations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_code" text NOT NULL,
	"name" text NOT NULL,
	"district" text NOT NULL,
	"block_or_ulb" text NOT NULL,
	"village_or_ward" text NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"source_type" "water_source_type" NOT NULL,
	"is_priority_site" boolean DEFAULT false NOT NULL,
	"priority_site_type" "priority_site_type" DEFAULT 'NONE' NOT NULL,
	"operational_status" "station_operational_status" DEFAULT 'ACTIVE' NOT NULL,
	"expected_reporting_interval_minutes" integer DEFAULT 15 NOT NULL,
	"device_key_hash" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "narrative_audit_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audit_type" "narrative_audit_type" NOT NULL,
	"brief_type" "narrative_brief_type",
	"requested_by_user_id" uuid NOT NULL,
	"requested_by_role" "user_role" NOT NULL,
	"sanitized_prompt_text" text,
	"query_intent" "query_intent",
	"executed_query_plan_summary" text,
	"district_filter" text,
	"block_or_ulb_filter" text,
	"station_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"incident_id" uuid,
	"from_timestamp" timestamp with time zone,
	"to_timestamp" timestamp with time zone,
	"generation_mode" "narrative_generation_mode" NOT NULL,
	"verification_status" "grounding_verification_status" NOT NULL,
	"fallback_reason" "narrative_fallback_reason",
	"guardrail_outcome" text NOT NULL,
	"citation_count" integer DEFAULT 0 NOT NULL,
	"evidence_record_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deduplication_key" text NOT NULL,
	"station_id" uuid NOT NULL,
	"source_event_id" uuid NOT NULL,
	"notice_type" "notice_type" NOT NULL,
	"subject" text NOT NULL,
	"message_body" text NOT NULL,
	"overall_status" "dispatch_status" DEFAULT 'PENDING' NOT NULL,
	"triggered_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "parameter_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"parameter_code" "water_parameter" NOT NULL,
	"unit" text NOT NULL,
	"bis_acceptable_min" double precision,
	"bis_acceptable_max" double precision,
	"bis_permissible_max" double precision,
	"physical_min" double precision NOT NULL,
	"physical_max" double precision NOT NULL,
	"flatline_window_count" integer DEFAULT 6 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_download_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"query_fingerprint" text NOT NULL,
	"dataset_type" "public_dataset_type" NOT NULL,
	"format" "public_export_format" NOT NULL,
	"station_id" uuid,
	"station_code" text,
	"from_timestamp" timestamp with time zone NOT NULL,
	"to_timestamp" timestamp with time zone NOT NULL,
	"parameter_codes" jsonb,
	"record_count" integer DEFAULT 0 NOT NULL,
	"file_name" text NOT NULL,
	"content_payload" text NOT NULL,
	"provenance_summary" text NOT NULL,
	"status" "download_artifact_status" DEFAULT 'READY' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_patterns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"pattern_type" "contamination_pattern_type" NOT NULL,
	"affected_parameters" jsonb NOT NULL,
	"occurrence_count" integer DEFAULT 1 NOT NULL,
	"peak_risk_level" "risk_level" NOT NULL,
	"typical_time_window" text NOT NULL,
	"first_observed_at" timestamp with time zone NOT NULL,
	"last_observed_at" timestamp with time zone NOT NULL,
	"summary_description" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_export_artifacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"export_job_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"format" "export_format" NOT NULL,
	"content_checksum" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_reference" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_type" "report_type" NOT NULL,
	"format" "export_format" NOT NULL,
	"status" "export_status" DEFAULT 'PENDING' NOT NULL,
	"requested_by_user_id" uuid NOT NULL,
	"requested_by_role" "user_role" NOT NULL,
	"district_filter" text,
	"block_or_ulb_filter" text,
	"station_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"parameter_codes" jsonb,
	"incident_status_filters" jsonb,
	"verification_status_filter" "incident_verification_status",
	"from_timestamp" timestamp with time zone NOT NULL,
	"to_timestamp" timestamp with time zone NOT NULL,
	"record_count" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "risk_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"station_code" text NOT NULL,
	"evaluated_at" timestamp with time zone NOT NULL,
	"telemetry_timestamp" timestamp with time zone NOT NULL,
	"risk_level" "risk_level" NOT NULL,
	"risk_score" double precision NOT NULL,
	"trend_direction" "trend_direction" NOT NULL,
	"baseline_maturity" "baseline_maturity" NOT NULL,
	"warning_criteria_met" boolean NOT NULL,
	"detected_pattern_type" "contamination_pattern_type" NOT NULL,
	"predicted_time_to_breach_minutes" integer,
	"projected_breach_parameter" "water_parameter",
	"confidence_score" double precision NOT NULL,
	"model_version_id" uuid,
	"model_version_tag" text NOT NULL,
	"evaluation_mode" "evaluation_mode" NOT NULL,
	"analysis_tier" "analysis_tier" DEFAULT 'SYSTEM_1_FAST' NOT NULL,
	"safety_floor_override_applied" boolean DEFAULT false NOT NULL,
	"deep_analysis_status" "deep_analysis_status" DEFAULT 'NOT_REQUIRED' NOT NULL,
	"plain_language_explanation" text NOT NULL,
	"localized_summaries" jsonb,
	"parameter_deviations" jsonb NOT NULL,
	"recommended_lab_tests" jsonb NOT NULL,
	"recommended_actions" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routing_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routing_rule_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"audience_type" "routing_audience" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seasonal_baseline_buckets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"parameter_code" "water_parameter" NOT NULL,
	"season_bucket" "season_bucket" NOT NULL,
	"diurnal_bucket" "diurnal_bucket" NOT NULL,
	"unit" text NOT NULL,
	"normal_mean" double precision NOT NULL,
	"normal_std_dev" double precision NOT NULL,
	"normal_min" double precision NOT NULL,
	"normal_max" double precision NOT NULL,
	"sample_count" integer NOT NULL,
	"maturity_status" "baseline_maturity" NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "station_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"assigned_by_user_id" uuid NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "station_baselines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"parameter_code" "water_parameter" NOT NULL,
	"unit" text NOT NULL,
	"normal_mean" double precision NOT NULL,
	"normal_std_dev" double precision NOT NULL,
	"normal_min" double precision NOT NULL,
	"normal_max" double precision NOT NULL,
	"sample_count" integer NOT NULL,
	"maturity_status" "baseline_maturity" NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "station_routing_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"enabled_channels" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telemetry_readings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"station_id" uuid NOT NULL,
	"packet_id" text NOT NULL,
	"parameter_code" "water_parameter" NOT NULL,
	"value" double precision NOT NULL,
	"unit" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"validation_status" "reading_validation_status" NOT NULL,
	"quarantine_reason" text
);
--> statement-breakpoint
CREATE TABLE "treatment_action_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"action_category" "treatment_action_category" NOT NULL,
	"action_description" text NOT NULL,
	"performed_by_user_id" uuid NOT NULL,
	"performed_at" timestamp with time zone NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone_number" text,
	"password_hash" text NOT NULL,
	"role" "user_role" NOT NULL,
	"status" "account_status" DEFAULT 'ACTIVE' NOT NULL,
	"failed_login_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"station_name" text NOT NULL,
	"is_priority_site" boolean DEFAULT false NOT NULL,
	"risk_level" "risk_level" NOT NULL,
	"recommended_tests" jsonb NOT NULL,
	"priority_score" double precision DEFAULT 0 NOT NULL,
	"status" "verification_status" DEFAULT 'QUEUED' NOT NULL,
	"sample_code" text,
	"collected_at" timestamp with time zone,
	"sample_notes" text,
	"requested_by_user_id" uuid,
	"assigned_technician_id" uuid,
	"cancellation_reason" text,
	"flagged_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_user_accounts_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bis_parameter_results" ADD CONSTRAINT "bis_parameter_results_outcome_id_lab_outcomes_id_fk" FOREIGN KEY ("outcome_id") REFERENCES "public"."lab_outcomes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deep_analysis_enrichments" ADD CONSTRAINT "deep_analysis_enrichments_assessment_id_risk_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."risk_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD CONSTRAINT "delivery_attempts_notification_id_notification_records_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notification_records"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalation_records" ADD CONSTRAINT "escalation_records_incident_id_contamination_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."contamination_incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hardware_faults" ADD CONSTRAINT "hardware_faults_station_id_monitoring_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."monitoring_stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_deep_enrichments" ADD CONSTRAINT "incident_deep_enrichments_incident_id_contamination_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."contamination_incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_outcomes" ADD CONSTRAINT "lab_outcomes_request_id_verification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."verification_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parameter_limits" ADD CONSTRAINT "parameter_limits_station_id_monitoring_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."monitoring_stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_export_artifacts" ADD CONSTRAINT "report_export_artifacts_export_job_id_report_export_jobs_id_fk" FOREIGN KEY ("export_job_id") REFERENCES "public"."report_export_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_contacts" ADD CONSTRAINT "routing_contacts_routing_rule_id_station_routing_rules_id_fk" FOREIGN KEY ("routing_rule_id") REFERENCES "public"."station_routing_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_assignments" ADD CONSTRAINT "station_assignments_user_id_user_accounts_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_readings" ADD CONSTRAINT "telemetry_readings_station_id_monitoring_stations_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."monitoring_stations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_action_logs" ADD CONSTRAINT "treatment_action_logs_incident_id_contamination_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."contamination_incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_sessions_token_uidx" ON "auth_sessions" USING btree ("session_token");--> statement-breakpoint
CREATE INDEX "auth_sessions_user_status_idx" ON "auth_sessions" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "bis_parameter_results_outcome_idx" ON "bis_parameter_results" USING btree ("outcome_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calibration_feedback_lab_outcome_uidx" ON "calibration_feedback_records" USING btree ("lab_outcome_id");--> statement-breakpoint
CREATE INDEX "calibration_feedback_model_idx" ON "calibration_feedback_records" USING btree ("model_version_id");--> statement-breakpoint
CREATE INDEX "contamination_incidents_station_status_idx" ON "contamination_incidents" USING btree ("station_id","status");--> statement-breakpoint
CREATE INDEX "contamination_incidents_opened_at_idx" ON "contamination_incidents" USING btree ("opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "deep_analysis_enrichments_assessment_uidx" ON "deep_analysis_enrichments" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "deep_analysis_enrichments_station_idx" ON "deep_analysis_enrichments" USING btree ("station_id");--> statement-breakpoint
CREATE INDEX "delivery_attempts_notification_idx" ON "delivery_attempts" USING btree ("notification_id");--> statement-breakpoint
CREATE UNIQUE INDEX "escalation_records_dedup_uidx" ON "escalation_records" USING btree ("deduplication_key");--> statement-breakpoint
CREATE INDEX "escalation_records_incident_reason_idx" ON "escalation_records" USING btree ("incident_id","escalation_reason");--> statement-breakpoint
CREATE UNIQUE INDEX "hardware_faults_notice_dedup_uidx" ON "hardware_faults" USING btree ("notice_deduplication_key");--> statement-breakpoint
CREATE INDEX "hardware_faults_station_status_idx" ON "hardware_faults" USING btree ("station_id","status","fault_type");--> statement-breakpoint
CREATE UNIQUE INDEX "incident_deep_enrichments_incident_assessment_uidx" ON "incident_deep_enrichments" USING btree ("incident_id","assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lab_outcomes_request_uidx" ON "lab_outcomes" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "lab_outcomes_incident_idx" ON "lab_outcomes" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "lab_outcomes_recorded_at_idx" ON "lab_outcomes" USING btree ("recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "model_versions_tag_uidx" ON "model_versions" USING btree ("model_version_tag");--> statement-breakpoint
CREATE INDEX "model_versions_scope_status_idx" ON "model_versions" USING btree ("scope","scope_key","lifecycle_status");--> statement-breakpoint
CREATE UNIQUE INDEX "monitoring_stations_code_uidx" ON "monitoring_stations" USING btree ("station_code");--> statement-breakpoint
CREATE INDEX "monitoring_stations_district_idx" ON "monitoring_stations" USING btree ("district","operational_status");--> statement-breakpoint
CREATE INDEX "narrative_audit_records_created_at_idx" ON "narrative_audit_records" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "narrative_audit_records_user_idx" ON "narrative_audit_records" USING btree ("requested_by_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_records_dedup_uidx" ON "notification_records" USING btree ("deduplication_key");--> statement-breakpoint
CREATE INDEX "notification_records_station_type_idx" ON "notification_records" USING btree ("station_id","notice_type","created_at");--> statement-breakpoint
CREATE INDEX "parameter_limits_station_param_idx" ON "parameter_limits" USING btree ("station_id","parameter_code","is_active");--> statement-breakpoint
CREATE INDEX "public_download_records_fingerprint_status_idx" ON "public_download_records" USING btree ("query_fingerprint","status");--> statement-breakpoint
CREATE UNIQUE INDEX "recurring_patterns_station_pattern_uidx" ON "recurring_patterns" USING btree ("station_id","pattern_type");--> statement-breakpoint
CREATE UNIQUE INDEX "report_export_artifacts_job_uidx" ON "report_export_artifacts" USING btree ("export_job_id");--> statement-breakpoint
CREATE INDEX "report_export_jobs_requested_at_idx" ON "report_export_jobs" USING btree ("requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_assessments_station_telemetry_ts_uidx" ON "risk_assessments" USING btree ("station_id","telemetry_timestamp");--> statement-breakpoint
CREATE INDEX "risk_assessments_station_evaluated_idx" ON "risk_assessments" USING btree ("station_id","evaluated_at");--> statement-breakpoint
CREATE INDEX "routing_contacts_rule_audience_idx" ON "routing_contacts" USING btree ("routing_rule_id","audience_type","is_active");--> statement-breakpoint
CREATE INDEX "seasonal_buckets_station_context_idx" ON "seasonal_baseline_buckets" USING btree ("station_id","parameter_code","season_bucket","diurnal_bucket","is_active");--> statement-breakpoint
CREATE INDEX "station_assignments_user_active_idx" ON "station_assignments" USING btree ("user_id","is_active");--> statement-breakpoint
CREATE INDEX "station_baselines_station_param_active_idx" ON "station_baselines" USING btree ("station_id","parameter_code","is_active");--> statement-breakpoint
CREATE INDEX "station_routing_rules_station_active_idx" ON "station_routing_rules" USING btree ("station_id","is_active");--> statement-breakpoint
CREATE INDEX "telemetry_readings_station_param_recorded_idx" ON "telemetry_readings" USING btree ("station_id","parameter_code","recorded_at");--> statement-breakpoint
CREATE INDEX "telemetry_readings_station_packet_idx" ON "telemetry_readings" USING btree ("station_id","packet_id");--> statement-breakpoint
CREATE INDEX "treatment_action_logs_incident_idx" ON "treatment_action_logs" USING btree ("incident_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_accounts_email_uidx" ON "user_accounts" USING btree ("email");--> statement-breakpoint
CREATE INDEX "verification_requests_incident_idx" ON "verification_requests" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "verification_requests_status_priority_idx" ON "verification_requests" USING btree ("status","priority_score");