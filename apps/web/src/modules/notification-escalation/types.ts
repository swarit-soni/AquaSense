import { z } from "zod";
import {
  DELIVERY_ATTEMPT_STATUS_VALUES,
  DELIVERY_CHANNEL_VALUES,
  DISPATCH_STATUS_VALUES,
  ESCALATION_REASON_VALUES,
  HARDWARE_FAULT_TYPE_VALUES,
  NOTICE_TYPE_VALUES,
  ROUTING_AUDIENCE_VALUES,
  type DeliveryAttemptStatus,
  type DeliveryChannel,
  type DispatchStatus,
  type EscalationReason,
  type HardwareFaultType,
  type NoticeType,
  type RoutingAudience,
} from "@/lib/enums";

export const ALERT_RISK_LEVEL_VALUES = ["MODERATE", "HIGH", "CRITICAL"] as const;
export type AlertRiskLevel = (typeof ALERT_RISK_LEVEL_VALUES)[number];

export const ALERT_VERIFICATION_STATUS_VALUES = [
  "AI_PREDICTED",
  "LAB_CONFIRMED",
] as const;
export type AlertVerificationStatus =
  (typeof ALERT_VERIFICATION_STATUS_VALUES)[number];

// ---------------------------------------------------------------------------
// Domain Records
// ---------------------------------------------------------------------------

export interface StationRoutingRuleRecord {
  id: string;
  stationId: string;
  enabledChannels: DeliveryChannel[];
  isActive: boolean;
  updatedByUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoutingContactRecord {
  id: string;
  routingRuleId: string;
  userId: string;
  audienceType: RoutingAudience;
  isActive: boolean;
  addedAt: Date;
}

export interface NotificationRecord {
  id: string;
  deduplicationKey: string;
  stationId: string;
  sourceEventId: string;
  noticeType: NoticeType;
  subject: string;
  messageBody: string;
  overallStatus: DispatchStatus;
  triggeredAt: Date;
  createdAt: Date;
  completedAt: Date | null;
}

export interface DeliveryAttemptRecord {
  id: string;
  notificationId: string;
  recipientUserId: string;
  channel: DeliveryChannel;
  status: DeliveryAttemptStatus;
  attemptCount: number;
  failureReason: string | null;
  attemptedAt: Date;
}

// ---------------------------------------------------------------------------
// Output DTOs (LLD Section 3)
// ---------------------------------------------------------------------------

export interface StationRoutingRuleSummary {
  ruleId: string;
  stationId: string;
  operatorContactUserIds: string[];
  escalationContactUserIds: string[];
  hardwareAdminUserIds: string[];
  enabledChannels: DeliveryChannel[];
  isActive: boolean;
  updatedByUserId: string;
  updatedAt: Date;
}

export interface NotificationDispatchResult {
  notificationId: string;
  noticeType: NoticeType;
  overallStatus: DispatchStatus;
  deliveredCount: number;
  failedCount: number;
  dispatchedAt: Date;
}

export interface NotificationRecordSummary {
  notificationId: string;
  stationId: string;
  noticeType: NoticeType;
  sourceEventId: string;
  subject: string;
  messageBody: string;
  overallStatus: DispatchStatus;
  deliveredCount: number;
  failedCount: number;
  createdAt: Date;
}

export interface DeliveryAttemptSummary {
  attemptId: string;
  notificationId: string;
  recipientUserId: string;
  channel: DeliveryChannel;
  status: DeliveryAttemptStatus;
  attemptCount: number;
  failureReason: string | null;
  attemptedAt: Date;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();
const dateInputSchema = z.coerce.date();

export const configureStationRoutingInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema,
  operatorContactUserIds: z.array(uuidSchema),
  escalationContactUserIds: z.array(uuidSchema),
  hardwareAdminUserIds: z.array(uuidSchema),
  enabledChannels: z.array(z.enum(DELIVERY_CHANNEL_VALUES)).min(1),
});
export type ConfigureStationRoutingInput = z.infer<
  typeof configureStationRoutingInputSchema
>;

export const getStationRoutingInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema,
});
export type GetStationRoutingInput = z.infer<typeof getStationRoutingInputSchema>;

export const sendContaminationAlertInputSchema = z.object({
  deduplicationKey: z.string().trim().min(1),
  stationId: uuidSchema,
  stationName: z.string().trim().min(1),
  alertId: uuidSchema,
  riskLevel: z.enum(ALERT_RISK_LEVEL_VALUES),
  verificationStatus: z.enum(ALERT_VERIFICATION_STATUS_VALUES),
  summary: z.string().trim().min(1),
  recommendedActions: z.array(z.string().trim().min(1)).min(1),
  triggeredAt: dateInputSchema,
});
export type SendContaminationAlertInput = z.input<
  typeof sendContaminationAlertInputSchema
>;

export const sendEscalationNoticeInputSchema = z.object({
  deduplicationKey: z.string().trim().min(1),
  stationId: uuidSchema,
  stationName: z.string().trim().min(1),
  alertId: uuidSchema,
  isPrioritySite: z.boolean(),
  escalationReason: z.enum(ESCALATION_REASON_VALUES),
  riskLevel: z.enum(ALERT_RISK_LEVEL_VALUES),
  summary: z.string().trim().min(1),
  unacknowledgedDurationMinutes: z.number().nonnegative().optional(),
  triggeredAt: dateInputSchema,
});
export type SendEscalationNoticeInput = z.input<
  typeof sendEscalationNoticeInputSchema
>;

export const sendHardwareNoticeInputSchema = z.object({
  deduplicationKey: z.string().trim().min(1),
  stationId: uuidSchema,
  stationName: z.string().trim().min(1),
  faultId: uuidSchema,
  faultType: z.enum(HARDWARE_FAULT_TYPE_VALUES),
  affectedParameter: z.string().trim().min(1).nullable().optional(),
  diagnosticSummary: z.string().trim().min(1),
  detectedAt: dateInputSchema,
});
export type SendHardwareNoticeInput = z.input<
  typeof sendHardwareNoticeInputSchema
>;

export const getDispatchHistoryInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema,
  noticeType: z.enum(NOTICE_TYPE_VALUES).optional(),
  fromDate: dateInputSchema.optional(),
  toDate: dateInputSchema.optional(),
});
export type GetDispatchHistoryInput = z.input<
  typeof getDispatchHistoryInputSchema
>;

export type {
  DeliveryAttemptStatus,
  DeliveryChannel,
  DispatchStatus,
  EscalationReason,
  HardwareFaultType,
  NoticeType,
  RoutingAudience,
};
export {
  DELIVERY_ATTEMPT_STATUS_VALUES,
  DELIVERY_CHANNEL_VALUES,
  DISPATCH_STATUS_VALUES,
  ESCALATION_REASON_VALUES,
  HARDWARE_FAULT_TYPE_VALUES,
  NOTICE_TYPE_VALUES,
  ROUTING_AUDIENCE_VALUES,
};
