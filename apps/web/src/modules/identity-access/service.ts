import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  AccountStatus,
  ActionType,
  SessionStatus,
  UserRole,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError } from "@/lib/errors";
import {
  isSupabaseAuthConfigured,
  looksLikeJwt,
  verifySupabaseAccessToken,
} from "@/lib/supabase";
import {
  DrizzleSessionStore,
  DrizzleUserRepository,
} from "./drizzle-repository";
import { RolePolicyEvaluator } from "./policy";
import {
  InMemorySessionStore,
  InMemoryUserRepository,
  type ISessionStore,
  type IUserRepository,
} from "./repository";
import type {
  AssignRoleInput,
  AuthenticateUserInput,
  AuthorizationResult,
  AuthorizeActionInput,
  AuthSessionResult,
  CreateUserInput,
  RevokedSessionSummary,
  UpdateAccountStatusInput,
  UserAccountRecord,
  UserSummary,
  VerifiedIdentity,
} from "./types";

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const BCRYPT_ROUNDS = 8;

export interface BootstrapUserInput {
  id?: string;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  password: string;
  role: UserRole;
  assignedStationIds?: string[];
  status?: AccountStatus;
}

export class AuthService {
  constructor(
    private readonly userRepo: IUserRepository = isDatabaseConfigured()
      ? new DrizzleUserRepository()
      : new InMemoryUserRepository(),
    private readonly sessionStore: ISessionStore = isDatabaseConfigured()
      ? new DrizzleSessionStore()
      : new InMemorySessionStore(),
    private readonly sessionTtlMs: number = DEFAULT_SESSION_TTL_MS,
  ) {}

