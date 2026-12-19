import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  StationRegistryService,
  TelemetryIngestionService,
} from "./service";
import {
  checkOfflineStationsInputSchema,
  getHardwareFaultsInputSchema,
  getInternalTelemetryViewInputSchema,
  getLatestValidatedReadingsInputSchema,
  getStationMetadataInputSchema,
  getValidatedTelemetryHistoryInputSchema,
  ingestTelemetryInputSchema,
  listStationsInputSchema,
  registerStationInputSchema,
  resolveHardwareFaultInputSchema,
  updateStationInputSchema,
  type CheckOfflineStationsInput,
  type GetHardwareFaultsInput,
  type GetInternalTelemetryViewInput,
  type GetLatestValidatedReadingsInput,
  type GetStationMetadataInput,
  type GetValidatedTelemetryHistoryInput,
  type HardwareFaultSummary,
  type IngestTelemetryInput,
  type InternalTelemetryView,
  type LatestValidatedTelemetry,
  type ListStationsInput,
  type OfflineCheckSummary,
  type RegisterStationInput,
  type ResolveHardwareFaultInput,
  type StationProfile,
  type StationRegistrationResult,
  type StationSummary,
  type TelemetryIngestionResult,
  type UpdateStationInput,
  type ValidatedTelemetryHistory,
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

export class StationTelemetryController {
  constructor(
    private readonly registryService: StationRegistryService = new StationRegistryService(),
    private readonly ingestionService: TelemetryIngestionService = new TelemetryIngestionService(),
  ) {}

  async registerStation(
    input: RegisterStationInput,
  ): Promise<StationRegistrationResult> {
    const data = parseInput(registerStationInputSchema, input);
    return this.registryService.createStation(data);
  }

  async updateStation(input: UpdateStationInput): Promise<StationProfile> {
    const data = parseInput(updateStationInputSchema, input);
    return this.registryService.modifyStation(data);
  }

  async getStationMetadata(
    input: GetStationMetadataInput | string,
  ): Promise<StationProfile> {
    const raw = typeof input === "string" ? { stationId: input } : input;
    const data = parseInput(getStationMetadataInputSchema, raw);
    return this.registryService.fetchStationMetadata(data.stationId);
  }

  async listStations(
    input: ListStationsInput = {},
  ): Promise<StationSummary[]> {
    const data = parseInput(listStationsInputSchema, input);
    return this.registryService.searchStations(data);
  }

  async ingestTelemetry(
    input: IngestTelemetryInput,
  ): Promise<TelemetryIngestionResult> {
    const data = parseInput(ingestTelemetryInputSchema, input);
    return this.ingestionService.processTelemetryPacket(data);
  }

  async checkOfflineStations(
    input: CheckOfflineStationsInput = {},
  ): Promise<OfflineCheckSummary> {
    const data = parseInput(checkOfflineStationsInputSchema, input);
    return this.ingestionService.scanForOfflineStations(data.evaluatedAt);
  }

  async getLatestValidatedReadings(
    input: GetLatestValidatedReadingsInput | string,
  ): Promise<LatestValidatedTelemetry> {
    const raw = typeof input === "string" ? { stationId: input } : input;
    const data = parseInput(getLatestValidatedReadingsInputSchema, raw);
    return this.ingestionService.fetchLatestValidated(data.stationId);
  }

  async getValidatedTelemetryHistory(
    input: GetValidatedTelemetryHistoryInput,
  ): Promise<ValidatedTelemetryHistory> {
    const data = parseInput(getValidatedTelemetryHistoryInputSchema, input);
    return this.ingestionService.fetchValidatedHistory(data);
  }

  async getInternalTelemetryView(
    input: GetInternalTelemetryViewInput,
  ): Promise<InternalTelemetryView> {
    const data = parseInput(getInternalTelemetryViewInputSchema, input);
    return this.ingestionService.fetchInternalTelemetryView(data);
  }

  async getHardwareFaults(
    input: GetHardwareFaultsInput,
  ): Promise<HardwareFaultSummary[]> {
    const data = parseInput(getHardwareFaultsInputSchema, input);
    return this.registryService.listHardwareFaults(data);
  }

  async resolveHardwareFault(
    input: ResolveHardwareFaultInput,
  ): Promise<HardwareFaultSummary> {
    const data = parseInput(resolveHardwareFaultInputSchema, input);
    return this.registryService.closeHardwareFault(data);
  }
}

const defaultController = new StationTelemetryController();

export const registerStation = (
  input: RegisterStationInput,
): Promise<StationRegistrationResult> =>
  defaultController.registerStation(input);

export const updateStation = (
  input: UpdateStationInput,
): Promise<StationProfile> => defaultController.updateStation(input);

export const getStationMetadata = (
  input: GetStationMetadataInput | string,
): Promise<StationProfile> => defaultController.getStationMetadata(input);

export const listStations = (
  input?: ListStationsInput,
): Promise<StationSummary[]> => defaultController.listStations(input);

export const ingestTelemetry = (
  input: IngestTelemetryInput,
): Promise<TelemetryIngestionResult> =>
  defaultController.ingestTelemetry(input);

export const checkOfflineStations = (
  input?: CheckOfflineStationsInput,
): Promise<OfflineCheckSummary> =>
  defaultController.checkOfflineStations(input);

export const getLatestValidatedReadings = (
  input: GetLatestValidatedReadingsInput | string,
): Promise<LatestValidatedTelemetry> =>
  defaultController.getLatestValidatedReadings(input);

export const getValidatedTelemetryHistory = (
  input: GetValidatedTelemetryHistoryInput,
): Promise<ValidatedTelemetryHistory> =>
  defaultController.getValidatedTelemetryHistory(input);

export const getInternalTelemetryView = (
  input: GetInternalTelemetryViewInput,
): Promise<InternalTelemetryView> =>
  defaultController.getInternalTelemetryView(input);

export const getHardwareFaults = (
  input: GetHardwareFaultsInput,
): Promise<HardwareFaultSummary[]> =>
  defaultController.getHardwareFaults(input);

export const resolveHardwareFault = (
  input: ResolveHardwareFaultInput,
): Promise<HardwareFaultSummary> =>
  defaultController.resolveHardwareFault(input);

export { ProbeHealthValidator, type ProbeValidationOutcome } from "./validator";
export {
  InMemoryStationRepository,
  InMemoryTelemetryRepository,
  resetStationTelemetryStore,
  type IStationRepository,
  type ITelemetryRepository,
} from "./repository";
export {
  StationRegistryService,
  TelemetryIngestionService,
  type HardwareNoticePort,
  type StationIdentityPort,
} from "./service";
export * from "./types";
