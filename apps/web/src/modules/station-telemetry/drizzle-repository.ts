import crypto from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or } from "drizzle-orm";
import {
  getDb,
  hardwareFaults,
  monitoringStations,
  parameterLimits,
  telemetryReadings,
} from "@/db";
import {
  HardwareFaultStatus,
  HardwareFaultType,
  NoticeDeliveryState,
  PrioritySiteType,
  ReadingValidationStatus,
  StationOperationalStatus,
  WaterParameter,
  WaterSourceType,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type { IStationRepository, ITelemetryRepository } from "./repository";
import type {
  HardwareFaultRecord,
  ListStationsInput,
  MonitoringStationRecord,
  ParameterLimitRecord,
  TelemetryIngestionResult,
  TelemetryReadingRecord,
} from "./types";

function mapStationRow(
  row: typeof monitoringStations.$inferSelect,
): MonitoringStationRecord {
  return {
    id: row.id,
    stationCode: row.stationCode,
    name: row.name,
    district: row.district,
    blockOrUlb: row.blockOrUlb,
    villageOrWard: row.villageOrWard,
    latitude: row.latitude,
    longitude: row.longitude,
    sourceType: row.sourceType as WaterSourceType,
    isPrioritySite: row.isPrioritySite,
    prioritySiteType: row.prioritySiteType as PrioritySiteType,
    operationalStatus: row.operationalStatus as StationOperationalStatus,
    expectedReportingIntervalMinutes: row.expectedReportingIntervalMinutes,
    deviceKeyHash: row.deviceKeyHash,
    lastSeenAt: row.lastSeenAt,
    createdByUserId: row.createdByUserId,
    updatedByUserId: row.updatedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapLimitRow(
  row: typeof parameterLimits.$inferSelect,
): ParameterLimitRecord {
  return {
    id: row.id,
    stationId: row.stationId,
    parameterCode: row.parameterCode as WaterParameter,
    unit: row.unit,
    bisAcceptableMin: row.bisAcceptableMin,
    bisAcceptableMax: row.bisAcceptableMax,
    bisPermissibleMax: row.bisPermissibleMax,
    physicalMin: row.physicalMin,
    physicalMax: row.physicalMax,
    flatlineWindowCount: row.flatlineWindowCount,
    isActive: row.isActive,
    updatedAt: row.updatedAt,
  };
}

function mapReadingRow(
  row: typeof telemetryReadings.$inferSelect,
): TelemetryReadingRecord {
  return {
    id: row.id,
    stationId: row.stationId,
    packetId: row.packetId,
    parameterCode: row.parameterCode as WaterParameter,
    value: row.value,
    unit: row.unit,
    recordedAt: row.recordedAt,
    receivedAt: row.receivedAt,
    validationStatus: row.validationStatus as ReadingValidationStatus,
    quarantineReason: row.quarantineReason,
  };
}

function mapFaultRow(
  row: typeof hardwareFaults.$inferSelect,
): HardwareFaultRecord {
  return {
    id: row.id,
    stationId: row.stationId,
    faultType: row.faultType as HardwareFaultType,
    affectedParameter: (row.affectedParameter as WaterParameter | null) ?? null,
    status: row.status as HardwareFaultStatus,
    diagnosticSummary: row.diagnosticSummary,
    noticeDeduplicationKey: row.noticeDeduplicationKey,
    noticeDeliveryStatus: row.noticeDeliveryStatus as NoticeDeliveryState,
    detectedAt: row.detectedAt,
    resolvedAt: row.resolvedAt,
    resolvedByUserId: row.resolvedByUserId,
    resolutionNote: row.resolutionNote,
  };
}

export class DrizzleStationRepository implements IStationRepository {
  async saveStation(
    station: MonitoringStationRecord,
  ): Promise<MonitoringStationRecord> {
    const db = getDb();
    const normalizedCode = station.stationCode.trim().toUpperCase();

    const existingByCode = await db
      .select({ id: monitoringStations.id })
      .from(monitoringStations)
      .where(eq(monitoringStations.stationCode, normalizedCode))
      .limit(1);

    if (existingByCode.length > 0 && existingByCode[0].id !== station.id) {
      throw new AppError(
        "STATION_CODE_ALREADY_EXISTS",
        `Station code '${normalizedCode}' is already registered.`,
        409,
      );
    }

    const [saved] = await db
      .insert(monitoringStations)
      .values({
        id: station.id,
        stationCode: normalizedCode,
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
        expectedReportingIntervalMinutes: station.expectedReportingIntervalMinutes,
        deviceKeyHash: station.deviceKeyHash,
        lastSeenAt: station.lastSeenAt,
        createdByUserId: station.createdByUserId,
        updatedByUserId: station.updatedByUserId,
        createdAt: station.createdAt,
        updatedAt: station.updatedAt,
      })
      .onConflictDoUpdate({
        target: monitoringStations.id,
        set: {
          stationCode: normalizedCode,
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
          expectedReportingIntervalMinutes: station.expectedReportingIntervalMinutes,
          deviceKeyHash: station.deviceKeyHash,
          lastSeenAt: station.lastSeenAt,
          updatedByUserId: station.updatedByUserId,
          updatedAt: station.updatedAt,
        },
      })
      .returning();

    return mapStationRow(saved);
  }

  async findById(stationId: string): Promise<MonitoringStationRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(monitoringStations)
      .where(eq(monitoringStations.id, stationId))
      .limit(1);
    return row ? mapStationRow(row) : null;
  }

  async findByStationCode(
    stationCode: string,
  ): Promise<MonitoringStationRecord | null> {
    const db = getDb();
    const normalized = stationCode.trim().toUpperCase();
    const [row] = await db
      .select()
      .from(monitoringStations)
      .where(eq(monitoringStations.stationCode, normalized))
      .limit(1);
    return row ? mapStationRow(row) : null;
  }

  async searchStations(
    filters: ListStationsInput,
  ): Promise<MonitoringStationRecord[]> {
    const db = getDb();
    const conditions = [];

    if (filters.district) {
      conditions.push(ilike(monitoringStations.district, filters.district));
    }
    if (filters.blockOrUlb) {
      conditions.push(ilike(monitoringStations.blockOrUlb, filters.blockOrUlb));
    }
    if (filters.sourceType) {
      conditions.push(eq(monitoringStations.sourceType, filters.sourceType));
    }
    if (filters.isPrioritySite !== undefined) {
      conditions.push(
        eq(monitoringStations.isPrioritySite, filters.isPrioritySite),
      );
    }
    if (filters.operationalStatus) {
      conditions.push(
        eq(monitoringStations.operationalStatus, filters.operationalStatus),
      );
    }
    if (filters.searchQuery?.trim()) {
      const pattern = `%${filters.searchQuery.trim()}%`;
      conditions.push(
        or(
          ilike(monitoringStations.stationCode, pattern),
          ilike(monitoringStations.name, pattern),
          ilike(monitoringStations.district, pattern),
          ilike(monitoringStations.blockOrUlb, pattern),
          ilike(monitoringStations.villageOrWard, pattern),
        )!,
      );
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(monitoringStations)
            .where(and(...conditions))
            .orderBy(asc(monitoringStations.stationCode))
        : await db
            .select()
            .from(monitoringStations)
            .orderBy(asc(monitoringStations.stationCode));

    return rows.map(mapStationRow);
  }

  async findActiveStations(): Promise<MonitoringStationRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(monitoringStations)
      .where(
        eq(
          monitoringStations.operationalStatus,
          StationOperationalStatus.ACTIVE,
        ),
      );
    return rows.map(mapStationRow);
  }

  async updateLastSeenAt(stationId: string, lastSeenAt: Date): Promise<void> {
    const db = getDb();
    await db
      .update(monitoringStations)
      .set({ lastSeenAt, updatedAt: new Date() })
      .where(eq(monitoringStations.id, stationId));
  }

  async saveParameterLimits(
    stationId: string,
    limits: Array<
      Omit<ParameterLimitRecord, "id" | "stationId" | "isActive" | "updatedAt">
    >,
    now: Date = new Date(),
  ): Promise<ParameterLimitRecord[]> {
    const db = getDb();

    // Non-destructive: deactivate previous active limits
    await db
      .update(parameterLimits)
      .set({ isActive: false, updatedAt: now })
      .where(
        and(
          eq(parameterLimits.stationId, stationId),
          eq(parameterLimits.isActive, true),
        ),
      );

    if (limits.length === 0) return [];

    const rows = await db
      .insert(parameterLimits)
      .values(
        limits.map((item) => ({
          id: crypto.randomUUID(),
          stationId,
          parameterCode: item.parameterCode,
          unit: item.unit,
          bisAcceptableMin: item.bisAcceptableMin ?? null,
          bisAcceptableMax: item.bisAcceptableMax ?? null,
          bisPermissibleMax: item.bisPermissibleMax ?? null,
          physicalMin: item.physicalMin,
          physicalMax: item.physicalMax,
          flatlineWindowCount: item.flatlineWindowCount,
          isActive: true,
          updatedAt: now,
        })),
      )
      .returning();

    return rows.map(mapLimitRow);
  }

  async findActiveLimitsByStation(
    stationId: string,
  ): Promise<ParameterLimitRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(parameterLimits)
      .where(
        and(
          eq(parameterLimits.stationId, stationId),
          eq(parameterLimits.isActive, true),
        ),
      );
    return rows.map(mapLimitRow);
  }
}

export class DrizzleTelemetryRepository implements ITelemetryRepository {
  async saveReadings(
    readings: TelemetryReadingRecord[],
  ): Promise<TelemetryReadingRecord[]> {
    if (readings.length === 0) return [];
    const db = getDb();
    const rows = await db
      .insert(telemetryReadings)
      .values(
        readings.map((r) => ({
          id: r.id,
          stationId: r.stationId,
          packetId: r.packetId,
          parameterCode: r.parameterCode,
          value: r.value,
          unit: r.unit,
          recordedAt: r.recordedAt,
          receivedAt: r.receivedAt,
          validationStatus: r.validationStatus,
          quarantineReason: r.quarantineReason,
        })),
      )
      .returning();
    return rows.map(mapReadingRow);
  }

  async findByStationAndPacketId(
    stationId: string,
    packetId: string,
  ): Promise<TelemetryIngestionResult | null> {
    const db = getDb();
    const rows = await db
      .select()
      .from(telemetryReadings)
      .where(
        and(
          eq(telemetryReadings.stationId, stationId),
          eq(telemetryReadings.packetId, packetId),
        ),
      );
    if (rows.length === 0) return null;

    let validatedCount = 0;
    let quarantinedCount = 0;
    let receivedAt = rows[0].receivedAt;
    for (const row of rows) {
      if (row.validationStatus === ReadingValidationStatus.VALIDATED) {
        validatedCount += 1;
      } else {
        quarantinedCount += 1;
      }
      if (row.receivedAt.getTime() > receivedAt.getTime()) {
        receivedAt = row.receivedAt;
      }
    }

    return {
      stationId,
      packetId,
      validatedCount,
      quarantinedCount,
      openedFaultIds: [],
      resolvedFaultIds: [],
      receivedAt,
    };
  }

  async saveIngestionResult(
    _stationId: string,
    _packetId: string,
    _result: TelemetryIngestionResult,
  ): Promise<void> {
    // Packet deduplication is persisted directly via `telemetry_readings (station_id, packet_id)`.
  }

  async findRecentReadings(
    stationId: string,
    parameterCode: WaterParameter,
    limit: number,
  ): Promise<TelemetryReadingRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(telemetryReadings)
      .where(
        and(
          eq(telemetryReadings.stationId, stationId),
          eq(telemetryReadings.parameterCode, parameterCode),
        ),
      )
      .orderBy(desc(telemetryReadings.recordedAt))
      .limit(limit);
    return rows.map(mapReadingRow);
  }

  async findLatestValidatedByStation(
    stationId: string,
  ): Promise<TelemetryReadingRecord[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(telemetryReadings)
      .where(
        and(
          eq(telemetryReadings.stationId, stationId),
          eq(
            telemetryReadings.validationStatus,
            ReadingValidationStatus.VALIDATED,
          ),
        ),
      )
      .orderBy(desc(telemetryReadings.recordedAt))
      .limit(200);

    const latestByParam = new Map<WaterParameter, TelemetryReadingRecord>();
    for (const row of rows) {
      const param = row.parameterCode as WaterParameter;
      if (!latestByParam.has(param)) {
        latestByParam.set(param, mapReadingRow(row));
      }
    }
    return Array.from(latestByParam.values());
  }

  async findValidatedHistory(params: {
    stationId: string;
    fromTimestamp: Date;
    toTimestamp: Date;
    parameterCodes?: WaterParameter[];
  }): Promise<TelemetryReadingRecord[]> {
    const db = getDb();
    const conditions = [
      eq(telemetryReadings.stationId, params.stationId),
      eq(telemetryReadings.validationStatus, ReadingValidationStatus.VALIDATED),
      gte(telemetryReadings.recordedAt, params.fromTimestamp),
      lte(telemetryReadings.recordedAt, params.toTimestamp),
    ];

    if (params.parameterCodes && params.parameterCodes.length > 0) {
      conditions.push(
        inArray(telemetryReadings.parameterCode, params.parameterCodes),
      );
    }

    const rows = await db
      .select()
      .from(telemetryReadings)
      .where(and(...conditions))
      .orderBy(asc(telemetryReadings.recordedAt));

    return rows.map(mapReadingRow);
  }

  async saveHardwareFault(
    fault: HardwareFaultRecord,
  ): Promise<HardwareFaultRecord> {
    const db = getDb();
    const [saved] = await db
      .insert(hardwareFaults)
      .values({
        id: fault.id,
        stationId: fault.stationId,
        faultType: fault.faultType,
        affectedParameter: fault.affectedParameter,
        status: fault.status,
        diagnosticSummary: fault.diagnosticSummary,
        noticeDeduplicationKey: fault.noticeDeduplicationKey,
        noticeDeliveryStatus: fault.noticeDeliveryStatus,
        detectedAt: fault.detectedAt,
        resolvedAt: fault.resolvedAt,
        resolvedByUserId: fault.resolvedByUserId,
        resolutionNote: fault.resolutionNote,
      })
      .onConflictDoUpdate({
        target: hardwareFaults.id,
        set: {
          status: fault.status,
          diagnosticSummary: fault.diagnosticSummary,
          noticeDeliveryStatus: fault.noticeDeliveryStatus,
          resolvedAt: fault.resolvedAt,
          resolvedByUserId: fault.resolvedByUserId,
          resolutionNote: fault.resolutionNote,
        },
      })
      .returning();
    return mapFaultRow(saved);
  }

  async findOpenFault(
    stationId: string,
    faultType: HardwareFaultType,
    affectedParameter: WaterParameter | null,
  ): Promise<HardwareFaultRecord | null> {
    const db = getDb();
    const conditions = [
      eq(hardwareFaults.stationId, stationId),
      eq(hardwareFaults.faultType, faultType),
      eq(hardwareFaults.status, HardwareFaultStatus.OPEN),
      affectedParameter === null
        ? isNull(hardwareFaults.affectedParameter)
        : eq(hardwareFaults.affectedParameter, affectedParameter),
    ];
    const [row] = await db
      .select()
      .from(hardwareFaults)
      .where(and(...conditions))
      .limit(1);
    return row ? mapFaultRow(row) : null;
  }

  async findHardwareFaultById(
    faultId: string,
  ): Promise<HardwareFaultRecord | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(hardwareFaults)
      .where(eq(hardwareFaults.id, faultId))
      .limit(1);
    return row ? mapFaultRow(row) : null;
  }

  async findHardwareFaults(filters: {
    stationId?: string;
    status?: HardwareFaultStatus;
    faultType?: HardwareFaultType;
  }): Promise<HardwareFaultRecord[]> {
    const db = getDb();
    const conditions = [];
    if (filters.stationId) {
      conditions.push(eq(hardwareFaults.stationId, filters.stationId));
    }
    if (filters.status) {
      conditions.push(eq(hardwareFaults.status, filters.status));
    }
    if (filters.faultType) {
      conditions.push(eq(hardwareFaults.faultType, filters.faultType));
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(hardwareFaults)
            .where(and(...conditions))
            .orderBy(desc(hardwareFaults.detectedAt))
        : await db
            .select()
            .from(hardwareFaults)
            .orderBy(desc(hardwareFaults.detectedAt));

    return rows.map(mapFaultRow);
  }

  async updateHardwareFault(
    fault: HardwareFaultRecord,
  ): Promise<HardwareFaultRecord> {
    return this.saveHardwareFault(fault);
  }
}
