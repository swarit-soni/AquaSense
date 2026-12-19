import crypto from "node:crypto";
import { and, count, eq, inArray } from "drizzle-orm";
import { getDb, authSessions, stationAssignments, userAccounts } from "@/db";
import { AccountStatus, SessionStatus, type UserRole } from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type { ISessionStore, IUserRepository } from "./repository";
import type { AuthSessionRecord, UserAccountRecord } from "./types";

function mapUserRow(row: typeof userAccounts.$inferSelect): UserAccountRecord {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    phoneNumber: row.phoneNumber,
    passwordHash: row.passwordHash,
    role: row.role as UserRole,
    status: row.status as AccountStatus,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapSessionRow(row: typeof authSessions.$inferSelect): AuthSessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    sessionToken: row.sessionToken,
    status: row.status as SessionStatus,
    issuedAt: row.issuedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

export class DrizzleUserRepository implements IUserRepository {
  async saveUser(user: UserAccountRecord): Promise<UserAccountRecord> {
    const db = getDb();
    const normalizedEmail = user.email.trim().toLowerCase();

    const existingByEmail = await db
      .select({ id: userAccounts.id })
      .from(userAccounts)
      .where(eq(userAccounts.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0 && existingByEmail[0].id !== user.id) {
      throw new AppError(
        "EMAIL_ALREADY_EXISTS",
        `An account with email '${normalizedEmail}' already exists.`,
        409,
      );
    }

    const [saved] = await db
      .insert(userAccounts)
      .values({
        id: user.id,
        fullName: user.fullName,
        email: normalizedEmail,
        phoneNumber: user.phoneNumber,
        passwordHash: user.passwordHash,
        role: user.role,
        status: user.status,
        failedLoginAttempts: user.failedLoginAttempts,
        lockedUntil: user.lockedUntil,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      .onConflictDoUpdate({
        target: userAccounts.id,
        set: {
          fullName: user.fullName,
          email: normalizedEmail,
          phoneNumber: user.phoneNumber,
          passwordHash: user.passwordHash,
          role: user.role,
          status: user.status,
          failedLoginAttempts: user.failedLoginAttempts,
          lockedUntil: user.lockedUntil,
          updatedAt: user.updatedAt,
        },
      })
      .returning();

    return mapUserRow(saved);
  }

  async findById(userId: string): Promise<UserAccountRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(userAccounts)
      .where(eq(userAccounts.id, userId))
      .limit(1);
    return row ? mapUserRow(row) : null;
  }

  async findByEmail(email: string): Promise<UserAccountRecord | null> {
    const db = getDb();
    const normalized = email.trim().toLowerCase();
    const [row] = await db
      .select()
      .from(userAccounts)
      .where(eq(userAccounts.email, normalized))
      .limit(1);
    return row ? mapUserRow(row) : null;
  }

  async listAll(): Promise<UserAccountRecord[]> {
    const db = getDb();
    const rows = await db.select().from(userAccounts);
    return rows.map(mapUserRow);
  }

  async countActiveByRole(role: UserRole): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ value: count() })
      .from(userAccounts)
      .where(
        and(
          eq(userAccounts.role, role),
          eq(userAccounts.status, AccountStatus.ACTIVE),
        ),
      );
    return Number(row?.value ?? 0);
  }

  async replaceStationAssignments(
    userId: string,
    stationIds: readonly string[],
    assignedByUserId: string,
  ): Promise<string[]> {
    const db = getDb();
    const uniqueTarget = Array.from(new Set(stationIds));
    const targetSet = new Set(uniqueTarget);
    const now = new Date();

    const activeRows = await db
      .select()
      .from(stationAssignments)
      .where(
        and(
          eq(stationAssignments.userId, userId),
          eq(stationAssignments.isActive, true),
        ),
      );

    const toDeactivateIds: string[] = [];
    const currentlyActiveStations = new Set<string>();

    for (const row of activeRows) {
      if (!targetSet.has(row.stationId)) {
        toDeactivateIds.push(row.id);
      } else {
        currentlyActiveStations.add(row.stationId);
      }
    }

    if (toDeactivateIds.length > 0) {
      await db
        .update(stationAssignments)
        .set({ isActive: false })
        .where(inArray(stationAssignments.id, toDeactivateIds));
    }

    const toInsert = uniqueTarget
      .filter((stationId) => !currentlyActiveStations.has(stationId))
      .map((stationId) => ({
        id: crypto.randomUUID(),
        userId,
        stationId,
        assignedByUserId,
        assignedAt: now,
        isActive: true,
      }));

    if (toInsert.length > 0) {
      await db.insert(stationAssignments).values(toInsert);
    }

    return uniqueTarget;
  }

  async findActiveStationsByUser(userId: string): Promise<string[]> {
    const db = getDb();
    const rows = await db
      .select({ stationId: stationAssignments.stationId })
      .from(stationAssignments)
      .where(
        and(
          eq(stationAssignments.userId, userId),
          eq(stationAssignments.isActive, true),
        ),
      );
    return rows.map((r) => r.stationId);
  }
}

export class DrizzleSessionStore implements ISessionStore {
  async saveSession(session: AuthSessionRecord): Promise<AuthSessionRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(authSessions)
      .values({
        id: session.id,
        userId: session.userId,
        sessionToken: session.sessionToken,
        status: session.status,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
        revokedAt: session.revokedAt,
      })
      .onConflictDoUpdate({
        target: authSessions.id,
        set: {
          status: session.status,
          expiresAt: session.expiresAt,
          revokedAt: session.revokedAt,
        },
      })
      .returning();

    return mapSessionRow(saved);
  }

  async findByToken(sessionToken: string): Promise<AuthSessionRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(authSessions)
      .where(eq(authSessions.sessionToken, sessionToken))
      .limit(1);
    return row ? mapSessionRow(row) : null;
  }

  async markRevoked(
    sessionId: string,
    revokedAt: Date,
  ): Promise<AuthSessionRecord | null> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(authSessions)
      .where(eq(authSessions.id, sessionId))
      .limit(1);
    if (!existing) return null;

    const [updated] = await db
      .update(authSessions)
      .set({
        status: SessionStatus.REVOKED,
        revokedAt: existing.revokedAt ?? revokedAt,
      })
      .where(eq(authSessions.id, sessionId))
      .returning();

    return updated ? mapSessionRow(updated) : null;
  }

  async markExpired(sessionId: string): Promise<AuthSessionRecord | null> {
    const db = getDb();
    const [updated] = await db
      .update(authSessions)
      .set({ status: SessionStatus.EXPIRED })
      .where(eq(authSessions.id, sessionId))
      .returning();
    return updated ? mapSessionRow(updated) : null;
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<number> {
    const db = getDb();
    const updated = await db
      .update(authSessions)
      .set({
        status: SessionStatus.REVOKED,
        revokedAt,
      })
      .where(
        and(
          eq(authSessions.userId, userId),
          eq(authSessions.status, SessionStatus.ACTIVE),
        ),
      )
      .returning({ id: authSessions.id });
    return updated.length;
  }
}
