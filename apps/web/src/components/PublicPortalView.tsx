"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Droplets,
  ExternalLink,
  FlaskConical,
  Layers,
  MoreHorizontal,
  Search,
  ShieldCheck,
  Thermometer,
  Waves,
  Wind,
  X,
  Zap,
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
import type { WaterParameter } from "@/lib/enums";
import {
  PUBLIC_COPY,
  formatLocalizedRelativeTime,
  translateParameter,
  translatePrioritySite,
  translatePublicGuidance,
  translateRiskLevel,
  translateStationMeta,
  translateTrend,
  translateVerificationBadge,
  type PublicLanguage,
} from "./public-i18n";
import { StationMap, type MapStationMarker } from "./StationMap";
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
  section?: string;
  onSectionChange?: (section: string) => void;
}

type TrendRange = "6H" | "12H" | "24H";

const RANGE_HOURS: Record<TrendRange, number> = {
  "6H": 6,
  "12H": 12,
  "24H": 24,
};

function getParameterIcon(
  code: string,
): React.ComponentType<{ className?: string }> {
  switch (code) {
    case "PH":
      return FlaskConical;
    case "TURBIDITY":
      return Waves;
    case "DISSOLVED_OXYGEN":
      return Wind;
    case "TEMPERATURE":
      return Thermometer;
    case "TDS":
      return Layers;
    case "RESIDUAL_CHLORINE":
      return ShieldCheck;
    case "CONDUCTIVITY":
      return Zap;
    default:
      return Droplets;
  }
}

