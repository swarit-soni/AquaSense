"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FlaskConical,
  MapPin,
  School,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  apiFetch,
  formatLabel,
  formatRelativeTime,
  getSafetyBannerStyle,
  triggerFileDownload,
  type PublicParameterReadingDto,
  type PublicResolvedAdvisoryDto,
  type PublicStationCardDto,
  type PublicStationOverviewDto,
} from "./types";

interface PublicPortalViewProps {
  refreshTick: number;
}

const PARAMETER_LABELS: Record<string, string> = {
  PH: "pH Level",
  TURBIDITY: "Turbidity",
  DISSOLVED_OXYGEN: "Dissolved Oxygen",
  TEMPERATURE: "Temperature",
  TDS: "Total Dissolved Solids",
  RESIDUAL_CHLORINE: "Residual Chlorine",
  CONDUCTIVITY: "Conductivity",
};

function ParameterGaugeCard({
  reading,
}: {
  reading: PublicParameterReadingDto;
}) {
  const complianceStyles: Record<
    string,
    { bg: string; fg: string; bar: string; label: string }
  > = {
    WITHIN_ACCEPTABLE: {
      bg: "bg-[#D8F3E5]",
      fg: "text-[#0D4A2B]",
      bar: "bg-[#1B7F4C]",
      label: "BIS Acceptable",
    },
    WITHIN_PERMISSIBLE: {
      bg: "bg-[#FEF3C7]",
      fg: "text-[#78350F]",
      bar: "bg-[#B45309]",
      label: "Permissible",
    },
    EXCEEDS_PERMISSIBLE: {
      bg: "bg-[#FFDAD6]",
      fg: "text-[#410002]",
      bar: "bg-[#BA1A1A]",
      label: "Exceeds BIS",
    },
    NO_BIS_LIMIT: {
      bg: "bg-[#F0F4F7]",
      fg: "text-[#44474E]",
      bar: "bg-[#006689]",
      label: "Monitored",
    },
  };

  const style =
    complianceStyles[reading.bisComplianceStatus] ??
    complianceStyles.NO_BIS_LIMIT;

  const maxRef =
    reading.bisPermissibleMax ??
    reading.bisAcceptableMax ??
    (reading.parameterCode === "PH" ? 14 : Math.max(reading.value * 1.5, 10));
  const minRef = reading.parameterCode === "PH" ? 0 : 0;
  const pct = Math.min(
    100,
    Math.max(4, ((reading.value - minRef) / Math.max(0.01, maxRef - minRef)) * 100),
  );

  const bisRangeText =
    reading.bisAcceptableMin !== null && reading.bisAcceptableMax !== null
      ? `BIS: ${reading.bisAcceptableMin}–${reading.bisAcceptableMax} ${reading.unit}`
      : reading.bisAcceptableMax !== null
        ? `BIS Max: ${reading.bisAcceptableMax} ${reading.unit}${
            reading.bisPermissibleMax !== null
              ? ` (Permissible: ${reading.bisPermissibleMax})`
              : ""
          }`
        : "Reference telemetry";

  return (
    <div className="rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7]/65 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#44474E]">
            {PARAMETER_LABELS[reading.parameterCode] ??
              formatLabel(reading.parameterCode)}
          </p>
          <p className="mt-1 text-2xl font-bold text-[#000000] tabular-telemetry">
            {Number(reading.value).toFixed(
              reading.parameterCode === "TDS" ? 0 : 2,
            )}{" "}
            <span className="text-xs font-medium text-[#44474E]">
              {reading.unit}
            </span>
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${style.bg} ${style.fg}`}
        >
          {style.label}
        </span>
      </div>

      {/* M3 Tonal Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#C2E8FF]/60">
        <div
          className={`h-full rounded-full transition-all ${style.bar}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#44474E] tabular-telemetry">
        <span>{bisRangeText}</span>
        <span>{formatRelativeTime(reading.recordedAt)}</span>
      </div>
    </div>
  );
}

