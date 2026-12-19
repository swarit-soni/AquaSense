import crypto from "node:crypto";
import {
  ActionType,
  HardwareFaultStatus,
  HardwareFaultType,
  NoticeDeliveryState,
  PrioritySiteType,
  ReadingValidationStatus,
  StationOperationalStatus,
  type WaterParameter,
  type WaterSourceType,
} from "@/lib/enums";
import { isDatabaseConfigured } from "@/db";
import { AppError, isAppError } from "@/lib/errors";
import { authorizeAction } from "@/modules/identity-access";
import { sendHardwareNotice } from "@/modules/notification-escalation";
import {
  DrizzleStationRepository,
  DrizzleTelemetryRepository,
} from "./drizzle-repository";
import {
  InMemoryStationRepository,
  InMemoryTelemetryRepository,
  type IStationRepository,
  type ITelemetryRepository,
} from "./repository";
import type {
  HardwareFaultRecord,
  HardwareFaultSummary,
  InternalTelemetryView,
  LatestValidatedTelemetry,
  ListStationsInput,
  MonitoringStationRecord,
  OfflineCheckSummary,
  ParameterLimitInput,
  ParameterLimitRecord,
  ParameterLimitSummary,
  RawParameterReading,
  StationConnectivityStatus,
  StationProfile,
  StationRegistrationResult,
  StationSummary,
  TelemetryIngestionResult,
  TelemetryReadingRecord,
  ValidatedReadingItem,
  ValidatedTelemetryHistory,
} from "./types";
import { ProbeHealthValidator } from "./validator";

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_HISTORY_WINDOW_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export interface StationIdentityPort {
  authorizeAction: typeof authorizeAction;
}

export interface HardwareNoticePort {
  sendHardwareNotice: typeof sendHardwareNotice;
}

const defaultIdentityPort: StationIdentityPort = { authorizeAction };
const defaultNoticePort: HardwareNoticePort = { sendHardwareNotice };

function hashDeviceKey(deviceKey: string): string {
  return crypto.createHash("sha256").update(deviceKey).digest("hex");
}