  private async toUserSummary(user: UserAccountRecord): Promise<UserSummary> {
    const assignedStationIds = await this.userRepo.findActiveStationsByUser(
      user.id,
    );
    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phoneNumber: user.phoneNumber,
      role: user.role,
      status: user.status,
      assignedStationIds,
    };
  }

  async login(
    input: AuthenticateUserInput,
    now: Date = new Date(),
  ): Promise<AuthSessionResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.userRepo.findByEmail(normalizedEmail);

    if (!user) {
      throw new AppError(
        "INVALID_CREDENTIALS",
        "Invalid email or password.",
        401,
      );
    }

    if (user.status === AccountStatus.DISABLED) {
      throw new AppError(
        "ACCOUNT_DISABLED",
        "This user account has been disabled.",
        403,
      );
    }

    if (user.status === AccountStatus.LOCKED) {
      if (user.lockedUntil && now.getTime() < user.lockedUntil.getTime()) {
        throw new AppError(
          "ACCOUNT_LOCKED",
          "Account is temporarily locked due to repeated failed login attempts.",
          423,
          { lockedUntil: user.lockedUntil.toISOString() },
        );
      }
    }

    const passwordMatches = await bcrypt.compare(
      input.password,
      user.passwordHash,
    );

    if (!passwordMatches) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
      const updatedUser: UserAccountRecord = {
        ...user,
        failedLoginAttempts: nextAttempts,
        status: shouldLock ? AccountStatus.LOCKED : user.status,
        lockedUntil: shouldLock
          ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
          : user.lockedUntil,
        updatedAt: now,
      };
      await this.userRepo.saveUser(updatedUser);

      if (shouldLock) {
        throw new AppError(
          "ACCOUNT_LOCKED",
          "Account has been locked due to repeated failed login attempts.",
          423,
          { lockedUntil: updatedUser.lockedUntil?.toISOString() },
        );
      }

      throw new AppError(
        "INVALID_CREDENTIALS",
        "Invalid email or password.",
        401,
      );
    }

    // Successful authentication: reset failure counters and restore ACTIVE if cooldown passed
    let liveUser = user;
    if (
      user.failedLoginAttempts > 0 ||
      user.status === AccountStatus.LOCKED ||
      user.lockedUntil !== null
    ) {
      liveUser = await this.userRepo.saveUser({
        ...user,
        failedLoginAttempts: 0,
        status: AccountStatus.ACTIVE,
        lockedUntil: null,
        updatedAt: now,
      });
    }

    const sessionToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(now.getTime() + this.sessionTtlMs);

    await this.sessionStore.saveSession({
      id: crypto.randomUUID(),
      userId: liveUser.id,
      sessionToken,
      status: SessionStatus.ACTIVE,
      issuedAt: now,
      expiresAt,
      revokedAt: null,
    });

    const userSummary = await this.toUserSummary(liveUser);
    return {
      sessionToken,
      expiresAt,
      user: userSummary,
    };
  }

  async validateSession(
    sessionToken: string,
    now: Date = new Date(),
  ): Promise<VerifiedIdentity> {
    const session = await this.sessionStore.findByToken(sessionToken);
    if (!session) {
      // Fallback: verify as a Supabase Auth JWT when Supabase Auth is configured.
      // Authorization always comes from our `user_accounts` + `station_assignments`
      // tables (never from client-editable JWT `user_metadata`).
      if (isSupabaseAuthConfigured() && looksLikeJwt(sessionToken)) {
        const supabaseUser = await verifySupabaseAccessToken(sessionToken);
        if (supabaseUser) {
          const mappedUser =
            (await this.userRepo.findById(supabaseUser.id)) ??
            (await this.userRepo.findByEmail(supabaseUser.email));

          if (!mappedUser) {
            throw new AppError(
              "ACCOUNT_DISABLED",
              "Authenticated Supabase user is not provisioned in AquaSense.",
              403,
            );
          }

          if (mappedUser.status !== AccountStatus.ACTIVE) {
            throw new AppError(
              "ACCOUNT_DISABLED",
              "Associated user account is not active.",
              403,
            );
          }

          const assignedStationIds =
            await this.userRepo.findActiveStationsByUser(mappedUser.id);

          return {
            sessionId: `supabase-jwt:${supabaseUser.id}`,
            userId: mappedUser.id,
            role: mappedUser.role,
            status: mappedUser.status,
            assignedStationIds,
            expiresAt: supabaseUser.expiresAt,
          };
        }
      }

      throw new AppError("SESSION_NOT_FOUND", "Session was not found.", 401);
    }

    if (session.status === SessionStatus.REVOKED) {
      throw new AppError(
        "SESSION_REVOKED",
        "Session has been revoked.",
        401,
      );
    }

    if (
      session.status === SessionStatus.EXPIRED ||
      now.getTime() > session.expiresAt.getTime()
    ) {
      if (session.status !== SessionStatus.EXPIRED) {
        await this.sessionStore.markExpired(session.id);
      }
      throw new AppError("SESSION_EXPIRED", "Session has expired.", 401);
    }

    const user = await this.userRepo.findById(session.userId);
    if (!user || user.status !== AccountStatus.ACTIVE) {
      throw new AppError(
        "ACCOUNT_DISABLED",
        "Associated user account is not active.",
        403,
      );
    }

    const assignedStationIds = await this.userRepo.findActiveStationsByUser(
      user.id,
    );

    return {
      sessionId: session.id,
      userId: user.id,
      role: user.role,
      status: user.status,
      assignedStationIds,
      expiresAt: session.expiresAt,
    };
  }

  async checkAuthorization(
    input: AuthorizeActionInput,
    now: Date = new Date(),
  ): Promise<AuthorizationResult> {
    const identity = await this.validateSession(input.sessionToken, now);

    RolePolicyEvaluator.evaluatePermission(
      identity.role,
      input.action,
      input.stationId,
      identity.assignedStationIds,
    );

    return {
      allowed: true,
      userId: identity.userId,
      role: identity.role,
      assignedStationIds: identity.assignedStationIds,
    };
  }

  async logout(
    sessionToken: string,
    now: Date = new Date(),
  ): Promise<RevokedSessionSummary> {
    const session = await this.sessionStore.findByToken(sessionToken);
    if (!session) {
      throw new AppError("SESSION_NOT_FOUND", "Session was not found.", 404);
    }

    if (session.status === SessionStatus.REVOKED && session.revokedAt) {
      return {
        sessionId: session.id,
        status: "REVOKED",
        revokedAt: session.revokedAt,
      };
    }

    const revoked = await this.sessionStore.markRevoked(session.id, now);
    return {
      sessionId: session.id,
      status: "REVOKED",
      revokedAt: revoked?.revokedAt ?? now,
    };
  }

  async registerUser(
    input: CreateUserInput,
    now: Date = new Date(),
  ): Promise<UserSummary> {
    const actor = await this.checkAuthorization(
      {
        sessionToken: input.actorSessionToken,
        action: ActionType.MANAGE_USERS_AND_ROLES,
      },
      now,
    );

    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail(normalizedEmail);
    if (existing) {
      throw new AppError(
        "EMAIL_ALREADY_EXISTS",
        `An account with email '${normalizedEmail}' already exists.`,
        409,
      );
    }

    const passwordHash = await bcrypt.hash(input.initialPassword, BCRYPT_ROUNDS);
    const userId = crypto.randomUUID();

    const saved = await this.userRepo.saveUser({
      id: userId,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phoneNumber: input.phoneNumber ?? null,
      passwordHash,
      role: input.role,
      status: AccountStatus.ACTIVE,
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now,
      updatedAt: now,
    });

    if (input.assignedStationIds && input.assignedStationIds.length > 0) {
      await this.userRepo.replaceStationAssignments(
        saved.id,
        input.assignedStationIds,
        actor.userId,
      );
    }

    return this.toUserSummary(saved);
  }

  async updateUserRoleAndStations(
    input: AssignRoleInput,
    now: Date = new Date(),
  ): Promise<UserSummary> {
    const actor = await this.checkAuthorization(
      {
        sessionToken: input.actorSessionToken,
        action: ActionType.MANAGE_USERS_AND_ROLES,
      },
      now,
    );

    const targetUser = await this.userRepo.findById(input.targetUserId);
    if (!targetUser) {
      throw new AppError(
        "USER_NOT_FOUND",
        `User '${input.targetUserId}' was not found.`,
        404,
      );
    }

    if (
      targetUser.role === UserRole.SYSTEM_ADMIN &&
      targetUser.status === AccountStatus.ACTIVE &&
      input.newRole !== UserRole.SYSTEM_ADMIN
    ) {
      const activeAdmins = await this.userRepo.countActiveByRole(
        UserRole.SYSTEM_ADMIN,
      );
      if (activeAdmins <= 1) {
        throw new AppError(
          "LAST_ADMIN_PROTECTED",
          "Cannot demote the last active SYSTEM_ADMIN account.",
          409,
        );
      }
    }

    const updated = await this.userRepo.saveUser({
      ...targetUser,
      role: input.newRole,
      updatedAt: now,
    });

    if (input.assignedStationIds !== undefined) {
      await this.userRepo.replaceStationAssignments(
        updated.id,
        input.assignedStationIds,
        actor.userId,
      );
    }

    return this.toUserSummary(updated);
  }

  async changeAccountStatus(
    input: UpdateAccountStatusInput,
    now: Date = new Date(),
  ): Promise<UserSummary> {
    await this.checkAuthorization(
      {
        sessionToken: input.actorSessionToken,
        action: ActionType.MANAGE_USERS_AND_ROLES,
      },
      now,
    );

    const targetUser = await this.userRepo.findById(input.targetUserId);
    if (!targetUser) {
      throw new AppError(
        "USER_NOT_FOUND",
        `User '${input.targetUserId}' was not found.`,
        404,
      );
    }

    if (
      targetUser.role === UserRole.SYSTEM_ADMIN &&
      targetUser.status === AccountStatus.ACTIVE &&
      input.status === AccountStatus.DISABLED
    ) {
      const activeAdmins = await this.userRepo.countActiveByRole(
        UserRole.SYSTEM_ADMIN,
      );
      if (activeAdmins <= 1) {
        throw new AppError(
          "LAST_ADMIN_PROTECTED",
          "Cannot disable the last active SYSTEM_ADMIN account.",
          409,
        );
      }
    }

    const updated = await this.userRepo.saveUser({
      ...targetUser,
      status: input.status,
      failedLoginAttempts:
        input.status === AccountStatus.ACTIVE ? 0 : targetUser.failedLoginAttempts,
      lockedUntil:
        input.status === AccountStatus.ACTIVE ? null : targetUser.lockedUntil,
      updatedAt: now,
    });

    if (input.status === AccountStatus.DISABLED) {
      await this.sessionStore.revokeAllForUser(updated.id, now);
    }

    return this.toUserSummary(updated);
  }

  async fetchUserSummary(userId: string): Promise<UserSummary> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError(
        "USER_NOT_FOUND",
        `User '${userId}' was not found.`,
        404,
      );
    }
    return this.toUserSummary(user);
  }

  async listAllUsers(): Promise<UserSummary[]> {
    const users = await this.userRepo.listAll();
    return Promise.all(users.map((u) => this.toUserSummary(u)));
  }

  /**
   * Internal bootstrap helper for initial seeding (e.g. first SYSTEM_ADMIN).
   * Idempotent by normalized email.
   */
  async bootstrapUser(
    input: BootstrapUserInput,
    now: Date = new Date(),
  ): Promise<UserSummary> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail(normalizedEmail);
    if (existing) {
      return this.toUserSummary(existing);
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const userId = input.id ?? crypto.randomUUID();

    const saved = await this.userRepo.saveUser({
      id: userId,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phoneNumber: input.phoneNumber ?? null,
      passwordHash,
      role: input.role,
      status: input.status ?? AccountStatus.ACTIVE,
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdAt: now,
      updatedAt: now,
    });

    if (input.assignedStationIds && input.assignedStationIds.length > 0) {
      await this.userRepo.replaceStationAssignments(
        saved.id,
        input.assignedStationIds,
        saved.id,
      );
    }

    return this.toUserSummary(saved);
  }
}
