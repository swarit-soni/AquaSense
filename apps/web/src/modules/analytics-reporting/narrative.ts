import { NarrativeBriefType, QueryIntent } from "@/lib/enums";
import type {
  AnalyticsQueryPlan,
  GroundedClaim,
  GroundedEvidenceBundle,
} from "./types";

export const MANDATORY_NARRATIVE_DISCLAIMER =
  "Analytical summary grounded in AquaSense structured records. Formal BIS IS 10500:2012 laboratory verification records and deterministic regulatory exports remain the authoritative compliance record.";

export interface DeterministicBriefOutput {
  title: string;
  executiveSummary: string;
  claims: GroundedClaim[];
  disclaimer: string;
}

export interface DeterministicQaOutput {
  answerSummary: string;
  claims: GroundedClaim[];
  disclaimer: string;
}

export class DeterministicNarrativeFormatter {
  formatExecutiveBriefDeterministically(
    briefType: NarrativeBriefType,
    evidence: GroundedEvidenceBundle,
  ): DeterministicBriefOutput {
    const claims: GroundedClaim[] = [];
    let title: string;
    let executiveSummary: string;

    if (
      briefType === NarrativeBriefType.REGIONAL_EXECUTIVE_BRIEF &&
      evidence.regionalOverview
    ) {
      const overview = evidence.regionalOverview;
      const totals = overview.totals;
      title = `Regional Water Safety Executive Brief (${evidence.scopeSummary})`;

      const topStations = overview.stations.slice(0, 5);
      topStations.forEach((row, idx) => {
        const citation = evidence.citations.find(
          (c) => c.entityId === row.stationId,
        );
        const citationIds = citation
          ? [citation.citationId]
          : evidence.citations.slice(0, 1).map((c) => c.citationId);
        const riskDetail =
          row.riskLevel !== null
            ? `risk ${row.riskLevel}${row.riskScore !== null ? ` (score ${row.riskScore})` : ""}`
            : "no risk assessment recorded";
        const ttbDetail =
          row.predictedTimeToBreachMinutes !== null
            ? `, projected BIS breach in ${row.predictedTimeToBreachMinutes} min${row.projectedBreachParameter ? ` (${row.projectedBreachParameter})` : ""}`
            : "";
        const incidentDetail = row.hasActiveIncident
          ? `, active incident ${row.incidentStatus ?? "OPEN"} (${row.verificationStatus ?? "AI_PREDICTED"})`
          : "";

        claims.push({
          claimId: `C${idx + 1}`,
          statementText: `${row.stationCode} (${row.name}${row.isPrioritySite ? `, Priority ${row.prioritySiteType}` : ""}) is ${row.safetyStatus}: ${riskDetail}${ttbDetail}${incidentDetail}.`,
          citationIds,
          numericValuesVerified: true,
        });
      });

      executiveSummary =
        `Across ${totals.totalStations} monitored station(s) (${totals.prioritySiteCount} priority site(s)), ` +
        `${totals.criticalCount} are CRITICAL, ${totals.warningCount} WARNING, ${totals.watchCount} WATCH, ` +
        `${totals.safeCount} SAFE, and ${totals.noDataCount} NO_DATA. ` +
        `Active contamination incidents: ${totals.activeIncidentCount} (${totals.labConfirmedActiveCount} lab-confirmed). ` +
        `Data completeness: ${overview.dataCompleteness}.`;
    } else if (
      briefType === NarrativeBriefType.RECURRING_PATTERNS_BRIEF &&
      evidence.recurringPatterns
    ) {
      const report = evidence.recurringPatterns;
      title = `Recurring Contamination Patterns Brief (${evidence.scopeSummary})`;

      report.patterns.slice(0, 5).forEach((pattern, idx) => {
        const citation = evidence.citations.find(
          (c) => c.entityId === pattern.patternId,
        );
        const citationIds = citation
          ? [citation.citationId]
          : evidence.citations.slice(0, 1).map((c) => c.citationId);

        claims.push({
          claimId: `C${idx + 1}`,
          statementText: `${pattern.stationCode} (${pattern.stationName}, ${pattern.district}) recorded ${pattern.occurrenceCount} occurrence(s) of ${pattern.patternType} (peak risk ${pattern.peakRiskLevel}, typical window: ${pattern.typicalTimeWindow}).`,
          citationIds,
          numericValuesVerified: true,
        });
      });

      executiveSummary =
        `Identified ${report.totalPatterns} recurring contamination pattern(s) between ` +
        `${report.fromTimestamp.toISOString()} and ${report.toTimestamp.toISOString()}. ` +
        `Priority sites and highest-frequency patterns are ranked first for targeted preventive oversight.`;
    } else if (
      briefType === NarrativeBriefType.INCIDENT_REGULATORY_BRIEF &&
      evidence.incidentDetail
    ) {
      const { incidentDetail: inc, stationProfile, dataCompleteness } =
        evidence.incidentDetail;
      title = `Incident Regulatory Brief: ${inc.stationCode} (${inc.incidentId.slice(0, 8)})`;

      const primaryCitationId =
        evidence.citations[0]?.citationId ?? "E1";

      claims.push({
        claimId: "C1",
        statementText: `Incident ${inc.incidentId} at ${stationProfile.stationCode} (${stationProfile.name}, ${stationProfile.district}) is ${inc.status} with verification status ${inc.verificationStatus}, risk ${inc.riskLevel} (peak ${inc.peakRiskLevel}), and confidence ${inc.confidenceScore}.`,
        citationIds: [primaryCitationId],
        numericValuesVerified: true,
      });

      claims.push({
        claimId: "C2",
        statementText: `Operational response log includes ${inc.treatmentActions.length} treatment action(s) and ${inc.escalations.length} escalation record(s)${inc.labReferenceNumber ? `; BIS lab reference ${inc.labReferenceNumber}` : ""}.`,
        citationIds: [primaryCitationId],
        numericValuesVerified: true,
      });

      executiveSummary =
        `Incident ${inc.incidentId} at ${inc.stationCode} opened at ${inc.openedAt.toISOString()} ` +
        `is currently ${inc.status} (${inc.verificationStatus}). ` +
        `Peak risk reached ${inc.peakRiskLevel} (${inc.analysisTier}). ` +
        `Data completeness: ${dataCompleteness}.`;
    } else {
      title = `AquaSense Grounded Executive Brief (${briefType})`;
      executiveSummary = `Structured evidence summary covering ${evidence.recordCount} record(s) across ${evidence.scopeSummary}. Data completeness: ${evidence.dataCompleteness}.`;
      if (evidence.citations.length > 0) {
        claims.push({
          claimId: "C1",
          statementText: `Grounded evidence bundle contains ${evidence.recordCount} authoritative record(s) with ${evidence.citations.length} citation(s).`,
          citationIds: [evidence.citations[0].citationId],
          numericValuesVerified: true,
        });
      }
    }

    return {
      title,
      executiveSummary,
      claims,
      disclaimer: MANDATORY_NARRATIVE_DISCLAIMER,
    };
  }

