import { z } from "zod";
import {
  ACCOUNT_STATUS_VALUES,
  ACTION_TYPE_VALUES,
  SESSION_STATUS_VALUES,
  USER_ROLE_VALUES,
  type AccountStatus,
  type ActionType,
  type SessionStatus,
  type UserRole,
} from "@/lib/enums";

// ---------------------------------------------------------------------------
// Domain Records
// ---------------------------------------------------------------------------

export interface UserAccountRecord {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  passwordHash: string;
  role: UserRole;
  status: AccountStatus;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StationAssignmentRecord {
  id: string;
  userId: string;
  stationId: string;
  assignedByUserId: string;
  assignedAt: Date;
  isActive: boolean;
}

export interface AuthSessionRecord {
  id: string;
  userId: string;
  sessionToken: string;
  status: SessionStatus;
  issuedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

// ---------------------------------------------------------------------------
// Output DTOs (LLD Section 3)
// ---------------------------------------------------------------------------

export interface UserSummary {
  userId: string;
  fullName: string;
  email: string;
  phoneNumber: string | null;
  role: UserRole;
  status: AccountStatus;
  assignedStationIds: string[];
}

export interface AuthSessionResult {
  sessionToken: string;
  expiresAt: Date;
  user: UserSummary;
}

export interface VerifiedIdentity {
  sessionId: string;
  userId: string;
  role: UserRole;
  status: AccountStatus;
  assignedStationIds: string[];
  expiresAt: Date;
}

export interface AuthorizationResult {
  allowed: true;
  userId: string;
  role: UserRole;
  assignedStationIds: string[];
}

export interface RevokedSessionSummary {
  sessionId: string;
  status: "REVOKED";
  revokedAt: Date;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();

export const authenticateUserInputSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});
export type AuthenticateUserInput = z.infer<typeof authenticateUserInputSchema>;

export const verifySessionInputSchema = z.object({
  sessionToken: z.string().trim().min(1),
});
export type VerifySessionInput = z.infer<typeof verifySessionInputSchema>;

export const authorizeActionInputSchema = z.object({
  sessionToken: z.string().trim().min(1),
  action: z.enum(ACTION_TYPE_VALUES),
  stationId: uuidSchema.optional(),
});
export type AuthorizeActionInput = z.infer<typeof authorizeActionInputSchema>;

export const revokeSessionInputSchema = z.object({
  sessionToken: z.string().trim().min(1),
});
export type RevokeSessionInput = z.infer<typeof revokeSessionInputSchema>;

export const createUserInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  fullName: z.string().trim().min(1).max(200),
  email: z.string().trim().email(),
  phoneNumber: z.string().trim().min(5).max(32).optional().nullable(),
  initialPassword: z.string().min(6).max(200),
  role: z.enum(USER_ROLE_VALUES),
  assignedStationIds: z.array(uuidSchema).optional(),
});
export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const assignRoleInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  targetUserId: uuidSchema,
  newRole: z.enum(USER_ROLE_VALUES),
  assignedStationIds: z.array(uuidSchema).optional(),
});
export type AssignRoleInput = z.infer<typeof assignRoleInputSchema>;

export const updateAccountStatusInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  targetUserId: uuidSchema,
  status: z.enum(["ACTIVE", "DISABLED"] as const),
});
export type UpdateAccountStatusInput = z.infer<
  typeof updateAccountStatusInputSchema
>;

export const getUserSummaryInputSchema = z.object({
  userId: uuidSchema,
});
export type GetUserSummaryInput = z.infer<typeof getUserSummaryInputSchema>;

export type { AccountStatus, ActionType, SessionStatus, UserRole };
export { ACCOUNT_STATUS_VALUES, ACTION_TYPE_VALUES, SESSION_STATUS_VALUES, USER_ROLE_VALUES };
