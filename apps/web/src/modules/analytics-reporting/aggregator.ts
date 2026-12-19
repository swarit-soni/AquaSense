import {
  AnalysisTier,
  DeepAnalysisStatus,
  IncidentStatus,
  IncidentVerificationStatus,
  RiskLevel,
  StationSafetyStatus,
} from "@/lib/enums";
import type {
  RecurringPatternSummaryDto,
  StationRiskSummaryDto,
} from "@/lib/intelligence-client";
import type { IncidentRecordView } from "@/modules/incident-alert";
import type { StationSummary } from "@/modules/station-telemetry";
import type {
  EnrichedIncidentLogRow,
  EnrichedRecurringPattern,
  RegionalSummaryCounts,
  StationOverviewRow,
} from "./types";

const SAFETY_STATUS_RANK: Record<StationSafetyStatus, number> = {
  CRITICAL: 0,
  WARNING: 1,
  WATCH: 2,
  SAFE: 3,
  NO_DATA: 4,
};

const ACTIVE_INCIDENT_STATUSES = new Set<IncidentStatus>([
  IncidentStatus.OPEN,
  IncidentStatus.ACKNOWLEDGED,
  IncidentStatus.IN_PROGRESS,
]);

const RISK_LEVEL_RANK: Record<RiskLevel, number> = {
  LOW: 0,
  MODERATE: 1,
  HIGH: 2,
  CRITICAL: 3,
};

export class OverviewAggregator {
  deriveAnalysisTier(
    riskSummary?: StationRiskSummaryDto | null,
  ): AnalysisTier | null {
    if (!riskSummary || !riskSummary.hasAssessment) {
      return null;
    }
    if (riskSummary.deepAnalysisStatus === DeepAnalysisStatus.COMPLETED) {
      return AnalysisTier.SYSTEM_2_DEEP;
    }
    return AnalysisTier.SYSTEM_1_FAST;
  }

  deriveStationSafetyStatus(
    riskSummary?: StationRiskSummaryDto | null,
    activeIncident?: IncidentRecordView | null,
  ): StationSafetyStatus {
    const riskLevel = riskSummary?.hasAssessment
      ? (riskSummary.riskLevel ?? null)
      : null;

    if (
      riskLevel === RiskLevel.CRITICAL ||
      activeIncident?.riskLevel === RiskLevel.CRITICAL ||
      (activeIncident?.verificationStatus ===
        IncidentVerificationStatus.LAB_CONFIRMED &&
        activeIncident.riskLevel === RiskLevel.HIGH)
    ) {
      return StationSafetyStatus.CRITICAL;
    }

    if (
      riskLevel === RiskLevel.HIGH ||
      (activeIncident !== null &&
        activeIncident !== undefined &&
        ACTIVE_INCIDENT_STATUSES.has(activeIncident.status) &&
        (activeIncident.riskLevel === RiskLevel.MODERATE ||
          activeIncident.riskLevel === RiskLevel.HIGH))
    ) {
      return StationSafetyStatus.WARNING;
    }

    if (riskLevel === RiskLevel.MODERATE) {
      return StationSafetyStatus.WATCH;
    }

    if (riskLevel === RiskLevel.LOW && !activeIncident) {
      return StationSafetyStatus.SAFE;
    }

    if (!riskSummary?.hasAssessment && !activeIncident) {
      return StationSafetyStatus.NO_DATA;
    }

    return StationSafetyStatus.WATCH;
  }

