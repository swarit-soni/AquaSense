"""Seasonal and diurnal baseline computation and repository (v2.0 LLD).

Computes per-station normal parameter envelopes partitioned by Indian hydrological
season (WINTER, PRE_MONSOON, MONSOON, POST_MONSOON) and diurnal time-of-day
(NIGHT, MORNING_PEAK, MIDDAY, EVENING_PEAK), excluding contamination spikes and
HIGH/CRITICAL BIS breaches so prolonged contamination never normalizes unsafe water.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID, uuid4

import numpy as np

from app.config import get_settings
from app.cri.safety_floor import DeterministicSafetyFloor
from app.cri.schemas import (
    BaselineMaturity,
    CRIError,
    DiurnalBucket,
    ParameterBaselineSummary,
    RiskLevel,
    SeasonBucket,
    SeasonalBaselineBucket,
    SeasonalBaselineBucketSummary,
    StationBaseline,
    StationBaselineProfile,
    ValidatedReadingItem,
    WaterParameter,
)


def classify_season_bucket(ts: datetime) -> SeasonBucket:
    """Map timestamp month to Indian hydrological season bucket."""
    month = ts.month
    if month in (12, 1, 2):
        return SeasonBucket.WINTER
    if month in (3, 4, 5):
        return SeasonBucket.PRE_MONSOON
    if month in (6, 7, 8, 9):
        return SeasonBucket.MONSOON
    return SeasonBucket.POST_MONSOON


def classify_diurnal_bucket(ts: datetime) -> DiurnalBucket:
    """Map timestamp hour (UTC/local) to diurnal supply/demand bucket."""
    hour = ts.hour
    if 0 <= hour < 6 or hour >= 22:
        return DiurnalBucket.NIGHT
    if 6 <= hour < 11:
        return DiurnalBucket.MORNING_PEAK
    if 11 <= hour < 17:
        return DiurnalBucket.MIDDAY
    return DiurnalBucket.EVENING_PEAK


class BaselineRepository:
    """In-memory versioned repository for StationBaseline and SeasonalBaselineBucket."""

    def __init__(self) -> None:
        self._station_baselines: dict[UUID, list[StationBaseline]] = defaultdict(list)
        self._seasonal_buckets: dict[UUID, list[SeasonalBaselineBucket]] = defaultdict(list)

    def deactivate_previous_baselines(self, station_id: UUID) -> None:
        for b in self._station_baselines.get(station_id, []):
            b.isActive = False
        for sb in self._seasonal_buckets.get(station_id, []):
            sb.isActive = False

    def save_baselines(self, station_id: UUID, baselines: list[StationBaseline]) -> None:
        self._station_baselines[station_id].extend(baselines)

    def save_seasonal_buckets(self, station_id: UUID, buckets: list[SeasonalBaselineBucket]) -> None:
        self._seasonal_buckets[station_id].extend(buckets)

    def find_active_by_station(self, station_id: UUID) -> list[StationBaseline]:
        return [b for b in self._station_baselines.get(station_id, []) if b.isActive]

    def find_active_buckets(
        self,
        station_id: UUID,
        season_bucket: SeasonBucket | None = None,
        diurnal_bucket: DiurnalBucket | None = None,
    ) -> list[SeasonalBaselineBucket]:
        buckets = [sb for sb in self._seasonal_buckets.get(station_id, []) if sb.isActive]
        if season_bucket is not None:
            buckets = [sb for sb in buckets if sb.seasonBucket == season_bucket]
        if diurnal_bucket is not None:
            buckets = [sb for sb in buckets if sb.diurnalBucket == diurnal_bucket]
        return buckets

    def clear(self) -> None:
        self._station_baselines.clear()
        self._seasonal_buckets.clear()


class BaselineService:
    """Computes and resolves seasonal/diurnal and station-wide normal baselines."""

    def __init__(
        self,
        repository: BaselineRepository,
        safety_floor: DeterministicSafetyFloor | None = None,
    ) -> None:
        self.repository = repository
        self.safety_floor = safety_floor or DeterministicSafetyFloor()

    def _filter_non_anomalous_readings(
        self, readings: list[ValidatedReadingItem]
    ) -> list[ValidatedReadingItem]:
        """Exclude hard BIS HIGH/CRITICAL contamination spikes and IQR/MAD statistical outliers."""
        # Step 1: Exclude readings that breach BIS IS 10500 acceptable/permissible limits
        non_breaching: list[ValidatedReadingItem] = []
        for r in readings:
            req_level, _ = self.safety_floor._classify_reading_breach(r)
            if req_level in (RiskLevel.HIGH, RiskLevel.CRITICAL):
                continue
            non_breaching.append(r)

        if len(non_breaching) < 4:
            return non_breaching

        # Step 2: Robust MAD / IQR spike exclusion so extreme spikes don't pollute normal bounds
        values = np.array([r.value for r in non_breaching], dtype=float)
        median = float(np.median(values))
        q1, q3 = np.percentile(values, [25, 75])
        iqr = float(q3 - q1)
        mad = float(np.median(np.abs(values - median)))

        if iqr > 1e-9:
            lower = q1 - 2.5 * iqr
            upper = q3 + 2.5 * iqr
            filtered = [r for r in non_breaching if lower <= r.value <= upper]
        elif mad > 1e-9:
            lower = median - 3.5 * 1.4826 * mad
            upper = median + 3.5 * 1.4826 * mad
            filtered = [r for r in non_breaching if lower <= r.value <= upper]
        else:
            filtered = non_breaching

        return filtered if filtered else non_breaching

    def _compute_stats(self, values: list[float]) -> tuple[float, float, float, float]:
        arr = np.array(values, dtype=float)
        mean = float(np.mean(arr))
        std = float(np.std(arr, ddof=1)) if len(arr) > 1 else 0.0
        normal_min = float(min(np.min(arr), mean - 2.0 * std))
        normal_max = float(max(np.max(arr), mean + 2.0 * std))
        # Clamp physical non-negative water parameters at 0
        normal_min = max(0.0, normal_min)
        return round(mean, 4), round(std, 4), round(normal_min, 4), round(normal_max, 4)

    def compute_baselines_for_station(
        self,
        station_id: UUID,
        historical_readings: list[ValidatedReadingItem],
        as_of_timestamp: datetime | None = None,
    ) -> StationBaselineProfile:
        """Compute station-wide and (SeasonBucket, DiurnalBucket) baselines non-destructively."""
        if not historical_readings:
            raise CRIError(
                code="INSUFFICIENT_BASELINE_DATA",
                message=f"No validated historical readings available for station {station_id}",
                status_code=422,
            )

        settings = get_settings()
        computed_at = as_of_timestamp or datetime.now(timezone.utc)

        by_param: dict[WaterParameter, list[ValidatedReadingItem]] = defaultdict(list)
        for r in historical_readings:
            by_param[r.parameterCode].append(r)

        new_baselines: list[StationBaseline] = []
        new_buckets: list[SeasonalBaselineBucket] = []

        for param, param_readings in by_param.items():
            clean = self._filter_non_anomalous_readings(param_readings)
            if not clean:
                continue

            timestamps = [r.recordedAt for r in clean]
            window_start = min(timestamps)
            window_end = max(timestamps)
            unit = clean[-1].unit

            mean, std, nmin, nmax = self._compute_stats([r.value for r in clean])
            maturity = (
                BaselineMaturity.ESTABLISHED
                if len(clean) >= settings.baseline_established_min_samples
                else BaselineMaturity.PROVISIONAL
            )

            new_baselines.append(
                StationBaseline(
                    id=uuid4(),
                    stationId=station_id,
                    parameterCode=param,
                    unit=unit,
                    normalMean=mean,
                    normalStdDev=std,
                    normalMin=nmin,
                    normalMax=nmax,
                    sampleCount=len(clean),
                    maturityStatus=maturity,
                    windowStart=window_start,
                    windowEnd=window_end,
                    isActive=True,
                    computedAt=computed_at,
                )
            )

            # Group by (SeasonBucket, DiurnalBucket)
            grouped: dict[tuple[SeasonBucket, DiurnalBucket], list[ValidatedReadingItem]] = defaultdict(list)
            for r in clean:
                s_bucket = classify_season_bucket(r.recordedAt)
                d_bucket = classify_diurnal_bucket(r.recordedAt)
                grouped[(s_bucket, d_bucket)].append(r)

            for (s_bucket, d_bucket), bucket_readings in grouped.items():
                b_mean, b_std, b_min, b_max = self._compute_stats([r.value for r in bucket_readings])
                b_timestamps = [r.recordedAt for r in bucket_readings]
                b_maturity = (
                    BaselineMaturity.ESTABLISHED
                    if len(bucket_readings) >= settings.seasonal_bucket_min_samples
                    else BaselineMaturity.PROVISIONAL
                )
                new_buckets.append(
                    SeasonalBaselineBucket(
                        id=uuid4(),
                        stationId=station_id,
                        parameterCode=param,
                        seasonBucket=s_bucket,
                        diurnalBucket=d_bucket,
                        unit=unit,
                        normalMean=b_mean,
                        normalStdDev=b_std,
                        normalMin=b_min,
                        normalMax=b_max,
                        sampleCount=len(bucket_readings),
                        maturityStatus=b_maturity,
                        windowStart=min(b_timestamps),
                        windowEnd=max(b_timestamps),
                        isActive=True,
                        computedAt=computed_at,
                    )
                )

        if not new_baselines:
            raise CRIError(
                code="INSUFFICIENT_BASELINE_DATA",
                message=f"All historical readings for station {station_id} were anomalous; cannot compute baseline",
                status_code=422,
            )

        self.repository.deactivate_previous_baselines(station_id)
        self.repository.save_baselines(station_id, new_baselines)
        self.repository.save_seasonal_buckets(station_id, new_buckets)

        return self.fetch_active_baselines(station_id)

    def fetch_active_baselines(
        self,
        station_id: UUID,
        parameter_codes: list[WaterParameter] | None = None,
        season_bucket: SeasonBucket | None = None,
        diurnal_bucket: DiurnalBucket | None = None,
    ) -> StationBaselineProfile:
        baselines = self.repository.find_active_by_station(station_id)
        buckets = self.repository.find_active_buckets(
            station_id, season_bucket=season_bucket, diurnal_bucket=diurnal_bucket
        )

        if parameter_codes:
            p_set = set(parameter_codes)
            baselines = [b for b in baselines if b.parameterCode in p_set]
            buckets = [sb for sb in buckets if sb.parameterCode in p_set]

        if not baselines and not buckets:
            raise CRIError(
                code="BASELINE_NOT_FOUND",
                message=f"No active baselines found for station {station_id}",
                status_code=404,
            )

        computed_at = (
            max(b.computedAt for b in baselines)
            if baselines
            else max(sb.computedAt for sb in buckets)
        )
        all_established = bool(baselines) and all(
            b.maturityStatus == BaselineMaturity.ESTABLISHED for b in baselines
        )
        overall_maturity = (
            BaselineMaturity.ESTABLISHED if all_established else BaselineMaturity.PROVISIONAL
        )

        return StationBaselineProfile(
            stationId=station_id,
            computedAt=computed_at,
            overallMaturity=overall_maturity,
            baselines=[
                ParameterBaselineSummary(
                    baselineId=b.id,
                    parameterCode=b.parameterCode,
                    unit=b.unit,
                    normalMean=b.normalMean,
                    normalStdDev=b.normalStdDev,
                    normalMin=b.normalMin,
                    normalMax=b.normalMax,
                    sampleCount=b.sampleCount,
                    maturityStatus=b.maturityStatus,
                    windowStart=b.windowStart,
                    windowEnd=b.windowEnd,
                )
                for b in baselines
            ],
            seasonalBuckets=[
                SeasonalBaselineBucketSummary(
                    bucketId=sb.id,
                    parameterCode=sb.parameterCode,
                    seasonBucket=sb.seasonBucket,
                    diurnalBucket=sb.diurnalBucket,
                    unit=sb.unit,
                    normalMean=sb.normalMean,
                    normalStdDev=sb.normalStdDev,
                    normalMin=sb.normalMin,
                    normalMax=sb.normalMax,
                    sampleCount=sb.sampleCount,
                    maturityStatus=sb.maturityStatus,
                    windowStart=sb.windowStart,
                    windowEnd=sb.windowEnd,
                )
                for sb in buckets
            ],
        )

    def resolve_matching_baseline_bucket(
        self, station_id: UUID, reference_timestamp: datetime
    ) -> tuple[dict[WaterParameter, StationBaseline | SeasonalBaselineBucket], BaselineMaturity]:
        """Resolve matching (SeasonBucket, DiurnalBucket) per parameter with StationBaseline fallback."""
        s_bucket = classify_season_bucket(reference_timestamp)
        d_bucket = classify_diurnal_bucket(reference_timestamp)

        station_baselines = {
            b.parameterCode: b for b in self.repository.find_active_by_station(station_id)
        }
        seasonal_buckets = {
            sb.parameterCode: sb
            for sb in self.repository.find_active_buckets(
                station_id, season_bucket=s_bucket, diurnal_bucket=d_bucket
            )
        }

        resolved: dict[WaterParameter, StationBaseline | SeasonalBaselineBucket] = {}
        maturities: list[BaselineMaturity] = []

        all_params = set(station_baselines.keys()) | set(seasonal_buckets.keys())
        for param in all_params:
            sb = seasonal_buckets.get(param)
            if sb is not None and sb.maturityStatus == BaselineMaturity.ESTABLISHED:
                resolved[param] = sb
                maturities.append(BaselineMaturity.ESTABLISHED)
            elif param in station_baselines:
                resolved[param] = station_baselines[param]
                maturities.append(station_baselines[param].maturityStatus)
            elif sb is not None:
                resolved[param] = sb
                maturities.append(sb.maturityStatus)

        if not resolved:
            return {}, BaselineMaturity.PROVISIONAL

        overall = (
            BaselineMaturity.ESTABLISHED
            if all(m == BaselineMaturity.ESTABLISHED for m in maturities)
            else BaselineMaturity.PROVISIONAL
        )
        return resolved, overall
