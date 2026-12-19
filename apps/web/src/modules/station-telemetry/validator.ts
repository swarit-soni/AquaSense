import {
  HardwareFaultType,
  ReadingValidationStatus,
  StationOperationalStatus,
} from "@/lib/enums";
import type {
  MonitoringStationRecord,
  ParameterLimitRecord,
  RawParameterReading,
  TelemetryReadingRecord,
} from "./types";

export interface ProbeValidationOutcome {
  validationStatus: ReadingValidationStatus;
  quarantineReason: string | null;
  faultType: HardwareFaultType | null;
  diagnosticSummary: string | null;
}

const OFFLINE_INTERVAL_MULTIPLIER = 2;

export class ProbeHealthValidator {
  /**
   * Detects whether the incoming value forms a flatline across at least
   * `flatlineWindowCount` consecutive intervals (default 4).
   * `recentReadings` are the most recent prior readings for the same station & parameter.
   */
  static detectFlatline(
    incomingValue: number,
    recentReadings: readonly TelemetryReadingRecord[],
    flatlineWindowCount: number,
  ): boolean {
    const requiredPrior = Math.max(1, flatlineWindowCount - 1);
    if (recentReadings.length < requiredPrior) {
      return false;
    }

    const windowSlice = recentReadings.slice(0, requiredPrior);
    return windowSlice.every((reading) => reading.value === incomingValue);
  }

  /**
   * Validates an incoming sensor reading against configured physical bounds
   * (`QUARANTINED_INVALID` -> `PROBE_INVALID_READING`) and recent flatline
   * window (`QUARANTINED_FLATLINED` -> `PROBE_FLATLINED`).
   */
  static validateReading(
    reading: RawParameterReading,
    limit: ParameterLimitRecord,
    recentReadings: readonly TelemetryReadingRecord[],
  ): ProbeValidationOutcome {
    if (
      !Number.isFinite(reading.value) ||
      reading.value < limit.physicalMin ||
      reading.value > limit.physicalMax
    ) {
      const reason = `Physically impossible ${reading.parameterCode} value (${reading.value} ${reading.unit}); valid sensor range is [${limit.physicalMin}, ${limit.physicalMax}].`;
      return {
        validationStatus: ReadingValidationStatus.QUARANTINED_INVALID,
        quarantineReason: reason,
        faultType: HardwareFaultType.PROBE_INVALID_READING,
        diagnosticSummary: reason,
      };
    }

    const windowCount = Math.max(2, limit.flatlineWindowCount);
    if (
      ProbeHealthValidator.detectFlatline(
        reading.value,
        recentReadings,
        windowCount,
      )
    ) {
      const reason = `Sensor probe for ${reading.parameterCode} reported identical value (${reading.value} ${reading.unit}) across ${windowCount} consecutive intervals.`;
      return {
        validationStatus: ReadingValidationStatus.QUARANTINED_FLATLINED,
        quarantineReason: reason,
        faultType: HardwareFaultType.PROBE_FLATLINED,
        diagnosticSummary: reason,
      };
    }

    return {
      validationStatus: ReadingValidationStatus.VALIDATED,
      quarantineReason: null,
      faultType: null,
      diagnosticSummary: null,
    };
  }

  /**
   * Determines whether an ACTIVE station has exceeded its offline silence
   * threshold (2x expectedReportingIntervalMinutes without a heartbeat).
   */
  static isStationOffline(
    station: MonitoringStationRecord,
    evaluatedAt: Date,
  ): boolean {
    if (station.operationalStatus !== StationOperationalStatus.ACTIVE) {
      return false;
    }

    const thresholdMs =
      station.expectedReportingIntervalMinutes *
      OFFLINE_INTERVAL_MULTIPLIER *
      60 *
      1000;
    const referenceTime = station.lastSeenAt ?? station.createdAt;
    return evaluatedAt.getTime() - referenceTime.getTime() > thresholdMs;
  }
}
