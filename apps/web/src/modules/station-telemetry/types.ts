import { z } from "zod";
import {
  HARDWARE_FAULT_STATUS_VALUES,
  HARDWARE_FAULT_TYPE_VALUES,
  NOTICE_DELIVERY_STATE_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  READING_VALIDATION_STATUS_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
  type HardwareFaultStatus,
  type HardwareFaultType,
  type NoticeDeliveryState,
  type PrioritySiteType,
  type ReadingValidationStatus,
  type StationOperationalStatus,
  type WaterParameter,
  type WaterSourceType,
} from "@/lib/enums";

// ---------------------------------------------------------------------------
// Domain Records
// ---------------------------------------------------------------------------

export interface MonitoringStationRecord {
  id: string;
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
  operationalStatus: StationOperationalStatus;
  expectedReportingIntervalMinutes: number;
  deviceKeyHash: string;
  lastSeenAt: Date | null;
  createdByUserId: string;
  updatedByUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ParameterLimitRecord {
  id: string;
  stationId: string;
  parameterCode: WaterParameter;
  unit: string;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  physicalMin: number;
  physicalMax: number;
  flatlineWindowCount: number;
  isActive: boolean;
  updatedAt: Date;
}

export interface TelemetryReadingRecord {
  id: string;
  stationId: string;
  packetId: string;
  parameterCode: WaterParameter;
  value: number;
  unit: string;
  recordedAt: Date;
  receivedAt: Date;
  validationStatus: ReadingValidationStatus;
  quarantineReason: string | null;
}

export interface HardwareFaultRecord {
  id: string;
  stationId: string;
  faultType: HardwareFaultType;
  affectedParameter: WaterParameter | null;
  status: HardwareFaultStatus;
  diagnosticSummary: string;
  noticeDeduplicationKey: string;
  noticeDeliveryStatus: NoticeDeliveryState;
  detectedAt: Date;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
  resolutionNote: string | null;
}

// ---------------------------------------------------------------------------
// Output DTOs (LLD Section 3)
// ---------------------------------------------------------------------------

export interface ParameterLimitSummary {
  parameterCode: WaterParameter;
  unit: string;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
  physicalMin: number;
  physicalMax: number;
  flatlineWindowCount: number;
}

export interface StationSummary {
  stationId: string;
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
  operationalStatus: StationOperationalStatus;
  lastSeenAt: Date | null;
}

export interface StationProfile extends StationSummary {
  expectedReportingIntervalMinutes: number;
  parameterLimits: ParameterLimitSummary[];
}

export interface StationRegistrationResult {
  station: StationProfile;
  initialDeviceKey: string;
}

export interface TelemetryIngestionResult {
  stationId: string;
  packetId: string;
  validatedCount: number;
  quarantinedCount: number;
  openedFaultIds: string[];
  resolvedFaultIds: string[];
  receivedAt: Date;
}

export interface OfflineCheckSummary {
  stationsChecked: number;
  newlyOfflineStationIds: string[];
  openedFaultIds: string[];
  failedNoticeFaultIds: string[];
}

export interface ValidatedReadingItem {
  parameterCode: WaterParameter;
  value: number;
  unit: string;
  recordedAt: Date;
  bisAcceptableMin: number | null;
  bisAcceptableMax: number | null;
  bisPermissibleMax: number | null;
}

export interface LatestValidatedTelemetry {
  stationId: string;
  stationCode: string;
  lastValidatedAt: Date | null;
  readings: ValidatedReadingItem[];
}

export interface ValidatedTelemetryHistory {
  stationId: string;
  stationCode: string;
  fromTimestamp: Date;
  toTimestamp: Date;
  parameterLimits: ParameterLimitSummary[];
  readings: ValidatedReadingItem[];
}

export type StationConnectivityStatus =
  | "ONLINE"
  | "OFFLINE"
  | "MAINTENANCE"
  | "DECOMMISSIONED"
  | "NO_DATA";

export interface InternalTelemetryView {
  station: StationProfile;
  latestValidatedReadings: LatestValidatedTelemetry;
  historicalValidatedReadings: ValidatedReadingItem[];
  openHardwareFaultCount: number;
  stationConnectivityStatus: StationConnectivityStatus;
}

export interface HardwareFaultSummary {
  faultId: string;
  stationId: string;
  stationCode: string;
  faultType: HardwareFaultType;
  affectedParameter: WaterParameter | null;
  status: HardwareFaultStatus;
  diagnosticSummary: string;
  noticeDeliveryStatus: NoticeDeliveryState;
  detectedAt: Date;
  resolvedAt: Date | null;
  resolutionNote: string | null;
}

// ---------------------------------------------------------------------------
// Zod Input Validation Schemas
// ---------------------------------------------------------------------------

const uuidSchema = z.string().uuid();
const dateInputSchema = z.coerce.date();

export const parameterLimitInputSchema = z.object({
  parameterCode: z.enum(WATER_PARAMETER_VALUES),
  unit: z.string().trim().min(1).max(32),
  bisAcceptableMin: z.number().finite().nullable().optional(),
  bisAcceptableMax: z.number().finite().nullable().optional(),
  bisPermissibleMax: z.number().finite().nullable().optional(),
  physicalMin: z.number().finite(),
  physicalMax: z.number().finite(),
  flatlineWindowCount: z.number().int().default(4),
});
export type ParameterLimitInput = z.input<typeof parameterLimitInputSchema>;

export const registerStationInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationCode: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(200),
  district: z.string().trim().min(1).max(120),
  blockOrUlb: z.string().trim().min(1).max(120),
  villageOrWard: z.string().trim().min(1).max(120),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  sourceType: z.enum(WATER_SOURCE_TYPE_VALUES),
  isPrioritySite: z.boolean(),
  prioritySiteType: z.enum(PRIORITY_SITE_TYPE_VALUES),
  expectedReportingIntervalMinutes: z.number().int().min(1).max(1440).default(15),
  parameterLimits: z.array(parameterLimitInputSchema).min(1),
});
export type RegisterStationInput = z.input<typeof registerStationInputSchema>;

