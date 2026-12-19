import crypto from "node:crypto";
import {
  AccountStatus,
  ActionType,
  DeliveryAttemptStatus,
  DispatchStatus,
  NoticeType,
  RoutingAudience,
  UserRole,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError } from "@/lib/errors";
import {
  authorizeAction,
  getUserSummary,
  type UserSummary,
} from "@/modules/identity-access";
import { ChannelDispatcher } from "./dispatcher";
import {
  DrizzleNotificationLogRepository,
  DrizzleRoutingRuleRepository,
} from "./drizzle-repository";
import { MessageFormatter } from "./formatter";
import {
  InMemoryNotificationLogRepository,
  InMemoryRoutingRuleRepository,
  type INotificationLogRepository,
  type IRoutingRuleRepository,
  type RoutingRuleWithContacts,
} from "./repository";
import type {
  AlertRiskLevel,
  AlertVerificationStatus,
  DeliveryAttemptSummary,
  DeliveryChannel,
  EscalationReason,
  HardwareFaultType,
  NotificationDispatchResult,
  NotificationRecord,
  NotificationRecordSummary,
  StationRoutingRuleSummary,
} from "./types";

const AUDIENCE_REQUIRED_ROLE: Record<RoutingAudience, UserRole> = {
  [RoutingAudience.OPERATOR_ALERT]: UserRole.PLANT_OPERATOR,
  [RoutingAudience.MANAGER_ESCALATION]: UserRole.WATER_MANAGER,
  [RoutingAudience.HARDWARE_ADMIN]: UserRole.SYSTEM_ADMIN,
};

export interface IdentityPort {
  authorizeAction: typeof authorizeAction;
  getUserSummary: typeof getUserSummary;
}

const defaultIdentityPort: IdentityPort = {
  authorizeAction,
  getUserSummary,
};

export class NotificationService {
  constructor(
    private readonly routingRepo: IRoutingRuleRepository = isDatabaseConfigured()
      ? new DrizzleRoutingRuleRepository()
      : new InMemoryRoutingRuleRepository(),
    private readonly logRepo: INotificationLogRepository = isDatabaseConfigured()
      ? new DrizzleNotificationLogRepository()
      : new InMemoryNotificationLogRepository(),
    private readonly dispatcher: ChannelDispatcher = new ChannelDispatcher(),
    private readonly identity: IdentityPort = defaultIdentityPort,
  ) {}

  private toRoutingSummary(
    data: RoutingRuleWithContacts,
  ): StationRoutingRuleSummary {
    const operatorContactUserIds: string[] = [];
    const escalationContactUserIds: string[] = [];
    const hardwareAdminUserIds: string[] = [];

    for (const contact of data.contacts) {
      if (!contact.isActive) continue;
      if (contact.audienceType === RoutingAudience.OPERATOR_ALERT) {
        operatorContactUserIds.push(contact.userId);
      } else if (contact.audienceType === RoutingAudience.MANAGER_ESCALATION) {
        escalationContactUserIds.push(contact.userId);
      } else if (contact.audienceType === RoutingAudience.HARDWARE_ADMIN) {
        hardwareAdminUserIds.push(contact.userId);
      }
    }

    return {
      ruleId: data.rule.id,
      stationId: data.rule.stationId,
      operatorContactUserIds,
      escalationContactUserIds,
      hardwareAdminUserIds,
      enabledChannels: [...data.rule.enabledChannels],
      isActive: data.rule.isActive,
      updatedByUserId: data.rule.updatedByUserId,
      updatedAt: data.rule.updatedAt,
    };
  }

  private async authorizeAdminRouting(actorSessionToken: string): Promise<string> {
    try {
      const auth = await this.identity.authorizeAction({
        sessionToken: actorSessionToken,
        action: ActionType.CONFIGURE_ALERT_ROUTING,
      });
      return auth.userId;
    } catch (err) {
      if (isAppError(err)) {
        throw err;
      }
      throw new AppError(
        "IDENTITY_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is unavailable.",
        503,
      );
    }
  }

