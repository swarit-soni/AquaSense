import { isDatabaseConfigured } from "@/db";
import {
  IncidentVerificationStatus,
  PublicVerificationStatus,
} from "@/lib/enums";
import { DrizzleIncidentRepository } from "./drizzle-repository";
import {
  InMemoryIncidentRepository,
  type IIncidentRepository,
  type ResolvedPublicAdvisoryFilter,
} from "./repository";
import type {
  ContaminationIncidentRecord,
  LocalizedPublicText,
  PublicStationSafetyStatus,
  ResolvedPublicAdvisory,
} from "./types";

function filterValidatedLocalizedText(
  entries: LocalizedPublicText[] | null | undefined,
): LocalizedPublicText[] | null {
  if (!entries || entries.length === 0) {
    return null;
  }
  const validated = entries
    .filter((entry) => entry.templateValidated === true && entry.text.trim().length > 0)
    .map((entry) => ({
      languageCode: entry.languageCode,
      text: entry.text,
      templateValidated: true as const,
    }));
  return validated.length > 0 ? validated : null;
}

function projectActiveIncident(
  stationId: string,
  incident: ContaminationIncidentRecord | null,
  now: Date,
): PublicStationSafetyStatus {
  if (!incident) {
    return {
      stationId,
      hasActiveIncident: false,
      activeIncidentId: null,
      verificationStatus: PublicVerificationStatus.NONE,
      riskLevel: null,
      publicGuidance: null,
      localizedPublicGuidance: null,
      lastUpdatedAt: now,
    };
  }

  const verificationStatus: PublicVerificationStatus =
    incident.verificationStatus === IncidentVerificationStatus.LAB_CONFIRMED
      ? PublicVerificationStatus.LAB_CONFIRMED
      : PublicVerificationStatus.AI_PREDICTED;

  // Explicitly construct allow-listed public object so NO internal fields,
  // System-2 diagnostics, model provenance, userIds, treatmentActions, or
  // escalations can ever leak across the public trust boundary.
  return {
    stationId: incident.stationId,
    hasActiveIncident: true,
    activeIncidentId: incident.id,
    verificationStatus,
    riskLevel: incident.riskLevel,
    publicGuidance: incident.plainLanguageSummary,
    localizedPublicGuidance: filterValidatedLocalizedText(
      incident.localizedPublicGuidance,
    ),
    lastUpdatedAt: new Date(incident.updatedAt.getTime()),
  };
}

function projectResolvedAdvisory(
  incident: ContaminationIncidentRecord,
): ResolvedPublicAdvisory {
  const verificationStatus: "AI_PREDICTED" | "LAB_CONFIRMED" =
    incident.verificationStatus === IncidentVerificationStatus.LAB_CONFIRMED
      ? "LAB_CONFIRMED"
      : "AI_PREDICTED";

  return {
    advisoryId: incident.id,
    stationId: incident.stationId,
    stationCode: incident.stationCode,
    stationName: incident.stationName,
    verificationStatus,
    peakRiskLevel: incident.peakRiskLevel,
    openedAt: new Date(incident.openedAt.getTime()),
    resolvedAt: new Date((incident.resolvedAt ?? incident.updatedAt).getTime()),
    publicAdvisorySummary: incident.publicAdvisorySummary ?? "",
    localizedAdvisorySummaries: filterValidatedLocalizedText(
      incident.localizedAdvisorySummaries,
    ),
    labReferenceNumber: incident.labReferenceNumber,
  };
}

/**
 * Trust-boundary projector for the login-free Public Status interface.
 * Never invokes Identity & Access Control and strictly excludes all internal
 * operational data, System-2 diagnostics, model provenance, and FALSE_ALARM records.
 */
export class PublicStatusSanitizer {
  constructor(
    private readonly repository: IIncidentRepository = isDatabaseConfigured()
      ? new DrizzleIncidentRepository()
      : new InMemoryIncidentRepository(),
  ) {}

  async buildPublicStationStatus(
    stationId: string,
    now: Date = new Date(),
  ): Promise<PublicStationSafetyStatus> {
    const activeIncident =
      await this.repository.findActiveByStationId(stationId);
    return projectActiveIncident(stationId, activeIncident, now);
  }

  async buildMultiStationPublicStatus(
    stationIds: string[],
    now: Date = new Date(),
  ): Promise<PublicStationSafetyStatus[]> {
    const activeByStation =
      await this.repository.findActiveByStationIds(stationIds);
    return stationIds.map((stationId) =>
      projectActiveIncident(
        stationId,
        activeByStation.get(stationId) ?? null,
        now,
      ),
    );
  }

  async buildResolvedPublicAdvisories(
    filters: ResolvedPublicAdvisoryFilter = {},
  ): Promise<ResolvedPublicAdvisory[]> {
    const resolvedIncidents =
      await this.repository.findResolvedPublicAdvisories(filters);
    return resolvedIncidents.map(projectResolvedAdvisory);
  }
}
