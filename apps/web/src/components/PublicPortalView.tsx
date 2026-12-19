"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FlaskConical,
  School,
  Search,
  Sparkles,
} from "lucide-react";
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

const PARAMETER_LABELS: Record<string, string> = {
  PH: "pH Balance",
  TURBIDITY: "Turbidity",
  DISSOLVED_OXYGEN: "Dissolved Oxygen",
  TEMPERATURE: "Temperature",
  TDS: "Total Dissolved Solids",
  RESIDUAL_CHLORINE: "Residual Chlorine",
  CONDUCTIVITY: "Conductivity",
};

function ParameterTile({ reading }: { reading: PublicParameterReadingDto }) {
  const isOk = reading.bisComplianceStatus === "WITHIN_ACCEPTABLE";
  const isExceed = reading.bisComplianceStatus === "EXCEEDS_PERMISSIBLE";
  const bisText =
    reading.bisAcceptableMin !== null && reading.bisAcceptableMax !== null
      ? `Within BIS ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
      : reading.bisAcceptableMax !== null
        ? `BIS Limit ≤${reading.bisAcceptableMax} ${reading.unit}`
        : "Validated telemetry";

  return (
    <div className="rounded-2xl bg-[#F0F4F7] p-4">
      <p className="text-xs font-medium text-[#44474E]">
        {PARAMETER_LABELS[reading.parameterCode] ??
          formatLabel(reading.parameterCode)}
      </p>
      <p className="mt-1.5 font-display text-2xl font-bold text-[#000000] tabular-telemetry">
        {Number(reading.value).toFixed(reading.parameterCode === "TDS" ? 0 : 2)}{" "}
        <span className="text-sm font-semibold text-[#44474E]">
          {reading.unit}
        </span>
      </p>
      <p
        className={`mt-1 text-xs font-semibold ${
          isExceed
            ? "text-[#BA1A1A]"
            : isOk
              ? "text-[#1B7F4C]"
              : "text-[#B45309]"
        }`}
      >
        {bisText}
      </p>
    </div>
  );
}

export function PublicPortalView({ refreshTick }: PublicPortalViewProps) {
  const [language, setLanguage] = useState<"EN" | "HI">("EN");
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

  const activeBannerStyle = selectedOverview
    ? getSafetyBannerStyle(selectedOverview.safetyBanner)
    : null;

  const isLabConfirmed =
    selectedOverview?.verificationStatus === "LAB_CONFIRMED";

  const trendSeries = (selectedOverview?.latestReadings ?? []).map((r, i) => ({
    label: PARAMETER_LABELS[r.parameterCode]?.split(" ")[0] ?? `P${i + 1}`,
    value: Number(r.value),
  }));

  return (
    <div className="space-y-6">
      {/* Stitch Hero Search & Quick Station Selector Card */}
      <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#000000]">
              {language === "HI"
                ? "अपने आस-पास पेयजल सुरक्षा जाँचें"
                : "Check Drinking Water Safety Near You"}
            </h2>
            <p className="mt-1.5 text-sm text-[#44474E]">
              {language === "HI"
                ? "सत्यापित BIS IS 10500 माप, एआई-पूर्वानुमानित जोखिम और प्रयोगशाला-पुष्ट स्थिति देखें।"
                : "View validated BIS IS 10500 measurements, AI-predicted risk alerts, and lab-confirmed verification status across municipal stations."}
            </p>
          </div>

          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center lg:max-w-lg">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#44474E]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  language === "HI"
                    ? "वार्ड, स्कूल या स्टेशन खोजें..."
                    : "Search by ward, school, or station..."
                }
                className="w-full rounded-full border border-[#DFE3E7] bg-[#F0F4F7] py-2.5 pl-11 pr-4 text-sm text-[#000000] placeholder:text-[#44474E] outline-none focus:border-[#006689] focus:bg-[#FFFFFF]"
              />
            </div>

            {/* EN / HI Toggle */}
            <div className="inline-flex shrink-0 self-start rounded-full border border-[#DFE3E7] bg-[#F0F4F7] p-1 sm:self-center">
              {(["EN", "HI"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLanguage(lang)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    language === lang
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#44474E] hover:text-[#000000]"
                  }`}
                >
                  {lang === "EN" ? "EN" : "हिन्दी"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Station Selector Chips + Action Downloads */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#DFE3E7] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#44474E]">
              Selected Station:
            </span>
            {loadingList && visibleStations.length === 0 ? (
              <span className="text-xs text-[#44474E]">Loading stations...</span>
            ) : (
              visibleStations.slice(0, 6).map((st) => {
                const isSelected = st.stationId === selectedStationId;
                return (
                  <button
                    key={st.stationId}
                    type="button"
                    onClick={() => setSelectedStationId(st.stationId)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#006689] text-[#FFFFFF]"
                        : "bg-[#F0F4F7] text-[#000000] hover:bg-[#C2E8FF]/60"
                    }`}
                  >
                    {st.name}
                  </button>
                );
              })
            )}
            <button
              type="button"
              onClick={() => setPriorityOnly((p) => !p)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                priorityOnly
                  ? "border-[#006689] bg-[#C2E8FF] text-[#001E2B]"
                  : "border-[#DFE3E7] bg-[#FFFFFF] text-[#44474E] hover:bg-[#F0F4F7]"
              }`}
            >
              <School className="h-3.5 w-3.5" />
              Priority Sites
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() =>
                void handleDownload("VALIDATED_MEASUREMENTS", "CSV")
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download Validated Data (CSV)
            </button>
            <button
              type="button"
              disabled={downloadingKey !== null}
              onClick={() => void handleDownload("RESOLVED_ADVISORIES", "JSON")}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#006689] hover:bg-[#F0F4F7] transition-colors cursor-pointer disabled:opacity-50"
            >
              Resolved Advisories
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-[#FFDAD6] bg-[#FFDAD6] px-4 py-3 text-xs font-semibold text-[#410002]">
          {error}
        </div>
      )}

      {/* Main 7/5 Public Portal Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Selected Station Safety Card + 2x2 Parameters + Recent Public Advisories */}
        <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6 lg:col-span-7">
          {loadingDetail && !selectedOverview ? (
            <p className="py-12 text-center text-sm text-[#44474E]">
              Loading validated station telemetry...
            </p>
          ) : selectedOverview && activeBannerStyle ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${activeBannerStyle.bg} ${activeBannerStyle.fg}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${activeBannerStyle.accent}`}
                  />
                  {language === "HI"
                    ? activeBannerStyle.labelHi
                    : activeBannerStyle.labelEn}
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    isLabConfirmed
                      ? "bg-[#D8F3E5] text-[#0D4A2B]"
                      : "bg-[#E6DEFF] text-[#1C1736]"
                  }`}
                >
                  {isLabConfirmed ? (
                    <FlaskConical className="h-3.5 w-3.5" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {selectedOverview.verificationBadgeLabel ||
                    (isLabConfirmed ? "Lab-Confirmed" : "AI-Predicted")}
                </span>
              </div>

              <h3 className="mt-3 font-display text-2xl font-bold text-[#000000]">
                {selectedOverview.stationName}
              </h3>
              <p className="mt-0.5 text-xs text-[#44474E]">
                {selectedOverview.villageOrWard}, {selectedOverview.district} ·
                Validated {formatRelativeTime(selectedOverview.lastValidatedAt)}
              </p>

              {selectedOverview.publicGuidance && (
                <p className="mt-3 rounded-2xl bg-[#C2E8FF]/35 px-4 py-3 text-xs leading-relaxed text-[#001E2B]">
                  {selectedOverview.publicGuidance}
                </p>
              )}

              {/* 2x2 Parameter Tiles + Contamination Risk Forecast Tile */}
              <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {selectedOverview.latestReadings.slice(0, 3).map((reading) => (
                  <ParameterTile
                    key={reading.parameterCode}
                    reading={reading}
                  />
                ))}

                {/* Contamination Risk Forecast Tile */}
                <div className="rounded-2xl bg-[#F0F4F7] p-4">
                  <p className="text-xs font-medium text-[#44474E]">
                    Contamination Risk Forecast
                  </p>
                  <p className="mt-1.5 font-display text-2xl font-bold text-[#000000] tabular-telemetry">
                    {selectedOverview.riskPrediction
                      ? `${Math.round(selectedOverview.riskPrediction.riskScore)}% ${formatLabel(selectedOverview.riskPrediction.riskLevel)}`
                      : "Low Risk"}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#44474E]">
                    {selectedOverview.riskPrediction
                      ? `AI-Predicted (${formatLabel(selectedOverview.riskPrediction.trendDirection)})`
                      : "AI-Predicted (Next 6h)"}
                  </p>
                </div>
              </div>

              {/* Recent Public Advisories Inset */}
              <div className="mt-6 rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-bold text-[#000000]">
                    Recent Public Advisories
                  </h4>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      void handleDownload("RESOLVED_ADVISORIES", "JSON")
                    }
                    className="text-xs font-semibold text-[#006689] hover:underline cursor-pointer"
                  >
                    Download Summary
                  </button>
                </div>

                <div className="mt-3 space-y-2">
                  {advisories.length === 0 ? (
                    <div className="flex items-center justify-between rounded-xl bg-[#F0F4F7] px-3.5 py-3 text-xs text-[#44474E]">
                      <span>No recent advisories — water supply nominal.</span>
                      <span className="rounded-full bg-[#D8F3E5] px-2.5 py-0.5 font-bold text-[#0D4A2B]">
                        Safe
                      </span>
                    </div>
                  ) : (
                    advisories.slice(0, 2).map((adv) => (
                      <div
                        key={adv.advisoryId}
                        className="flex items-center justify-between gap-3 rounded-xl bg-[#F0F4F7] px-3.5 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#000000]">
                            {adv.stationName} ·{" "}
                            {formatRelativeTime(adv.resolvedAt)}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#44474E]">
                            {adv.publicAdvisorySummary}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#D8F3E5] px-2.5 py-0.5 text-[11px] font-bold text-[#0D4A2B]">
                          Resolved
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-[#44474E]">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-[#1B7F4C]" />
              Select a monitored station above to inspect validated water
              quality readings.
            </div>
          )}
        </section>

        {/* Right 5 Cols: Historical Trend Explorer + Nearby Station Status */}
        <div className="space-y-6 lg:col-span-5">
          {/* Historical Trend Explorer */}
          <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#000000]">
                  Historical Trend Explorer
                </h3>
                <p className="text-xs text-[#44474E]">
                  Validated {trendRange} parameter snapshot
                </p>
              </div>
              <div className="inline-flex rounded-full bg-[#F0F4F7] p-0.5">
                {(["30D", "90D"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTrendRange(r)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                      trendRange === r
                        ? "bg-[#006689] text-[#FFFFFF]"
                        : "text-[#44474E]"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 h-[190px] rounded-2xl bg-[#F0F4F7] p-3">
              {trendSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={trendSeries}
                    margin={{ top: 10, right: 12, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#DFE3E7"
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: "#44474E" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#44474E" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "14px",
                        border: "1px solid #DFE3E7",
                        fontSize: "12px",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="#1B7F4C"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#1B7F4C" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[#44474E]">
                  Select a station to explore validated trends.
                </div>
              )}
            </div>
          </section>

          {/* Nearby Station Status */}
          <section className="rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
            <h3 className="font-display text-base font-bold text-[#000000]">
              Nearby Station Status
            </h3>
            <div className="mt-3.5 space-y-2.5">
              {visibleStations.slice(0, 4).map((st) => {
                const isLab = st.verificationStatus === "LAB_CONFIRMED";
                return (
                  <button
                    key={st.stationId}
                    type="button"
                    onClick={() => setSelectedStationId(st.stationId)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl p-3.5 text-left transition-colors cursor-pointer ${
                      st.stationId === selectedStationId
                        ? "bg-[#C2E8FF]/40 ring-1 ring-[#006689]"
                        : "bg-[#F0F4F7] hover:bg-[#C2E8FF]/25"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#000000]">
                        {st.name}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#44474E]">
                        {st.localizedSummary ||
                          `${st.villageOrWard} · ${formatLabel(st.safetyBanner)}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        isLab
                          ? "bg-[#D8F3E5] text-[#0D4A2B]"
                          : "bg-[#E6DEFF] text-[#1C1736]"
                      }`}
                    >
                      {isLab ? "Lab-Confirmed" : "AI-Predicted"}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