  private async resolveRecipientForConfiguration(
    userId: string,
    expectedRole: UserRole,
  ): Promise<UserSummary> {
    let summary: UserSummary;
    try {
      summary = await this.identity.getUserSummary(userId);
    } catch (err) {
      if (isAppError(err) && err.code === "USER_NOT_FOUND") {
        throw new AppError(
          "RECIPIENT_NOT_FOUND",
          `Recipient user '${userId}' was not found.`,
          404,
          { userId },
        );
      }
      if (isAppError(err)) {
        throw err;
      }
      throw new AppError(
        "IDENTITY_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is unavailable.",
        503,
      );
    }

    if (summary.status !== AccountStatus.ACTIVE) {
      throw new AppError(
        "RECIPIENT_INACTIVE",
        `Recipient user '${userId}' is not ACTIVE (current status: ${summary.status}).`,
        400,
        { userId, status: summary.status },
      );
    }

    if (summary.role !== expectedRole) {
      throw new AppError(
        "RECIPIENT_ROLE_MISMATCH",
        `Recipient user '${userId}' has role '${summary.role}' but slot requires '${expectedRole}'.`,
        400,
        { userId, actualRole: summary.role, expectedRole },
      );
    }

    return summary;
  }

  async upsertRoutingRule(input: {
    actorSessionToken: string;
    stationId: string;
    operatorContactUserIds: string[];
    escalationContactUserIds: string[];
    hardwareAdminUserIds: string[];
    enabledChannels: DeliveryChannel[];
  }): Promise<StationRoutingRuleSummary> {
    const actorUserId = await this.authorizeAdminRouting(input.actorSessionToken);

    for (const userId of input.operatorContactUserIds) {
      await this.resolveRecipientForConfiguration(
        userId,
        UserRole.PLANT_OPERATOR,
      );
    }
    for (const userId of input.escalationContactUserIds) {
      await this.resolveRecipientForConfiguration(
        userId,
        UserRole.WATER_MANAGER,
      );
    }
    for (const userId of input.hardwareAdminUserIds) {
      await this.resolveRecipientForConfiguration(
        userId,
        UserRole.SYSTEM_ADMIN,
      );
    }

    const saved = await this.routingRepo.saveRoutingRule({
      stationId: input.stationId,
      enabledChannels: input.enabledChannels,
      updatedByUserId: actorUserId,
      operatorContactUserIds: input.operatorContactUserIds,
      escalationContactUserIds: input.escalationContactUserIds,
      hardwareAdminUserIds: input.hardwareAdminUserIds,
    });

    return this.toRoutingSummary(saved);
  }

  async fetchRoutingRule(input: {
    actorSessionToken: string;
    stationId: string;
  }): Promise<StationRoutingRuleSummary> {
    await this.authorizeAdminRouting(input.actorSessionToken);
    const existing = await this.routingRepo.findByStationId(input.stationId);
    if (!existing) {
      throw new AppError(
        "ROUTING_RULE_NOT_FOUND",
        `No active routing rule configured for station '${input.stationId}'.`,
        404,
      );
    }
    return this.toRoutingSummary(existing);
  }

  private async buildDispatchResultFromRecord(
    record: NotificationRecord,
  ): Promise<NotificationDispatchResult> {
    const attempts = await this.logRepo.findAttemptsByNotificationId(record.id);
    const deliveredCount = attempts.filter(
      (a) => a.status === DeliveryAttemptStatus.SENT,
    ).length;
    const failedCount = attempts.filter(
      (a) => a.status === DeliveryAttemptStatus.FAILED,
    ).length;

    return {
      notificationId: record.id,
      noticeType: record.noticeType,
      overallStatus: record.overallStatus,
      deliveredCount,
      failedCount,
      dispatchedAt: record.completedAt ?? record.createdAt,
    };
  }

