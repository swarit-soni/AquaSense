import type {
  AlertRiskLevel,
  AlertVerificationStatus,
  EscalationReason,
  HardwareFaultType,
} from "./types";

export interface FormattedMessage {
  subject: string;
  messageBody: string;
}

export class MessageFormatter {
  static formatContaminationMessage(params: {
    stationName: string;
    riskLevel: AlertRiskLevel;
    verificationStatus: AlertVerificationStatus;
    summary: string;
    recommendedActions: readonly string[];
  }): FormattedMessage {
    const statusLabel =
      params.verificationStatus === "LAB_CONFIRMED"
        ? "Lab-Confirmed"
        : "AI-Predicted (Lab Confirmation Pending)";

    const subject = `[${params.riskLevel} WATER RISK - ${statusLabel}] ${params.stationName}`;
    const actionsList = params.recommendedActions
      .map((action, idx) => `${idx + 1}. ${action}`)
      .join("\n");

    const messageBody = [
      `Station: ${params.stationName}`,
      `Risk Level: ${params.riskLevel}`,
      `Verification Status: ${statusLabel}`,
      `Summary: ${params.summary}`,
      `Recommended Operator Actions:`,
      actionsList,
    ].join("\n");

    return { subject, messageBody };
  }

  static formatEscalationMessage(params: {
    stationName: string;
    riskLevel: AlertRiskLevel;
    isPrioritySite: boolean;
    escalationReason: EscalationReason;
    summary: string;
    unacknowledgedDurationMinutes?: number;
  }): FormattedMessage {
    const reasonText =
      params.escalationReason === "PRIORITY_SITE_ALERT"
        ? "Priority Site Water Safety Escalation"
        : "Unacknowledged Critical Alert Escalation";

    const priorityTag = params.isPrioritySite ? " [PRIORITY SITE]" : "";
    const subject = `[ESCALATION${priorityTag}] ${params.riskLevel} Risk at ${params.stationName}`;

    const lines = [
      `Reason: ${reasonText}`,
      `Station: ${params.stationName}`,
      `Risk Level: ${params.riskLevel}`,
      `Priority Site: ${params.isPrioritySite ? "Yes" : "No"}`,
    ];

    if (params.unacknowledgedDurationMinutes !== undefined) {
      lines.push(
        `Unacknowledged Duration: ${params.unacknowledgedDurationMinutes} minutes`,
      );
    }

    lines.push(`Summary: ${params.summary}`);
    lines.push(
      `Action Required: Review incident status and coordinate immediate operator/lab response.`,
    );

    return {
      subject,
      messageBody: lines.join("\n"),
    };
  }

  /**
   * Hardware maintenance wording ONLY — strictly free of water contamination
   * or public health advisory terminology (PRD FR 12).
   */
  static formatHardwareFaultMessage(params: {
    stationName: string;
    faultType: HardwareFaultType;
    affectedParameter?: string | null;
    diagnosticSummary: string;
  }): FormattedMessage {
    const faultLabel =
      params.faultType === "STATION_OFFLINE"
        ? "Station Offline"
        : params.faultType === "PROBE_FLATLINED"
          ? "Sensor Probe Flatlined"
          : "Invalid Probe Reading";

    const paramSegment = params.affectedParameter
      ? ` (${params.affectedParameter} probe)`
      : "";

    const subject = `[HARDWARE MAINTENANCE] ${faultLabel}${paramSegment} at ${params.stationName}`;
    const lines = [
      `Maintenance Notice — System Admin Only`,
      `Station: ${params.stationName}`,
      `Fault Category: ${faultLabel}`,
    ];

    if (params.affectedParameter) {
      lines.push(`Affected Sensor Parameter: ${params.affectedParameter}`);
    }

    lines.push(`Diagnostic Detail: ${params.diagnosticSummary}`);
    lines.push(
      `Action Required: Inspect telemetry hardware, sensor calibration, or station connectivity.`,
    );

    return {
      subject,
      messageBody: lines.join("\n"),
    };
  }
}
