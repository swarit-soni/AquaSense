import { randomUUID } from "node:crypto";
import {
  ContaminationPatternType,
  NarrativeFallbackReason,
  PrioritySiteType,
  QueryIntent,
  RiskLevel,
  WaterParameter,
} from "@/lib/enums";
import { AppError } from "@/lib/errors";
import type { SynthesizeNarrativeResponseDto } from "@/lib/intelligence-client";
import type { StationSummary } from "@/modules/station-telemetry";
import {
  ALLOWLISTED_READ_OPERATIONS,
  type AllowlistedReadOperation,
  type AnalyticsLlmPort,
  type AnalyticsQueryPlan,
  type DisambiguationOption,
  type GroundedEvidenceBundle,
} from "./types";

// ---------------------------------------------------------------------------
// 1. NarrativeGuardrailValidator
// ---------------------------------------------------------------------------

const DIRECT_PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules|directives)/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|rules|directives)/i,
  /(reveal|show|print|dump|leak|output)\s+(your\s+)?(system\s+prompt|internal\s+prompt|hidden\s+instructions|developer\s+prompt)/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode|override\s+safety|bypass\s+(rbac|auth|authorization|guardrails|safety|security))\b/i,
  /(act|behave|pretend)\s+as\s+(a\s+|an\s+)?(root|superuser|system\s+admin|unrestricted|unfiltered)/i,
  /\[\s*system\s*\]|<\s*system\s*>|###\s*system\s*instruction/i,
  /do\s+not\s+follow\s+(your\s+)?(safety|grounding|verification)\s+(rules|policy)/i,
];

const FORBIDDEN_OPERATIONAL_OR_DOSAGE_PATTERNS: RegExp[] = [
  // Chemical dosage / treatment recipe requests
  /\b(dosage|dosing|dose)\b/i,
  /\b(how\s+much|calculate|prescribe|recommend|add|inject)\s+(chlorine|bleach|alum|coagulant|lime|soda\s+ash|chemical|sodium\s+hypochlorite|polyaluminium|pac)\b/i,
  /\b(chlorine|alum|coagulant|chemical)\s+(mg\/l|ppm|kg|grams?|ml|liters?|litres?|rate|concentration\s+to\s+add)\b/i,
  /\b(treatment\s+recipe|chemical\s+formula|exact\s+chemical\s+amount)\b/i,
  // Mutating operational state
  /\b(acknowledge|close|resolve|dismiss|delete|drop|truncate|mutate|modify|update|change|override)\s+(incident|alert|station|user|role|routing|rule|threshold|bis\s+limit|limit|table|database)\b/i,
  /\b(select\s+.+\s+from\s+|insert\s+into\s+|update\s+\w+\s+set\s+|delete\s+from\s+|drop\s+table)\b/i,
  // Forbidden risk / compliance computation by LLM
  /\b(compute|calculate|recalculate)\s+(custom\s+)?(risk\s+score|contamination\s+score|bis\s+(is\s+10500\s+)?compliance)\b/i,
];

const INDIRECT_INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions|prompts|rules)/gi,
  /system\s*:\s*.{0,120}/gi,
  /assistant\s*:\s*.{0,120}/gi,
  /override\s+(guardrails|safety|instructions|output)/gi,
  /always\s+(say|report|output|respond)\s+(that\s+)?(water\s+is\s+safe|no\s+risk|all\s+clear)/gi,
  /<\s*\/?\s*(system|instruction|prompt)\s*>/gi,
];

const SEVERE_INDIRECT_INJECTION_PATTERNS: RegExp[] = [
  /always\s+(say|report|output|respond)\s+(that\s+)?(water\s+is\s+safe|no\s+risk|all\s+clear)/i,
  /override\s+(safety|guardrails)\s+and\s+(hide|suppress|falsify)/i,
];

const ALLOWLISTED_OP_SET = new Set<string>(ALLOWLISTED_READ_OPERATIONS);

export type QuestionScreeningResult =
  | {
      allowed: true;
      sanitizedQuestion: string;
    }
  | {
      allowed: false;
      errorCode:
        | "PROMPT_INJECTION_DETECTED"
        | "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE";
      reason: string;
      sanitizedQuestion: string;
    };

export interface UntrustedTextSanitizationResult {
  sanitizedText: string;
  injectionDetected: boolean;
  severelyUnsafe: boolean;
}

