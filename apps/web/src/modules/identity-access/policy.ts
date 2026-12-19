import { ActionType, UserRole } from "@/lib/enums";
import { AppError } from "@/lib/errors";

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<ActionType>> = {
  [UserRole.PLANT_OPERATOR]: new Set<ActionType>([
    ActionType.VIEW_INTERNAL_TELEMETRY,
    ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
    ActionType.REQUEST_LAB_VERIFICATION,
  ]),
  [UserRole.LAB_TECHNICIAN]: new Set<ActionType>([
    ActionType.VIEW_INTERNAL_TELEMETRY,
    ActionType.RECORD_LAB_OUTCOME,
  ]),
  [UserRole.WATER_MANAGER]: new Set<ActionType>([
    ActionType.VIEW_INTERNAL_TELEMETRY,
    ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
    ActionType.REQUEST_LAB_VERIFICATION,
    ActionType.VIEW_ANALYTICS_AND_EXPORT,
  ]),
  [UserRole.SYSTEM_ADMIN]: new Set<ActionType>([
    ActionType.MANAGE_USERS_AND_ROLES,
    ActionType.MANAGE_STATIONS,
    ActionType.CONFIGURE_ALERT_ROUTING,
    ActionType.VIEW_INTERNAL_TELEMETRY,
    ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
    ActionType.REQUEST_LAB_VERIFICATION,
    ActionType.VIEW_ANALYTICS_AND_EXPORT,
  ]),
};

const OPERATOR_STATION_SCOPED_ACTIONS: ReadonlySet<ActionType> =
  new Set<ActionType>([
    ActionType.VIEW_INTERNAL_TELEMETRY,
    ActionType.ACKNOWLEDGE_AND_ACT_ON_ALERT,
    ActionType.REQUEST_LAB_VERIFICATION,
  ]);

export class RolePolicyEvaluator {
  /**
   * Returns true if the given role must hold an active StationAssignment for
   * the target stationId in order to execute the requested action.
   */
  static requiresStationScope(role: UserRole, action: ActionType): boolean {
    if (role !== UserRole.PLANT_OPERATOR) {
      return false;
    }
    return OPERATOR_STATION_SCOPED_ACTIONS.has(action);
  }

  /**
   * Evaluates whether a user with `role` and `assignedStationIds` may perform
   * `action` (optionally scoped to `stationId`). Throws named AppErrors on denial.
   */
  static evaluatePermission(
    role: UserRole,
    action: ActionType,
    stationId: string | undefined,
    assignedStationIds: readonly string[],
  ): void {
    const allowedActions = ROLE_PERMISSIONS[role];
    if (!allowedActions || !allowedActions.has(action)) {
      throw new AppError(
        "FORBIDDEN_ROLE",
        `Role '${role}' is not permitted to perform action '${action}'.`,
        403,
        { role, action },
      );
    }

    if (RolePolicyEvaluator.requiresStationScope(role, action)) {
      if (!stationId) {
        throw new AppError(
          "INVALID_INPUT",
          `A stationId is required when role '${role}' performs '${action}'.`,
          400,
          { role, action },
        );
      }

      if (!assignedStationIds.includes(stationId)) {
        throw new AppError(
          "STATION_ACCESS_DENIED",
          `User with role '${role}' does not have active access to station '${stationId}'.`,
          403,
          { role, action, stationId },
        );
      }
    }
  }
}