  composeStationOverviewRows(
    stations: StationSummary[],
    riskSummaries: StationRiskSummaryDto[],
    activeIncidents: IncidentRecordView[],
  ): StationOverviewRow[] {
    const riskByStation = new Map<string, StationRiskSummaryDto>();
    for (const summary of riskSummaries) {
      riskByStation.set(summary.stationId, summary);
    }

    // Pick the most severe/recent active incident per station
    const activeIncidentByStation = new Map<string, IncidentRecordView>();
    for (const incident of activeIncidents) {
      if (!ACTIVE_INCIDENT_STATUSES.has(incident.status)) {
        continue;
      }
      const existing = activeIncidentByStation.get(incident.stationId);
      if (!existing) {
        activeIncidentByStation.set(incident.stationId, incident);
        continue;
      }
      const existingRank = RISK_LEVEL_RANK[existing.riskLevel];
      const nextRank = RISK_LEVEL_RANK[incident.riskLevel];
      if (
        nextRank > existingRank ||
        (nextRank === existingRank &&
          incident.openedAt.getTime() > existing.openedAt.getTime())
      ) {
        activeIncidentByStation.set(incident.stationId, incident);
      }
    }

    const rows: StationOverviewRow[] = stations.map((station) => {
      const risk = riskByStation.get(station.stationId) ?? null;
      const activeIncident =
        activeIncidentByStation.get(station.stationId) ?? null;
      const hasAssessment = Boolean(risk?.hasAssessment);

      const safetyStatus = this.deriveStationSafetyStatus(risk, activeIncident);
      const analysisTier = this.deriveAnalysisTier(risk);

      return {
        stationId: station.stationId,
        stationCode: station.stationCode,
        name: station.name,
        district: station.district,
        blockOrUlb: station.blockOrUlb,
        villageOrWard: station.villageOrWard,
        sourceType: station.sourceType,
        isPrioritySite: station.isPrioritySite,
        prioritySiteType: station.prioritySiteType,
        operationalStatus: station.operationalStatus,
        safetyStatus,
        riskLevel: hasAssessment ? (risk?.riskLevel ?? null) : null,
        riskScore: hasAssessment ? (risk?.riskScore ?? null) : null,
        trendDirection: hasAssessment ? (risk?.trendDirection ?? null) : null,
        detectedPatternType: hasAssessment
          ? (risk?.detectedPatternType ?? null)
          : null,
        confidenceScore: hasAssessment ? (risk?.confidenceScore ?? null) : null,
        predictedTimeToBreachMinutes: hasAssessment
          ? (risk?.predictedTimeToBreachMinutes ?? null)
          : null,
        projectedBreachParameter: hasAssessment
          ? (risk?.projectedBreachParameter ?? null)
          : null,
        analysisTier,
        deepAnalysisStatus: hasAssessment
          ? (risk?.deepAnalysisStatus ?? null)
          : null,
        hasActiveIncident: activeIncident !== null,
        activeIncidentId: activeIncident ? activeIncident.incidentId : null,
        incidentStatus: activeIncident ? activeIncident.status : null,
        verificationStatus: activeIncident
          ? activeIncident.verificationStatus
          : null,
        lastSeenAt: station.lastSeenAt,
        lastEvaluatedAt:
          hasAssessment && risk?.evaluatedAt
            ? new Date(risk.evaluatedAt)
            : null,
      };
    });

    // Rank: elevated safetyStatus first, priority sites ahead within same tier,
    // riskScore descending, shortest predictedTimeToBreachMinutes ascending, stationCode ascending.
    rows.sort((a, b) => {
      const statusDiff =
        SAFETY_STATUS_RANK[a.safetyStatus] - SAFETY_STATUS_RANK[b.safetyStatus];
      if (statusDiff !== 0) {
        return statusDiff;
      }

      if (a.isPrioritySite !== b.isPrioritySite) {
        return a.isPrioritySite ? -1 : 1;
      }

      const scoreA = a.riskScore ?? -1;
      const scoreB = b.riskScore ?? -1;
      if (scoreA !== scoreB) {
        return scoreB - scoreA;
      }

      const ttbA =
        a.predictedTimeToBreachMinutes !== null
          ? a.predictedTimeToBreachMinutes
          : Number.POSITIVE_INFINITY;
      const ttbB =
        b.predictedTimeToBreachMinutes !== null
          ? b.predictedTimeToBreachMinutes
          : Number.POSITIVE_INFINITY;
      if (ttbA !== ttbB) {
        return ttbA - ttbB;
      }

      return a.stationCode.localeCompare(b.stationCode);
    });

    return rows;
  }

  computeRegionalCounts(rows: StationOverviewRow[]): RegionalSummaryCounts {
    const counts: RegionalSummaryCounts = {
      totalStations: rows.length,
      prioritySiteCount: 0,
      criticalCount: 0,
      warningCount: 0,
      watchCount: 0,
      safeCount: 0,
      noDataCount: 0,
      activeIncidentCount: 0,
      labConfirmedActiveCount: 0,
    };

    for (const row of rows) {
      if (row.isPrioritySite) {
        counts.prioritySiteCount += 1;
      }
      switch (row.safetyStatus) {
        case StationSafetyStatus.CRITICAL:
          counts.criticalCount += 1;
          break;
        case StationSafetyStatus.WARNING:
          counts.warningCount += 1;
          break;
        case StationSafetyStatus.WATCH:
          counts.watchCount += 1;
          break;
        case StationSafetyStatus.SAFE:
          counts.safeCount += 1;
          break;
        case StationSafetyStatus.NO_DATA:
          counts.noDataCount += 1;
          break;
      }
      if (row.hasActiveIncident) {
        counts.activeIncidentCount += 1;
        if (row.verificationStatus === IncidentVerificationStatus.LAB_CONFIRMED) {
          counts.labConfirmedActiveCount += 1;
        }
      }
    }

    return counts;
  }

  enrichRecurringPatterns(
    patterns: RecurringPatternSummaryDto[],
    stationMap: Map<string, StationSummary>,
  ): EnrichedRecurringPattern[] {
    return patterns
      .map((pattern) => {
        const station = stationMap.get(pattern.stationId);
        return {
          ...pattern,
          stationCode: station?.stationCode ?? "UNKNOWN",
          stationName: station?.name ?? "Unknown Station",
          district: station?.district ?? "Unknown",
          blockOrUlb: station?.blockOrUlb ?? "Unknown",
          isPrioritySite: station?.isPrioritySite ?? false,
          prioritySiteType: station?.prioritySiteType ?? "NONE",
        };
      })
      .sort((a, b) => {
        if (a.isPrioritySite !== b.isPrioritySite) {
          return a.isPrioritySite ? -1 : 1;
        }
        if (b.occurrenceCount !== a.occurrenceCount) {
          return b.occurrenceCount - a.occurrenceCount;
        }
        return (
          new Date(b.lastObservedAt).getTime() -
          new Date(a.lastObservedAt).getTime()
        );
      });
  }

  enrichIncidentRows(
    incidents: IncidentRecordView[],
    stationMap: Map<string, StationSummary>,
  ): EnrichedIncidentLogRow[] {
    return incidents
      .map((incident) => {
        const station = stationMap.get(incident.stationId);
        return {
          ...incident,
          district: station?.district ?? null,
          blockOrUlb: station?.blockOrUlb ?? null,
          villageOrWard: station?.villageOrWard ?? null,
          sourceType: station?.sourceType ?? null,
        };
      })
      .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime());
  }
}
