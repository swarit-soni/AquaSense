import crypto from "node:crypto";
import {
  RoutingAudience,
  type DeliveryChannel,
  type DispatchStatus,
  type NoticeType,
} from "@/lib/enums";
import type {
  DeliveryAttemptRecord,
  NotificationRecord,
  RoutingContactRecord,
  StationRoutingRuleRecord,
} from "./types";

// ---------------------------------------------------------------------------
// Repository Interfaces (ready for Drizzle PostgreSQL swap)
// ---------------------------------------------------------------------------

export interface RoutingRuleWithContacts {
  rule: StationRoutingRuleRecord;
  contacts: RoutingContactRecord[];
}

export interface IRoutingRuleRepository {
  saveRoutingRule(params: {
    stationId: string;
    enabledChannels: DeliveryChannel[];
    updatedByUserId: string;
    operatorContactUserIds: string[];
    escalationContactUserIds: string[];
    hardwareAdminUserIds: string[];
    now?: Date;
  }): Promise<RoutingRuleWithContacts>;
  findByStationId(stationId: string): Promise<RoutingRuleWithContacts | null>;
}

export interface INotificationLogRepository {
  saveNotification(record: NotificationRecord): Promise<NotificationRecord>;
  updateNotificationStatus(
    notificationId: string,
    overallStatus: DispatchStatus,
    completedAt: Date,
  ): Promise<NotificationRecord | null>;
  findByDeduplicationKey(
    deduplicationKey: string,
  ): Promise<NotificationRecord | null>;
  saveDeliveryAttempt(
    attempt: DeliveryAttemptRecord,
  ): Promise<DeliveryAttemptRecord>;
  findAttemptsByNotificationId(
    notificationId: string,
  ): Promise<DeliveryAttemptRecord[]>;
  findByStationAndFilters(params: {
    stationId: string;
    noticeType?: NoticeType;
    fromDate?: Date;
    toDate?: Date;
  }): Promise<NotificationRecord[]>;
}

// ---------------------------------------------------------------------------
// Global Singleton In-Memory Store
// ---------------------------------------------------------------------------

interface NotificationMemoryState {
  rulesByStationId: Map<string, StationRoutingRuleRecord>;
  contacts: RoutingContactRecord[];
  notificationsById: Map<string, NotificationRecord>;
  notificationIdByDedupKey: Map<string, string>;
  deliveryAttempts: DeliveryAttemptRecord[];
}

declare global {
  // eslint-disable-next-line no-var
  var __aquasenseNotificationStore: NotificationMemoryState | undefined;
}

function getNotificationState(): NotificationMemoryState {
  if (!globalThis.__aquasenseNotificationStore) {
    globalThis.__aquasenseNotificationStore = {
      rulesByStationId: new Map(),
      contacts: [],
      notificationsById: new Map(),
      notificationIdByDedupKey: new Map(),
      deliveryAttempts: [],
    };
  }
  return globalThis.__aquasenseNotificationStore;
}

export function resetNotificationStore(): void {
  globalThis.__aquasenseNotificationStore = {
    rulesByStationId: new Map(),
    contacts: [],
    notificationsById: new Map(),
    notificationIdByDedupKey: new Map(),
    deliveryAttempts: [],
  };
}

// ---------------------------------------------------------------------------
// In-Memory Implementations
// ---------------------------------------------------------------------------

