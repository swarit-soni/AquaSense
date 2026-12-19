import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import {
  deliveryAttempts,
  getDb,
  notificationRecords,
  routingContacts,
  stationRoutingRules,
} from "@/db";
import {
  DeliveryAttemptStatus,
  DeliveryChannel,
  DispatchStatus,
  NoticeType,
  RoutingAudience,
} from "@/lib/enums";
import type {
  INotificationLogRepository,
  IRoutingRuleRepository,
  RoutingRuleWithContacts,
} from "./repository";
import type {
  DeliveryAttemptRecord,
  NotificationRecord,
  RoutingContactRecord,
  StationRoutingRuleRecord,
} from "./types";

function mapRuleRow(
  row: typeof stationRoutingRules.$inferSelect,
): StationRoutingRuleRecord {
  return {
    id: row.id,
    stationId: row.stationId,
    enabledChannels: (row.enabledChannels as DeliveryChannel[]) ?? [],
    isActive: row.isActive,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapContactRow(
  row: typeof routingContacts.$inferSelect,
): RoutingContactRecord {
  return {
    id: row.id,
    routingRuleId: row.routingRuleId,
    userId: row.userId,
    audienceType: row.audienceType as RoutingAudience,
    isActive: row.isActive,
    addedAt: row.addedAt,
  };
}

function mapNotificationRow(
  row: typeof notificationRecords.$inferSelect,
): NotificationRecord {
  return {
    id: row.id,
    deduplicationKey: row.deduplicationKey,
    stationId: row.stationId,
    sourceEventId: row.sourceEventId,
    noticeType: row.noticeType as NoticeType,
    subject: row.subject,
    messageBody: row.messageBody,
    overallStatus: row.overallStatus as DispatchStatus,
    triggeredAt: row.triggeredAt,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
  };
}

function mapAttemptRow(
  row: typeof deliveryAttempts.$inferSelect,
): DeliveryAttemptRecord {
  return {
    id: row.id,
    notificationId: row.notificationId,
    recipientUserId: row.recipientUserId,
    channel: row.channel as DeliveryChannel,
    status: row.status as DeliveryAttemptStatus,
    attemptCount: row.attemptCount,
    failureReason: row.failureReason,
    attemptedAt: row.attemptedAt,
  };
}

export class DrizzleRoutingRuleRepository implements IRoutingRuleRepository {
  async saveRoutingRule(params: {
    stationId: string;
    enabledChannels: DeliveryChannel[];
    updatedByUserId: string;
    operatorContactUserIds: string[];
    escalationContactUserIds: string[];
    hardwareAdminUserIds: string[];
    now?: Date;
  }): Promise<RoutingRuleWithContacts> {
    const db = getDb();
    const now = params.now ?? new Date();
    const channels = Array.from(new Set(params.enabledChannels));

    const [existingRule] = await db
      .select()
      .from(stationRoutingRules)
      .where(
        and(
          eq(stationRoutingRules.stationId, params.stationId),
          eq(stationRoutingRules.isActive, true),
        ),
      )
      .limit(1);

    let ruleRow: typeof stationRoutingRules.$inferSelect;
    if (existingRule) {
      const [updated] = await db
        .update(stationRoutingRules)
        .set({
          enabledChannels: channels,
          isActive: true,
          updatedByUserId: params.updatedByUserId,
          updatedAt: now,
        })
        .where(eq(stationRoutingRules.id, existingRule.id))
        .returning();
      ruleRow = updated;
    } else {
      const [inserted] = await db
        .insert(stationRoutingRules)
        .values({
          id: crypto.randomUUID(),
          stationId: params.stationId,
          enabledChannels: channels,
          isActive: true,
          updatedByUserId: params.updatedByUserId,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      ruleRow = inserted;
    }

    const activeContacts = await db
      .select()
      .from(routingContacts)
      .where(
        and(
          eq(routingContacts.routingRuleId, ruleRow.id),
          eq(routingContacts.isActive, true),
        ),
      );

    const desiredByAudience: Array<{
      audience: RoutingAudience;
      userIds: string[];
    }> = [
      {
        audience: RoutingAudience.OPERATOR_ALERT,
        userIds: Array.from(new Set(params.operatorContactUserIds)),
      },
      {
        audience: RoutingAudience.MANAGER_ESCALATION,
        userIds: Array.from(new Set(params.escalationContactUserIds)),
      },
      {
        audience: RoutingAudience.HARDWARE_ADMIN,
        userIds: Array.from(new Set(params.hardwareAdminUserIds)),
      },
    ];

    const toDeactivateIds: string[] = [];
    const toInsert: Array<typeof routingContacts.$inferInsert> = [];

    for (const { audience, userIds } of desiredByAudience) {
      const targetSet = new Set(userIds);
      const alreadyActive = new Set<string>();

      for (const contact of activeContacts) {
        if (contact.audienceType === audience) {
          if (!targetSet.has(contact.userId)) {
            toDeactivateIds.push(contact.id);
          } else {
            alreadyActive.add(contact.userId);
          }
        }
      }

      for (const userId of userIds) {
        if (!alreadyActive.has(userId)) {
          toInsert.push({
            id: crypto.randomUUID(),
            routingRuleId: ruleRow.id,
            userId,
            audienceType: audience,
            isActive: true,
            addedAt: now,
          });
        }
      }
    }

    if (toDeactivateIds.length > 0) {
      await db
        .update(routingContacts)
        .set({ isActive: false })
        .where(inArray(routingContacts.id, toDeactivateIds));
    }

    if (toInsert.length > 0) {
      await db.insert(routingContacts).values(toInsert);
    }

    const finalContacts = await db
      .select()
      .from(routingContacts)
      .where(
        and(
          eq(routingContacts.routingRuleId, ruleRow.id),
          eq(routingContacts.isActive, true),
        ),
      );

    return {
      rule: mapRuleRow(ruleRow),
      contacts: finalContacts.map(mapContactRow),
    };
  }

  async findByStationId(
    stationId: string,
  ): Promise<RoutingRuleWithContacts | null> {
    const db = getDb();
    const [ruleRow] = await db
      .select()
      .from(stationRoutingRules)
      .where(
        and(
          eq(stationRoutingRules.stationId, stationId),
          eq(stationRoutingRules.isActive, true),
        ),
      )
      .limit(1);

    if (!ruleRow) return null;

    const contacts = await db
      .select()
      .from(routingContacts)
      .where(
        and(
          eq(routingContacts.routingRuleId, ruleRow.id),
          eq(routingContacts.isActive, true),
        ),
      );

    return {
      rule: mapRuleRow(ruleRow),
      contacts: contacts.map(mapContactRow),
    };
  }
}

export class DrizzleNotificationLogRepository
  implements INotificationLogRepository
{
  async saveNotification(
    record: NotificationRecord,
  ): Promise<NotificationRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(notificationRecords)
      .values({
        id: record.id,
        deduplicationKey: record.deduplicationKey,
        stationId: record.stationId,
        sourceEventId: record.sourceEventId,
        noticeType: record.noticeType,
        subject: record.subject,
        messageBody: record.messageBody,
        overallStatus: record.overallStatus,
        triggeredAt: record.triggeredAt,
        createdAt: record.createdAt,
        completedAt: record.completedAt,
      })
      .onConflictDoUpdate({
        target: notificationRecords.id,
        set: {
          overallStatus: record.overallStatus,
          completedAt: record.completedAt,
        },
      })
      .returning();

    return mapNotificationRow(saved);
  }

  async updateNotificationStatus(
    notificationId: string,
    overallStatus: DispatchStatus,
    completedAt: Date,
  ): Promise<NotificationRecord | null> {
    const db = getDb();
    const [updated] = await db
      .update(notificationRecords)
      .set({ overallStatus, completedAt })
      .where(eq(notificationRecords.id, notificationId))
      .returning();
    return updated ? mapNotificationRow(updated) : null;
  }

  async findByDeduplicationKey(
    deduplicationKey: string,
  ): Promise<NotificationRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(notificationRecords)
      .where(eq(notificationRecords.deduplicationKey, deduplicationKey))
      .limit(1);
    return row ? mapNotificationRow(row) : null;
  }

  async saveDeliveryAttempt(
    attempt: DeliveryAttemptRecord,
  ): Promise<DeliveryAttemptRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(deliveryAttempts)
      .values({
        id: attempt.id,
        notificationId: attempt.notificationId,
        recipientUserId: attempt.recipientUserId,
        channel: attempt.channel,
        status: attempt.status,
        attemptCount: attempt.attemptCount,
        failureReason: attempt.failureReason,
        attemptedAt: attempt.attemptedAt,
      })
      .returning();
    return mapAttemptRow(saved);
  }

  async findAttemptsByNotificationId(
    notificationId: string,
  ): Promise<DeliveryAttemptRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(deliveryAttempts)
      .where(eq(deliveryAttempts.notificationId, notificationId));
    return rows.map(mapAttemptRow);
  }

  async findByStationAndFilters(params: {
    stationId: string;
    noticeType?: NoticeType;
    fromDate?: Date;
    toDate?: Date;
  }): Promise<NotificationRecord[]> {
    const db = getDb();
    const conditions = [eq(notificationRecords.stationId, params.stationId)];

    if (params.noticeType) {
      conditions.push(eq(notificationRecords.noticeType, params.noticeType));
    }
    if (params.fromDate) {
      conditions.push(gte(notificationRecords.createdAt, params.fromDate));
    }
    if (params.toDate) {
      conditions.push(lte(notificationRecords.createdAt, params.toDate));
    }

    const rows = await db
      .select()
      .from(notificationRecords)
      .where(and(...conditions))
      .orderBy(desc(notificationRecords.createdAt));

    return rows.map(mapNotificationRow);
  }
}
