import crypto from "node:crypto";
import { AccountStatus, SessionStatus, type UserRole } from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  AuthSessionRecord,
  StationAssignmentRecord,
  UserAccountRecord,
} from "./types";

// ---------------------------------------------------------------------------
// Repository Interfaces (ready for Drizzle PostgreSQL swap)
// ---------------------------------------------------------------------------

export interface IUserRepository {
  saveUser(user: UserAccountRecord): Promise<UserAccountRecord>;
  findById(userId: string): Promise<UserAccountRecord | null>;
  findByEmail(email: string): Promise<UserAccountRecord | null>;
  listAll(): Promise<UserAccountRecord[]>;
  countActiveByRole(role: UserRole): Promise<number>;
  replaceStationAssignments(
    userId: string,
    stationIds: readonly string[],
    assignedByUserId: string,
  ): Promise<string[]>;
  findActiveStationsByUser(userId: string): Promise<string[]>;
}

export interface ISessionStore {
  saveSession(session: AuthSessionRecord): Promise<AuthSessionRecord>;
  findByToken(sessionToken: string): Promise<AuthSessionRecord | null>;
  markRevoked(sessionId: string, revokedAt: Date): Promise<AuthSessionRecord | null>;
  markExpired(sessionId: string): Promise<AuthSessionRecord | null>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<number>;
}

// ---------------------------------------------------------------------------
// Global Singleton In-Memory Store
// ---------------------------------------------------------------------------

interface IdentityMemoryState {
  usersById: Map<string, UserAccountRecord>;
  userIdByEmail: Map<string, string>;
  stationAssignments: StationAssignmentRecord[];
  sessionsById: Map<string, AuthSessionRecord>;
  sessionIdByToken: Map<string, string>;
}

declare global {
  // eslint-disable-next-line no-var
  var __aquasenseIdentityStore: IdentityMemoryState | undefined;
}

function getIdentityState(): IdentityMemoryState {
  if (!globalThis.__aquasenseIdentityStore) {
    globalThis.__aquasenseIdentityStore = {
      usersById: new Map(),
      userIdByEmail: new Map(),
      stationAssignments: [],
      sessionsById: new Map(),
      sessionIdByToken: new Map(),
    };
  }
  return globalThis.__aquasenseIdentityStore;
}

export function resetIdentityStore(): void {
  globalThis.__aquasenseIdentityStore = {
    usersById: new Map(),
    userIdByEmail: new Map(),
    stationAssignments: [],
    sessionsById: new Map(),
    sessionIdByToken: new Map(),
  };
}

// ---------------------------------------------------------------------------
// In-Memory Implementations
// ---------------------------------------------------------------------------

export class InMemoryUserRepository implements IUserRepository {
  async saveUser(user: UserAccountRecord): Promise<UserAccountRecord> {
    const state = getIdentityState();
    const normalizedEmail = user.email.trim().toLowerCase();
    const existingOwnerId = state.userIdByEmail.get(normalizedEmail);

    if (existingOwnerId && existingOwnerId !== user.id) {
      throw new AppError(
        "EMAIL_ALREADY_EXISTS",
        `An account with email '${normalizedEmail}' already exists.`,
        409,
      );
    }

    const existingUser = state.usersById.get(user.id);
    if (existingUser && existingUser.email !== normalizedEmail) {
      state.userIdByEmail.delete(existingUser.email);
    }

    const record: UserAccountRecord = {
      ...user,
      email: normalizedEmail,
    };

    state.usersById.set(record.id, record);
    state.userIdByEmail.set(record.email, record.id);
    return { ...record };
  }

  async findById(userId: string): Promise<UserAccountRecord | null> {
    const record = getIdentityState().usersById.get(userId);
    return record ? { ...record } : null;
  }

  async findByEmail(email: string): Promise<UserAccountRecord | null> {
    const state = getIdentityState();
    const normalized = email.trim().toLowerCase();
    const userId = state.userIdByEmail.get(normalized);
    if (!userId) return null;
    const record = state.usersById.get(userId);
    return record ? { ...record } : null;
  }

  async listAll(): Promise<UserAccountRecord[]> {
    return Array.from(getIdentityState().usersById.values()).map((u) => ({
      ...u,
    }));
  }

  async countActiveByRole(role: UserRole): Promise<number> {
    let count = 0;
    for (const user of getIdentityState().usersById.values()) {
      if (user.role === role && user.status === AccountStatus.ACTIVE) {
        count += 1;
      }
    }
    return count;
  }

  async replaceStationAssignments(
    userId: string,
    stationIds: readonly string[],
    assignedByUserId: string,
  ): Promise<string[]> {
    const state = getIdentityState();
    const uniqueTarget = Array.from(new Set(stationIds));
    const targetSet = new Set(uniqueTarget);
    const now = new Date();

    const currentlyActive = new Set<string>();
    for (const assignment of state.stationAssignments) {
      if (assignment.userId === userId && assignment.isActive) {
        if (!targetSet.has(assignment.stationId)) {
          assignment.isActive = false;
        } else {
          currentlyActive.add(assignment.stationId);
        }
      }
    }

    for (const stationId of uniqueTarget) {
      if (!currentlyActive.has(stationId)) {
        state.stationAssignments.push({
          id: crypto.randomUUID(),
          userId,
          stationId,
          assignedByUserId,
          assignedAt: now,
          isActive: true,
        });
      }
    }

    return uniqueTarget;
  }

  async findActiveStationsByUser(userId: string): Promise<string[]> {
    const state = getIdentityState();
    const stationIds: string[] = [];
    for (const assignment of state.stationAssignments) {
      if (assignment.userId === userId && assignment.isActive) {
        stationIds.push(assignment.stationId);
      }
    }
    return stationIds;
  }
}

export class InMemorySessionStore implements ISessionStore {
  async saveSession(session: AuthSessionRecord): Promise<AuthSessionRecord> {
    const state = getIdentityState();
    const record = { ...session };
    state.sessionsById.set(record.id, record);
    state.sessionIdByToken.set(record.sessionToken, record.id);
    return { ...record };
  }

  async findByToken(sessionToken: string): Promise<AuthSessionRecord | null> {
    const state = getIdentityState();
    const sessionId = state.sessionIdByToken.get(sessionToken);
    if (!sessionId) return null;
    const record = state.sessionsById.get(sessionId);
    return record ? { ...record } : null;
  }

  async markRevoked(
    sessionId: string,
    revokedAt: Date,
  ): Promise<AuthSessionRecord | null> {
    const state = getIdentityState();
    const record = state.sessionsById.get(sessionId);
    if (!record) return null;
    record.status = SessionStatus.REVOKED;
    record.revokedAt = record.revokedAt ?? revokedAt;
    return { ...record };
  }

  async markExpired(sessionId: string): Promise<AuthSessionRecord | null> {
    const state = getIdentityState();
    const record = state.sessionsById.get(sessionId);
    if (!record) return null;
    record.status = SessionStatus.EXPIRED;
    return { ...record };
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<number> {
    const state = getIdentityState();
    let count = 0;
    for (const session of state.sessionsById.values()) {
      if (session.userId === userId && session.status === SessionStatus.ACTIVE) {
        session.status = SessionStatus.REVOKED;
        session.revokedAt = revokedAt;
        count += 1;
      }
    }
    return count;
  }
}
