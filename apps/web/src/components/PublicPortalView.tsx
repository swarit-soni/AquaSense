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
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  buildLocalizedOverviewGuidance,
  buildLocalizedStationSummary,
  formatRelativeTimeLocalized,
  hasDevanagari,
  translateConfidence,
  translateParameter,
  translatePrioritySite,
  translateSourceType,
  translateTrend,
  translateVerificationBadge,
  type UiLanguage,
} from "./i18n";
import {
  apiFetch,
  getSafetyBannerStyle,
  triggerFileDownload,
  type PublicParameterReadingDto,
  type PublicResolvedAdvisoryDto,
  type PublicStationCardDto,
  type PublicStationOverviewDto,
} from "./types";

interface PublicPortalViewProps {
  refreshTick: number;
  language: UiLanguage;
  onLanguageChange: (lang: UiLanguage) => void;
}

function ParameterGaugeCard({
  reading,
  language,
}: {
  reading: PublicParameterReadingDto;
  language: UiLanguage;
}) {
  const isHi = language === "HI";
  const complianceStyles: Record<
    string,
    { bg: string; fg: string; bar: string; labelEn: string; labelHi: string }
  > = {
    WITHIN_ACCEPTABLE: {
      bg: "bg-[#D1F0DF]",
      fg: "text-[#093B21]",
      bar: "bg-[#147041]",
      labelEn: "BIS Acceptable",
      labelHi: "BIS स्वीकार्य",
    },
    WITHIN_PERMISSIBLE: {
      bg: "bg-[#FCECC2]",
      fg: "text-[#662D0A]",
      bar: "bg-[#A64D08]",
      labelEn: "Permissible",
      labelHi: "अनुमेय सीमा में",
    },
    EXCEEDS_PERMISSIBLE: {
      bg: "bg-[#FDD2CE]",
      fg: "text-[#410002]",
      bar: "bg-[#B31919]",
      labelEn: "Exceeds BIS",
      labelHi: "BIS सीमा से अधिक",
    },
    NO_BIS_LIMIT: {
      bg: "bg-[#DCE3EC]",
      fg: "text-[#263445]",
      bar: "bg-[#005C7A]",
      labelEn: "Monitored",
      labelHi: "निगरानी में",
    },
  };

  const style =
    complianceStyles[reading.bisComplianceStatus] ??
    complianceStyles.NO_BIS_LIMIT;

  const maxRef =
    reading.bisPermissibleMax ??
    reading.bisAcceptableMax ??
    (reading.parameterCode === "PH" ? 14 : Math.max(reading.value * 1.5, 10));
  const minRef = 0;
  const pct = Math.min(
    100,
    Math.max(4, ((reading.value - minRef) / Math.max(0.01, maxRef - minRef)) * 100),
  );

  const bisRangeText =
    reading.bisAcceptableMin !== null && reading.bisAcceptableMax !== null
      ? isHi
        ? `BIS मानक: ${reading.bisAcceptableMin}–${reading.bisAcceptableMax} ${reading.unit}`
        : `BIS: ${reading.bisAcceptableMin}–${reading.bisAcceptableMax} ${reading.unit}`
      : reading.bisAcceptableMax !== null
        ? isHi
          ? `BIS अधिकतम: ${reading.bisAcceptableMax} ${reading.unit}${
              reading.bisPermissibleMax !== null
                ? ` (अनुमेय: ${reading.bisPermissibleMax})`
                : ""
            }`
          : `BIS Max: ${reading.bisAcceptableMax} ${reading.unit}${
              reading.bisPermissibleMax !== null
                ? ` (Permissible: ${reading.bisPermissibleMax})`
                : ""
            }`
        : isHi
          ? "संदर्भ टेलीमेट्री"
          : "Reference telemetry";

  return (
    <div className="rounded-2xl bg-[#F1F5F9] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#3E4C5E]">
            {translateParameter(reading.parameterCode, language)}
          </p>
          <p className="mt-1 text-2xl font-bold text-[#0B131E] tabular-telemetry">
            {Number(reading.value).toFixed(
              reading.parameterCode === "TDS" ? 0 : 2,
            )}{" "}
            <span className="text-xs font-medium text-[#3E4C5E]">
              {reading.unit}
            </span>
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${style.bg} ${style.fg}`}
        >
          {isHi ? style.labelHi : style.labelEn}
        </span>
      </div>

      {/* High-Contrast Tonal Progress Bar */}
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E4EEF6]">
        <div
          className={`h-full rounded-full transition-all ${style.bar}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-[#3E4C5E] tabular-telemetry">
        <span>{bisRangeText}</span>
        <span>{formatRelativeTimeLocalized(reading.recordedAt, language)}</span>
      </div>
    </div>
  );
}

export function PublicPortalView({
  refreshTick,
  language,
  onLanguageChange,
}: PublicPortalViewProps) {
  const isHi = language === "HI";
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
          : isHi
            ? "सार्वजनिक जल सुरक्षा डेटा लोड करने में असमर्थ"
            : "Unable to load public water safety data",
      );
    } finally {
      setLoadingList(false);
    }
  }, [language, searchQuery, isHi]);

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
        err instanceof Error
          ? err.message
          : isHi
            ? "सार्वजनिक डेटासेट डाउनलोड करने में विफल"
            : "Failed to download public dataset",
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
      <section className="rounded-3xl bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B131E]">
              {isHi
                ? "पेयजल गुणवत्ता और प्रारंभिक चेतावनी"
                : "Live Drinking Water Quality & Early Warning"}
            </h1>
            <p className="mt-1 text-sm text-[#3E4C5E]">
              {isHi
                ? "सत्यापित सेंसर रीडिंग, BIS IS 10500 मानक और एआई-पूर्वानुमानित बनाम प्रयोगशाला-पुष्ट स्थिति।"
                : "Validated WQMS readings benchmarked against BIS IS 10500 limits with transparent AI-Predicted vs. Lab-Confirmed status."}
            </p>
          </div>

          {/* Language Pill Toggle (EN / HI) */}
          <div className="flex items-center gap-2 self-start lg:self-center">
            <div className="inline-flex rounded-full bg-[#F1F5F9] p-1">
              {(["EN", "HI"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onLanguageChange(lang)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    language === lang
                      ? "bg-[#005C7A] text-[#FFFFFF]"
                      : "text-[#3E4C5E] hover:text-[#0B131E]"
                  }`}
                >
                  {lang === "EN" ? "English" : "हिन्दी (HI)"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search + Filter Bar */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3E4C5E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isHi
                  ? "स्टेशन, जिला या गाँव खोजें..."
                  : "Search by station name, district, village, or code..."
              }
              className="w-full rounded-full bg-[#F1F5F9] py-2.5 pl-11 pr-4 text-sm text-[#0B131E] placeholder:text-[#3E4C5E] outline-none focus:bg-[#F1F5F9]"
            />
          </div>

          <button
            type="button"
            onClick={() => setPriorityOnly((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              priorityOnly
                ? "bg-[#CFEAFC] text-[#001E2B]"
                : "bg-[#F1F5F9] text-[#3E4C5E] hover:bg-[#F1F5F9] hover:text-[#0B131E]"
            }`}
          >
            <School className="h-3.5 w-3.5" />
            {isHi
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F9] px-3.5 py-2 text-xs font-semibold text-[#005C7A] hover:bg-[#CFEAFC] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isHi ? "रीडिंग्स CSV" : "Readings CSV"}
            </button>
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload("VALIDATED_MEASUREMENTS", "JSON")
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F9] px-3.5 py-2 text-xs font-semibold text-[#005C7A] hover:bg-[#CFEAFC] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isHi ? "रीडिंग्स JSON" : "Readings JSON"}
            </button>
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() => void handleDownload("RESOLVED_ADVISORIES", "CSV")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F9] px-3.5 py-2 text-xs font-semibold text-[#534D70] hover:bg-[#E3DCFA] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isHi ? "सलाह CSV" : "Advisories CSV"}
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-2xl bg-[#FDD2CE] px-4 py-2.5 text-xs font-semibold text-[#410002]">
            {error}
          </p>
        )}
      </section>

      {/* Main Split: Station Cards + Selected Station BIS Gauges */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Station Safety Cards */}
        <div className="space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold text-[#0B131E]">
              {isHi ? "निगरानी स्टेशन" : "Monitored Water Stations"}{" "}
              <span className="text-[#3E4C5E] tabular-telemetry">
                ({visibleStations.length})
              </span>
            </h2>
            {loadingList && (
              <span className="text-xs text-[#3E4C5E]">
                {isHi ? "रीफ़्रेश हो रहा है..." : "Refreshing..."}
              </span>
            )}
          </div>

          {visibleStations.length === 0 && !loadingList ? (
            <div className="rounded-3xl bg-[#FFFFFF] p-8 text-center text-sm text-[#3E4C5E]">
              {isHi
                ? "आपके फ़िल्टर से कोई निगरानी स्टेशन मेल नहीं खाता।"
                : "No monitoring stations match your filter."}
            </div>
          ) : (
            visibleStations.map((station) => {
              const banner = getSafetyBannerStyle(station.safetyBanner);
              const isSelected = station.stationId === selectedStationId;
              const summaryText = buildLocalizedStationSummary(station, language);
              return (
                <button
                  key={station.stationId}
                  type="button"
                  onClick={() => setSelectedStationId(station.stationId)}
                  className={`w-full rounded-3xl p-4 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#E8F4FD]"
                      : "bg-[#FFFFFF] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#005C7A] tabular-telemetry">
                          {station.stationCode}
                        </span>
                        {station.isPrioritySite && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E3DCFA] px-2 py-0.5 text-[10px] font-semibold text-[#1B1633]">
                            <School className="h-3 w-3" />
                            {translatePrioritySite(
                              station.prioritySiteType,
                              language,
                            )}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-base font-bold text-[#0B131E]">
                        {station.name}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-[#3E4C5E]">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {station.villageOrWard}, {station.district} •{" "}
                        {translateSourceType(station.sourceType, language)}
                      </p>
                    </div>

                    {/* PublicSafetyBanner Pill */}
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${banner.bg} ${banner.fg}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${banner.accent}`}
                      />
                      {isHi ? banner.labelHi : banner.labelEn}
                    </span>
                  </div>

                  {/* Verification, Confidence Band & Conditional Time-To-Breach */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {station.verificationStatus === "LAB_CONFIRMED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FDD2CE] px-2.5 py-0.5 text-[11px] font-semibold text-[#410002]">
                        <FlaskConical className="h-3 w-3" />
                        {isHi ? "प्रयोगशाला-पुष्ट" : "Lab-Confirmed"}
                      </span>
                    ) : station.verificationStatus === "AI_PREDICTED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E3DCFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B1633]">
                        <Sparkles className="h-3 w-3" />
                        {isHi ? "एआई-पूर्वानुमानित" : "AI-Predicted"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#D1F0DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#093B21]">
                        <CheckCircle2 className="h-3 w-3" />
                        {isHi ? "सामान्य सत्यापित" : "Normal Verified"}
                      </span>
                    )}

                    {station.confidenceBand && (
                      <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#3E4C5E]">
                        {isHi ? "विश्वसनीयता:" : "Confidence:"}{" "}
                        {translateConfidence(station.confidenceBand, language)}
                      </span>
                    )}

                    {station.predictedTimeToBreachMinutes !== null &&
                      station.predictedTimeToBreachMinutes !== undefined && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FDE2C8] px-2.5 py-0.5 text-[11px] font-bold text-[#6C250D] tabular-telemetry">
                          <Clock className="h-3 w-3" />
                          {isHi
                            ? `~${station.predictedTimeToBreachMinutes} मिनट में सीमा उल्लंघन`
                            : `Breach in ~${station.predictedTimeToBreachMinutes}m`}
                          {station.projectedBreachParameter
                            ? ` (${translateParameter(station.projectedBreachParameter, language)})`
                            : ""}
                        </span>
                      )}
                  </div>

                  {summaryText && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#3E4C5E]">
                      {summaryText}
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
            <div className="rounded-3xl bg-[#FFFFFF] p-8 text-center text-sm text-[#3E4C5E]">
              {isHi
                ? "सत्यापित स्टेशन रीडिंग लोड हो रही हैं..."
                : "Loading validated station readings..."}
            </div>
          ) : selectedOverview ? (
            <div className="rounded-3xl bg-[#FFFFFF] p-6">
              {(() => {
                const banner = getSafetyBannerStyle(
                  selectedOverview.safetyBanner,
                );
                const guidanceText = buildLocalizedOverviewGuidance(
                  selectedOverview,
                  language,
                );
                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#005C7A]">
                          {selectedOverview.stationCode} •{" "}
                          {translateSourceType(
                            selectedOverview.sourceType,
                            language,
                          )}
                        </p>
                        <h2 className="mt-1 text-xl font-bold text-[#0B131E]">
                          {selectedOverview.stationName}
                        </h2>
                        <p className="text-xs text-[#3E4C5E]">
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
                          {isHi ? banner.labelHi : banner.labelEn}
                        </span>
                        <span className="text-[11px] font-semibold text-[#3E4C5E]">
                          {translateVerificationBadge(
                            selectedOverview.verificationStatus,
                            language,
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Public Guidance & Risk Prediction Callout */}
                    {(guidanceText || selectedOverview.riskPrediction) && (
                      <div className="mt-4 rounded-2xl bg-[#F1F5F9] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#001E2B]">
                            <AlertTriangle className="h-4 w-4 text-[#005C7A]" />
                            {isHi
                              ? "नागरिक मार्गदर्शन एवं पूर्वानुमान"
                              : "Citizen Safety Guidance & Forecast"}
                          </span>
                          {selectedOverview.riskPrediction && (
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-telemetry">
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFFFF] px-2.5 py-0.5 text-[#0B131E]">
                                {selectedOverview.riskPrediction
                                  .trendDirection === "IMPROVING" ? (
                                  <TrendingDown className="h-3.5 w-3.5 text-[#147041]" />
                                ) : (
                                  <TrendingUp className="h-3.5 w-3.5 text-[#B83B0A]" />
                                )}
                                {translateTrend(
                                  selectedOverview.riskPrediction.trendDirection,
                                  language,
                                )}
                              </span>
                              <span className="rounded-full bg-[#CFEAFC] px-2.5 py-0.5 text-[#001E2B]">
                                {isHi ? "जोखिम स्कोर:" : "Risk Score:"}{" "}
                                {Math.round(
                                  selectedOverview.riskPrediction.riskScore,
                                )}
                                /100
                              </span>
                            </div>
                          )}
                        </div>
                        {guidanceText && (
                          <p className="mt-2 text-sm leading-relaxed text-[#0B131E]">
                            {guidanceText}
                          </p>
                        )}
                      </div>
                    )}

                    {/* BIS IS 10500 Parameter Gauges */}
                    <div className="mt-5">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-sm font-bold text-[#0B131E]">
                          {isHi
                            ? "BIS IS 10500 सत्यापित पैरामीटर रीडिंग"
                            : "BIS IS 10500 Validated Parameter Readings"}
                        </h3>
                        <span className="text-xs text-[#3E4C5E]">
                          {isHi ? "अंतिम सत्यापन:" : "Last validated:"}{" "}
                          {formatRelativeTimeLocalized(
                            selectedOverview.lastValidatedAt,
                            language,
                          )}
                        </span>
                      </div>

                      {selectedOverview.latestReadings.length === 0 ? (
                        <div className="rounded-2xl bg-[#F1F5F9] p-6 text-center text-sm text-[#3E4C5E]">
                          {isHi
                            ? "इस स्टेशन के लिए अभी कोई सत्यापित रीडिंग उपलब्ध नहीं है।"
                            : "No validated readings available yet for this station."}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {selectedOverview.latestReadings.map((r) => (
                            <ParameterGaugeCard
                              key={r.parameterCode}
                              reading={r}
                              language={language}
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
            <div className="rounded-3xl bg-[#FFFFFF] p-8 text-center text-sm text-[#3E4C5E]">
              {isHi
                ? "BIS IS 10500 पैरामीटर देखने के लिए किसी निगरानी स्टेशन का चयन करें।"
                : "Select a monitoring station to inspect BIS IS 10500 parameter gauges."}
            </div>
          )}
        </div>
      </div>

      {/* Resolved Public Advisories */}
      <section className="rounded-3xl bg-[#FFFFFF] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0B131E]">
              {isHi
                ? "निराकृत सार्वजनिक जल सलाह"
                : "Resolved Public Advisories"}
            </h2>
            <p className="text-xs text-[#3E4C5E]">
              {isHi
                ? "जल प्राधिकरणों द्वारा सत्यापित और बंद की गई ऐतिहासिक जल सुरक्षा सलाह।"
                : "Historical water safety advisories verified and closed by water authorities."}
            </p>
          </div>
          <span className="rounded-full bg-[#F1F5F9] px-3 py-1 text-xs font-semibold text-[#3E4C5E] tabular-telemetry">
            {isHi ? `${advisories.length} निराकृत` : `${advisories.length} resolved`}
          </span>
        </div>

        {advisories.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[#F1F5F9] p-4 text-sm text-[#3E4C5E]">
            {isHi
              ? "अभी तक कोई निराकृत सार्वजनिक जल सलाह दर्ज नहीं है।"
              : "No resolved public advisories recorded yet."}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {advisories.map((adv) => {
              const summaryText =
                isHi && !hasDevanagari(adv.publicAdvisorySummary)
                  ? `स्टेशन ${adv.stationCode} की जल सुरक्षा सलाह जल प्राधिकरण द्वारा जांच एवं सुधारात्मक कार्रवाई के बाद सफलतापूर्वक बंद कर दी गई है।`
                  : adv.publicAdvisorySummary;
              return (
                <div
                  key={adv.advisoryId}
                  className="rounded-2xl bg-[#F1F5F9] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0B131E]">
                      {adv.stationName}{" "}
                      <span className="text-xs font-medium text-[#005C7A]">
                        ({adv.stationCode})
                      </span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        adv.verificationStatus === "LAB_CONFIRMED"
                          ? "bg-[#FDD2CE] text-[#410002]"
                          : "bg-[#E3DCFA] text-[#1B1633]"
                      }`}
                    >
                      {adv.verificationStatus === "LAB_CONFIRMED"
                        ? isHi
                          ? "प्रयोगशाला-पुष्ट"
                          : "Lab-Confirmed"
                        : isHi
                          ? "एआई-पूर्वानुमानित"
                          : "AI-Predicted"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#0B131E]">
                    {summaryText}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3E4C5E] tabular-telemetry">
                    <span>
                      {isHi ? "निराकृत:" : "Resolved:"}{" "}
                      {formatRelativeTimeLocalized(adv.resolvedAt, language)}
                    </span>
                    {adv.labReferenceNumber && (
                      <span className="font-semibold text-[#534D70]">
                        {isHi ? "लैब संदर्भ:" : "Lab Ref:"}{" "}
                        {adv.labReferenceNumber}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
