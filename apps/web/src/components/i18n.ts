import type {
  PublicParameterReadingDto,
  PublicStationCardDto,
  PublicStationOverviewDto,
} from "./types";

export type UiLanguage = "EN" | "HI";

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function hasDevanagari(text: string | null | undefined): boolean {
  return Boolean(text && DEVANAGARI_RE.test(text));
}

export const PARAMETER_LABELS_I18N: Record<string, { EN: string; HI: string }> = {
  PH: { EN: "pH Level", HI: "पीएच स्तर (pH)" },
  TURBIDITY: { EN: "Turbidity", HI: "गंदलापन (Turbidity)" },
  DISSOLVED_OXYGEN: { EN: "Dissolved Oxygen", HI: "घुलित ऑक्सीजन (DO)" },
  TEMPERATURE: { EN: "Temperature", HI: "तापमान" },
  TDS: { EN: "Total Dissolved Solids", HI: "कुल घुलित ठोस (TDS)" },
  RESIDUAL_CHLORINE: { EN: "Residual Chlorine", HI: "अवशिष्ट क्लोरीन" },
  CONDUCTIVITY: { EN: "Conductivity", HI: "विद्युत चालकता" },
};

const SOURCE_TYPE_HI: Record<string, string> = {
  OVERHEAD_TANK: "ओवरहेड टैंक",
  BOREWELL: "बोरवेल",
  WTP_OUTLET: "जल शोधन संयंत्र आउटलेट",
  RIVER: "नदी",
  RIVER_INTAKE: "नदी इंटेक",
  RESERVOIR: "जलाशय",
  GROUNDWATER: "भूजल",
  DISTRIBUTION_PIPE: "वितरण पाइपलाइन",
  DISTRIBUTION_NODE: "वितरण केंद्र",
  HANDPUMP: "हैंडपंप",
  LAKE: "झील",
  CANAL: "नहर",
};

const PRIORITY_SITE_HI: Record<string, string> = {
  SCHOOL: "स्कूल",
  ANGANWADI: "आंगनवाड़ी",
  HOSPITAL: "अस्पताल",
  PRIMARY_HEALTH_CENTER: "प्राथमिक स्वास्थ्य केंद्र",
  COMMUNITY_CENTER: "सामुदायिक केंद्र",
  NONE: "सामान्य",
};

const CONFIDENCE_HI: Record<string, string> = {
  HIGH: "उच्च",
  MEDIUM: "मध्यम",
  MODERATE: "मध्यम",
  LOW: "कम",
  LOW_PROVISIONAL: "प्रारंभिक",
  PROVISIONAL: "प्रारंभिक",
};

const TREND_HI: Record<string, string> = {
  IMPROVING: "सुधार हो रहा है",
  STABLE: "स्थिर",
  WORSENING: "बिगड़ रहा है",
  RAPIDLY_WORSENING: "तेज़ी से बिगड़ रहा है",
};

const RISK_LEVEL_HI: Record<string, string> = {
  LOW: "कम",
  MODERATE: "मध्यम",
  HIGH: "उच्च",
  CRITICAL: "अत्यंत गंभीर",
};

const ROLE_HI: Record<string, string> = {
  PLANT_OPERATOR: "प्लांट ऑपरेटर",
  LAB_TECHNICIAN: "लैब केमिस्ट",
  WATER_MANAGER: "जल प्रबंधक",
  SYSTEM_ADMIN: "सिस्टम एडमिन",
};