  /**
   * Shared 8-step dispatch pipeline for contamination alerts, manager
   * escalations, and hardware maintenance notices with strict audience isolation.
   */
  private async executeDispatchPipeline(params: {
    deduplicationKey: string;
    stationId: string;
    sourceEventId: string;
    noticeType: NoticeType;
    audience: RoutingAudience;
    subject: string;
    messageBody: string;
    triggeredAt: Date;
  }): Promise<NotificationDispatchResult> {
    // Step 2: Idempotent deduplication check
    const existing = await this.logRepo.findByDeduplicationKey(
      params.deduplicationKey,
    );
    if (existing) {
      return this.buildDispatchResultFromRecord(existing);
    }

    // Step 3: Load station routing rule
    const routing = await this.routingRepo.findByStationId(params.stationId);
    if (!routing) {
      throw new AppError(
        "ROUTING_RULE_NOT_FOUND",
        `No active routing rule found for station '${params.stationId}'.`,
        404,
      );
    }

    const requiredRole = AUDIENCE_REQUIRED_ROLE[params.audience];
    const slotContacts = routing.contacts.filter(
      (c) => c.isActive && c.audienceType === params.audience,
    );

    // Step 4: Resolve live recipient profiles via Identity & Access Control
    const eligibleRecipients: UserSummary[] = [];
    for (const contact of slotContacts) {
      let summary: UserSummary;
      try {
        summary = await this.identity.getUserSummary(contact.userId);
      } catch (err) {
        if (isAppError(err) && err.code === "USER_NOT_FOUND") {
          continue;
        }
        throw new AppError(
          "IDENTITY_SERVICE_UNAVAILABLE",
          "Identity & Access Control service is unavailable.",
          503,
        );
      }

      // Strict live role & status check (prevents leaking hardware notices to non-admins)
      if (
        summary.status === AccountStatus.ACTIVE &&
        summary.role === requiredRole
      ) {
        eligibleRecipients.push(summary);
      }
    }

    const now = new Date();
    const notificationId = crypto.randomUUID();

    if (eligibleRecipients.length === 0) {
      await this.logRepo.saveNotification({
        id: notificationId,
        deduplicationKey: params.deduplicationKey,
        stationId: params.stationId,
        sourceEventId: params.sourceEventId,
        noticeType: params.noticeType,
        subject: params.subject,
        messageBody: params.messageBody,
        overallStatus: DispatchStatus.FAILED,
        triggeredAt: params.triggeredAt,
        createdAt: now,
        completedAt: now,
      });

      throw new AppError(
        "NO_ACTIVE_RECIPIENTS",
        `No active '${requiredRole}' recipients available for audience '${params.audience}' on station '${params.stationId}'.`,
        422,
      );
    }

    // Step 6: Persist pending notification record before invoking channels
    await this.logRepo.saveNotification({
      id: notificationId,
      deduplicationKey: params.deduplicationKey,
      stationId: params.stationId,
      sourceEventId: params.sourceEventId,
      noticeType: params.noticeType,
      subject: params.subject,
      messageBody: params.messageBody,
      overallStatus: DispatchStatus.PENDING,
      triggeredAt: params.triggeredAt,
      createdAt: now,
      completedAt: null,
    });

    // Step 7: Deliver across enabled channels
    let deliveredCount = 0;
    let failedCount = 0;
    let reachedRecipients = 0;

    for (const recipient of eligibleRecipients) {
      let recipientReached = false;

      for (const channel of routing.rule.enabledChannels) {
        const outcome = await this.dispatcher.deliverToRecipient({
          recipient,
          channel,
          subject: params.subject,
          messageBody: params.messageBody,
        });

        await this.logRepo.saveDeliveryAttempt({
          id: crypto.randomUUID(),
          notificationId,
          recipientUserId: recipient.userId,
          channel: outcome.channel,
          status: outcome.status,
          attemptCount: outcome.attemptCount,
          failureReason: outcome.failureReason,
          attemptedAt: outcome.attemptedAt,
        });

        if (outcome.status === DeliveryAttemptStatus.SENT) {
          deliveredCount += 1;
          recipientReached = true;
        } else if (outcome.status === DeliveryAttemptStatus.FAILED) {
          failedCount += 1;
        }
      }

      if (recipientReached) {
        reachedRecipients += 1;
      }
    }

    // Step 8: Compute final overallStatus and update record
    const completedAt = new Date();
    let overallStatus: DispatchStatus;
    if (reachedRecipients === 0) {
      overallStatus = DispatchStatus.FAILED;
    } else if (reachedRecipients === eligibleRecipients.length) {
      overallStatus = DispatchStatus.DELIVERED;
    } else {
      overallStatus = DispatchStatus.PARTIALLY_DELIVERED;
    }

    await this.logRepo.updateNotificationStatus(
      notificationId,
      overallStatus,
      completedAt,
    );

    if (overallStatus === DispatchStatus.FAILED) {
      throw new AppError(
        "DELIVERY_FAILED",
        `All delivery attempts failed for notification '${notificationId}'.`,
        502,
        { notificationId, failedCount },
      );
    }

    return {
      notificationId,
      noticeType: params.noticeType,
      overallStatus,
      deliveredCount,
      failedCount,
      dispatchedAt: completedAt,
    };
  }

  async dispatchContaminationAlert(input: {
    deduplicationKey: string;
    stationId: string;
    stationName: string;
    alertId: string;
    riskLevel: AlertRiskLevel;
    verificationStatus: AlertVerificationStatus;
    summary: string;
    recommendedActions: string[];
    triggeredAt: Date;
  }): Promise<NotificationDispatchResult> {
    const formatted = MessageFormatter.formatContaminationMessage({
      stationName: input.stationName,
      riskLevel: input.riskLevel,
      verificationStatus: input.verificationStatus,
      summary: input.summary,
      recommendedActions: input.recommendedActions,
    });

    return this.executeDispatchPipeline({
      deduplicationKey: input.deduplicationKey,
      stationId: input.stationId,
      sourceEventId: input.alertId,
      noticeType: NoticeType.CONTAMINATION_ALERT,
      audience: RoutingAudience.OPERATOR_ALERT,
      subject: formatted.subject,
      messageBody: formatted.messageBody,
      triggeredAt: input.triggeredAt,
    });
  }

