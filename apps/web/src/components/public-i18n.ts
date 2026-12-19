import type {
  PrioritySiteType,
  PublicSafetyBanner,
  PublicVerificationStatus,
  RiskLevel,
  TrendDirection,
} from "@/lib/enums";

export type PublicLanguage = "EN" | "HI" | "MR";

export const PUBLIC_COPY: Record<
  PublicLanguage,
  {
    searchPlaceholder: string;
    prioritySites: string;
    allStations: string;
    aiPredicted: string;
    labConfirmed: string;
    riskPrediction: string;
    breachIn: string;
    minUnit: string;
    historicalTrend: string;
    resolvedAdvisories: string;
    noAdvisories: string;
    noStations: string;
    noTrendData: string;
    loadingReadings: string;
    downloadCsv: string;
    downloadJson: string;
    bisPrefix: string;
    ranges: Record<"6H" | "12H" | "24H", string>;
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
    minUnit: "min",
    historicalTrend: "Historical Trend",
    resolvedAdvisories: "Resolved Advisories",
    noAdvisories: "No resolved advisories.",
    noStations: "No stations found.",
    noTrendData: "No trend data for this range.",
    loadingReadings: "Loading station readings...",
    downloadCsv: "Download Measurements (CSV)",
    downloadJson: "Download Advisories (JSON)",
    bisPrefix: "BIS",
    ranges: { "6H": "6H", "12H": "12H", "24H": "24H" },
  },
  HI: {
    searchPlaceholder: "स्टेशन, वार्ड या स्कूल खोजें...",
    prioritySites: "प्राथमिकता स्थल",
    allStations: "सभी स्टेशन",
    aiPredicted: "एआई-पूर्वानुमानित",
    labConfirmed: "प्रयोगशाला-पुष्ट",
    riskPrediction: "जोखिम पूर्वानुमान:",
    breachIn: "सीमा उल्लंघन:",
    minUnit: "मिनट",
    historicalTrend: "ऐतिहासिक रुझान",
    resolvedAdvisories: "सुलझाई गई सलाह",
    noAdvisories: "कोई हालिया सलाह नहीं।",
    noStations: "कोई स्टेशन नहीं मिला।",
    noTrendData: "इस अवधि के लिए कोई रुझान डेटा नहीं।",
    loadingReadings: "स्टेशन रीडिंग लोड हो रही हैं...",
    downloadCsv: "माप डाउनलोड करें (CSV)",
    downloadJson: "सलाह डाउनलोड करें (JSON)",
    bisPrefix: "बीआयएस",
    ranges: { "6H": "6 घंटे", "12H": "12 घंटे", "24H": "24 घंटे" },
  },
  MR: {
    searchPlaceholder: "स्टेशन, प्रभाग किंवा शाळा शोधा...",
    prioritySites: "प्राधान्य स्थळे",
    allStations: "सर्व स्टेशन",
    aiPredicted: "एआय-अंदाजित",
    labConfirmed: "प्रयोगशाळा-पुष्ट",
    riskPrediction: "धोका अंदाज:",
    breachIn: "मर्यादा उल्लंघन:",
    minUnit: "मिनिटे",
    historicalTrend: "ऐतिहासिक कल",
    resolvedAdvisories: "निवारित सूचना",
    noAdvisories: "कोणत्याही निवारित सूचना नाहीत.",
    noStations: "कोणतेही स्टेशन सापडले नाही.",
    noTrendData: "या कालावधीसाठी कल डेटा उपलब्ध नाही.",
    loadingReadings: "स्टेशन मोजमाप लोड होत आहे...",
    downloadCsv: "मोजमाप डाउनलोड करा (CSV)",
    downloadJson: "सूचना डाउनलोड करा (JSON)",
    bisPrefix: "बीआयएस",
    ranges: { "6H": "6 तास", "12H": "12 तास", "24H": "24 तास" },
  },
};

