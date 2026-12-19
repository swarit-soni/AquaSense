import {
  DeliveryAttemptStatus,
  DeliveryChannel,
} from "@/lib/enums";
import type { UserSummary } from "@/modules/identity-access";

export interface ChannelDispatchOutcome {
  channel: DeliveryChannel;
  status: DeliveryAttemptStatus;
  attemptCount: number;
  failureReason: string | null;
  attemptedAt: Date;
}

export interface SandboxDeliveryEntry {
  recipientUserId: string;
  channel: DeliveryChannel;
  destination: string;
  subject: string;
  messageBody: string;
  sentAt: Date;
}

export type ChannelTransportFn = (params: {
  recipient: UserSummary;
  channel: DeliveryChannel;
  destination: string;
  subject: string;
  messageBody: string;
}) => Promise<void>;

declare global {
  // eslint-disable-next-line no-var
  var __aquasenseSandboxDeliveries: SandboxDeliveryEntry[] | undefined;
}

function getSandboxLog(): SandboxDeliveryEntry[] {
  if (!globalThis.__aquasenseSandboxDeliveries) {
    globalThis.__aquasenseSandboxDeliveries = [];
  }
  return globalThis.__aquasenseSandboxDeliveries;
}

export function getSandboxDeliveries(): SandboxDeliveryEntry[] {
  return [...getSandboxLog()];
}

export function resetSandboxDeliveries(): void {
  globalThis.__aquasenseSandboxDeliveries = [];
}

const defaultSandboxTransport: ChannelTransportFn = async ({
  recipient,
  channel,
  destination,
  subject,
  messageBody,
}) => {
  getSandboxLog().push({
    recipientUserId: recipient.userId,
    channel,
    destination,
    subject,
    messageBody,
    sentAt: new Date(),
  });
};

export class ChannelDispatcher {
  private readonly maxRetries: number;
  private readonly transport: ChannelTransportFn;

  constructor(options?: {
    maxRetries?: number;
    transport?: ChannelTransportFn;
  }) {
    this.maxRetries = options?.maxRetries ?? 2;
    this.transport = options?.transport ?? defaultSandboxTransport;
  }

  private resolveDestination(
    recipient: UserSummary,
    channel: DeliveryChannel,
  ): string | null {
    switch (channel) {
      case DeliveryChannel.IN_APP:
        return recipient.userId;
      case DeliveryChannel.EMAIL:
        return recipient.email ? recipient.email.trim() : null;
      case DeliveryChannel.SMS:
        return recipient.phoneNumber ? recipient.phoneNumber.trim() : null;
    }
  }

  async deliverToRecipient(params: {
    recipient: UserSummary;
    channel: DeliveryChannel;
    subject: string;
    messageBody: string;
  }): Promise<ChannelDispatchOutcome> {
    const destination = this.resolveDestination(
      params.recipient,
      params.channel,
    );
    if (!destination) {
      return {
        channel: params.channel,
        status: DeliveryAttemptStatus.SKIPPED_NO_CHANNEL_ADDRESS,
        attemptCount: 0,
        failureReason: `Recipient lacks a configured address for channel '${params.channel}'.`,
        attemptedAt: new Date(),
      };
    }

    return this.retryFailedDelivery({
      recipient: params.recipient,
      channel: params.channel,
      destination,
      subject: params.subject,
      messageBody: params.messageBody,
    });
  }

  async retryFailedDelivery(params: {
    recipient: UserSummary;
    channel: DeliveryChannel;
    destination: string;
    subject: string;
    messageBody: string;
  }): Promise<ChannelDispatchOutcome> {
    const maxAttempts = this.maxRetries + 1;
    let attemptCount = 0;
    let lastError: string | null = null;

    while (attemptCount < maxAttempts) {
      attemptCount += 1;
      try {
        await this.transport(params);
        return {
          channel: params.channel,
          status: DeliveryAttemptStatus.SENT,
          attemptCount,
          failureReason: null,
          attemptedAt: new Date(),
        };
      } catch (err) {
        lastError =
          err instanceof Error ? err.message : "Transient channel delivery error";
      }
    }

    return {
      channel: params.channel,
      status: DeliveryAttemptStatus.FAILED,
      attemptCount,
      failureReason: lastError ?? "Delivery failed after bounded retries.",
      attemptedAt: new Date(),
    };
  }
}