  async dispatchEscalationNotice(input: {
    deduplicationKey: string;
    stationId: string;
    stationName: string;
    alertId: string;
    isPrioritySite: boolean;
    escalationReason: EscalationReason;
    riskLevel: AlertRiskLevel;
    summary: string;
    unacknowledgedDurationMinutes?: number;
    triggeredAt: Date;
  }): Promise<NotificationDispatchResult> {
    const formatted = MessageFormatter.formatEscalationMessage({
      stationName: input.stationName,
      riskLevel: input.riskLevel,
      isPrioritySite: input.isPrioritySite,
      escalationReason: input.escalationReason,
      summary: input.summary,
      unacknowledgedDurationMinutes: input.unacknowledgedDurationMinutes,
    });

    return this.executeDispatchPipeline({
      deduplicationKey: input.deduplicationKey,
      stationId: input.stationId,
      sourceEventId: input.alertId,
      noticeType: NoticeType.MANAGER_ESCALATION,
      audience: RoutingAudience.MANAGER_ESCALATION,
      subject: formatted.subject,
      messageBody: formatted.messageBody,
      triggeredAt: input.triggeredAt,
    });
  }

  async dispatchHardwareNotice(input: {
    deduplicationKey: string;
    stationId: string;
    stationName: string;
    faultId: string;
    faultType: HardwareFaultType;
    affectedParameter?: string | null;
    diagnosticSummary: string;
    detectedAt: Date;
  }): Promise<NotificationDispatchResult> {
    const formatted = MessageFormatter.formatHardwareFaultMessage({
      stationName: input.stationName,
      faultType: input.faultType,
      affectedParameter: input.affectedParameter,
      diagnosticSummary: input.diagnosticSummary,
    });

    return this.executeDispatchPipeline({
      deduplicationKey: input.deduplicationKey,
      stationId: input.stationId,
      sourceEventId: input.faultId,
      noticeType: NoticeType.HARDWARE_MAINTENANCE,
      audience: RoutingAudience.HARDWARE_ADMIN,
      subject: formatted.subject,
      messageBody: formatted.messageBody,
      triggeredAt: input.detectedAt,
    });
  }

  async fetchDispatchHistory(input: {
    actorSessionToken: string;
    stationId: string;
    noticeType?: NoticeType;
    fromDate?: Date;
    toDate?: Date;
  }): Promise<NotificationRecordSummary[]> {
    await this.authorizeAdminRouting(input.actorSessionToken);

    if (
      input.fromDate &&
      input.toDate &&
      input.fromDate.getTime() > input.toDate.getTime()
    ) {
      throw new AppError(
        "INVALID_INPUT",
        "fromDate must be less than or equal to toDate.",
        400,
      );
    }

    const records = await this.logRepo.findByStationAndFilters({
      stationId: input.stationId,
      noticeType: input.noticeType,
      fromDate: input.fromDate,
      toDate: input.toDate,
    });

    return Promise.all(
      records.map(async (record) => {
        const attempts = await this.logRepo.findAttemptsByNotificationId(
          record.id,
        );
        const deliveredCount = attempts.filter(
          (a) => a.status === DeliveryAttemptStatus.SENT,
        ).length;
        const failedCount = attempts.filter(
          (a) => a.status === DeliveryAttemptStatus.FAILED,
        ).length;

        return {
          notificationId: record.id,
          stationId: record.stationId,
          noticeType: record.noticeType,
          sourceEventId: record.sourceEventId,
          subject: record.subject,
          messageBody: record.messageBody,
          overallStatus: record.overallStatus,
          deliveredCount,
          failedCount,
          createdAt: record.createdAt,
        };
      }),
    );
  }

  async fetchDeliveryAttempts(
    notificationId: string,
  ): Promise<DeliveryAttemptSummary[]> {
    const attempts =
      await this.logRepo.findAttemptsByNotificationId(notificationId);
    return attempts.map((a) => ({
      attemptId: a.id,
      notificationId: a.notificationId,
      recipientUserId: a.recipientUserId,
      channel: a.channel,
      status: a.status,
      attemptCount: a.attemptCount,
      failureReason: a.failureReason,
      attemptedAt: a.attemptedAt,
    }));
  }
}
