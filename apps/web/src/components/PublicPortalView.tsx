"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, MoreHorizontal, Search } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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

type PublicLanguage = "EN" | "HI" | "MR";

const PARAMETER_LABELS: Record<string, string> = {
  PH: "pH",
  TURBIDITY: "Turbidity",
  DISSOLVED_OXYGEN: "Dissolved Oxygen",
  TEMPERATURE: "Temperature",
  TDS: "TDS",
  RESIDUAL_CHLORINE: "Residual Chlorine",
  CONDUCTIVITY: "Conductivity",
};

const UI_COPY: Record<
  PublicLanguage,
  {
    searchPlaceholder: string;
    prioritySites: string;
    allStations: string;
    aiPredicted: string;
    labConfirmed: string;
    riskPrediction: string;
    breachIn: string;
    historicalTrend: string;
    resolvedAdvisories: string;
    noAdvisories: string;
    noStations: string;
  }
> = {
  EN: {
    searchPlaceholder: "Search station, ward, or school...",
    prioritySites: "Priority Sites",
    allStations: "All Stations",
    aiPredicted: "AI-Predicted",
    labConfirmed: "Lab-Confirmed",
    riskPrediction: "Risk Prediction:",
    breachIn: "Breach in",
    historicalTrend: "Historical Trend",
    resolvedAdvisories: "Resolved Advisories",
    noAdvisories: "No resolved advisories.",
    noStations: "No stations found.",
  },
  HI: {
    searchPlaceholder: "स्टेशन, वार्ड या स्कूल खोजें...",
    prioritySites: "प्राथमिकता स्थल",
    allStations: "सभी स्टेशन",
    aiPredicted: "एआई-पूर्वानुमानित",
    labConfirmed: "प्रयोगशाला-पुष्ट",
    riskPrediction: "जोखिम पूर्वानुमान:",
    breachIn: "सीमा उल्लंघन",
    historicalTrend: "ऐतिहासिक रुझान",
    resolvedAdvisories: "सुलझाई गई सलाह",
    noAdvisories: "कोई हालिया सलाह नहीं।",
    noStations: "कोई स्टेशन नहीं मिला।",
  },
  MR: {
    searchPlaceholder: "स्टेशन, प्रभाग किंवा शाळा शोधा...",
    prioritySites: "प्राधान्य स्थळे",
    allStations: "सर्व स्टेशन",
    aiPredicted: "एआय-अंदाजित",
    labConfirmed: "प्रयोगशाळा-पुष्ट",
    riskPrediction: "धोका अंदाज:",
    breachIn: "मर्यादा उल्लंघन",
    historicalTrend: "ऐतिहासिक कल",
    resolvedAdvisories: "निवारित सूचना",
    noAdvisories: "कोणत्याही निवारित सूचना नाहीत.",
    noStations: "कोणतेही स्टेशन सापडले नाही.",
  },
};

