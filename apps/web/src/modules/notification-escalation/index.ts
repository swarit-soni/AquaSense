import { z } from "zod";
import { AppError } from "@/lib/errors";
import { NotificationService } from "./service";
import {
  configureStationRoutingInputSchema,
  getDispatchHistoryInputSchema,
  getStationRoutingInputSchema,
  sendContaminationAlertInputSchema,
  sendEscalationNoticeInputSchema,
  sendHardwareNoticeInputSchema,
  type ConfigureStationRoutingInput,
  type DeliveryAttemptSummary,
  type GetDispatchHistoryInput,
  type GetStationRoutingInput,
  type NotificationDispatchResult,
  type NotificationRecordSummary,
  type SendContaminationAlertInput,
  type SendEscalationNoticeInput,
  type SendHardwareNoticeInput,
  type StationRoutingRuleSummary,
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

export class NotificationController {
  constructor(
    private readonly service: NotificationService = new NotificationService(),
  ) {}

  async configureStationRouting(
    input: ConfigureStationRoutingInput,
  ): Promise<StationRoutingRuleSummary> {
    const data = parseInput(configureStationRoutingInputSchema, input);
    return this.service.upsertRoutingRule(data);
  }

  async getStationRouting(
    input: GetStationRoutingInput,
  ): Promise<StationRoutingRuleSummary> {
    const data = parseInput(getStationRoutingInputSchema, input);
    return this.service.fetchRoutingRule(data);
  }

  async sendContaminationAlert(
    input: SendContaminationAlertInput,
  ): Promise<NotificationDispatchResult> {
    const data = parseInput(sendContaminationAlertInputSchema, input);
    return this.service.dispatchContaminationAlert(data);
  }

  async sendEscalationNotice(
    input: SendEscalationNoticeInput,
  ): Promise<NotificationDispatchResult> {
    const data = parseInput(sendEscalationNoticeInputSchema, input);
    return this.service.dispatchEscalationNotice(data);
  }

  async sendHardwareNotice(
    input: SendHardwareNoticeInput,
  ): Promise<NotificationDispatchResult> {
    const data = parseInput(sendHardwareNoticeInputSchema, input);
    return this.service.dispatchHardwareNotice(data);
  }

  async getDispatchHistory(
    input: GetDispatchHistoryInput,
  ): Promise<NotificationRecordSummary[]> {
    const data = parseInput(getDispatchHistoryInputSchema, input);
    return this.service.fetchDispatchHistory(data);
  }

  async getDeliveryAttempts(
    notificationId: string,
  ): Promise<DeliveryAttemptSummary[]> {
    return this.service.fetchDeliveryAttempts(notificationId);
  }
}

const defaultController = new NotificationController();

export const configureStationRouting = (
  input: ConfigureStationRoutingInput,
): Promise<StationRoutingRuleSummary> =>
  defaultController.configureStationRouting(input);

export const getStationRouting = (
  input: GetStationRoutingInput,
): Promise<StationRoutingRuleSummary> =>
  defaultController.getStationRouting(input);

export const sendContaminationAlert = (
  input: SendContaminationAlertInput,
): Promise<NotificationDispatchResult> =>
  defaultController.sendContaminationAlert(input);

export const sendEscalationNotice = (
  input: SendEscalationNoticeInput,
): Promise<NotificationDispatchResult> =>
  defaultController.sendEscalationNotice(input);

export const sendHardwareNotice = (
  input: SendHardwareNoticeInput,
): Promise<NotificationDispatchResult> =>
  defaultController.sendHardwareNotice(input);

export const getDispatchHistory = (
  input: GetDispatchHistoryInput,
): Promise<NotificationRecordSummary[]> =>
  defaultController.getDispatchHistory(input);

export const getDeliveryAttempts = (
  notificationId: string,
): Promise<DeliveryAttemptSummary[]> =>
  defaultController.getDeliveryAttempts(notificationId);

export {
  ChannelDispatcher,
  getSandboxDeliveries,
  resetSandboxDeliveries,
  type ChannelDispatchOutcome,
  type ChannelTransportFn,
  type SandboxDeliveryEntry,
} from "./dispatcher";
export { MessageFormatter, type FormattedMessage } from "./formatter";
export {
  InMemoryNotificationLogRepository,
  InMemoryRoutingRuleRepository,
  resetNotificationStore,
  type INotificationLogRepository,
  type IRoutingRuleRepository,
  type RoutingRuleWithContacts,
} from "./repository";
export { NotificationService, type IdentityPort } from "./service";
export * from "./types";
