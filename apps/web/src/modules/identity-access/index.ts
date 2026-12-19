import { z } from "zod";
import { AppError } from "@/lib/errors";
import { AuthService, type BootstrapUserInput } from "./service";
import {
  assignRoleInputSchema,
  authenticateUserInputSchema,
  authorizeActionInputSchema,
  createUserInputSchema,
  getUserSummaryInputSchema,
  revokeSessionInputSchema,
  updateAccountStatusInputSchema,
  verifySessionInputSchema,
  type AssignRoleInput,
  type AuthenticateUserInput,
  type AuthorizationResult,
  type AuthorizeActionInput,
  type AuthSessionResult,
  type CreateUserInput,
  type GetUserSummaryInput,
  type RevokedSessionSummary,
  type RevokeSessionInput,
  type UpdateAccountStatusInput,
  type UserSummary,
  type VerifiedIdentity,
  type VerifySessionInput,
} from "./types";

function parseInput<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.infer<T> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(
      "INVALID_INPUT",
      "Input validation failed.",
      400,
      { issues: parsed.error.issues },
    );
  }
  return parsed.data;
}

export class AuthController {
  constructor(private readonly service: AuthService = new AuthService()) {}

  async authenticateUser(
    input: AuthenticateUserInput,
    now?: Date,
  ): Promise<AuthSessionResult> {
    const data = parseInput(authenticateUserInputSchema, input);
    return this.service.login(data, now);
  }

  async verifySession(
    input: VerifySessionInput | string,
    now?: Date,
  ): Promise<VerifiedIdentity> {
    const raw = typeof input === "string" ? { sessionToken: input } : input;
    const data = parseInput(verifySessionInputSchema, raw);
    return this.service.validateSession(data.sessionToken, now);
  }

  async authorizeAction(
    input: AuthorizeActionInput,
    now?: Date,
  ): Promise<AuthorizationResult> {
    const data = parseInput(authorizeActionInputSchema, input);
    return this.service.checkAuthorization(data, now);
  }

  async revokeSession(
    input: RevokeSessionInput | string,
    now?: Date,
  ): Promise<RevokedSessionSummary> {
    const raw = typeof input === "string" ? { sessionToken: input } : input;
    const data = parseInput(revokeSessionInputSchema, raw);
    return this.service.logout(data.sessionToken, now);
  }

  async createUser(
    input: CreateUserInput,
    now?: Date,
  ): Promise<UserSummary> {
    const data = parseInput(createUserInputSchema, input);
    return this.service.registerUser(data, now);
  }

  async assignRole(
    input: AssignRoleInput,
    now?: Date,
  ): Promise<UserSummary> {
    const data = parseInput(assignRoleInputSchema, input);
    return this.service.updateUserRoleAndStations(data, now);
  }

  async updateAccountStatus(
    input: UpdateAccountStatusInput,
    now?: Date,
  ): Promise<UserSummary> {
    const data = parseInput(updateAccountStatusInputSchema, input);
    return this.service.changeAccountStatus(data, now);
  }

  async getUserSummary(
    input: GetUserSummaryInput | string,
  ): Promise<UserSummary> {
    const raw = typeof input === "string" ? { userId: input } : input;
    const data = parseInput(getUserSummaryInputSchema, raw);
    return this.service.fetchUserSummary(data.userId);
  }

  async listUsers(): Promise<UserSummary[]> {
    return this.service.listAllUsers();
  }

  async bootstrapSeedUser(
    input: BootstrapUserInput,
    now?: Date,
  ): Promise<UserSummary> {
    return this.service.bootstrapUser(input, now);
  }
}

const defaultController = new AuthController();

export const authenticateUser = (
  input: AuthenticateUserInput,
  now?: Date,
): Promise<AuthSessionResult> => defaultController.authenticateUser(input, now);

export const verifySession = (
  input: VerifySessionInput | string,
  now?: Date,
): Promise<VerifiedIdentity> => defaultController.verifySession(input, now);

export const authorizeAction = (
  input: AuthorizeActionInput,
  now?: Date,
): Promise<AuthorizationResult> => defaultController.authorizeAction(input, now);

export const revokeSession = (
  input: RevokeSessionInput | string,
  now?: Date,
): Promise<RevokedSessionSummary> => defaultController.revokeSession(input, now);

export const createUser = (
  input: CreateUserInput,
  now?: Date,
): Promise<UserSummary> => defaultController.createUser(input, now);

export const assignRole = (
  input: AssignRoleInput,
  now?: Date,
): Promise<UserSummary> => defaultController.assignRole(input, now);

export const updateAccountStatus = (
  input: UpdateAccountStatusInput,
  now?: Date,
): Promise<UserSummary> =>
  defaultController.updateAccountStatus(input, now);

export const getUserSummary = (
  input: GetUserSummaryInput | string,
): Promise<UserSummary> => defaultController.getUserSummary(input);

export const listUsers = (): Promise<UserSummary[]> =>
  defaultController.listUsers();

export const bootstrapSeedUser = (
  input: BootstrapUserInput,
  now?: Date,
): Promise<UserSummary> => defaultController.bootstrapSeedUser(input, now);

export { RolePolicyEvaluator } from "./policy";
export {
  InMemorySessionStore,
  InMemoryUserRepository,
  resetIdentityStore,
  type ISessionStore,
  type IUserRepository,
} from "./repository";
export { AuthService, type BootstrapUserInput } from "./service";
export * from "./types";