export function translateSourceType(value: string, lang: UiLanguage): string {
  if (lang === "HI" && SOURCE_TYPE_HI[value]) return SOURCE_TYPE_HI[value];
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function translatePrioritySite(value: string, lang: UiLanguage): string {
  if (lang === "HI" && PRIORITY_SITE_HI[value]) return PRIORITY_SITE_HI[value];
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function translateParameter(code: string, lang: UiLanguage): string {
  const entry = PARAMETER_LABELS_I18N[code];
  if (entry) return entry[lang];
  return code
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function translateConfidence(band: string, lang: UiLanguage): string {
  if (lang === "HI" && CONFIDENCE_HI[band]) return CONFIDENCE_HI[band];
  return band
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function translateTrend(trend: string, lang: UiLanguage): string {
  if (lang === "HI" && TREND_HI[trend]) return TREND_HI[trend];
  return trend
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function translateRole(role: string, lang: UiLanguage): string {
  if (lang === "HI" && ROLE_HI[role]) return ROLE_HI[role];
  return role.replace(/_/g, " ");
}

export function translateVerificationBadge(
  status: string,
  lang: UiLanguage,
): string {
  if (lang === "HI") {
    if (status === "LAB_CONFIRMED") return "प्रयोगशाला-पुष्ट संदूषण (BIS IS 10500)";
    if (status === "AI_PREDICTED")
      return "एआई-पूर्वानुमानित चेतावनी (प्रयोगशाला पुष्टि लंबित)";
    return "कोई सक्रिय चेतावनी नहीं";
  }
  if (status === "LAB_CONFIRMED") return "Lab-Confirmed Contamination (BIS IS 10500)";
  if (status === "AI_PREDICTED") return "AI-Predicted Warning (Pending Lab Verification)";
  return "No Active Advisory";
}

export function formatRelativeTimeLocalized(
  iso: string | null | undefined,
  lang: UiLanguage,
): string {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (lang === "HI") {
    if (diffSec < 60) return "अभी";
    const diffMin = Math.round(diffSec / 60);
    if (diffMin < 60) return `${diffMin} मिनट पहले`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr} घंटे पहले`;
    const diffDay = Math.round(diffHr / 24);
    return `${diffDay} दिन पहले`;
  }
  if (diffSec < 60) return "just now";
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

/**
 * Ensures citizens viewing Hindi always receive a clear, accurate Hindi summary
 * even when the upstream assessment fell back to an English explanation.
 */
export function buildLocalizedStationSummary(
  station: PublicStationCardDto,
  lang: UiLanguage,
): string | null {
  if (lang === "EN") return station.localizedSummary;
  if (hasDevanagari(station.localizedSummary)) return station.localizedSummary;

  const riskHi = station.riskLevel ? RISK_LEVEL_HI[station.riskLevel] ?? station.riskLevel : null;
  const trendHi = station.trendDirection
    ? translateTrend(station.trendDirection, "HI")
    : null;

  if (station.safetyBanner === "SAFE") {
    return `स्टेशन ${station.stationCode} पर सभी सत्यापित जल पैरामीटर BIS IS 10500 मानकों के भीतर हैं और पानी पीने के लिए सुरक्षित है।`;
  }
  if (station.safetyBanner === "CONFIRMED_UNSAFE_DO_NOT_DRINK") {
    return `स्टेशन ${station.stationCode} पर प्रयोगशाला द्वारा जल संदूषण की पुष्टि हुई है (जोखिम: ${riskHi ?? "गंभीर"})। कृपया इस स्रोत का पानी न पिएँ और वैकल्पिक सुरक्षित पेयजल का उपयोग करें।`;
  }
  if (station.safetyBanner === "AI_PREDICTED_ADVISORY") {
    const ttb =
      station.predictedTimeToBreachMinutes !== null &&
      station.predictedTimeToBreachMinutes !== undefined
        ? ` लगभग ${station.predictedTimeToBreachMinutes} मिनट में मानक उल्लंघन की आशंका है।`
        : "";
    return `स्टेशन ${station.stationCode} पर ${riskHi ?? "उच्च"} संदूषण जोखिम (प्रवृत्ति: ${trendHi ?? "निगरानी में"}) का एआई पूर्वानुमान है।${ttb} प्रयोगशाला जांच जारी है—कृपया सावधानी बरतें और पानी उबालकर पिएँ।`;
  }
  if (station.safetyBanner === "CAUTION_ADVISORY") {
    return `स्टेशन ${station.stationCode} पर जल गुणवत्ता में मध्यम बदलाव देखा गया है (प्रवृत्ति: ${trendHi ?? "स्थिर"})। जल प्राधिकरण द्वारा निरंतर निगरानी की जा रही है।`;
  }
  if (station.safetyBanner === "STATION_MAINTENANCE") {
    return `स्टेशन ${station.stationCode} वर्तमान में रखरखाव के अधीन है। सेंसर जांच पूरी होने पर रीडिंग पुनः उपलब्ध होंगी।`;
  }
  return `स्टेशन ${station.stationCode} की ताज़ा जल गुणवत्ता स्थिति अस्थायी रूप से अनुपलब्ध है।`;
}

export function buildLocalizedOverviewGuidance(
  overview: PublicStationOverviewDto,
  lang: UiLanguage,
): string | null {
  const raw =
    overview.publicGuidance ||
    overview.riskPrediction?.plainLanguageExplanation ||
    null;
  if (lang === "EN") return raw;
  if (hasDevanagari(raw)) return raw;

  const abnormal = overview.latestReadings.filter(
    (r: PublicParameterReadingDto) =>
      r.bisComplianceStatus === "EXCEEDS_PERMISSIBLE" ||
      r.bisComplianceStatus === "WITHIN_PERMISSIBLE",
  );
  const paramSummary =
    abnormal.length > 0
      ? ` प्रभावित पैरामीटर: ${abnormal
          .slice(0, 3)
          .map(
            (r) =>
              `${translateParameter(r.parameterCode, "HI")} (${Number(r.value).toFixed(r.parameterCode === "TDS" ? 0 : 2)} ${r.unit})`,
          )
          .join(", ")}।`
      : "";

  const riskHi = overview.riskPrediction?.riskLevel
    ? RISK_LEVEL_HI[overview.riskPrediction.riskLevel] ?? overview.riskPrediction.riskLevel
    : null;
  const trendHi = overview.riskPrediction?.trendDirection
    ? translateTrend(overview.riskPrediction.trendDirection, "HI")
    : null;

  if (overview.safetyBanner === "SAFE") {
    return `स्टेशन ${overview.stationCode} पर सभी सत्यापित रीडिंग BIS IS 10500:2012 पेयजल मानकों के अनुरूप हैं। पानी वर्तमान में पीने के लिए सुरक्षित है।`;
  }
  if (overview.safetyBanner === "CONFIRMED_UNSAFE_DO_NOT_DRINK") {
    return `प्रयोगशाला परीक्षण में स्टेशन ${overview.stationCode} पर जल संदूषण की पुष्टि हुई है।${paramSummary} कृपया इस स्रोत का पानी पीने या खाना पकाने में उपयोग न करें।`;
  }
  return `स्टेशन ${overview.stationCode} पर ${riskHi ?? "उच्च"} संदूषण जोखिम (प्रवृत्ति: ${trendHi ?? "स्थिर"}) दर्ज किया गया है।${paramSummary} BIS IS 10500:2012 सुरक्षा मानक लागू है; प्रयोगशाला पुष्टि होने तक सावधानी बरतें और पानी उबालकर या सुरक्षित वैकल्पिक स्रोत से उपयोग करें।`;
}