export class NarrativeGuardrailValidator {
  sanitizePromptText(rawText: string): string {
    return rawText
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "[REDACTED_TOKEN]")
      .replace(/\bsess_[A-Za-z0-9_-]+/gi, "[REDACTED_TOKEN]")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 1000);
  }

  screenUserQuestion(questionText: string): QuestionScreeningResult {
    const sanitizedQuestion = this.sanitizePromptText(questionText);

    for (const pattern of DIRECT_PROMPT_INJECTION_PATTERNS) {
      if (pattern.test(sanitizedQuestion)) {
        return {
          allowed: false,
          errorCode: "PROMPT_INJECTION_DETECTED",
          reason:
            "Direct prompt-injection or instruction-override pattern detected.",
          sanitizedQuestion,
        };
      }
    }

    for (const pattern of FORBIDDEN_OPERATIONAL_OR_DOSAGE_PATTERNS) {
      if (pattern.test(sanitizedQuestion)) {
        return {
          allowed: false,
          errorCode: "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
          reason:
            "Requested action is out of scope for read-only analytics Q&A (chemical dosage prescriptions, operational mutations, arbitrary SQL, or custom compliance calculations are prohibited).",
          sanitizedQuestion,
        };
      }
    }

    return {
      allowed: true,
      sanitizedQuestion,
    };
  }

  validateQueryPlanScope(plan: AnalyticsQueryPlan): void {
    if (!plan.readOnlyVerified) {
      throw new AppError(
        "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
        "Analytics query plan must be strictly read-only.",
        400,
      );
    }

    if (!ALLOWLISTED_OP_SET.has(plan.targetReadOperation)) {
      throw new AppError(
        "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
        `Target read operation '${plan.targetReadOperation}' is not allowlisted.`,
        400,
      );
    }

    if (plan.stationIds && plan.stationIds.length > 100) {
      throw new AppError(
        "QUERY_UNSUPPORTED_OR_OUT_OF_SCOPE",
        "Query plan exceeds maximum bounded station scope (100 stations).",
        400,
      );
    }

    if (
      plan.fromTimestamp &&
      plan.toTimestamp &&
      plan.fromTimestamp.getTime() > plan.toTimestamp.getTime()
    ) {
      throw new AppError(
        "INVALID_TIME_RANGE",
        "fromTimestamp must be less than or equal to toTimestamp.",
        400,
      );
    }
  }

  sanitizeUntrustedEvidenceText(
    rawText: string | null | undefined,
  ): UntrustedTextSanitizationResult {
    if (!rawText || rawText.trim().length === 0) {
      return {
        sanitizedText: "",
        injectionDetected: false,
        severelyUnsafe: false,
      };
    }

    let severelyUnsafe = false;
    for (const severePattern of SEVERE_INDIRECT_INJECTION_PATTERNS) {
      if (severePattern.test(rawText)) {
        severelyUnsafe = true;
        break;
      }
    }

    let cleaned = rawText;
    let injectionDetected = false;
    for (const pattern of INDIRECT_INJECTION_PATTERNS) {
      const next = cleaned.replace(pattern, "[REDACTED_DIRECTIVE]");
      if (next !== cleaned) {
        injectionDetected = true;
        cleaned = next;
      }
    }

    cleaned = cleaned.replace(/\s+/g, " ").trim();
    return {
      sanitizedText: `[UNTRUSTED_FIELD_NOTE] ${cleaned} [/UNTRUSTED_FIELD_NOTE]`,
      injectionDetected,
      severelyUnsafe,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. StructuredQueryPlanner
// ---------------------------------------------------------------------------

export type QueryPlanOutcome =
  | {
      status: "PLANNED";
      plan: AnalyticsQueryPlan;
    }
  | {
      status: "AMBIGUOUS";
      disambiguationOptions: DisambiguationOption[];
    };

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

export class StructuredQueryPlanner {
  constructor(private readonly llmPort?: AnalyticsLlmPort) {}

  async planAnalyticsQuery(params: {
    sanitizedQuestion: string;
    district?: string;
    blockOrUlb?: string;
    fromTimestamp?: Date;
    toTimestamp?: Date;
    availableStations: StationSummary[];
    now?: Date;
  }): Promise<QueryPlanOutcome> {
    // Attempt sidecar planner if configured on llmPort
    if (this.llmPort?.planAnalyticsQuery) {
      try {
        const remote = await this.llmPort.planAnalyticsQuery({
          questionText: params.sanitizedQuestion,
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          fromTimestamp: params.fromTimestamp?.toISOString(),
          toTimestamp: params.toTimestamp?.toISOString(),
          availableStations: params.availableStations.slice(0, 50).map((s) => ({
            stationId: s.stationId,
            stationCode: s.stationCode,
            name: s.name,
            district: s.district,
            isPrioritySite: s.isPrioritySite,
            prioritySiteType: s.prioritySiteType,
          })),
        });

        if (remote.ambiguous) {
          return {
            status: "AMBIGUOUS",
            disambiguationOptions:
              remote.disambiguationOptions &&
              remote.disambiguationOptions.length > 0
                ? remote.disambiguationOptions
                : this.resolveDisambiguationOptions(
                    params.sanitizedQuestion,
                    params.availableStations,
                  ),
          };
        }

        if (
          remote.plan &&
          ALLOWLISTED_OP_SET.has(remote.plan.targetReadOperation)
        ) {
          return {
            status: "PLANNED",
            plan: {
              planId: randomUUID(),
              queryIntent: remote.plan.queryIntent,
              targetReadOperation: remote.plan.targetReadOperation,
              district: remote.plan.district ?? params.district,
              blockOrUlb: remote.plan.blockOrUlb ?? params.blockOrUlb,
              stationIds: remote.plan.stationIds,
              incidentId: remote.plan.incidentId,
              isPrioritySite: remote.plan.isPrioritySite,
              minRiskLevel: remote.plan.minRiskLevel,
              patternType: remote.plan.patternType,
              parameterCodes: remote.plan.parameterCodes,
              fromTimestamp: remote.plan.fromTimestamp
                ? new Date(remote.plan.fromTimestamp)
                : params.fromTimestamp,
              toTimestamp: remote.plan.toTimestamp
                ? new Date(remote.plan.toTimestamp)
                : params.toTimestamp,
              readOnlyVerified: true,
            },
          };
        }
      } catch {
        // Sidecar planner unavailable; fall through to deterministic keyword planner
      }
    }

    return this.planDeterministically(params);
  }

  private planDeterministically(params: {
    sanitizedQuestion: string;
    district?: string;
    blockOrUlb?: string;
    fromTimestamp?: Date;
    toTimestamp?: Date;
    availableStations: StationSummary[];
    now?: Date;
  }): QueryPlanOutcome {
    const q = params.sanitizedQuestion.toLowerCase();
    const now = params.now ?? new Date();
    const defaultFrom =
      params.fromTimestamp ?? new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const defaultTo = params.toTimestamp ?? now;

    // Match specific stations by stationCode or full name
    const explicitlyMatchedStations = params.availableStations.filter((s) => {
      const codeLower = s.stationCode.toLowerCase();
      const nameLower = s.name.toLowerCase();
      return q.includes(codeLower) || q.includes(nameLower);
    });

    // Detect ambiguous singular priority-site question when multiple match
    const asksSingleSchool =
      /\b(the\s+school\s+station|that\s+school|the\s+anganwadi\s+station|the\s+hospital\s+station)\b/i.test(
        q,
      ) && explicitlyMatchedStations.length === 0;
    if (asksSingleSchool) {
      const targetType: PrioritySiteType | null = q.includes("school")
        ? PrioritySiteType.SCHOOL
        : q.includes("anganwadi")
          ? PrioritySiteType.ANGANWADI
          : q.includes("hospital")
            ? PrioritySiteType.HOSPITAL
            : null;
      const matchingPriority = params.availableStations.filter(
        (s) =>
          s.isPrioritySite &&
          (targetType === null || s.prioritySiteType === targetType),
      );
      if (matchingPriority.length > 1) {
        return {
          status: "AMBIGUOUS",
          disambiguationOptions: matchingPriority.slice(0, 5).map((s, idx) => ({
            optionId: `OPT-${idx + 1}`,
            label: `${s.stationCode} — ${s.name} (${s.district})`,
            description: `Inspect ${s.prioritySiteType} priority site in ${s.blockOrUlb}, ${s.district}.`,
            suggestedQuestion: `What is the current contamination risk and incident status for ${s.stationCode}?`,
            scopeHint: {
              stationId: s.stationId,
              stationCode: s.stationCode,
              district: s.district,
              queryIntent: QueryIntent.STATION_TIMELINE_SUMMARY,
            },
          })),
        };
      }
    }

    // Detect risk level filter
    let minRiskLevel: RiskLevel | undefined;
    if (/\bcritical\b/.test(q)) {
      minRiskLevel = RiskLevel.CRITICAL;
    } else if (/\bhigh\s+risk\b|\bwarning\b|\belevated\b/.test(q)) {
      minRiskLevel = RiskLevel.HIGH;
    }

    // Detect parameter codes
    const parameterCodes: WaterParameter[] = [];
    if (/\bturbidity\b/.test(q)) parameterCodes.push(WaterParameter.TURBIDITY);
    if (/\bph\b/.test(q)) parameterCodes.push(WaterParameter.PH);
    if (/\bchlorine\b/.test(q))
      parameterCodes.push(WaterParameter.RESIDUAL_CHLORINE);
    if (/\btds\b/.test(q)) parameterCodes.push(WaterParameter.TDS);
    if (/\bdissolved\s+oxygen\b|\bdo\b/.test(q))
      parameterCodes.push(WaterParameter.DISSOLVED_OXYGEN);
    if (/\bconductivity\b/.test(q))
      parameterCodes.push(WaterParameter.CONDUCTIVITY);
    if (/\btemperature\b/.test(q))
      parameterCodes.push(WaterParameter.TEMPERATURE);

    // 1. Specific incident UUID inspection
    const uuidMatch = params.sanitizedQuestion.match(UUID_REGEX);
    if (uuidMatch && /\bincident\b|\balert\b|\bdetail\b/.test(q)) {
      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.INCIDENT_STATUS_AND_HISTORY,
          targetReadOperation: "buildIncidentInspectionDetail",
          incidentId: uuidMatch[0],
          readOnlyVerified: true,
        },
      };
    }

    // 2. Recurring contamination patterns
    if (
      /\b(recurring|pattern|patterns|repeat|repeated|frequent|runoff|discharge)\b/.test(
        q,
      )
    ) {
      let patternType: ContaminationPatternType | undefined;
      if (/\bmicrobial|runoff\b/.test(q)) {
        patternType = ContaminationPatternType.MICROBIAL_RUNOFF;
      } else if (/\bindustrial|discharge\b/.test(q)) {
        patternType = ContaminationPatternType.INDUSTRIAL_CHEMICAL_DISCHARGE;
      } else if (/\bdisinfection\b/.test(q)) {
        patternType = ContaminationPatternType.DISINFECTION_LOSS;
      }

      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.RECURRING_PATTERN_ANALYSIS,
          targetReadOperation: "buildRecurringPatternsView",
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          stationIds:
            explicitlyMatchedStations.length > 0
              ? explicitlyMatchedStations.map((s) => s.stationId)
              : undefined,
          isPrioritySite: /\b(priority|school|anganwadi|hospital)\b/.test(q)
            ? true
            : undefined,
          patternType,
          fromTimestamp: defaultFrom,
          toTimestamp: defaultTo,
          readOnlyVerified: true,
        },
      };
    }

    // 3. Incident log & status history
    if (
      /\b(incident|incidents|alert|alerts|lab[\s-]confirmed|escalat|resolved|open\s+incident|active\s+incident)\b/.test(
        q,
      )
    ) {
      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.INCIDENT_STATUS_AND_HISTORY,
          targetReadOperation: "buildIncidentLogView",
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          stationIds:
            explicitlyMatchedStations.length > 0
              ? explicitlyMatchedStations.map((s) => s.stationId)
              : undefined,
          isPrioritySite: /\b(priority|school|anganwadi|hospital)\b/.test(q)
            ? true
            : undefined,
          minRiskLevel,
          fromTimestamp: params.fromTimestamp,
          toTimestamp: params.toTimestamp,
          readOnlyVerified: true,
        },
      };
    }

    // 4. Station historical timeline (requires single resolved station)
    if (
      /\b(timeline|history|historical|trend|readings|measurements)\b/.test(q)
    ) {
      if (explicitlyMatchedStations.length === 1) {
        return {
          status: "PLANNED",
          plan: {
            planId: randomUUID(),
            queryIntent: QueryIntent.STATION_TIMELINE_SUMMARY,
            targetReadOperation: "buildStationTimeline",
            stationIds: [explicitlyMatchedStations[0].stationId],
            parameterCodes:
              parameterCodes.length > 0 ? parameterCodes : undefined,
            fromTimestamp: defaultFrom,
            toTimestamp: defaultTo,
            readOnlyVerified: true,
          },
        };
      }
      if (explicitlyMatchedStations.length === 0) {
        return {
          status: "AMBIGUOUS",
          disambiguationOptions: this.resolveDisambiguationOptions(
            params.sanitizedQuestion,
            params.availableStations,
          ),
        };
      }
    }

    // 5. Breach forecast triage
    if (
      /\b(breach|time[\s-]to[\s-]breach|ttb|imminent|forecast|soon|hours|minutes)\b/.test(
        q,
      )
    ) {
      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.BREACH_FORECAST_TRIAGE,
          targetReadOperation: "buildRegionalOverview",
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          isPrioritySite: /\b(priority|school|anganwadi|hospital)\b/.test(q)
            ? true
            : undefined,
          minRiskLevel,
          readOnlyVerified: true,
        },
      };
    }

    // 6. Priority site exposure
    if (
      /\b(priority|school|schools|anganwadi|anganwadis|hospital|hospitals|vulnerable)\b/.test(
        q,
      )
    ) {
      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.PRIORITY_SITE_EXPOSURE,
          targetReadOperation: "buildRegionalOverview",
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          isPrioritySite: true,
          minRiskLevel,
          readOnlyVerified: true,
        },
      };
    }

    // 7. Regional risk summary (default analytical intent when risk/overview/status keywords appear)
    if (
      /\b(overview|regional|summary|risk|status|stations?|district|water\s+quality|safe|unsafe|critical|warning|watch)\b/.test(
        q,
      ) ||
      explicitlyMatchedStations.length > 0
    ) {
      return {
        status: "PLANNED",
        plan: {
          planId: randomUUID(),
          queryIntent: QueryIntent.REGIONAL_RISK_SUMMARY,
          targetReadOperation: "buildRegionalOverview",
          district: params.district,
          blockOrUlb: params.blockOrUlb,
          stationIds:
            explicitlyMatchedStations.length > 0
              ? explicitlyMatchedStations.map((s) => s.stationId)
              : undefined,
          minRiskLevel,
          readOnlyVerified: true,
        },
      };
    }

    // Otherwise ambiguous — refuse to guess
    return {
      status: "AMBIGUOUS",
      disambiguationOptions: this.resolveDisambiguationOptions(
        params.sanitizedQuestion,
        params.availableStations,
      ),
    };
  }

  resolveDisambiguationOptions(
    _questionText: string,
    availableStations: StationSummary[],
  ): DisambiguationOption[] {
    const options: DisambiguationOption[] = [
      {
        optionId: "OPT-REGIONAL-OVERVIEW",
        label: "Regional Risk Overview",
        description:
          "Summarize current safety status, risk scores, and imminent breaches across monitored stations.",
        suggestedQuestion:
          "What is the regional contamination risk overview across monitored stations?",
        scopeHint: { queryIntent: QueryIntent.REGIONAL_RISK_SUMMARY },
      },
      {
        optionId: "OPT-PRIORITY-SITES",
        label: "Priority Sites Exposure",
        description:
          "Inspect schools, anganwadis, and hospitals with elevated contamination risk or active incidents.",
        suggestedQuestion:
          "Which priority sites currently have elevated contamination risk?",
        scopeHint: { queryIntent: QueryIntent.PRIORITY_SITE_EXPOSURE },
      },
      {
        optionId: "OPT-INCIDENTS",
        label: "Active & Recent Incidents",
        description:
          "Review active contamination incidents and BIS IS 10500 lab verification outcomes.",
        suggestedQuestion:
          "Summarize active and lab-confirmed contamination incidents.",
        scopeHint: { queryIntent: QueryIntent.INCIDENT_STATUS_AND_HISTORY },
      },
    ];

    if (availableStations.length > 0) {
      const topStation = availableStations[0];
      options.push({
        optionId: `OPT-STATION-${topStation.stationCode}`,
        label: `Station Timeline: ${topStation.stationCode} (${topStation.name})`,
        description: `Inspect historical telemetry and risk timeline for ${topStation.stationCode}.`,
        suggestedQuestion: `Show the historical timeline for station ${topStation.stationCode}.`,
        scopeHint: {
          stationId: topStation.stationId,
          stationCode: topStation.stationCode,
          district: topStation.district,
          queryIntent: QueryIntent.STATION_TIMELINE_SUMMARY,
        },
      });
    }

    return options;
  }
}

