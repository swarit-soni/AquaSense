/**
 * Canonical AquaSense Application Error Types & LLD Error Codes.
 */

export type AppErrorCode =
  // Common / Validation
  | "INVALID_INPUT"
  | "INVALID_TIME_RANGE"
  | "CONCURRENT_MODIFICATION"
  | "INTERNAL_ERROR"
  | "RATE_LIMIT_EXCEEDED"
  // Identity & Access Control
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_DISABLED"
  | "ACCOUNT_LOCKED"
  | "SESSION_NOT_FOUND"
  | "SESSION_EXPIRED"
  | "SESSION_REVOKED"
  | "FORBIDDEN_ROLE"
  | "STATION_ACCESS_DENIED"
  | "EMAIL_ALREADY_EXISTS"
  | "USER_NOT_FOUND"
  | "LAST_ADMIN_PROTECTED"
  | "IDENTITY_SERVICE_UNAVAILABLE"
  | "AUTH_SERVICE_UNAVAILABLE"
  // Notification & Escalation Service
  | "ROUTING_RULE_NOT_FOUND"
  | "NO_ACTIVE_RECIPIENTS"
  | "DELIVERY_FAILED"
  | "RECIPIENT_NOT_FOUND"
  | "RECIPIENT_INACTIVE"
  | "RECIPIENT_ROLE_MISMATCH"
  // Station & Telemetry Registry
  | "INVALID_LIMIT_CONFIGURATION"
  | "STATION_CODE_ALREADY_EXISTS"
  | "STATION_NOT_FOUND"
  | "STATION_NOT_ACTIVE"
  | "INVALID_DEVICE_CREDENTIALS"
  | "STATION_IN_MAINTENANCE"
  | "STATION_DECOMMISSIONED"
  | "FUTURE_TIMESTAMP_REJECTED"
  | "UNCONFIGURED_PARAMETER"
  | "FAULT_NOT_FOUND"
  | "FAULT_ALREADY_RESOLVED"
  | "STATION_SERVICE_UNAVAILABLE"
  | "TELEMETRY_SERVICE_UNAVAILABLE"
  // Contamination Risk Intelligence
  | "NO_VALIDATED_TELEMETRY"
  | "STALE_TELEMETRY"
  | "RISK_ASSESSMENT_NOT_FOUND"
  | "BASELINE_NOT_FOUND"
  | "INSUFFICIENT_BASELINE_DATA"
  | "DEEP_ANALYSIS_NOT_FOUND"
  | "DEEP_ANALYSIS_ALREADY_COMPLETED"
  | "DEEP_ANALYSIS_IN_PROGRESS"
  | "LAB_VERIFICATION_SERVICE_UNAVAILABLE"
  | "MODEL_VERSION_NOT_FOUND"
  | "INVALID_MODEL_LIFECYCLE_TRANSITION"
  | "PROMOTION_GATE_NOT_MET"
  | "CONCURRENT_MODEL_UPDATE"
  | "RISK_SERVICE_UNAVAILABLE"
  // Lab Verification
  | "DUPLICATE_ACTIVE_REQUEST"
  | "REQUEST_NOT_FOUND"
  | "INVALID_STATE_TRANSITION"
  | "OUTCOME_ALREADY_RECORDED"
  | "INVALID_BIS_PARAMETERS"
  | "LAB_SERVICE_UNAVAILABLE"
  // Incident & Alert Management
  | "INCIDENT_NOT_FOUND"
  | "INCIDENT_ALREADY_CLOSED"
  | "ENRICHMENT_NOT_APPLICABLE"
  | "LAB_VERIFICATION_ALREADY_REQUESTED"
  | "LAB_OUTCOME_ALREADY_FINALIZED"
  | "INCIDENT_SERVICE_UNAVAILABLE"
  // Analytics & Reporting
  | "EXPORT_SCOPE_TOO_LARGE"
  | "NO_DATA_TO_EXPORT"
  | "EXPORT_GENERATION_FAILED"
  | "EXPORT_NOT_FOUND"
  | "EXPORT_NOT_READY"
  | "EXPORT_EXPIRED"
  | "NO_DATA_AVAILABLE"
  | "PROMPT_INJECTION_DETECTED"
  | "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE"
  | "QUERY_AMBIGUOUS"
  | "SAFETY_POLICY_BLOCKED"
  | "GROUNDING_VERIFICATION_FAILED"
  // Public Water Safety Portal
  | "PUBLIC_STATUS_SERVICE_UNAVAILABLE"
  | "EXPORT_WINDOW_TOO_LARGE"
  | "NO_DATA_FOR_EXPORT"
  | "DOWNLOAD_NOT_FOUND"
  | "DOWNLOAD_EXPIRED";

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: AppErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  toJSON(): {
    error: {
      code: AppErrorCode;
      message: string;
      details?: Record<string, unknown>;
    };
  } {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

export function toErrorResponse(err: unknown): {
  status: number;
  body: {
    error: {
      code: AppErrorCode;
      message: string;
      details?: Record<string, unknown>;
    };
  };
} {
  if (isAppError(err)) {
    return {
      status: err.statusCode,
      body: err.toJSON(),
    };
  }

  const message =
    err instanceof Error ? err.message : "An unexpected error occurred";
  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message,
      },
    },
  };
}
