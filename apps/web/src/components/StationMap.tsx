"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PublicSafetyBanner } from "@/lib/enums";

export interface MapStationMarker {
  stationId: string;
  stationCode: string;
  name: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  safetyBanner: PublicSafetyBanner;
  statusLabel: string;
}

interface StationMapProps {
  stations: MapStationMarker[];
  selectedStationId: string | null;
  onSelectStation: (stationId: string) => void;
  language: "EN" | "HI" | "MR";
}

interface LeafletMap {
  setView(center: [number, number], zoom: number): LeafletMap;
  fitBounds(
    bounds: [[number, number], [number, number]],
    options?: { padding?: [number, number]; maxZoom?: number },
  ): LeafletMap;
  flyTo(center: [number, number], zoom: number, options?: { duration?: number }): LeafletMap;
  remove(): void;
}

interface LeafletLayerGroup {
  addTo(map: LeafletMap): LeafletLayerGroup;
  clearLayers(): void;
}

interface LeafletNamespace {
  map(el: HTMLElement, options?: Record<string, unknown>): LeafletMap;
  tileLayer(url: string, options?: Record<string, unknown>): { addTo(map: LeafletMap): void };
  layerGroup(): LeafletLayerGroup;
  circleMarker(
    latlng: [number, number],
    options?: Record<string, unknown>,
  ): {
    bindTooltip(content: string, options?: Record<string, unknown>): unknown;
    on(event: string, fn: () => void): unknown;
    addTo(group: LeafletLayerGroup): unknown;
  };
}

declare global {
  interface Window {
    L?: LeafletNamespace;
  }
}

const LEAFLET_CSS_ID = "leaflet-css-1-9-4";
const LEAFLET_JS_ID = "leaflet-js-1-9-4";

function getMarkerHex(banner: PublicSafetyBanner): string {
  switch (banner) {
    case "SAFE":
      return "#1B7F4C";
    case "CAUTION_ELEVATED_RISK":
      return "#B45309";
    case "ADVISORY_AI_PREDICTED":
      return "#C2410C";
    case "CONFIRMED_CONTAMINATION":
      return "#BA1A1A";
    default:
      return "#475569";
  }
}

function loadLeaflet(): Promise<LeafletNamespace> {
  return new Promise((resolve, reject) => {
    if (window.L) {
      resolve(window.L);
      return;
    }

    if (!document.getElementById(LEAFLET_CSS_ID)) {
      const link = document.createElement("link");
      link.id = LEAFLET_CSS_ID;
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    const existing = document.getElementById(
      LEAFLET_JS_ID,
    ) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => {
        if (window.L) resolve(window.L);
        else reject(new Error("Leaflet failed to initialize"));
      });
      existing.addEventListener("error", () =>
        reject(new Error("Failed to load Leaflet")),
      );
      return;
    }

    const script = document.createElement("script");
    script.id = LEAFLET_JS_ID;
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error("Leaflet failed to initialize"));
    };
    script.onerror = () => reject(new Error("Failed to load Leaflet"));
    document.body.appendChild(script);
  });
}

export function StationMap({
  stations,
  selectedStationId,
  onSelectStation,
  language,
}: StationMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markersLayerRef = useRef<LeafletLayerGroup | null>(null);
  const hasFittedRef = useRef(false);
  const [ready, setReady] = useState(false);

  // Initialize Leaflet map with Google Maps tiles
  useEffect(() => {
    let cancelled = false;

    loadLeaflet()
      .then((L) => {
        if (cancelled || !containerRef.current || mapRef.current) return;

        const map = L.map(containerRef.current, {
          center: [20.5937, 78.9629],
          zoom: 5,
          zoomControl: true,
        });

        const hl = language === "HI" ? "hi" : language === "MR" ? "mr" : "en";
        L.tileLayer(
          `https://mt1.google.com/vt/lyrs=m&hl=${hl}&x={x}&y={y}&z={z}`,
          {
            maxZoom: 19,
            attribution: "&copy; Google Maps",
          },
        ).addTo(map);

        const layerGroup = L.layerGroup().addTo(map);
        mapRef.current = map;
        markersLayerRef.current = layerGroup;
        setReady(true);
      })
      .catch(() => {
        // Ignore load errors
      });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
        hasFittedRef.current = false;
      }
    };
  }, [language]);

  // Render all station markers whenever stations or selection change
  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!ready || !L || !map || !layer) return;

    layer.clearLayers();

    const validStations = stations.filter(
      (s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude),
    );

    validStations.forEach((st) => {
      const isSelected = st.stationId === selectedStationId;
      const fill = getMarkerHex(st.safetyBanner);
      const marker = L.circleMarker([st.latitude, st.longitude], {
        radius: isSelected ? 10 : 7.5,
        fillColor: fill,
        color: isSelected ? "#006689" : "#FFFFFF",
        weight: isSelected ? 3 : 2,
        opacity: 1,
        fillOpacity: 0.95,
      });

      marker.bindTooltip(
        `<div style="font-size:12px;line-height:1.35"><strong>${st.name}</strong><br/><span style="color:#525866">${st.subtitle} · ${st.statusLabel}</span></div>`,
        { direction: "top", offset: [0, -8] },
      );
      marker.on("click", () => onSelectStation(st.stationId));
      marker.addTo(layer);
    });

    if (!hasFittedRef.current && validStations.length > 0) {
      const lats = validStations.map((s) => s.latitude);
      const lngs = validStations.map((s) => s.longitude);
      map.fitBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        { padding: [48, 48], maxZoom: 12 },
      );
      hasFittedRef.current = true;
    }
  }, [ready, stations, selectedStationId, onSelectStation]);

  // Smoothly fly to selected station when clicked from list
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !selectedStationId) return;
    const target = stations.find((s) => s.stationId === selectedStationId);
    if (
      target &&
      Number.isFinite(target.latitude) &&
      Number.isFinite(target.longitude)
    ) {
      map.flyTo([target.latitude, target.longitude], 12, { duration: 0.6 });
    }
  }, [ready, selectedStationId, stations]);

  function handleResetBounds() {
    const map = mapRef.current;
    if (!map || stations.length === 0) return;
    const valid = stations.filter(
      (s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude),
    );
    if (valid.length === 0) return;
    const lats = valid.map((s) => s.latitude);
    const lngs = valid.map((s) => s.longitude);
    map.fitBounds(
      [
        [Math.min(...lats), Math.min(...lngs)],
        [Math.max(...lats), Math.max(...lngs)],
      ],
      { padding: [48, 48], maxZoom: 12 },
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#E3E7EB] bg-[#FFFFFF]">
      <div ref={containerRef} className="h-[460px] w-full" />
      <button
        type="button"
        onClick={handleResetBounds}
        className="absolute right-3 top-3 z-[400] rounded-lg border border-[#E3E7EB] bg-[#FFFFFF]/95 px-2.5 py-1 text-[11px] font-medium text-[#0A0A0A] shadow-sm hover:bg-[#F2F4F6] transition-colors cursor-pointer"
      >
        Show All Stations
      </button>
    </div>
  );
}