const PARAMETER_TRANSLATIONS: Record<string, Record<PublicLanguage, string>> = {
  PH: { EN: "pH", HI: "पीएच (pH)", MR: "पीएच (pH)" },
  TURBIDITY: { EN: "Turbidity", HI: "गंदलापन", MR: "गढूळपणा" },
  DISSOLVED_OXYGEN: {
    EN: "Dissolved Oxygen",
    HI: "घुलित ऑक्सीजन",
    MR: "विरघळलेला ऑक्सिजन",
  },
  TEMPERATURE: { EN: "Temperature", HI: "तापमान", MR: "तापमान" },
  TDS: {
    EN: "TDS",
    HI: "टीडीएस (घुलित ठोस)",
    MR: "टीडीएस (विरघळलेले क्षार)",
  },
  RESIDUAL_CHLORINE: {
    EN: "Residual Chlorine",
    HI: "अवशिष्ट क्लोरीन",
    MR: "उर्वरित क्लोरीन",
  },
  CONDUCTIVITY: { EN: "Conductivity", HI: "चालकता", MR: "वाहकता" },
};

export function translateParameter(code: string, lang: PublicLanguage): string {
  return (
    PARAMETER_TRANSLATIONS[code]?.[lang] ??
    code
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

const VERIFICATION_BADGES: Record<
  PublicVerificationStatus,
  Record<PublicLanguage, string>
> = {
  AI_PREDICTED: {
    EN: "AI-Predicted Warning (Pending Lab Verification)",
    HI: "एआई-पूर्वानुमानित चेतावनी (प्रयोगशाला जांच लंबित)",
    MR: "एआय-अंदाजित इशारा (प्रयोगशाळा पडताळणी प्रलंबित)",
  },
  LAB_CONFIRMED: {
    EN: "Lab-Confirmed Contamination (BIS IS 10500)",
    HI: "प्रयोगशाला-पुष्ट संदूषण (BIS IS 10500)",
    MR: "प्रयोगशाळा-पुष्ट दूषितता (BIS IS 10500)",
  },
  NONE: {
    EN: "No Active Advisory",
    HI: "कोई सक्रिय सलाह नहीं",
    MR: "कोणतीही सक्रिय सूचना नाही",
  },
};

export function translateVerificationBadge(
  status: PublicVerificationStatus,
  lang: PublicLanguage,
): string {
  return VERIFICATION_BADGES[status]?.[lang] ?? VERIFICATION_BADGES.NONE[lang];
}

const RISK_LEVEL_LABELS: Record<RiskLevel, Record<PublicLanguage, string>> = {
  LOW: { EN: "Low", HI: "कम", MR: "कमी" },
  MODERATE: { EN: "Moderate", HI: "मध्यम", MR: "मध्यम" },
  HIGH: { EN: "High", HI: "उच्च", MR: "उच्च" },
  CRITICAL: { EN: "Critical", HI: "गंभीर", MR: "गंभीर" },
};

export function translateRiskLevel(
  level: RiskLevel,
  lang: PublicLanguage,
): string {
  return RISK_LEVEL_LABELS[level]?.[lang] ?? level;
}

const TREND_LABELS: Record<TrendDirection, Record<PublicLanguage, string>> = {
  IMPROVING: { EN: "Improving", HI: "सुधर रहा है", MR: "सुधारत आहे" },
  STABLE: { EN: "Stable", HI: "स्थिर", MR: "स्थिर" },
  WORSENING: { EN: "Worsening", HI: "बिगड़ रहा है", MR: "खालावत आहे" },
  RAPIDLY_WORSENING: {
    EN: "Rapidly Worsening",
    HI: "तेजी से बिगड़ रहा है",
    MR: "वेगाने खालावत आहे",
  },
};

export function translateTrend(
  trend: TrendDirection,
  lang: PublicLanguage,
): string {
  return TREND_LABELS[trend]?.[lang] ?? trend;
}

const PRIORITY_SITE_LABELS: Record<
  PrioritySiteType,
  Record<PublicLanguage, string>
> = {
  NONE: { EN: "Standard", HI: "सामान्य", MR: "सामान्य" },
  SCHOOL: { EN: "School", HI: "विद्यालय", MR: "शाळा" },
  ANGANWADI: { EN: "Anganwadi", HI: "आंगनवाड़ी", MR: "अंगणवाडी" },
  HOSPITAL: { EN: "Hospital", HI: "अस्पताल", MR: "रुग्णालय" },
  COMMUNITY_CENTER: {
    EN: "Community Center",
    HI: "सामुदायिक केंद्र",
    MR: "सामुदायिक केंद्र",
  },
};

export function translatePrioritySite(
  type: PrioritySiteType,
  lang: PublicLanguage,
): string {
  return PRIORITY_SITE_LABELS[type]?.[lang] ?? type;
}

interface LocalizedStationMeta {
  name: Record<"HI" | "MR", string>;
  villageOrWard: Record<"HI" | "MR", string>;
  district: Record<"HI" | "MR", string>;
}

const SEEDED_STATION_TRANSLATIONS: Record<string, LocalizedStationMeta> = {
  "WQMS-KA-BLR-001": {
    name: {
      HI: "शासकीय प्राथमिक विद्यालय ओवरहेड टैंक, येलहंका",
      MR: "शासकीय प्राथमिक शाळा ओव्हरहेड टाकी, येलहंका",
    },
    villageOrWard: {
      HI: "वार्ड 4 - येलहंका सैटेलाइट टाउन",
      MR: "प्रभाग 4 - येलहंका सॅटेलाइट टाऊन",
    },
    district: { HI: "बेंगलुरु शहरी", MR: "बेंगळुरू शहरी" },
  },
  "WQMS-KA-BLR-002": {
    name: {
      HI: "आंगनवाड़ी केंद्र #14 बोरवेल आपूर्ति, व्हाइटफील्ड",
      MR: "अंगणवाडी केंद्र #14 बोअरवेल पुरवठा, व्हाईटफील्ड",
    },
    villageOrWard: { HI: "वार्ड 84 - हागदुर", MR: "प्रभाग 84 - हागदुर" },
    district: { HI: "बेंगलुरु शहरी", MR: "बेंगळुरू शहरी" },
  },
  "WQMS-MH-PUN-003": {
    name: {
      HI: "पार्वती जल शोधन संयंत्र स्वच्छ जल आउटलेट",
      MR: "पार्वती जलशुद्धीकरण केंद्र स्वच्छ पाणी आउटलेट",
    },
    villageOrWard: { HI: "पार्वती दर्शन", MR: "पार्वती दर्शन" },
    district: { HI: "पुणे", MR: "पुणे" },
  },
  "WQMS-UP-VAR-004": {
    name: {
      HI: "दशाश्वमेध गंगा नदी इनटेक स्टेशन",
      MR: "दशाश्वमेध गंगा नदी इनटेक स्टेशन",
    },
    villageOrWard: { HI: "दशाश्वमेध घाट", MR: "दशाश्वमेध घाट" },
    district: { HI: "वाराणसी", MR: "वाराणसी" },
  },
  "WQMS-TN-CHE-005": {
    name: {
      HI: "चेम्बरमबक्कम जलाशय आपूर्ति नलिका",
      MR: "चेंबरमबक्कम जलाशय पुरवठा वाहिनी",
    },
    villageOrWard: { HI: "चेम्बरमबक्कम", MR: "चेंबरमबक्कम" },
    district: { HI: "कांचीपुरम", MR: "कांचीपुरम" },
  },
  "WQMS-RJ-JAI-006": {
    name: {
      HI: "सांगानेर सामुदायिक अस्पताल बोरवेल स्टेशन",
      MR: "सांगानेर सामुदायिक रुग्णालय बोअरवेल स्टेशन",
    },
    villageOrWard: { HI: "सांगानेर सेक्टर 7", MR: "सांगानेर सेक्टर 7" },
    district: { HI: "जयपुर", MR: "जयपूर" },
  },
};

export function translateStationMeta(
  stationCode: string,
  name: string,
  villageOrWard: string,
  district: string,
  lang: PublicLanguage,
): { name: string; villageOrWard: string; district: string } {
  if (lang === "EN") {
    return { name, villageOrWard, district };
  }
  const entry = SEEDED_STATION_TRANSLATIONS[stationCode];
  if (!entry) {
    return { name, villageOrWard, district };
  }
  return {
    name: entry.name[lang],
    villageOrWard: entry.villageOrWard[lang],
    district: entry.district[lang],
  };
}

export function translatePublicGuidance(params: {
  rawGuidance: string | null;
  stationCode: string;
  safetyBanner: PublicSafetyBanner;
  trendDirection?: TrendDirection | null;
  lang: PublicLanguage;
}): string | null {
  if (!params.rawGuidance) return null;
  if (params.lang === "EN") return params.rawGuidance;

  const trendText = params.trendDirection
    ? translateTrend(params.trendDirection, params.lang)
    : null;

  if (params.lang === "HI") {
    switch (params.safetyBanner) {
      case "CONFIRMED_CONTAMINATION":
        return `स्टेशन ${params.stationCode} पर प्रयोगशाला-पुष्ट जल संदूषण पाया गया है। वैकल्पिक सुरक्षित पेयजल का उपयोग करें और बिना उबाले पानी न पिएँ।`;
      case "ADVISORY_AI_PREDICTED":
        return `स्टेशन ${params.stationCode} पर जल सुरक्षा सलाह: संदूषण का बढ़ा हुआ जोखिम पाया गया है${trendText ? ` (रुझान: ${trendText})` : ""}। प्रयोगशाला पुष्टि पूरी होने तक पीने से पहले पानी उबालें।`;
      case "CAUTION_ELEVATED_RISK":
        return `स्टेशन ${params.stationCode} पर जल गुणवत्ता में बदलाव देखा गया है${trendText ? ` (रुझान: ${trendText})` : ""}। एहतियात के तौर पर पानी छानकर या उबालकर पिएँ।`;
      case "SAFE":
        return `स्टेशन ${params.stationCode} पर पेयजल BIS IS 10500 मानकों के भीतर सुरक्षित है।`;
      default:
        return `स्टेशन ${params.stationCode} के लिए वर्तमान जल गुणवत्ता डेटा उपलब्ध नहीं है।`;
    }
  }

  // Marathi (MR)
  switch (params.safetyBanner) {
    case "CONFIRMED_CONTAMINATION":
      return `स्टेशन ${params.stationCode} येथे प्रयोगशाळा-पुष्ट जल प्रदूषण आढळले आहे. कृपया पर्यायी सुरक्षित पिण्याचे पाणी वापरा आणि पाणी उकळल्याशिवाय पिऊ नका.`;
    case "ADVISORY_AI_PREDICTED":
      return `स्टेशन ${params.stationCode} येथे जल सुरक्षा सूचना: दूषिततेचा वाढलेला धोका आढळला आहे${trendText ? ` (कल: ${trendText})` : ""}. प्रयोगशाळा पडताळणी पूर्ण होईपर्यंत पिण्यापूर्वी पाणी उकळून घ्या.`;
    case "CAUTION_ELEVATED_RISK":
      return `स्टेशन ${params.stationCode} येथे पाण्याच्या गुणवत्तेत बदल आढळला आहे${trendText ? ` (कल: ${trendText})` : ""}. खबरदारी म्हणून पाणी गाळून किंवा उकळून प्या.`;
    case "SAFE":
      return `स्टेशन ${params.stationCode} येथील पिण्याचे पाणी BIS IS 10500 मानकांनुसार सुरक्षित आहे.`;
    default:
      return `स्टेशन ${params.stationCode} साठी सध्या पाण्याच्या गुणवत्तेचा डेटा उपलब्ध नाही.`;
  }
}

export function formatLocalizedRelativeTime(
  iso: string | null | undefined,
  lang: PublicLanguage,
): string {
  if (!iso) {
    return lang === "HI"
      ? "कोई हालिया रीडिंग नहीं"
      : lang === "MR"
        ? "अलीकडील मोजमाप नाही"
        : "No recent reading";
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMs = Date.now() - d.getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) {
    return lang === "HI" ? "अभी" : lang === "MR" ? "आत्ताच" : "Just now";
  }
  if (mins < 60) {
    return lang === "HI"
      ? `${mins} मिनट पहले`
      : lang === "MR"
        ? `${mins} मिनिटांपूर्वी`
        : `${mins}m ago`;
  }
  const hrs = Math.round(mins / 60);
  if (hrs < 24) {
    return lang === "HI"
      ? `${hrs} घंटे पहले`
      : lang === "MR"
        ? `${hrs} तासांपूर्वी`
        : `${hrs}h ago`;
  }
  const locale = lang === "HI" ? "hi-IN" : lang === "MR" ? "mr-IN" : "en-IN";
  return d.toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
