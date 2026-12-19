import crypto from "node:crypto";
import {
  HardwareFaultStatus,
  ReadingValidationStatus,
  StationOperationalStatus,
  type HardwareFaultType,
  type WaterParameter,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type {
  HardwareFaultRecord,
  ListStationsInput,
  MonitoringStationRecord,
  ParameterLimitRecord,
  TelemetryIngestionResult,
  TelemetryReadingRecord,
} from "./types";

// ---------------------------------------------------------------------------
// Repository Interfaces (ready for Drizzle PostgreSQL swap)
// ---------------------------------------------------------------------------

export interface IStationRepository {
  saveStation(station: MonitoringStationRecord): Promise<MonitoringStationRecord>;
  findById(stationId: string): Promise<MonitoringStationRecord | null>;
  findByStationCode(stationCode: string): Promise<MonitoringStationRecord | null>;
  searchStations(filters: ListStationsInput): Promise<MonitoringStationRecord[]>;
  findActiveStations(): Promise<MonitoringStationRecord[]>;
  updateLastSeenAt(stationId: string, lastSeenAt: Date): Promise<void>;
  saveParameterLimits(
    stationId: string,
    limits: Array<Omit<ParameterLimitRecord, "id" | "stationId" | "isActive" | "updatedAt">>,
    now?: Date,
  ): Promise<ParameterLimitRecord[]>;
  findActiveLimitsByStation(stationId: string): Promise<ParameterLimitRecord[]>;
}

export interface ITelemetryRepository {
  saveReadings(readings: TelemetryReadingRecord[]): Promise<TelemetryReadingRecord[]>;
  findByStationAndPacketId(
    stationId: string,
    packetId: string,
  ): Promise<TelemetryIngestionResult | null>;
  saveIngestionResult(
    stationId: string,
    packetId: string,
    result: TelemetryIngestionResult,
  ): Promise<void>;
  findRecentReadings(
    stationId: string,
    parameterCode: WaterParameter,
    limit: number,
  ): Promise<TelemetryReadingRecord[]>;
  findLatestValidatedByStation(
    stationId: string,
  ): Promise<TelemetryReadingRecord[]>;
  findValidatedHistory(params: {
    stationId: string;
    fromTimestamp: Date;
    toTimestamp: Date;
    parameterCodes?: WaterParameter[];
  }): Promise<TelemetryReadingRecord[]>;
  saveHardwareFault(fault: HardwareFaultRecord): Promise<HardwareFaultRecord>;
  findOpenFault(
    stationId: string,
    faultType: HardwareFaultType,
    affectedParameter: WaterParameter | null,
  ): Promise<HardwareFaultRecord | null>;
  findHardwareFaultById(faultId: string): Promise<HardwareFaultRecord | null>;
  findHardwareFaults(filters: {
    stationId?: string;
    status?: HardwareFaultStatus;
    faultType?: HardwareFaultType;
  }): Promise<HardwareFaultRecord[]>;
  updateHardwareFault(
    fault: HardwareFaultRecord,
  ): Promise<HardwareFaultRecord>;
}

// ---------------------------------------------------------------------------
// Global Singleton In-Memory Store
// ---------------------------------------------------------------------------

interface StationTelemetryMemoryState {
  stationsById: Map<string, MonitoringStationRecord>;
  stationIdByCode: Map<string, string>;
  parameterLimits: ParameterLimitRecord[];
  readings: TelemetryReadingRecord[];
  ingestionResultsByKey: Map<string, TelemetryIngestionResult>;
  hardwareFaultsById: Map<string, HardwareFaultRecord>;
}

declare global {
  // eslint-disable-next-line no-var
  var __aquasenseStationTelemetryStore: StationTelemetryMemoryState | undefined;
}

function getStoreState(): StationTelemetryMemoryState {
  if (!globalThis.__aquasenseStationTelemetryStore) {
    globalThis.__aquasenseStationTelemetryStore = {
      stationsById: new Map(),
      stationIdByCode: new Map(),
      parameterLimits: [],
      readings: [],
      ingestionResultsByKey: new Map(),
      hardwareFaultsById: new Map(),
    };
  }
  return globalThis.__aquasenseStationTelemetryStore;
}

export function resetStationTelemetryStore(): void {
  globalThis.__aquasenseStationTelemetryStore = {
    stationsById: new Map(),
    stationIdByCode: new Map(),
    parameterLimits: [],
    readings: [],
    ingestionResultsByKey: new Map(),
    hardwareFaultsById: new Map(),
  };
}

// ---------------------------------------------------------------------------
// In-Memory Implementations
// ---------------------------------------------------------------------------

export class InMemoryStationRepository implements IStationRepository {
  async saveStation(
    station: MonitoringStationRecord,
  ): Promise<MonitoringStationRecord> {
    const state = getStoreState();
    const normalizedCode = station.stationCode.trim().toUpperCase();
    const existingOwner = state.stationIdByCode.get(normalizedCode);

    if (existingOwner && existingOwner !== station.id) {
      throw new AppError(
        "STATION_CODE_ALREADY_EXISTS",
        `Station code '${normalizedCode}' is already registered.`,
        409,
      );
    }

    const record: MonitoringStationRecord = {
      ...station,
      stationCode: normalizedCode,
    };
    state.stationsById.set(record.id, record);
    state.stationIdByCode.set(record.stationCode, record.id);
    return { ...record };
  }

  async findById(stationId: string): Promise<MonitoringStationRecord | null> {
    const record = getStoreState().stationsById.get(stationId);
    return record ? { ...record } : null;
  }

  async findByStationCode(
    stationCode: string,
  ): Promise<MonitoringStationRecord | null> {
    const state = getStoreState();
    const id = state.stationIdByCode.get(stationCode.trim().toUpperCase());
    if (!id) return null;
    const record = state.stationsById.get(id);
    return record ? { ...record } : null;
  }

  async searchStations(
    filters: ListStationsInput,
  ): Promise<MonitoringStationRecord[]> {
    const query = filters.searchQuery?.trim().toLowerCase();
    const results: MonitoringStationRecord[] = [];

    for (const station of getStoreState().stationsById.values()) {
      if (
        filters.district &&
        station.district.toLowerCase() !== filters.district.toLowerCase()
      ) {
        continue;
      }
      if (
        filters.blockOrUlb &&
        station.blockOrUlb.toLowerCase() !== filters.blockOrUlb.toLowerCase()
      ) {
        continue;
      }
      if (filters.sourceType && station.sourceType !== filters.sourceType) {
        continue;
      }
      if (
        filters.isPrioritySite !== undefined &&
        station.isPrioritySite !== filters.isPrioritySite
      ) {
        continue;
      }
      if (
        filters.operationalStatus &&
        station.operationalStatus !== filters.operationalStatus
      ) {
        continue;
      }
      if (query) {
        const haystack = [
          station.stationCode,
          station.name,
          station.district,
          station.blockOrUlb,
          station.villageOrWard,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) continue;
      }
      results.push({ ...station });
    }

    results.sort((a, b) => a.stationCode.localeCompare(b.stationCode));
    return results;
  }

  async findActiveStations(): Promise<MonitoringStationRecord[]> {
    const results: MonitoringStationRecord[] = [];
    for (const station of getStoreState().stationsById.values()) {
      if (station.operationalStatus === StationOperationalStatus.ACTIVE) {
        results.push({ ...station });
      }
    }
    return results;
  }

  async updateLastSeenAt(stationId: string, lastSeenAt: Date): Promise<void> {
    const station = getStoreState().stationsById.get(stationId);
    if (station) {
      station.lastSeenAt = lastSeenAt;
      station.updatedAt = new Date();
    }
  }

  async saveParameterLimits(
    stationId: string,
    limits: Array<
      Omit<ParameterLimitRecord, "id" | "stationId" | "isActive" | "updatedAt">
    >,
    now: Date = new Date(),
  ): Promise<ParameterLimitRecord[]> {
    const state = getStoreState();

    // Non-destructive: mark previous active limits inactive
    for (const existing of state.parameterLimits) {
      if (existing.stationId === stationId && existing.isActive) {
        existing.isActive = false;
        existing.updatedAt = now;
      }
    }

    const saved: ParameterLimitRecord[] = [];
    for (const item of limits) {
      const record: ParameterLimitRecord = {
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
      };
      state.parameterLimits.push(record);
      saved.push({ ...record });
    }

    return saved;
  }

  async findActiveLimitsByStation(
    stationId: string,
  ): Promise<ParameterLimitRecord[]> {
    return getStoreState()
      .parameterLimits.filter((l) => l.stationId === stationId && l.isActive)
      .map((l) => ({ ...l }));
  }
}

export class InMemoryTelemetryRepository implements ITelemetryRepository {
  async saveReadings(
    readings: TelemetryReadingRecord[],
  ): Promise<TelemetryReadingRecord[]> {
    const state = getStoreState();
    const copies = readings.map((r) => ({ ...r }));
    state.readings.push(...copies);
    return copies.map((r) => ({ ...r }));
  }

  async findByStationAndPacketId(
    stationId: string,
    packetId: string,
  ): Promise<TelemetryIngestionResult | null> {
    const key = `${stationId}::${packetId}`;
    const existing = getStoreState().ingestionResultsByKey.get(key);
    return existing ? { ...existing } : null;
  }

  async saveIngestionResult(
    stationId: string,
    packetId: string,
    result: TelemetryIngestionResult,
  ): Promise<void> {
    const key = `${stationId}::${packetId}`;
    getStoreState().ingestionResultsByKey.set(key, { ...result });
  }

  async findRecentReadings(
    stationId: string,
    parameterCode: WaterParameter,
    limit: number,
  ): Promise<TelemetryReadingRecord[]> {
    const matching = getStoreState()
      .readings.filter(
        (r) => r.stationId === stationId && r.parameterCode === parameterCode,
      )
      .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
      .slice(0, limit);

    return matching.map((r) => ({ ...r }));
  }

  /**
   * STRICTLY filters on validationStatus === VALIDATED.
   * Quarantined readings are NEVER returned.
   */
  async findLatestValidatedByStation(
    stationId: string,
  ): Promise<TelemetryReadingRecord[]> {
    const latestByParam = new Map<WaterParameter, TelemetryReadingRecord>();

    for (const reading of getStoreState().readings) {
      if (
        reading.stationId !== stationId ||
        reading.validationStatus !== ReadingValidationStatus.VALIDATED
      ) {
        continue;
      }

      const prev = latestByParam.get(reading.parameterCode);
      if (
        !prev ||
        reading.recordedAt.getTime() >= prev.recordedAt.getTime()
      ) {
        latestByParam.set(reading.parameterCode, reading);
      }
    }

    return Array.from(latestByParam.values()).map((r) => ({ ...r }));
  }

  /**
   * STRICTLY filters on validationStatus === VALIDATED.
   * Quarantined readings are NEVER returned.
   */
  async findValidatedHistory(params: {
    stationId: string;
    fromTimestamp: Date;
    toTimestamp: Date;
    parameterCodes?: WaterParameter[];
  }): Promise<TelemetryReadingRecord[]> {
    const paramSet =
      params.parameterCodes && params.parameterCodes.length > 0
        ? new Set(params.parameterCodes)
        : null;

    const fromMs = params.fromTimestamp.getTime();
    const toMs = params.toTimestamp.getTime();

    return getStoreState()
      .readings.filter((r) => {
        if (r.stationId !== params.stationId) return false;
        if (r.validationStatus !== ReadingValidationStatus.VALIDATED) return false;
        if (paramSet && !paramSet.has(r.parameterCode)) return false;
        const ts = r.recordedAt.getTime();
        return ts >= fromMs && ts <= toMs;
      })
      .sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime())
      .map((r) => ({ ...r }));
  }

  async saveHardwareFault(
    fault: HardwareFaultRecord,
  ): Promise<HardwareFaultRecord> {
    const copy = { ...fault };
    getStoreState().hardwareFaultsById.set(copy.id, copy);
    return { ...copy };
  }

  async findOpenFault(
    stationId: string,
    faultType: HardwareFaultType,
    affectedParameter: WaterParameter | null,
  ): Promise<HardwareFaultRecord | null> {
    for (const fault of getStoreState().hardwareFaultsById.values()) {
      if (
        fault.stationId === stationId &&
        fault.faultType === faultType &&
        fault.affectedParameter === affectedParameter &&
        fault.status === HardwareFaultStatus.OPEN
      ) {
        return { ...fault };
      }
    }
    return null;
  }

  async findHardwareFaultById(
    faultId: string,
  ): Promise<HardwareFaultRecord | null> {
    const record = getStoreState().hardwareFaultsById.get(faultId);
    return record ? { ...record } : null;
  }

  async findHardwareFaults(filters: {
    stationId?: string;
    status?: HardwareFaultStatus;
    faultType?: HardwareFaultType;
  }): Promise<HardwareFaultRecord[]> {
    const results: HardwareFaultRecord[] = [];
    for (const fault of getStoreState().hardwareFaultsById.values()) {
      if (filters.stationId && fault.stationId !== filters.stationId) continue;
      if (filters.status && fault.status !== filters.status) continue;
      if (filters.faultType && fault.faultType !== filters.faultType) continue;
      results.push({ ...fault });
    }
    results.sort((a, b) => b.detectedAt.getTime() - a.detectedAt.getTime());
    return results;
  }

  async updateHardwareFault(
    fault: HardwareFaultRecord,
  ): Promise<HardwareFaultRecord> {
    const copy = { ...fault };
    getStoreState().hardwareFaultsById.set(copy.id, copy);
    return { ...copy };
  }
}