function ParameterMetric({ reading }: { reading: PublicParameterReadingDto }) {
  const isOk = reading.bisComplianceStatus === "WITHIN_ACCEPTABLE";
  const isExceed = reading.bisComplianceStatus === "EXCEEDS_PERMISSIBLE";
  const bisText =
    reading.bisAcceptableMin !== null && reading.bisAcceptableMax !== null
      ? `BIS ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
      : reading.bisAcceptableMax !== null
        ? `BIS ≤${reading.bisAcceptableMax} ${reading.unit}`
        : null;

  return (
    <div className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-[#525866]">
          {PARAMETER_LABELS[reading.parameterCode] ??
            formatLabel(reading.parameterCode)}
        </span>
        {bisText && (
          <span
            className={`text-[11px] font-medium tabular-telemetry ${
              isExceed
                ? "text-[#BA1A1A]"
                : isOk
                  ? "text-[#1B7F4C]"
                  : "text-[#B45309]"
            }`}
          >
            {bisText}
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold text-[#0A0A0A] tabular-telemetry">
        {Number(reading.value).toFixed(reading.parameterCode === "TDS" ? 0 : 2)}{" "}
        <span className="text-xs font-normal text-[#525866]">
          {reading.unit}
        </span>
      </p>
    </div>
  );
}

export function PublicPortalView({ refreshTick }: PublicPortalViewProps) {
  const [language, setLanguage] = useState<PublicLanguage>("EN");
  const [trendRange, setTrendRange] = useState<"30D" | "90D">("30D");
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
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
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

      setSelectedStationId((prev) =>
        prev && stationList.some((s) => s.stationId === prev) ? prev : null,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load station data",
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
    if (!selectedStationId) {
      setSelectedOverview(null);
      return;
    }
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
      setExportMenuOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to download dataset",
      );
    } finally {
      setDownloadingKey(null);
    }
  }

  const visibleStations = priorityOnly
    ? stations.filter((s) => s.isPrioritySite)
    : stations;

  const activeBannerStyle = selectedOverview
    ? getSafetyBannerStyle(selectedOverview.safetyBanner)
    : null;

  const isLabConfirmed =
    selectedOverview?.verificationStatus === "LAB_CONFIRMED";
  const copy = UI_COPY[language];

  const trendSeries = (selectedOverview?.latestReadings ?? []).map((r, i) => ({
    label: PARAMETER_LABELS[r.parameterCode] ?? `P${i + 1}`,
    value: Number(r.value),
  }));

  const languageToggle = (
    <div className="inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-0.5">
      {(
        [
          { code: "EN", label: "EN" },
          { code: "HI", label: "हिन्दी" },
          { code: "MR", label: "मराठी" },
        ] as const
      ).map((lang) => (
        <button
          key={lang.code}
          type="button"
          onClick={() => setLanguage(lang.code)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
            language === lang.code
              ? "bg-[#006689] text-[#FFFFFF]"
              : "text-[#525866] hover:text-[#0A0A0A]"
          }`}
        >
          {lang.label}
        </button>
      ))}
    </div>
  );

  // -------------------------------------------------------------------------
  // 1. Grid View (No station selected — no telemetry/charts shown yet)
  // -------------------------------------------------------------------------
  if (!selectedStationId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#525866]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] py-2 pl-9 pr-3 text-xs text-[#0A0A0A] placeholder:text-[#525866] outline-none focus:border-[#006689]"
            />
          </div>

          <button
            type="button"
            onClick={() => setPriorityOnly((p) => !p)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              priorityOnly
                ? "border-[#006689] bg-[#E3F3FC] text-[#001E2B]"
                : "border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A]"
            }`}
          >
            {copy.prioritySites}
          </button>

          <div className="ml-auto">{languageToggle}</div>
        </div>

        {error && (
          <div className="rounded-lg border border-[#FDE8E6] bg-[#FDE8E6] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]">
            {error}
          </div>
        )}

        {loadingList && visibleStations.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-xl border border-[#E3E7EB] bg-[#FFFFFF]"
              />
            ))}
          </div>
        ) : visibleStations.length === 0 ? (
          <p className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-8 text-center text-xs text-[#525866]">
            {copy.noStations}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleStations.map((st) => {
              const banner = getSafetyBannerStyle(st.safetyBanner);
              const isLab = st.verificationStatus === "LAB_CONFIRMED";
              const bannerLabel =
                language === "MR"
                  ? banner.labelMr
                  : language === "HI"
                    ? banner.labelHi
                    : banner.labelEn;

              return (
                <button
                  key={st.stationId}
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    setSelectedStationId(st.stationId);
                  }}
                  className="flex flex-col justify-between rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 text-left transition-colors hover:border-[#006689] cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${banner.bg} ${banner.fg}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${banner.accent}`}
                        />
                        {bannerLabel}
                      </span>
                      <span className="text-[10px] font-medium text-[#525866]">
                        {isLab ? copy.labConfirmed : copy.aiPredicted}
                      </span>
                    </div>

                    <h2 className="mt-3 text-sm font-semibold text-[#0A0A0A]">
                      {st.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#525866]">
                      {st.villageOrWard}, {st.district}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E3E7EB] pt-3 text-[11px] text-[#525866]">
                    <span className="font-mono">{st.stationCode}</span>
                    <span>
                      {st.isPrioritySite
                        ? formatLabel(st.prioritySiteType)
                        : formatRelativeTime(st.lastUpdatedAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. Selected Station Detail View (Full-width, evenly distributed)
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setSelectedStationId(null);
            setExportMenuOpen(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {copy.allStations}
        </button>

        {languageToggle}
      </div>

      {error && (
        <div className="rounded-lg border border-[#FDE8E6] bg-[#FDE8E6] px-3.5 py-2.5 text-xs font-medium text-[#7F1D1D]">
          {error}
        </div>
      )}

      {/* Station Overview & Validated Readings */}
      <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
        {loadingDetail && !selectedOverview ? (
          <p className="py-10 text-center text-xs text-[#525866]">
            Loading station readings...
          </p>
        ) : selectedOverview && activeBannerStyle ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E7EB] pb-4">
              <div>
                <h1 className="text-lg font-semibold text-[#0A0A0A]">
                  {selectedOverview.stationName}
                </h1>
                <p className="mt-0.5 text-xs text-[#525866]">
                  {selectedOverview.stationCode} ·{" "}
                  {selectedOverview.villageOrWard}, {selectedOverview.district}{" "}
                  · {formatRelativeTime(selectedOverview.lastValidatedAt)}
                </p>
              </div>

              <div className="relative flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${activeBannerStyle.bg} ${activeBannerStyle.fg}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${activeBannerStyle.accent}`}
                  />
                  {language === "MR"
                    ? activeBannerStyle.labelMr
                    : language === "HI"
                      ? activeBannerStyle.labelHi
                      : activeBannerStyle.labelEn}
                </span>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    isLabConfirmed
                      ? "bg-[#E7F6EE] text-[#0D4A2B]"
                      : "bg-[#EEEBF7] text-[#1C1736]"
                  }`}
                >
                  {selectedOverview.verificationBadgeLabel ||
                    (isLabConfirmed ? copy.labConfirmed : copy.aiPredicted)}
                </span>

                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  title="Download data"
                  aria-label="Download data"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {exportMenuOpen && (
                  <div className="absolute right-0 top-9 z-20 w-48 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
                    <button
                      type="button"
                      disabled={downloadingKey !== null}
                      onClick={() =>
                        void handleDownload("VALIDATED_MEASUREMENTS", "CSV")
                      }
                      className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                    >
                      Download Measurements (CSV)
                    </button>
                    <button
                      type="button"
                      disabled={downloadingKey !== null}
                      onClick={() =>
                        void handleDownload("RESOLVED_ADVISORIES", "JSON")
                      }
                      className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                    >
                      Download Advisories (JSON)
                    </button>
                  </div>
                )}
              </div>
            </div>

            {selectedOverview.publicGuidance && (
              <p className="rounded-lg bg-[#F2F4F6] px-4 py-3 text-xs leading-relaxed text-[#0A0A0A]">
                {selectedOverview.publicGuidance}
              </p>
            )}

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {selectedOverview.latestReadings.map((reading) => (
                <ParameterMetric
                  key={reading.parameterCode}
                  reading={reading}
                />
              ))}
            </div>

            {selectedOverview.riskPrediction && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-4 py-3 text-xs">
                <div>
                  <span className="text-[#525866]">
                    {copy.riskPrediction}{" "}
                  </span>
                  <span className="font-semibold text-[#0A0A0A] tabular-telemetry">
                    {Math.round(selectedOverview.riskPrediction.riskScore)}%{" "}
                    {formatLabel(selectedOverview.riskPrediction.riskLevel)}
                  </span>
                  <span className="text-[#525866]">
                    {" "}
                    ·{" "}
                    {formatLabel(
                      selectedOverview.riskPrediction.trendDirection,
                    )}
                  </span>
                </div>
                {selectedOverview.riskPrediction
                  .predictedTimeToBreachMinutes !== null && (
                  <span className="font-medium text-[#C2410C] tabular-telemetry">
                    {copy.breachIn}{" "}
                    {
                      selectedOverview.riskPrediction
                        .predictedTimeToBreachMinutes
                    }{" "}
                    min
                  </span>
                )}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Bottom Even Split: Historical Trend + Resolved Advisories */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
              {copy.historicalTrend}
            </h2>
            <div className="inline-flex rounded-md border border-[#E3E7EB] p-0.5">
              {(["30D", "90D"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTrendRange(r)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    trendRange === r
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#525866]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-[190px]">
            {trendSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendSeries}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E3E7EB"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #E3E7EB",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#006689"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#006689" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#525866]">
                No trend data available.
              </div>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            {copy.resolvedAdvisories} ({advisories.length})
          </h2>

          <div className="mt-3 divide-y divide-[#E3E7EB]">
            {advisories.length === 0 ? (
              <p className="py-2 text-xs text-[#525866]">{copy.noAdvisories}</p>
            ) : (
              advisories.slice(0, 5).map((adv) => (
                <div
                  key={adv.advisoryId}
                  className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0A0A0A]">
                      {adv.stationName}
                    </p>
                    <p className="mt-0.5 text-xs text-[#525866]">
                      {adv.publicAdvisorySummary}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                    {formatRelativeTime(adv.resolvedAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