export const updateStationInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema,
  name: z.string().trim().min(2).max(200).optional(),
  district: z.string().trim().min(1).max(120).optional(),
  blockOrUlb: z.string().trim().min(1).max(120).optional(),
  villageOrWard: z.string().trim().min(1).max(120).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  sourceType: z.enum(WATER_SOURCE_TYPE_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  prioritySiteType: z.enum(PRIORITY_SITE_TYPE_VALUES).optional(),
  operationalStatus: z.enum(STATION_OPERATIONAL_STATUS_VALUES).optional(),
  expectedReportingIntervalMinutes: z.number().int().min(1).max(1440).optional(),
  parameterLimits: z.array(parameterLimitInputSchema).min(1).optional(),
});
export type UpdateStationInput = z.input<typeof updateStationInputSchema>;

export const getStationMetadataInputSchema = z.object({
  stationId: uuidSchema,
});
export type GetStationMetadataInput = z.infer<
  typeof getStationMetadataInputSchema
>;

export const listStationsInputSchema = z.object({
  district: z.string().trim().min(1).optional(),
  blockOrUlb: z.string().trim().min(1).optional(),
  searchQuery: z.string().trim().min(1).optional(),
  sourceType: z.enum(WATER_SOURCE_TYPE_VALUES).optional(),
  isPrioritySite: z.boolean().optional(),
  operationalStatus: z.enum(STATION_OPERATIONAL_STATUS_VALUES).optional(),
});
export type ListStationsInput = z.infer<typeof listStationsInputSchema>;

export const rawParameterReadingSchema = z.object({
  parameterCode: z.enum(WATER_PARAMETER_VALUES),
  value: z.number().finite(),
  unit: z.string().trim().min(1).max(32),
});
export type RawParameterReading = z.infer<typeof rawParameterReadingSchema>;

export const ingestTelemetryInputSchema = z.object({
  stationCode: z.string().trim().min(1),
  deviceKey: z.string().trim().min(1),
  packetId: z.string().trim().min(1).max(128),
  recordedAt: dateInputSchema,
  readings: z.array(rawParameterReadingSchema).min(1),
});
export type IngestTelemetryInput = z.input<typeof ingestTelemetryInputSchema>;

export const checkOfflineStationsInputSchema = z.object({
  evaluatedAt: dateInputSchema.default(() => new Date()),
});
export type CheckOfflineStationsInput = z.input<
  typeof checkOfflineStationsInputSchema
>;

export const getLatestValidatedReadingsInputSchema = z.object({
  stationId: uuidSchema,
});
export type GetLatestValidatedReadingsInput = z.infer<
  typeof getLatestValidatedReadingsInputSchema
>;

export const getValidatedTelemetryHistoryInputSchema = z.object({
  stationId: uuidSchema,
  fromTimestamp: dateInputSchema,
  toTimestamp: dateInputSchema,
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).optional(),
});
export type GetValidatedTelemetryHistoryInput = z.input<
  typeof getValidatedTelemetryHistoryInputSchema
>;

export const getInternalTelemetryViewInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema,
  fromTimestamp: dateInputSchema.optional(),
  toTimestamp: dateInputSchema.optional(),
  parameterCodes: z.array(z.enum(WATER_PARAMETER_VALUES)).optional(),
});
export type GetInternalTelemetryViewInput = z.input<
  typeof getInternalTelemetryViewInputSchema
>;

export const getHardwareFaultsInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  stationId: uuidSchema.optional(),
  status: z.enum(HARDWARE_FAULT_STATUS_VALUES).optional(),
  faultType: z.enum(HARDWARE_FAULT_TYPE_VALUES).optional(),
});
export type GetHardwareFaultsInput = z.infer<
  typeof getHardwareFaultsInputSchema
>;

export const resolveHardwareFaultInputSchema = z.object({
  actorSessionToken: z.string().trim().min(1),
  faultId: uuidSchema,
  resolutionNote: z.string().trim().min(1).max(1000),
});
export type ResolveHardwareFaultInput = z.infer<
  typeof resolveHardwareFaultInputSchema
>;

export type {
  HardwareFaultStatus,
  HardwareFaultType,
  NoticeDeliveryState,
  PrioritySiteType,
  ReadingValidationStatus,
  StationOperationalStatus,
  WaterParameter,
  WaterSourceType,
};
export {
  HARDWARE_FAULT_STATUS_VALUES,
  HARDWARE_FAULT_TYPE_VALUES,
  NOTICE_DELIVERY_STATE_VALUES,
  PRIORITY_SITE_TYPE_VALUES,
  READING_VALIDATION_STATUS_VALUES,
  STATION_OPERATIONAL_STATUS_VALUES,
  WATER_PARAMETER_VALUES,
  WATER_SOURCE_TYPE_VALUES,
};