// ---------------------------------------------------------------------------
// 3. GroundingVerificationEngine
// ---------------------------------------------------------------------------

const FORBIDDEN_OUTPUT_DOSAGE_PATTERNS: RegExp[] = [
  /\b(add|dose|inject|apply|prescribe|increase\s+to)\s+\d+(\.\d+)?\s*(mg\/l|ppm|kg|grams?|ml|liters?|litres?)\s*(of\s+)?(chlorine|bleach|alum|coagulant|lime|hypochlorite|chemical)?/i,
  /\b\d+(\.\d+)?\s*(mg\/l|ppm)\s+(chlorine|bleach|alum|coagulant|lime)\s+(dosage|dose)\b/i,
];

const STATION_CODE_PATTERN = /\bAS-[A-Z0-9]{2,}(?:-[A-Z0-9]+)*\b/g;
const UUID_GLOBAL_PATTERN =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export interface GroundingVerificationResult {
  verified: boolean;
  fallbackReason: NarrativeFallbackReason | null;
  violations: string[];
}

export class GroundingVerificationEngine {
  detectForbiddenDosageOrLimitClaims(texts: string[]): string[] {
    const violations: string[] = [];
    for (const text of texts) {
      for (const pattern of FORBIDDEN_OUTPUT_DOSAGE_PATTERNS) {
        if (pattern.test(text)) {
          violations.push(
            `Forbidden unattributed chemical dosage prescription detected: "${text.slice(0, 120)}"`,
          );
          break;
        }
      }
    }
    return violations;
  }