function verifyDeviceKey(deviceKey: string, storedHash: string): boolean {
  const incomingHash = hashDeviceKey(deviceKey);
  const a = Buffer.from(incomingHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function toStationSummary(station: MonitoringStationRecord): StationSummary {
  return {
    stationId: station.id,
    stationCode: station.stationCode,
    name: station.name,
    district: station.district,
    blockOrUlb: station.blockOrUlb,
    villageOrWard: station.villageOrWard,
    latitude: station.latitude,
    longitude: station.longitude,
    sourceType: station.sourceType,
    isPrioritySite: station.isPrioritySite,
    prioritySiteType: station.prioritySiteType,
    operationalStatus: station.operationalStatus,
    lastSeenAt: station.lastSeenAt,
  };
}

function toParameterLimitSummary(
  limit: ParameterLimitRecord,
): ParameterLimitSummary {
  return {
    parameterCode: limit.parameterCode,
    unit: limit.unit,
    bisAcceptableMin: limit.bisAcceptableMin,
    bisAcceptableMax: limit.bisAcceptableMax,
    bisPermissibleMax: limit.bisPermissibleMax,
    physicalMin: limit.physicalMin,
    physicalMax: limit.physicalMax,
    flatlineWindowCount: limit.flatlineWindowCount,
  };
}

function validatePrioritySitePair(
  isPrioritySite: boolean,
  prioritySiteType: PrioritySiteType,
): void {
  if (isPrioritySite && prioritySiteType === PrioritySiteType.NONE) {
    throw new AppError(
      "INVALID_INPUT",
      "Priority site stations must specify a prioritySiteType other than NONE.",
      400,
    );
  }
  if (!isPrioritySite && prioritySiteType !== PrioritySiteType.NONE) {
    throw new AppError(
      "INVALID_INPUT",
      "Non-priority stations must use prioritySiteType NONE.",
      400,
    );
  }
}

function validateParameterLimits(
  limits: Array<
    Required<Pick<ParameterLimitInput, "parameterCode" | "unit" | "physicalMin" | "physicalMax">> & {
      bisAcceptableMin?: number | null;
      bisAcceptableMax?: number | null;
      bisPermissibleMax?: number | null;
      flatlineWindowCount: number;
    }
  >,
): void {
  const seen = new Set<WaterParameter>();

  for (const limit of limits) {
    if (seen.has(limit.parameterCode)) {
      throw new AppError(
        "INVALID_LIMIT_CONFIGURATION",
        `Duplicate parameter limit configuration for '${limit.parameterCode}'.`,
        400,
      );
    }
    seen.add(limit.parameterCode);

    if (limit.physicalMin >= limit.physicalMax) {
      throw new AppError(
        "INVALID_LIMIT_CONFIGURATION",
        `physicalMin must be strictly less than physicalMax for '${limit.parameterCode}'.`,
        400,
      );
    }

    if (limit.flatlineWindowCount < 2) {
      throw new AppError(
        "INVALID_LIMIT_CONFIGURATION",
        `flatlineWindowCount must be at least 2 for '${limit.parameterCode}'.`,
        400,
      );
    }

    if (
      limit.bisAcceptableMin !== null &&
      limit.bisAcceptableMin !== undefined &&
      limit.bisAcceptableMax !== null &&
      limit.bisAcceptableMax !== undefined &&
      limit.bisAcceptableMin > limit.bisAcceptableMax
    ) {
      throw new AppError(
        "INVALID_LIMIT_CONFIGURATION",
        `bisAcceptableMin cannot exceed bisAcceptableMax for '${limit.parameterCode}'.`,
        400,
      );
    }

    if (
      limit.bisAcceptableMax !== null &&
      limit.bisAcceptableMax !== undefined &&
      limit.bisPermissibleMax !== null &&
      limit.bisPermissibleMax !== undefined &&
      limit.bisAcceptableMax > limit.bisPermissibleMax
    ) {
      throw new AppError(
        "INVALID_LIMIT_CONFIGURATION",
        `bisAcceptableMax cannot exceed bisPermissibleMax for '${limit.parameterCode}'.`,
        400,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// StationRegistryService
// ---------------------------------------------------------------------------

export class StationRegistryService {
  constructor(
    private readonly stationRepo: IStationRepository = isDatabaseConfigured()
      ? new DrizzleStationRepository()
      : new InMemoryStationRepository(),
    private readonly telemetryRepo: ITelemetryRepository = isDatabaseConfigured()
      ? new DrizzleTelemetryRepository()
      : new InMemoryTelemetryRepository(),
    private readonly identity: StationIdentityPort = defaultIdentityPort,
  ) {}

  private async authorizeManageStations(
    actorSessionToken: string,
  ): Promise<string> {
    try {
      const auth = await this.identity.authorizeAction({
        sessionToken: actorSessionToken,
        action: ActionType.MANAGE_STATIONS,
      });
      return auth.userId;
    } catch (err) {
      if (isAppError(err)) throw err;
      throw new AppError(
        "IDENTITY_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is unavailable.",
        503,
      );
    }
  }

  private async toStationProfile(
    station: MonitoringStationRecord,
  ): Promise<StationProfile> {
    const limits = await this.stationRepo.findActiveLimitsByStation(station.id);
    return {
      ...toStationSummary(station),
      expectedReportingIntervalMinutes: station.expectedReportingIntervalMinutes,
      parameterLimits: limits.map(toParameterLimitSummary),
    };
  }

  async createStation(input: {
    actorSessionToken: string;
    stationCode: string;
    name: string;
    district: string;
    blockOrUlb: string;
    villageOrWard: string;
    latitude: number;
    longitude: number;
    sourceType: WaterSourceType;
    isPrioritySite: boolean;
    prioritySiteType: PrioritySiteType;
    expectedReportingIntervalMinutes: number;
    parameterLimits: Array<{
      parameterCode: WaterParameter;
      unit: string;
      bisAcceptableMin?: number | null;
      bisAcceptableMax?: number | null;
      bisPermissibleMax?: number | null;
      physicalMin: number;
      physicalMax: number;
      flatlineWindowCount: number;
    }>;
  }): Promise<StationRegistrationResult> {
    const actorUserId = await this.authorizeManageStations(
      input.actorSessionToken,
    );

    validatePrioritySitePair(input.isPrioritySite, input.prioritySiteType);
    validateParameterLimits(input.parameterLimits);

    const normalizedCode = input.stationCode.trim().toUpperCase();
    const existing = await this.stationRepo.findByStationCode(normalizedCode);
    if (existing) {
      throw new AppError(
        "STATION_CODE_ALREADY_EXISTS",
        `Station code '${normalizedCode}' is already registered.`,
        409,
      );
    }

    const now = new Date();
    const initialDeviceKey = `aq_dev_${crypto.randomBytes(24).toString("hex")}`;
    const stationId = crypto.randomUUID();

    const savedStation = await this.stationRepo.saveStation({
      id: stationId,
      stationCode: normalizedCode,
      name: input.name.trim(),
      district: input.district.trim(),
      blockOrUlb: input.blockOrUlb.trim(),
      villageOrWard: input.villageOrWard.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      sourceType: input.sourceType,
      isPrioritySite: input.isPrioritySite,
      prioritySiteType: input.prioritySiteType,
      operationalStatus: StationOperationalStatus.ACTIVE,
      expectedReportingIntervalMinutes: input.expectedReportingIntervalMinutes,
      deviceKeyHash: hashDeviceKey(initialDeviceKey),
      lastSeenAt: null,
      createdByUserId: actorUserId,
      updatedByUserId: actorUserId,
      createdAt: now,
      updatedAt: now,
    });

    await this.stationRepo.saveParameterLimits(
      savedStation.id,
      input.parameterLimits.map((l) => ({
        parameterCode: l.parameterCode,
        unit: l.unit,
        bisAcceptableMin: l.bisAcceptableMin ?? null,
        bisAcceptableMax: l.bisAcceptableMax ?? null,
        bisPermissibleMax: l.bisPermissibleMax ?? null,
        physicalMin: l.physicalMin,
        physicalMax: l.physicalMax,
        flatlineWindowCount: l.flatlineWindowCount,
      })),
      now,
    );

    const profile = await this.toStationProfile(savedStation);
    return {
      station: profile,
      initialDeviceKey,
    };
  }

  async modifyStation(input: {
    actorSessionToken: string;
    stationId: string;
    name?: string;
    district?: string;
    blockOrUlb?: string;
    villageOrWard?: string;
    latitude?: number;
    longitude?: number;
    sourceType?: WaterSourceType;
    isPrioritySite?: boolean;
    prioritySiteType?: PrioritySiteType;
    operationalStatus?: StationOperationalStatus;
    expectedReportingIntervalMinutes?: number;
    parameterLimits?: Array<{
      parameterCode: WaterParameter;
      unit: string;
      bisAcceptableMin?: number | null;
      bisAcceptableMax?: number | null;
      bisPermissibleMax?: number | null;
      physicalMin: number;
      physicalMax: number;
      flatlineWindowCount: number;
    }>;
  }): Promise<StationProfile> {
    const actorUserId = await this.authorizeManageStations(
      input.actorSessionToken,
    );

    const existing = await this.stationRepo.findById(input.stationId);
    if (!existing) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${input.stationId}' was not found.`,
        404,
      );
    }

    const nextIsPriority = input.isPrioritySite ?? existing.isPrioritySite;
    const nextPriorityType =
      input.prioritySiteType ?? existing.prioritySiteType;
    validatePrioritySitePair(nextIsPriority, nextPriorityType);

    if (input.parameterLimits) {
      validateParameterLimits(input.parameterLimits);
    }

    const now = new Date();
    const updated = await this.stationRepo.saveStation({
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      district:
        input.district !== undefined ? input.district.trim() : existing.district,
      blockOrUlb:
        input.blockOrUlb !== undefined
          ? input.blockOrUlb.trim()
          : existing.blockOrUlb,
      villageOrWard:
        input.villageOrWard !== undefined
          ? input.villageOrWard.trim()
          : existing.villageOrWard,
      latitude: input.latitude ?? existing.latitude,
      longitude: input.longitude ?? existing.longitude,
      sourceType: input.sourceType ?? existing.sourceType,
      isPrioritySite: nextIsPriority,
      prioritySiteType: nextPriorityType,
      operationalStatus: input.operationalStatus ?? existing.operationalStatus,
      expectedReportingIntervalMinutes:
        input.expectedReportingIntervalMinutes ??
        existing.expectedReportingIntervalMinutes,
      updatedByUserId: actorUserId,
      updatedAt: now,
    });

    if (input.parameterLimits) {
      await this.stationRepo.saveParameterLimits(
        updated.id,
        input.parameterLimits.map((l) => ({
          parameterCode: l.parameterCode,
          unit: l.unit,
          bisAcceptableMin: l.bisAcceptableMin ?? null,
          bisAcceptableMax: l.bisAcceptableMax ?? null,
          bisPermissibleMax: l.bisPermissibleMax ?? null,
          physicalMin: l.physicalMin,
          physicalMax: l.physicalMax,
          flatlineWindowCount: l.flatlineWindowCount,
        })),
        now,
      );
    }

    return this.toStationProfile(updated);
  }

  async fetchStationMetadata(stationId: string): Promise<StationProfile> {
    const station = await this.stationRepo.findById(stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${stationId}' was not found.`,
        404,
      );
    }
    return this.toStationProfile(station);
  }

  async searchStations(filters: ListStationsInput): Promise<StationSummary[]> {
    const stations = await this.stationRepo.searchStations(filters);
    return stations.map(toStationSummary);
  }

  async listHardwareFaults(input: {
    actorSessionToken: string;
    stationId?: string;
    status?: HardwareFaultStatus;
    faultType?: HardwareFaultType;
  }): Promise<HardwareFaultSummary[]> {
    await this.authorizeManageStations(input.actorSessionToken);

    const faults = await this.telemetryRepo.findHardwareFaults({
      stationId: input.stationId,
      status: input.status,
      faultType: input.faultType,
    });

    const summaries: HardwareFaultSummary[] = [];
    for (const fault of faults) {
      const station = await this.stationRepo.findById(fault.stationId);
      summaries.push({
        faultId: fault.id,
        stationId: fault.stationId,
        stationCode: station?.stationCode ?? "UNKNOWN",
        faultType: fault.faultType,
        affectedParameter: fault.affectedParameter,
        status: fault.status,
        diagnosticSummary: fault.diagnosticSummary,
        noticeDeliveryStatus: fault.noticeDeliveryStatus,
        detectedAt: fault.detectedAt,
        resolvedAt: fault.resolvedAt,
        resolutionNote: fault.resolutionNote,
      });
    }

    return summaries;
  }

  async closeHardwareFault(input: {
    actorSessionToken: string;
    faultId: string;
    resolutionNote: string;
  }): Promise<HardwareFaultSummary> {
    const actorUserId = await this.authorizeManageStations(
      input.actorSessionToken,
    );

    const fault = await this.telemetryRepo.findHardwareFaultById(input.faultId);
    if (!fault) {
      throw new AppError(
        "FAULT_NOT_FOUND",
        `Hardware fault '${input.faultId}' was not found.`,
        404,
      );
    }

    if (fault.status === HardwareFaultStatus.RESOLVED) {
      throw new AppError(
        "FAULT_ALREADY_RESOLVED",
        `Hardware fault '${input.faultId}' is already resolved.`,
        409,
      );
    }

    const now = new Date();
    const updated = await this.telemetryRepo.updateHardwareFault({
      ...fault,
      status: HardwareFaultStatus.RESOLVED,
      resolvedAt: now,
      resolvedByUserId: actorUserId,
      resolutionNote: input.resolutionNote.trim(),
    });

    const station = await this.stationRepo.findById(updated.stationId);
    return {
      faultId: updated.id,
      stationId: updated.stationId,
      stationCode: station?.stationCode ?? "UNKNOWN",
      faultType: updated.faultType,
      affectedParameter: updated.affectedParameter,
      status: updated.status,
      diagnosticSummary: updated.diagnosticSummary,
      noticeDeliveryStatus: updated.noticeDeliveryStatus,
      detectedAt: updated.detectedAt,
      resolvedAt: updated.resolvedAt,
      resolutionNote: updated.resolutionNote,
    };
  }
}

// ---------------------------------------------------------------------------
// TelemetryIngestionService
// ---------------------------------------------------------------------------

export class TelemetryIngestionService {
  constructor(
    private readonly stationRepo: IStationRepository = isDatabaseConfigured()
      ? new DrizzleStationRepository()
      : new InMemoryStationRepository(),
    private readonly telemetryRepo: ITelemetryRepository = isDatabaseConfigured()
      ? new DrizzleTelemetryRepository()
      : new InMemoryTelemetryRepository(),
    private readonly identity: StationIdentityPort = defaultIdentityPort,
    private readonly noticePort: HardwareNoticePort = defaultNoticePort,
  ) {}

  private async openFaultAndNotify(params: {
    station: MonitoringStationRecord;
    faultType: HardwareFaultType;
    affectedParameter: WaterParameter | null;
    diagnosticSummary: string;
    detectedAt: Date;
  }): Promise<{ fault: HardwareFaultRecord; created: boolean }> {
    const existingOpen = await this.telemetryRepo.findOpenFault(
      params.station.id,
      params.faultType,
      params.affectedParameter,
    );
    if (existingOpen) {
      return { fault: existingOpen, created: false };
    }

    const faultId = crypto.randomUUID();
    const deduplicationKey = `hw-fault:${faultId}`;

    let fault = await this.telemetryRepo.saveHardwareFault({
      id: faultId,
      stationId: params.station.id,
      faultType: params.faultType,
      affectedParameter: params.affectedParameter,
      status: HardwareFaultStatus.OPEN,
      diagnosticSummary: params.diagnosticSummary,
      noticeDeduplicationKey: deduplicationKey,
      noticeDeliveryStatus: NoticeDeliveryState.PENDING,
      detectedAt: params.detectedAt,
      resolvedAt: null,
      resolvedByUserId: null,
      resolutionNote: null,
    });

    // Non-destructive handoff to Notification & Escalation Service:
    // even if dispatch fails or routing is missing, fault stays OPEN and reading stays quarantined.
    try {
      await this.noticePort.sendHardwareNotice({
        deduplicationKey,
        stationId: params.station.id,
        stationName: params.station.name,
        faultId: fault.id,
        faultType: fault.faultType,
        affectedParameter: fault.affectedParameter,
        diagnosticSummary: fault.diagnosticSummary,
        detectedAt: fault.detectedAt,
      });

      fault = await this.telemetryRepo.updateHardwareFault({
        ...fault,
        noticeDeliveryStatus: NoticeDeliveryState.DISPATCHED,
      });
    } catch {
      fault = await this.telemetryRepo.updateHardwareFault({
        ...fault,
        noticeDeliveryStatus: NoticeDeliveryState.DELIVERY_FAILED,
      });
    }

    return { fault, created: true };
  }

  async processTelemetryPacket(input: {
    stationCode: string;
    deviceKey: string;
    packetId: string;
    recordedAt: Date;
    readings: RawParameterReading[];
  }): Promise<TelemetryIngestionResult> {
    // Ensure no duplicate parameterCodes within a single packet
    const seenParams = new Set<WaterParameter>();
    for (const r of input.readings) {
      if (seenParams.has(r.parameterCode)) {
        throw new AppError(
          "INVALID_INPUT",
          `Duplicate parameterCode '${r.parameterCode}' in telemetry packet.`,
          400,
        );
      }
      seenParams.add(r.parameterCode);
    }

    // Step 2: Authenticate station and check operational status
    const station = await this.stationRepo.findByStationCode(input.stationCode);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${input.stationCode}' was not found.`,
        404,
      );
    }

    if (!verifyDeviceKey(input.deviceKey, station.deviceKeyHash)) {
      throw new AppError(
        "INVALID_DEVICE_CREDENTIALS",
        "Invalid WQMS device key.",
        401,
      );
    }

    if (station.operationalStatus === StationOperationalStatus.DECOMMISSIONED) {
      throw new AppError(
        "STATION_DECOMMISSIONED",
        `Station '${station.stationCode}' is decommissioned and does not accept telemetry.`,
        409,
      );
    }

    if (station.operationalStatus === StationOperationalStatus.MAINTENANCE) {
      throw new AppError(
        "STATION_IN_MAINTENANCE",
        `Station '${station.stationCode}' is in maintenance mode.`,
        409,
      );
    }

    // Step 3: Idempotency & future timestamp guard
    const existingResult = await this.telemetryRepo.findByStationAndPacketId(
      station.id,
      input.packetId,
    );
    if (existingResult) {
      return existingResult;
    }

    const now = new Date();
    if (input.recordedAt.getTime() > now.getTime() + MAX_CLOCK_SKEW_MS) {
      throw new AppError(
        "FUTURE_TIMESTAMP_REJECTED",
        "Telemetry recordedAt timestamp is too far in the future.",
        400,
      );
    }

    // Step 4: Load active parameter limits
    const activeLimits = await this.stationRepo.findActiveLimitsByStation(
      station.id,
    );
    const limitByParam = new Map<WaterParameter, ParameterLimitRecord>(
      activeLimits.map((l) => [l.parameterCode, l]),
    );

    for (const reading of input.readings) {
      const limit = limitByParam.get(reading.parameterCode);
      if (
        !limit ||
        limit.unit.trim().toLowerCase() !== reading.unit.trim().toLowerCase()
      ) {
        throw new AppError(
          "UNCONFIGURED_PARAMETER",
          `Parameter '${reading.parameterCode}' (${reading.unit}) is not actively configured on station '${station.stationCode}'.`,
          400,
          { parameterCode: reading.parameterCode, unit: reading.unit },
        );
      }
    }

    // Step 5: Validate probe health per parameter
    const toPersist: TelemetryReadingRecord[] = [];
    const faultTriggers: Array<{
      faultType: HardwareFaultType;
      parameterCode: WaterParameter;
      diagnosticSummary: string;
    }> = [];
    const validatedParams: WaterParameter[] = [];

    for (const reading of input.readings) {
      const limit = limitByParam.get(reading.parameterCode)!;
      const recentNeeded = Math.max(1, limit.flatlineWindowCount - 1);
      const recentReadings = await this.telemetryRepo.findRecentReadings(
        station.id,
        reading.parameterCode,
        recentNeeded,
      );

      const outcome = ProbeHealthValidator.validateReading(
        reading,
        limit,
        recentReadings,
      );

      toPersist.push({
        id: crypto.randomUUID(),
        stationId: station.id,
        packetId: input.packetId,
        parameterCode: reading.parameterCode,
        value: reading.value,
        unit: reading.unit,
        recordedAt: input.recordedAt,
        receivedAt: now,
        validationStatus: outcome.validationStatus,
        quarantineReason: outcome.quarantineReason,
      });

      if (outcome.validationStatus === ReadingValidationStatus.VALIDATED) {
        validatedParams.push(reading.parameterCode);
      } else if (outcome.faultType && outcome.diagnosticSummary) {
        faultTriggers.push({
          faultType: outcome.faultType,
          parameterCode: reading.parameterCode,
          diagnosticSummary: outcome.diagnosticSummary,
        });
      }
    }

    // Step 6: Persist all readings (validated & quarantined) and update heartbeat
    await this.telemetryRepo.saveReadings(toPersist);
    await this.stationRepo.updateLastSeenAt(station.id, now);

    // Step 7: Auto-resolve recovered hardware faults
    const resolvedFaultIds: string[] = [];

    const openOffline = await this.telemetryRepo.findOpenFault(
      station.id,
      HardwareFaultType.STATION_OFFLINE,
      null,
    );
    if (openOffline) {
      await this.telemetryRepo.updateHardwareFault({
        ...openOffline,
        status: HardwareFaultStatus.RESOLVED,
        resolvedAt: now,
        resolvedByUserId: null,
        resolutionNote: "Automatically resolved upon receiving authenticated telemetry.",
      });
      resolvedFaultIds.push(openOffline.id);
    }

    for (const param of validatedParams) {
      for (const probeFaultType of [
        HardwareFaultType.PROBE_INVALID_READING,
        HardwareFaultType.PROBE_FLATLINED,
      ]) {
        const openProbeFault = await this.telemetryRepo.findOpenFault(
          station.id,
          probeFaultType,
          param,
        );
        if (openProbeFault) {
          await this.telemetryRepo.updateHardwareFault({
            ...openProbeFault,
            status: HardwareFaultStatus.RESOLVED,
            resolvedAt: now,
            resolvedByUserId: null,
            resolutionNote: `Automatically resolved after receiving validated ${param} reading.`,
          });
          resolvedFaultIds.push(openProbeFault.id);
        }
      }
    }

    // Step 8: Open new hardware faults & dispatch System Admin hardware notice
    const openedFaultIds: string[] = [];
    for (const trigger of faultTriggers) {
      const { fault, created } = await this.openFaultAndNotify({
        station,
        faultType: trigger.faultType,
        affectedParameter: trigger.parameterCode,
        diagnosticSummary: trigger.diagnosticSummary,
        detectedAt: now,
      });
      if (created) {
        openedFaultIds.push(fault.id);
      }
    }

    // Step 9: Save and return idempotent result
    const result: TelemetryIngestionResult = {
      stationId: station.id,
      packetId: input.packetId,
      validatedCount: validatedParams.length,
      quarantinedCount: faultTriggers.length,
      openedFaultIds,
      resolvedFaultIds,
      receivedAt: now,
    };

    await this.telemetryRepo.saveIngestionResult(
      station.id,
      input.packetId,
      result,
    );

    return result;
  }

  async scanForOfflineStations(evaluatedAt: Date): Promise<OfflineCheckSummary> {
    const activeStations = await this.stationRepo.findActiveStations();
    const newlyOfflineStationIds: string[] = [];
    const openedFaultIds: string[] = [];
    const failedNoticeFaultIds: string[] = [];

    for (const station of activeStations) {
      if (!ProbeHealthValidator.isStationOffline(station, evaluatedAt)) {
        continue;
      }

      const lastSeenText = station.lastSeenAt
        ? station.lastSeenAt.toISOString()
        : "never";
      const diagnosticSummary = `Station '${station.stationCode}' (${station.name}) has not reported within ${station.expectedReportingIntervalMinutes * 2} minutes (lastSeenAt: ${lastSeenText}).`;

      const { fault, created } = await this.openFaultAndNotify({
        station,
        faultType: HardwareFaultType.STATION_OFFLINE,
        affectedParameter: null,
        diagnosticSummary,
        detectedAt: evaluatedAt,
      });

      if (created) {
        newlyOfflineStationIds.push(station.id);
        openedFaultIds.push(fault.id);
        if (fault.noticeDeliveryStatus === NoticeDeliveryState.DELIVERY_FAILED) {
          failedNoticeFaultIds.push(fault.id);
        }
      }
    }

    return {
      stationsChecked: activeStations.length,
      newlyOfflineStationIds,
      openedFaultIds,
      failedNoticeFaultIds,
    };
  }

  private mapToValidatedReadingItem(
    reading: TelemetryReadingRecord,
    limitByParam: Map<WaterParameter, ParameterLimitRecord>,
  ): ValidatedReadingItem {
    const limit = limitByParam.get(reading.parameterCode);
    return {
      parameterCode: reading.parameterCode,
      value: reading.value,
      unit: reading.unit,
      recordedAt: reading.recordedAt,
      bisAcceptableMin: limit?.bisAcceptableMin ?? null,
      bisAcceptableMax: limit?.bisAcceptableMax ?? null,
      bisPermissibleMax: limit?.bisPermissibleMax ?? null,
    };
  }

  async fetchLatestValidated(
    stationId: string,
  ): Promise<LatestValidatedTelemetry> {
    const station = await this.stationRepo.findById(stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${stationId}' was not found.`,
        404,
      );
    }

    const limits = await this.stationRepo.findActiveLimitsByStation(station.id);
    const limitByParam = new Map(limits.map((l) => [l.parameterCode, l]));

    const latestReadings =
      await this.telemetryRepo.findLatestValidatedByStation(station.id);

    const items = latestReadings.map((r) =>
      this.mapToValidatedReadingItem(r, limitByParam),
    );

    const lastValidatedAt =
      items.length > 0
        ? new Date(
            Math.max(...items.map((item) => item.recordedAt.getTime())),
          )
        : null;

    return {
      stationId: station.id,
      stationCode: station.stationCode,
      lastValidatedAt,
      readings: items,
    };
  }

  async fetchValidatedHistory(input: {
    stationId: string;
    fromTimestamp: Date;
    toTimestamp: Date;
    parameterCodes?: WaterParameter[];
  }): Promise<ValidatedTelemetryHistory> {
    if (input.fromTimestamp.getTime() > input.toTimestamp.getTime()) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }

    if (
      input.toTimestamp.getTime() - input.fromTimestamp.getTime() >
      MAX_HISTORY_WINDOW_MS
    ) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "Requested history window exceeds maximum allowed 90-day range.",
        400,
      );
    }

    const station = await this.stationRepo.findById(input.stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${input.stationId}' was not found.`,
        404,
      );
    }

    const limits = await this.stationRepo.findActiveLimitsByStation(station.id);
    const limitByParam = new Map(limits.map((l) => [l.parameterCode, l]));

    const readings = await this.telemetryRepo.findValidatedHistory({
      stationId: station.id,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      parameterCodes: input.parameterCodes,
    });

    return {
      stationId: station.id,
      stationCode: station.stationCode,
      fromTimestamp: input.fromTimestamp,
      toTimestamp: input.toTimestamp,
      parameterLimits: limits.map(toParameterLimitSummary),
      readings: readings.map((r) =>
        this.mapToValidatedReadingItem(r, limitByParam),
      ),
    };
  }

  async fetchInternalTelemetryView(input: {
    actorSessionToken: string;
    stationId: string;
    fromTimestamp?: Date;
    toTimestamp?: Date;
    parameterCodes?: WaterParameter[];
  }): Promise<InternalTelemetryView> {
    try {
      await this.identity.authorizeAction({
        sessionToken: input.actorSessionToken,
        action: ActionType.VIEW_INTERNAL_TELEMETRY,
        stationId: input.stationId,
      });
    } catch (err) {
      if (isAppError(err)) throw err;
      throw new AppError(
        "IDENTITY_SERVICE_UNAVAILABLE",
        "Identity & Access Control service is unavailable.",
        503,
      );
    }

    const station = await this.stationRepo.findById(input.stationId);
    if (!station) {
      throw new AppError(
        "STATION_NOT_FOUND",
        `Station '${input.stationId}' was not found.`,
        404,
      );
    }

    const limits = await this.stationRepo.findActiveLimitsByStation(station.id);
    const profile: StationProfile = {
      ...toStationSummary(station),
      expectedReportingIntervalMinutes: station.expectedReportingIntervalMinutes,
      parameterLimits: limits.map(toParameterLimitSummary),
    };

    const latestValidatedReadings = await this.fetchLatestValidated(station.id);

    const now = new Date();
    const toTs = input.toTimestamp ?? now;
    const fromTs =
      input.fromTimestamp ?? new Date(toTs.getTime() - 24 * 60 * 60 * 1000);

    const history = await this.fetchValidatedHistory({
      stationId: station.id,
      fromTimestamp: fromTs,
      toTimestamp: toTs,
      parameterCodes: input.parameterCodes,
    });

    const openFaults = await this.telemetryRepo.findHardwareFaults({
      stationId: station.id,
      status: HardwareFaultStatus.OPEN,
    });

    let stationConnectivityStatus: StationConnectivityStatus;
    if (station.operationalStatus === StationOperationalStatus.DECOMMISSIONED) {
      stationConnectivityStatus = "DECOMMISSIONED";
    } else if (
      station.operationalStatus === StationOperationalStatus.MAINTENANCE
    ) {
      stationConnectivityStatus = "MAINTENANCE";
    } else if (!station.lastSeenAt) {
      stationConnectivityStatus = "NO_DATA";
    } else if (ProbeHealthValidator.isStationOffline(station, now)) {
      stationConnectivityStatus = "OFFLINE";
    } else {
      stationConnectivityStatus = "ONLINE";
    }

    return {
      station: profile,
      latestValidatedReadings,
      historicalValidatedReadings: history.readings,
      openHardwareFaultCount: openFaults.length,
      stationConnectivityStatus,
    };
  }
}