export class InMemoryRoutingRuleRepository implements IRoutingRuleRepository {
  async saveRoutingRule(params: {
    stationId: string;
    enabledChannels: DeliveryChannel[];
    updatedByUserId: string;
    operatorContactUserIds: string[];
    escalationContactUserIds: string[];
    hardwareAdminUserIds: string[];
    now?: Date;
  }): Promise<RoutingRuleWithContacts> {
    const state = getNotificationState();
    const now = params.now ?? new Date();
    const existingRule = state.rulesByStationId.get(params.stationId);

    const rule: StationRoutingRuleRecord = existingRule
      ? {
          ...existingRule,
          enabledChannels: Array.from(new Set(params.enabledChannels)),
          isActive: true,
          updatedByUserId: params.updatedByUserId,
          updatedAt: now,
        }
      : {
          id: crypto.randomUUID(),
          stationId: params.stationId,
          enabledChannels: Array.from(new Set(params.enabledChannels)),
          isActive: true,
          updatedByUserId: params.updatedByUserId,
          createdAt: now,
          updatedAt: now,
        };

    state.rulesByStationId.set(params.stationId, rule);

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

    // Non-destructive update: deactivate removed contacts, keep/add active ones
    for (const { audience, userIds } of desiredByAudience) {
      const targetSet = new Set(userIds);
      const alreadyActive = new Set<string>();

      for (const contact of state.contacts) {
        if (
          contact.routingRuleId === rule.id &&
          contact.audienceType === audience &&
          contact.isActive
        ) {
          if (!targetSet.has(contact.userId)) {
            contact.isActive = false;
          } else {
            alreadyActive.add(contact.userId);
          }
        }
      }

      for (const userId of userIds) {
        if (!alreadyActive.has(userId)) {
          state.contacts.push({
            id: crypto.randomUUID(),
            routingRuleId: rule.id,
            userId,
            audienceType: audience,
            isActive: true,
            addedAt: now,
          });
        }
      }
    }

    const activeContacts = state.contacts
      .filter((c) => c.routingRuleId === rule.id && c.isActive)
      .map((c) => ({ ...c }));

    return {
      rule: { ...rule, enabledChannels: [...rule.enabledChannels] },
      contacts: activeContacts,
    };
  }

  async findByStationId(
    stationId: string,
  ): Promise<RoutingRuleWithContacts | null> {
    const state = getNotificationState();
    const rule = state.rulesByStationId.get(stationId);
    if (!rule || !rule.isActive) return null;

    const activeContacts = state.contacts
      .filter((c) => c.routingRuleId === rule.id && c.isActive)
      .map((c) => ({ ...c }));

    return {
      rule: { ...rule, enabledChannels: [...rule.enabledChannels] },
      contacts: activeContacts,
    };
  }
}

export class InMemoryNotificationLogRepository
  implements INotificationLogRepository
{
  async saveNotification(
    record: NotificationRecord,
  ): Promise<NotificationRecord> {
    const state = getNotificationState();
    const copy = { ...record };
    state.notificationsById.set(copy.id, copy);
    state.notificationIdByDedupKey.set(copy.deduplicationKey, copy.id);
    return { ...copy };
  }

  async updateNotificationStatus(
    notificationId: string,
    overallStatus: DispatchStatus,
    completedAt: Date,
  ): Promise<NotificationRecord | null> {
    const state = getNotificationState();
    const record = state.notificationsById.get(notificationId);
    if (!record) return null;
    record.overallStatus = overallStatus;
    record.completedAt = completedAt;
    return { ...record };
  }

  async findByDeduplicationKey(
    deduplicationKey: string,
  ): Promise<NotificationRecord | null> {
    const state = getNotificationState();
    const id = state.notificationIdByDedupKey.get(deduplicationKey);
    if (!id) return null;
    const record = state.notificationsById.get(id);
    return record ? { ...record } : null;
  }

  async saveDeliveryAttempt(
    attempt: DeliveryAttemptRecord,
  ): Promise<DeliveryAttemptRecord> {
    const state = getNotificationState();
    const copy = { ...attempt };
    state.deliveryAttempts.push(copy);
    return { ...copy };
  }

  async findAttemptsByNotificationId(
    notificationId: string,
  ): Promise<DeliveryAttemptRecord[]> {
    return getNotificationState()
      .deliveryAttempts.filter((a) => a.notificationId === notificationId)
      .map((a) => ({ ...a }));
  }

  async findByStationAndFilters(params: {
    stationId: string;
    noticeType?: NoticeType;
    fromDate?: Date;
    toDate?: Date;
  }): Promise<NotificationRecord[]> {
    const state = getNotificationState();
    const results: NotificationRecord[] = [];

    for (const record of state.notificationsById.values()) {
      if (record.stationId !== params.stationId) continue;
      if (params.noticeType && record.noticeType !== params.noticeType) continue;
      if (params.fromDate && record.createdAt.getTime() < params.fromDate.getTime()) {
        continue;
      }
      if (params.toDate && record.createdAt.getTime() > params.toDate.getTime()) {
        continue;
      }
      results.push({ ...record });
    }

    results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return results;
  }
}