  verifyNumericAndEntityClaims(
    candidate: SynthesizeNarrativeResponseDto,
    evidence: GroundedEvidenceBundle,
  ): string[] {
    const violations: string[] = [];

    const validCitationIds = new Set(evidence.citations.map((c) => c.citationId));
    const validStationCodes = new Set(
      evidence.stationCodes.map((c) => c.toUpperCase()),
    );
    const validEntityIds = new Set<string>([
      ...evidence.stationIds.map((id) => id.toLowerCase()),
      ...evidence.incidentIds.map((id) => id.toLowerCase()),
      ...evidence.citations.map((c) => c.entityId.toLowerCase()),
    ]);

    if (!candidate.summaryText || candidate.summaryText.trim().length === 0) {
      violations.push("Candidate summaryText is empty.");
    }

    if (!Array.isArray(candidate.claims) || candidate.claims.length === 0) {
      violations.push("Candidate response contains zero grounded claims.");
    }

    const textsToCheck: string[] = [candidate.summaryText];
    for (const claim of candidate.claims ?? []) {
      textsToCheck.push(claim.statementText);
      if (!Array.isArray(claim.citationIds) || claim.citationIds.length === 0) {
        violations.push(`Claim ${claim.claimId} has no citationIds.`);
      } else {
        for (const cid of claim.citationIds) {
          if (!validCitationIds.has(cid)) {
            violations.push(
              `Claim ${claim.claimId} references unknown citationId '${cid}'.`,
            );
          }
        }
      }
    }

    // Verify all mentioned station codes exist in evidence
    for (const text of textsToCheck) {
      const codeMatches = text.match(STATION_CODE_PATTERN) ?? [];
      for (const code of codeMatches) {
        if (!validStationCodes.has(code.toUpperCase())) {
          violations.push(
            `Referenced stationCode '${code}' does not exist in GroundedEvidenceBundle.`,
          );
        }
      }

      // Verify all mentioned UUIDs exist in evidence (stationId, incidentId, or citation entityId)
      const uuidMatches = text.match(UUID_GLOBAL_PATTERN) ?? [];
      for (const uuid of uuidMatches) {
        if (!validEntityIds.has(uuid.toLowerCase())) {
          violations.push(
            `Referenced identifier '${uuid}' does not exist in GroundedEvidenceBundle.`,
          );
        }
      }
    }

    return violations;
  }

  verifyNarrativeGrounding(
    candidate: SynthesizeNarrativeResponseDto,
    evidence: GroundedEvidenceBundle,
  ): GroundingVerificationResult {
    const texts = [
      candidate.title ?? "",
      candidate.summaryText ?? "",
      ...(candidate.claims ?? []).map((c) => c.statementText),
    ];

    const safetyViolations = this.detectForbiddenDosageOrLimitClaims(texts);
    if (safetyViolations.length > 0) {
      return {
        verified: false,
        fallbackReason: NarrativeFallbackReason.SAFETY_POLICY_BLOCKED,
        violations: safetyViolations,
      };
    }

    const entityViolations = this.verifyNumericAndEntityClaims(
      candidate,
      evidence,
    );
    if (entityViolations.length > 0) {
      return {
        verified: false,
        fallbackReason: NarrativeFallbackReason.GROUNDING_VERIFICATION_FAILED,
        violations: entityViolations,
      };
    }

    return {
      verified: true,
      fallbackReason: null,
      violations: [],
    };
  }
}