  formatQaAnswerDeterministically(
    _questionText: string,
    plan: AnalyticsQueryPlan,
    evidence: GroundedEvidenceBundle,
  ): DeterministicQaOutput {
    const claims: GroundedClaim[] = [];
    let answerSummary = "";

    if (evidence.regionalOverview) {
      const overview = evidence.regionalOverview;
      const totals = overview.totals;
      const relevantRows =
        plan.queryIntent === QueryIntent.BREACH_FORECAST_TRIAGE
          ? overview.stations.filter(
              (s) => s.predictedTimeToBreachMinutes !== null,
            )
          : overview.stations;
      const topRows = (
        relevantRows.length > 0 ? relevantRows : overview.stations
      ).slice(0, 5);

      topRows.forEach((row, idx) => {
        const citation = evidence.citations.find(
          (c) => c.entityId === row.stationId,
        );
        const citationIds = citation
          ? [citation.citationId]
          : evidence.citations.slice(0, 1).map((c) => c.citationId);
        const ttb =
          row.predictedTimeToBreachMinutes !== null
            ? `, TTB ${row.predictedTimeToBreachMinutes} min${row.projectedBreachParameter ? ` (${row.projectedBreachParameter})` : ""}`
            : "";
        claims.push({
          claimId: `C${idx + 1}`,
          statementText: `${row.stationCode} (${row.name}): status ${row.safetyStatus}, risk ${row.riskLevel ?? "NONE"}${row.riskScore !== null ? ` (score ${row.riskScore})` : ""}${ttb}${row.hasActiveIncident ? `, active incident (${row.verificationStatus ?? "AI_PREDICTED"})` : ""}.`,
          citationIds,
          numericValuesVerified: true,
        });
      });

      answerSummary =
        `Evaluated ${totals.totalStations} station(s) (${totals.prioritySiteCount} priority site(s)): ` +
        `${totals.criticalCount} CRITICAL, ${totals.warningCount} WARNING, ${totals.watchCount} WATCH, ${totals.safeCount} SAFE, ${totals.noDataCount} NO_DATA; ` +
        `${totals.activeIncidentCount} active incident(s) (${totals.labConfirmedActiveCount} lab-confirmed).`;
    } else if (evidence.stationTimeline) {
      const tl = evidence.stationTimeline;
      const primaryCid = evidence.citations[0]?.citationId ?? "E1";
      claims.push({
        claimId: "C1",
        statementText: `Station ${tl.stationProfile.stationCode} (${tl.stationProfile.name}) has ${tl.telemetryReadings.length} validated reading(s), ${tl.riskHistory.length} risk assessment(s), and ${tl.incidents.length} incident(s) in the selected window.`,
        citationIds: [primaryCid],
        numericValuesVerified: true,
      });
      answerSummary =
        `Historical timeline for ${tl.stationProfile.stationCode} (${tl.fromTimestamp.toISOString()} to ${tl.toTimestamp.toISOString()}): ` +
        `${tl.telemetryReadings.length} validated reading(s), ${tl.riskHistory.length} risk evaluation(s), and ${tl.incidents.length} incident(s).`;
    } else if (evidence.recurringPatterns) {
      const rp = evidence.recurringPatterns;
      rp.patterns.slice(0, 5).forEach((p, idx) => {
        const citation = evidence.citations.find(
          (c) => c.entityId === p.patternId,
        );
        const citationIds = citation
          ? [citation.citationId]
          : evidence.citations.slice(0, 1).map((c) => c.citationId);
        claims.push({
          claimId: `C${idx + 1}`,
          statementText: `${p.stationCode}: ${p.patternType} occurred ${p.occurrenceCount} time(s) (peak risk ${p.peakRiskLevel}, window: ${p.typicalTimeWindow}).`,
          citationIds,
          numericValuesVerified: true,
        });
      });
      answerSummary = `Found ${rp.totalPatterns} recurring contamination pattern(s) in the requested period.`;
    } else if (evidence.incidentLog) {
      const log = evidence.incidentLog;
      log.incidents.slice(0, 5).forEach((inc, idx) => {
        const citation = evidence.citations.find(
          (c) => c.entityId === inc.incidentId,
        );
        const citationIds = citation
          ? [citation.citationId]
          : evidence.citations.slice(0, 1).map((c) => c.citationId);
        claims.push({
          claimId: `C${idx + 1}`,
          statementText: `Incident ${inc.incidentId} at ${inc.stationCode}: status ${inc.status}, verification ${inc.verificationStatus}, risk ${inc.riskLevel} (peak ${inc.peakRiskLevel}).`,
          citationIds,
          numericValuesVerified: true,
        });
      });
      answerSummary = `Found ${log.totalCount} contamination incident(s) matching the query criteria.`;
    } else if (evidence.incidentDetail) {
      const brief = this.formatExecutiveBriefDeterministically(
        NarrativeBriefType.INCIDENT_REGULATORY_BRIEF,
        evidence,
      );
      answerSummary = brief.executiveSummary;
      claims.push(...brief.claims);
    } else {
      answerSummary = `Retrieved ${evidence.recordCount} structured record(s) for ${plan.queryIntent}.`;
    }

    return {
      answerSummary,
      claims,
      disclaimer: MANDATORY_NARRATIVE_DISCLAIMER,
    };
  }
}