function ParameterMetric({
  reading,
  language,
  isSelected,
  onSelect,
}: {
  reading: PublicParameterReadingDto;
  language: PublicLanguage;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const copy = PUBLIC_COPY[language];
  const ParamIcon = getParameterIcon(reading.parameterCode);
  const isOk = reading.bisComplianceStatus === "WITHIN_ACCEPTABLE";
  const isExceed = reading.bisComplianceStatus === "EXCEEDS_PERMISSIBLE";
  const bisText =
    reading.bisAcceptableMin !== null && reading.bisAcceptableMax !== null
      ? `${copy.bisPrefix} ${reading.bisAcceptableMin}–${reading.bisAcceptableMax}`
      : reading.bisAcceptableMax !== null
        ? `${copy.bisPrefix} ≤${reading.bisAcceptableMax} ${reading.unit}`
        : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`rounded-lg border p-4 text-left transition-colors cursor-pointer ${
        isSelected
          ? "border-[#006689] bg-[#E3F3FC]/35"
          : "border-[#E3E7EB] bg-[#FFFFFF] hover:border-[#CBD5E1]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs text-[#525866]">
          <ParamIcon className="h-3.5 w-3.5 shrink-0 text-[#006689]" />
          <span className="truncate">
            {translateParameter(reading.parameterCode, language)}
          </span>
        </span>
        {bisText && (
          <span
            className={`shrink-0 text-[11px] font-medium tabular-telemetry ${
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
    </button>
  );
}

export function PublicPortalView({
  refreshTick,
  section = "home",
  onSectionChange,
}: PublicPortalViewProps) {
  const [language, setLanguage] = useState<PublicLanguage>("EN");
  const [trendRange, setTrendRange] = useState<TrendRange>("24H");
  const [selectedParam, setSelectedParam] = useState<WaterParameter>("TURBIDITY");
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityOnly, setPriorityOnly] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [stations, setStations] = useState<PublicStationCardDto[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(
    null,
  );
  const [mapSelectedStationId, setMapSelectedStationId] = useState<
    string | null
  >(null);
  const [pastDataStationId, setPastDataStationId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        !selectedStationId &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedStationId]);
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
      setMapSelectedStationId((prev) =>
        prev && stationList.some((s) => s.stationId === prev) ? prev : null,
      );
      setPastDataStationId((prev) =>
        prev && stationList.some((s) => s.stationId === prev)
          ? prev
          : (stationList[0]?.stationId ?? null),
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

  // Fetch station overview + real time-series trends for whichever station is active in Home or Past Data
  const activeOverviewStationId =
    section === "past-data"
      ? pastDataStationId
      : section === "home"
        ? selectedStationId
        : null;

  useEffect(() => {
    if (!activeOverviewStationId) {
      setSelectedOverview(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);

    const toDate = new Date();
    const fromDate = new Date(
      toDate.getTime() - RANGE_HOURS[trendRange] * 60 * 60 * 1000,
    );
    const params = new URLSearchParams({
      preferredLanguage: language,
      fromTimestamp: fromDate.toISOString(),
      toTimestamp: toDate.toISOString(),
    });

    apiFetch<PublicStationOverviewDto>(
      `/api/v1/public/stations/${activeOverviewStationId}?${params.toString()}`,
    )
      .then((detail) => {
        if (!cancelled) {
          setSelectedOverview(detail);
          const availableParams = detail.trends?.parameterSeries ?? [];
          if (
            availableParams.length > 0 &&
            !availableParams.some((s) => s.parameterCode === selectedParam)
          ) {
            setSelectedParam(availableParams[0].parameterCode);
          }
        }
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
  }, [activeOverviewStationId, language, trendRange, refreshTick]);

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
          ...(datasetType === "VALIDATED_MEASUREMENTS" &&
          activeOverviewStationId
            ? { stationId: activeOverviewStationId }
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
  const copy = PUBLIC_COPY[language];

  const locale =
    language === "HI" ? "hi-IN" : language === "MR" ? "mr-IN" : "en-IN";

  const activeSeries = (selectedOverview?.trends?.parameterSeries ?? []).find(
    (s) => s.parameterCode === selectedParam,
  );

  const trendChartData = (activeSeries?.points ?? []).map((pt) => {
    const d = new Date(pt.recordedAt);
    return {
      time: Number.isNaN(d.getTime())
        ? ""
        : d.toLocaleTimeString(locale, {
            hour: "2-digit",
            minute: "2-digit",
          }),
      value: Number(pt.value),
    };
  });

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
  // Non-Home Sidebar Sections: Map (Google Maps), Past Data, Predictions, Recommendations
  // -------------------------------------------------------------------------
  if (section === "map") {
    const activeMapStation =
      stations.find((s) => s.stationId === mapSelectedStationId) ?? null;
    const mapLoc = activeMapStation
      ? translateStationMeta(
          activeMapStation.stationCode,
          activeMapStation.name,
          activeMapStation.villageOrWard,
          activeMapStation.district,
          language,
        )
      : null;

    const mapMarkers: MapStationMarker[] = stations
      .filter(
        (st) =>
          typeof st.latitude === "number" && typeof st.longitude === "number",
      )
      .map((st) => {
        const banner = getSafetyBannerStyle(st.safetyBanner);
        const loc = translateStationMeta(
          st.stationCode,
          st.name,
          st.villageOrWard,
          st.district,
          language,
        );
        return {
          stationId: st.stationId,
          stationCode: st.stationCode,
          name: loc.name,
          subtitle: `${loc.villageOrWard}, ${loc.district}`,
          latitude: st.latitude as number,
          longitude: st.longitude as number,
          safetyBanner: st.safetyBanner,
          statusLabel:
            language === "MR"
              ? banner.labelMr
              : language === "HI"
                ? banner.labelHi
                : banner.labelEn,
        };
      });

    const googleMapsExternalUrl =
      activeMapStation &&
      typeof activeMapStation.latitude === "number" &&
      typeof activeMapStation.longitude === "number"
        ? `https://www.google.com/maps/search/?api=1&query=${activeMapStation.latitude},${activeMapStation.longitude}`
        : null;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-semibold text-[#0A0A0A]">
              {mapLoc ? mapLoc.name : `Stations (${stations.length})`}
            </h1>
            {googleMapsExternalUrl && (
              <a
                href={googleMapsExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-[#E3E7EB] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#006689] hover:bg-[#E3F3FC]/50 transition-colors"
              >
                Open in Google Maps
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {languageToggle}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Station List */}
          <aside className="lg:col-span-4">
            <div className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] divide-y divide-[#E3E7EB]">
              {stations.map((st) => {
                const isSelected = st.stationId === activeMapStation?.stationId;
                const banner = getSafetyBannerStyle(st.safetyBanner);
                const loc = translateStationMeta(
                  st.stationCode,
                  st.name,
                  st.villageOrWard,
                  st.district,
                  language,
                );
                return (
                  <button
                    key={st.stationId}
                    type="button"
                    onClick={() => setMapSelectedStationId(st.stationId)}
                    className={`flex w-full items-start justify-between gap-3 p-3.5 text-left transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl ${
                      isSelected ? "bg-[#E3F3FC]/60" : "hover:bg-[#F7F8F8]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${banner.accent}`}
                        />
                        <p className="truncate text-xs font-semibold text-[#0A0A0A]">
                          {loc.name}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate pl-4 text-[11px] text-[#525866]">
                        {loc.villageOrWard}, {loc.district}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-[#525866]">
                      {st.latitude?.toFixed(2) ?? "—"},{" "}
                      {st.longitude?.toFixed(2) ?? "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Interactive Multi-Station Google Map */}
          <div className="space-y-3 lg:col-span-8">
            <StationMap
              stations={mapMarkers}
              selectedStationId={mapSelectedStationId}
              onSelectStation={(id) => setMapSelectedStationId(id)}
              language={language}
            />

            {activeMapStation && mapLoc && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] px-4 py-3 text-xs">
                <div>
                  <span className="font-semibold text-[#0A0A0A]">
                    {mapLoc.name}
                  </span>
                  <span className="text-[#525866]">
                    {" "}
                    · {activeMapStation.stationCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStationId(activeMapStation.stationId);
                    onSectionChange?.("home");
                  }}
                  className="rounded-lg bg-[#006689] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer"
                >
                  View Readings
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (section === "past-data") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-semibold text-[#0A0A0A]">
              {copy.historicalTrend}
            </h1>
            {stations.length > 0 && (
              <select
                value={pastDataStationId ?? ""}
                onChange={(e) => setPastDataStationId(e.target.value)}
                className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#0A0A0A] outline-none focus:border-[#006689]"
              >
                {stations.map((st) => {
                  const loc = translateStationMeta(
                    st.stationCode,
                    st.name,
                    st.villageOrWard,
                    st.district,
                    language,
                  );
                  return (
                    <option key={st.stationId} value={st.stationId}>
                      {loc.name}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2">
            {languageToggle}
            <div className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((o) => !o)}
                title={copy.downloadCsv}
                aria-label={copy.downloadCsv}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A] cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {exportMenuOpen && (
                <div className="absolute right-0 top-10 z-20 w-52 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      void handleDownload("VALIDATED_MEASUREMENTS", "CSV")
                    }
                    className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                  >
                    {copy.downloadCsv}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() =>
                      void handleDownload("RESOLVED_ADVISORIES", "JSON")
                    }
                    className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                  >
                    {copy.downloadJson}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(selectedOverview?.latestReadings ?? []).map((r) => (
                <button
                  key={r.parameterCode}
                  type="button"
                  onClick={() => setSelectedParam(r.parameterCode)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    selectedParam === r.parameterCode
                      ? "bg-[#E3F3FC] text-[#001E2B]"
                      : "bg-[#F7F8F8] text-[#525866] hover:text-[#0A0A0A]"
                  }`}
                >
                  {translateParameter(r.parameterCode, language)}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-md border border-[#E3E7EB] p-0.5">
              {(["6H", "12H", "24H"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTrendRange(r)}
                  className={`rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    trendRange === r
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#525866]"
                  }`}
                >
                  {copy.ranges[r]}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[280px]">
            {trendChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendChartData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E3E7EB"
                  />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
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
                    dot={{ r: 2.5, fill: "#006689" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#525866]">
                {copy.noTrendData}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (section === "predictions") {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            {copy.riskPrediction.replace(":", "")}
          </h1>
          {languageToggle}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stations.map((st) => {
            const banner = getSafetyBannerStyle(st.safetyBanner);
            const loc = translateStationMeta(
              st.stationCode,
              st.name,
              st.villageOrWard,
              st.district,
              language,
            );
            return (
              <button
                key={st.stationId}
                type="button"
                onClick={() => {
                  setSelectedStationId(st.stationId);
                  onSectionChange?.("home");
                }}
                className="flex flex-col justify-between rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 text-left hover:border-[#006689] transition-colors cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${banner.bg} ${banner.fg}`}
                    >
                      {st.riskLevel
                        ? translateRiskLevel(st.riskLevel, language)
                        : language === "MR"
                          ? banner.labelMr
                          : language === "HI"
                            ? banner.labelHi
                            : banner.labelEn}
                    </span>
                    <span className="text-[11px] text-[#525866]">
                      {st.trendDirection
                        ? translateTrend(st.trendDirection, language)
                        : "—"}
                    </span>
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-[#0A0A0A]">
                    {loc.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#525866]">
                    {loc.villageOrWard}, {loc.district}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#E3E7EB] pt-3 text-[11px]">
                  <span className="text-[#525866]">
                    {st.verificationStatus === "LAB_CONFIRMED"
                      ? copy.labConfirmed
                      : copy.aiPredicted}
                  </span>
                  {st.predictedTimeToBreachMinutes !== null && (
                    <span className="font-medium text-[#C2410C] tabular-telemetry">
                      {copy.breachIn} {st.predictedTimeToBreachMinutes}{" "}
                      {copy.minUnit}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (section === "recommendations") {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-base font-semibold text-[#0A0A0A]">
            Recommendations & Advisories
          </h1>
          {languageToggle}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {stations.map((st) => {
            const banner = getSafetyBannerStyle(st.safetyBanner);
            const loc = translateStationMeta(
              st.stationCode,
              st.name,
              st.villageOrWard,
              st.district,
              language,
            );
            const guidance = translatePublicGuidance({
              rawGuidance:
                st.localizedSummary ||
                `Water safety status at ${st.stationCode}.`,
              stationCode: st.stationCode,
              safetyBanner: st.safetyBanner,
              trendDirection: st.trendDirection,
              lang: language,
            });
            return (
              <div
                key={st.stationId}
                className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#0A0A0A]">
                    {loc.name}
                  </h2>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${banner.bg} ${banner.fg}`}
                  >
                    {language === "MR"
                      ? banner.labelMr
                      : language === "HI"
                        ? banner.labelHi
                        : banner.labelEn}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#525866]">
                  {guidance}
                </p>
              </div>
            );
          })}
        </div>

        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
            {copy.resolvedAdvisories} ({advisories.length})
          </h2>
          <div className="mt-3 divide-y divide-[#E3E7EB]">
            {advisories.length === 0 ? (
              <p className="py-2 text-xs text-[#525866]">{copy.noAdvisories}</p>
            ) : (
              advisories.map((adv) => {
                const advStation = translateStationMeta(
                  adv.stationCode,
                  adv.stationName,
                  "",
                  "",
                  language,
                );
                return (
                  <div
                    key={adv.advisoryId}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#0A0A0A]">
                        {advStation.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#525866]">
                        {adv.publicAdvisorySummary}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                      {formatLocalizedRelativeTime(adv.resolvedAt, language)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 1. Grid View (No station selected — big GitHub-style search pill on top)
  // -------------------------------------------------------------------------
  if (!selectedStationId) {
    return (
      <div className="space-y-6">
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3 pt-2">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525866]" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              className="w-full rounded-full border border-[#DFE3E7] bg-[#FFFFFF] py-3.5 pl-12 pr-14 text-sm text-[#0A0A0A] placeholder:text-[#525866] shadow-[0_1px_2px_rgba(0,0,0,0.03)] outline-none transition-all focus:border-[#006689] focus:ring-4 focus:ring-[#E3F3FC]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 hidden rounded-md border border-[#E3E7EB] bg-[#F7F8F8] px-2 py-0.5 font-mono text-[11px] text-[#525866] sm:inline-block">
                /
              </kbd>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setPriorityOnly((p) => !p)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                priorityOnly
                  ? "border-[#006689] bg-[#E3F3FC] text-[#001E2B]"
                  : "border-[#E3E7EB] bg-[#FFFFFF] text-[#525866] hover:text-[#0A0A0A]"
              }`}
            >
              {copy.prioritySites}
            </button>

            {languageToggle}
          </div>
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
              const loc = translateStationMeta(
                st.stationCode,
                st.name,
                st.villageOrWard,
                st.district,
                language,
              );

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
                      {loc.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#525866]">
                      {loc.villageOrWard}, {loc.district}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E3E7EB] pt-3 text-[11px] text-[#525866]">
                    <span className="font-mono">{st.stationCode}</span>
                    <span>
                      {st.isPrioritySite
                        ? translatePrioritySite(st.prioritySiteType, language)
                        : formatLocalizedRelativeTime(
                            st.lastUpdatedAt,
                            language,
                          )}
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
  const localizedStation = selectedOverview
    ? translateStationMeta(
        selectedOverview.stationCode,
        selectedOverview.stationName,
        selectedOverview.villageOrWard,
        selectedOverview.district,
        language,
      )
    : null;

  const localizedGuidance = selectedOverview
    ? translatePublicGuidance({
        rawGuidance: selectedOverview.publicGuidance,
        stationCode: selectedOverview.stationCode,
        safetyBanner: selectedOverview.safetyBanner,
        trendDirection: selectedOverview.riskPrediction?.trendDirection,
        lang: language,
      })
    : null;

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
            {copy.loadingReadings}
          </p>
        ) : selectedOverview && activeBannerStyle && localizedStation ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E7EB] pb-4">
              <div>
                <h1 className="text-lg font-semibold text-[#0A0A0A]">
                  {localizedStation.name}
                </h1>
                <p className="mt-0.5 text-xs text-[#525866]">
                  {selectedOverview.stationCode} ·{" "}
                  {localizedStation.villageOrWard}, {localizedStation.district}{" "}
                  ·{" "}
                  {formatLocalizedRelativeTime(
                    selectedOverview.lastValidatedAt,
                    language,
                  )}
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
                  {translateVerificationBadge(
                    selectedOverview.verificationStatus,
                    language,
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  title={copy.downloadCsv}
                  aria-label={copy.downloadCsv}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {exportMenuOpen && (
                  <div className="absolute right-0 top-9 z-20 w-52 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
                    <button
                      type="button"
                      disabled={downloadingKey !== null}
                      onClick={() =>
                        void handleDownload("VALIDATED_MEASUREMENTS", "CSV")
                      }
                      className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                    >
                      {copy.downloadCsv}
                    </button>
                    <button
                      type="button"
                      disabled={downloadingKey !== null}
                      onClick={() =>
                        void handleDownload("RESOLVED_ADVISORIES", "JSON")
                      }
                      className="w-full rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] cursor-pointer disabled:opacity-50"
                    >
                      {copy.downloadJson}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {localizedGuidance && (
              <p className="rounded-lg bg-[#F2F4F6] px-4 py-3 text-xs leading-relaxed text-[#0A0A0A]">
                {localizedGuidance}
              </p>
            )}

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {selectedOverview.latestReadings.map((reading) => (
                <ParameterMetric
                  key={reading.parameterCode}
                  reading={reading}
                  language={language}
                  isSelected={reading.parameterCode === selectedParam}
                  onSelect={() => setSelectedParam(reading.parameterCode)}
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
                    {translateRiskLevel(
                      selectedOverview.riskPrediction.riskLevel,
                      language,
                    )}
                  </span>
                  <span className="text-[#525866]">
                    {" "}
                    ·{" "}
                    {translateTrend(
                      selectedOverview.riskPrediction.trendDirection,
                      language,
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
                    {copy.minUnit}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Bottom Even Split: Real Time-Series Historical Trend + Resolved Advisories */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#525866]">
                {copy.historicalTrend}
              </h2>
              <span className="text-xs font-medium text-[#0A0A0A]">
                · {translateParameter(selectedParam, language)}
                {activeSeries?.unit ? ` (${activeSeries.unit})` : ""}
              </span>
            </div>

            <div className="inline-flex rounded-md border border-[#E3E7EB] p-0.5">
              {(["6H", "12H", "24H"] as const).map((r) => (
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
                  {copy.ranges[r]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-[200px]">
            {trendChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={trendChartData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E3E7EB"
                  />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#525866" }}
                    axisLine={false}
                    tickLine={false}
                    domain={["auto", "auto"]}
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
                    dot={{ r: 2.5, fill: "#006689" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[#525866]">
                {copy.noTrendData}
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
              advisories.slice(0, 5).map((adv) => {
                const advStation = translateStationMeta(
                  adv.stationCode,
                  adv.stationName,
                  "",
                  "",
                  language,
                );
                return (
                  <div
                    key={adv.advisoryId}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#0A0A0A]">
                        {advStation.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#525866]">
                        {adv.publicAdvisorySummary}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#525866] tabular-telemetry">
                      {formatLocalizedRelativeTime(adv.resolvedAt, language)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