export function PublicPortalView({ refreshTick }: PublicPortalViewProps) {
  const [language, setLanguage] = useState<"EN" | "HI">("EN");
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityOnly, setPriorityOnly] = useState(false);

  const [stations, setStations] = useState<PublicStationCardDto[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(
    null,
  );
  const [selectedOverview, setSelectedOverview] =
    useState<PublicStationOverviewDto | null>(null);
  const [advisories, setAdvisories] = useState<PublicResolvedAdvisoryDto[]>([]);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchStationsAndAdvisories = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const params = new URLSearchParams({ preferredLanguage: language });
      if (searchQuery.trim()) {
        params.set("searchQuery", searchQuery.trim());
      }
      const [stationRes, advisoryRes] = await Promise.all([
        apiFetch<
          PublicStationCardDto[] | { stations?: PublicStationCardDto[] }
        >(`/api/v1/public/stations?${params.toString()}`),
        apiFetch<
          | PublicResolvedAdvisoryDto[]
          | { advisories?: PublicResolvedAdvisoryDto[] }
        >(`/api/v1/public/advisories?preferredLanguage=${language}`),
      ]);

      const stationList = Array.isArray(stationRes)
        ? stationRes
        : (stationRes.stations ?? []);
      const advisoryList = Array.isArray(advisoryRes)
        ? advisoryRes
        : (advisoryRes.advisories ?? []);

      setStations(stationList);
      setAdvisories(advisoryList);

      if (stationList.length > 0) {
        setSelectedStationId((prev) =>
          prev && stationList.some((s) => s.stationId === prev)
            ? prev
            : stationList[0].stationId,
        );
      } else {
        setSelectedStationId(null);
        setSelectedOverview(null);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load public water safety data",
      );
    } finally {
      setLoadingList(false);
    }
  }, [language, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchStationsAndAdvisories();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchStationsAndAdvisories, refreshTick]);

  useEffect(() => {
    if (!selectedStationId) return;
    let cancelled = false;
    setLoadingDetail(true);
    apiFetch<PublicStationOverviewDto>(
      `/api/v1/public/stations/${selectedStationId}?preferredLanguage=${language}`,
    )
      .then((detail) => {
        if (!cancelled) setSelectedOverview(detail);
      })
      .catch(() => {
        if (!cancelled) setSelectedOverview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStationId, language, refreshTick]);

  async function handleDownload(
    datasetType: "VALIDATED_MEASUREMENTS" | "RESOLVED_ADVISORIES",
    format: "CSV" | "JSON",
  ) {
    const key = `${datasetType}-${format}`;
    setDownloadingKey(key);
    try {
      const artifact = await apiFetch<{
        fileName?: string;
        contentPayload?: string;
        payloadContent?: string;
        data?: unknown;
      }>("/api/v1/public/download", {
        method: "POST",
        body: JSON.stringify({
          datasetType,
          format,
          ...(datasetType === "VALIDATED_MEASUREMENTS" && selectedStationId
            ? { stationId: selectedStationId }
            : {}),
        }),
      });

      const content =
        artifact.contentPayload ??
        artifact.payloadContent ??
        JSON.stringify(artifact.data ?? artifact, null, 2);
      const fileName =
        artifact.fileName ??
        `aquasense-${datasetType.toLowerCase()}.${format.toLowerCase()}`;
      triggerFileDownload(content, fileName, format);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download public dataset",
      );
    } finally {
      setDownloadingKey(null);
    }
  }

  const visibleStations = priorityOnly
    ? stations.filter((s) => s.isPrioritySite)
    : stations;

  return (
    <div className="space-y-6">
      {/* Hero Banner & Search Controls */}
      <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#C2E8FF] px-3 py-1 text-xs font-semibold text-[#001E2B]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {language === "HI"
                ? "लॉगिन-मुक्त नागरिक जल सुरक्षा पोर्टल"
                : "Login-Free Public Water Safety Portal"}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#000000]">
              {language === "HI"
                ? "पेयजल गुणवत्ता और प्रारंभिक चेतावनी"
                : "Live Drinking Water Quality & Early Warning"}
            </h1>
            <p className="mt-1 text-sm text-[#44474E]">
              {language === "HI"
                ? "सत्यापित सेंसर रीडिंग, BIS IS 10500 मानक और एआई-पूर्वानुमानित बनाम प्रयोगशाला-पुष्ट स्थिति।"
                : "Validated WQMS readings benchmarked against BIS IS 10500 limits with transparent AI-Predicted vs. Lab-Confirmed status."}
            </p>
          </div>

          {/* Language Pill Toggle (EN / HI) */}
          <div className="flex items-center gap-2 self-start lg:self-center">
            <div className="inline-flex rounded-full border border-[#DFE3E7] bg-[#F0F4F7] p-1">
              {(["EN", "HI"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    language === lang
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#44474E] hover:text-[#000000]"
                  }`}
                >
                  {lang === "EN" ? "English" : "हिन्दी (HI)"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search + Filter Bar */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#44474E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                language === "HI"
                  ? "स्टेशन, जिला या गाँव खोजें..."
                  : "Search by station name, district, village, or code..."
              }
              className="w-full rounded-full border border-[#DFE3E7] bg-[#F0F4F7] py-2.5 pl-11 pr-4 text-sm text-[#000000] placeholder:text-[#44474E] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
            />
          </div>

          <button
            type="button"
            onClick={() => setPriorityOnly((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              priorityOnly
                ? "border-[#006689] bg-[#C2E8FF] text-[#001E2B]"
                : "border-[#DFE3E7] bg-[#FFFFFF] text-[#44474E] hover:bg-[#F0F4F7]"
            }`}
          >
            <School className="h-3.5 w-3.5" />
            {language === "HI"
              ? "प्राथमिकता स्थल (स्कूल/आंगनवाड़ी)"
              : "Schools & Priority Sites"}
          </button>

          {/* 1-Click Public Dataset Downloads */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload("VALIDATED_MEASUREMENTS", "CSV")
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#006689] hover:bg-[#C2E8FF]/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Readings CSV
            </button>
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload("VALIDATED_MEASUREMENTS", "JSON")
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#006689] hover:bg-[#C2E8FF]/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Readings JSON
            </button>
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() => void handleDownload("RESOLVED_ADVISORIES", "CSV")}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#605A7D] hover:bg-[#E6DEFF]/60 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Advisories CSV
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-2xl bg-[#FFDAD6] px-4 py-2.5 text-xs font-semibold text-[#410002]">
            {error}
          </p>
        )}
      </section>

      {/* Main Split: Station Cards + Selected Station BIS Gauges */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Station Safety Cards */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[#000000]">
              {language === "HI" ? "निगरानी स्टेशन" : "Monitored Water Stations"}{" "}
              <span className="text-[#44474E] tabular-telemetry">
                ({visibleStations.length})
              </span>
            </h2>
            {loadingList && (
              <span className="text-xs text-[#44474E]">Refreshing...</span>
            )}
          </div>

          {visibleStations.length === 0 && !loadingList ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center text-sm text-[#44474E]">
              No monitoring stations match your filter.
            </div>
          ) : (
            visibleStations.map((station) => {
              const banner = getSafetyBannerStyle(station.safetyBanner);
              const isSelected = station.stationId === selectedStationId;
              return (
                <button
                  key={station.stationId}
                  type="button"
                  onClick={() => setSelectedStationId(station.stationId)}
                  className={`w-full rounded-3xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-[#006689] bg-[#FFFFFF] ring-2 ring-[#C2E8FF]"
                      : "border-[#DFE3E7] bg-[#FFFFFF] hover:border-[#006689]/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#006689] tabular-telemetry">
                          {station.stationCode}
                        </span>
                        {station.isPrioritySite && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E6DEFF] px-2 py-0.5 text-[10px] font-semibold text-[#1C1736]">
                            <School className="h-3 w-3" />
                            {formatLabel(station.prioritySiteType)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-base font-bold text-[#000000]">
                        {station.name}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-[#44474E]">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {station.villageOrWard}, {station.district} •{" "}
                        {formatLabel(station.sourceType)}
                      </p>
                    </div>

                    {/* PublicSafetyBanner Pill */}
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${banner.bg} ${banner.fg}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${banner.accent}`}
                      />
                      {language === "HI" ? banner.labelHi : banner.labelEn}
                    </span>
                  </div>

                  {/* Verification, Confidence Band & Conditional Time-To-Breach */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {station.verificationStatus === "LAB_CONFIRMED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-semibold text-[#410002]">
                        <FlaskConical className="h-3 w-3" />
                        Lab-Confirmed
                      </span>
                    ) : station.verificationStatus === "AI_PREDICTED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E6DEFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1736]">
                        <Sparkles className="h-3 w-3" />
                        AI-Predicted
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#D8F3E5] px-2.5 py-0.5 text-[11px] font-semibold text-[#0D4A2B]">
                        <CheckCircle2 className="h-3 w-3" />
                        Normal Verified
                      </span>
                    )}

                    {station.confidenceBand && (
                      <span className="rounded-full bg-[#F0F4F7] px-2.5 py-0.5 text-[11px] font-semibold text-[#44474E]">
                        Confidence: {formatLabel(station.confidenceBand)}
                      </span>
                    )}

                    {station.predictedTimeToBreachMinutes !== null &&
                      station.predictedTimeToBreachMinutes !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFEDD5] px-2.5 py-0.5 text-[11px] font-bold text-[#7C2D12] tabular-telemetry">
                          <Clock className="h-3 w-3" />
                          Breach in ~{station.predictedTimeToBreachMinutes}m
                          {station.projectedBreachParameter
                            ? ` (${formatLabel(station.projectedBreachParameter)})`
                            : ""}
                        </span>
                      )}
                  </div>

                  {station.localizedSummary && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#44474E]">
                      {station.localizedSummary}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Selected Station Detail + BIS IS 10500 Parameter Gauges */}
        <div className="lg:col-span-7">
          {loadingDetail && !selectedOverview ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center text-sm text-[#44474E]">
              Loading validated station readings...
            </div>
          ) : selectedOverview ? (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
              {(() => {
                const banner = getSafetyBannerStyle(
                  selectedOverview.safetyBanner,
                );
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#006689]">
                          {selectedOverview.stationCode} •{" "}
                          {formatLabel(selectedOverview.sourceType)}
                        </p>
                        <h2 className="mt-1 text-xl font-bold text-[#000000]">
                          {selectedOverview.stationName}
                        </h2>
                        <p className="text-xs text-[#44474E]">
                          {selectedOverview.villageOrWard},{" "}
                          {selectedOverview.blockOrUlb},{" "}
                          {selectedOverview.district}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${banner.bg} ${banner.fg}`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${banner.accent}`}
                          />
                          {language === "HI" ? banner.labelHi : banner.labelEn}
                        </span>
                        <span className="text-[11px] font-semibold text-[#44474E]">
                          {selectedOverview.verificationBadgeLabel}
                        </span>
                      </div>
                    </div>

                    {/* Public Guidance & Risk Prediction Callout */}
                    {(selectedOverview.publicGuidance ||
                      selectedOverview.riskPrediction) && (
                      <div className="mt-4 rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#001E2B]">
                            <AlertTriangle className="h-4 w-4 text-[#006689]" />
                            {language === "HI"
                              ? "नागरिक मार्गदर्शन एवं पूर्वानुमान"
                              : "Citizen Safety Guidance & Forecast"}
                          </span>
                          {selectedOverview.riskPrediction && (
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-telemetry">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] px-2.5 py-0.5 text-[#000000] border border-[#DFE3E7]">
                                {selectedOverview.riskPrediction
                                  .trendDirection === "IMPROVING" ? (
                                  <TrendingDown className="h-3.5 w-3.5 text-[#1B7F4C]" />
                                ) : (
                                  <TrendingUp className="h-3.5 w-3.5 text-[#C2410C]" />
                                )}
                                {formatLabel(
                                  selectedOverview.riskPrediction.trendDirection,
                                )}
                              </span>
                              <span className="rounded-full bg-[#C2E8FF] px-2.5 py-0.5 text-[#001E2B]">
                                Risk Score:{" "}
                                {Math.round(
                                  selectedOverview.riskPrediction.riskScore,
                                )}
                                /100
                              </span>
                            </div>
                          )}
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#000000]">
                          {selectedOverview.publicGuidance ||
                            selectedOverview.riskPrediction
                              ?.plainLanguageExplanation}
                        </p>
                      </div>
                    )}

                    {/* BIS IS 10500 Parameter Gauges */}
                    <div className="mt-5">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-[#000000]">
                          BIS IS 10500 Validated Parameter Readings
                        </h3>
                        <span className="text-xs text-[#44474E]">
                          Last validated:{" "}
                          {formatRelativeTime(selectedOverview.lastValidatedAt)}
                        </span>
                      </div>

                      {selectedOverview.latestReadings.length === 0 ? (
                        <div className="rounded-2xl bg-[#F0F4F7] p-6 text-center text-sm text-[#44474E]">
                          No validated readings available yet for this station.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {selectedOverview.latestReadings.map((r) => (
                            <ParameterGaugeCard
                              key={r.parameterCode}
                              reading={r}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-8 text-center text-sm text-[#44474E]">
              Select a monitoring station to inspect BIS IS 10500 parameter
              gauges.
            </div>
          )}
        </div>
      </div>

      {/* Resolved Public Advisories */}
      <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#000000]">
              {language === "HI"
                ? "निराकृत सार्वजनिक जल सलाह"
                : "Resolved Public Advisories"}
            </h2>
            <p className="text-xs text-[#44474E]">
              Historical water safety advisories verified and closed by water
              authorities.
            </p>
          </div>
          <span className="rounded-full bg-[#F0F4F7] px-3 py-1 text-xs font-semibold text-[#44474E] tabular-telemetry">
            {advisories.length} resolved
          </span>
        </div>

        {advisories.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[#F0F4F7] p-4 text-sm text-[#44474E]">
            No resolved public advisories recorded yet.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {advisories.map((adv) => (
              <div
                key={adv.advisoryId}
                className="rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7]/50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#000000]">
                    {adv.stationName}{" "}
                    <span className="text-xs font-medium text-[#006689]">
                      ({adv.stationCode})
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      adv.verificationStatus === "LAB_CONFIRMED"
                        ? "bg-[#FFDAD6] text-[#410002]"
                        : "bg-[#E6DEFF] text-[#1C1736]"
                    }`}
                  >
                    {adv.verificationStatus === "LAB_CONFIRMED"
                      ? "Lab-Confirmed"
                      : "AI-Predicted"}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#000000]">
                  {adv.publicAdvisorySummary}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#44474E] tabular-telemetry">
                  <span>Resolved: {formatRelativeTime(adv.resolvedAt)}</span>
                  {adv.labReferenceNumber && (
                    <span className="font-semibold text-[#605A7D]">
                      Lab Ref: {adv.labReferenceNumber}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
