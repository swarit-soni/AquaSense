"use client";

import React, { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Droplets,
  FlaskConical,
  Globe,
  Settings,
} from "lucide-react";
import {
  canRoleAccessPath,
  getDefaultRouteForRole,
  useSession,
} from "@/components/SessionProvider";
import type { PublicLanguage } from "@/components/public-i18n";
import {
  DEMO_ACCOUNTS,
  apiFetch,
  type AuthSession,
} from "@/components/types";

interface ViewCard {
  id: string;
  title: Record<PublicLanguage, string>;
  subtitle: Record<PublicLanguage, string>;
  href: string;
  email?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SELECTOR_COPY: Record<
  PublicLanguage,
  { selectRole: string; opening: string }
> = {
  EN: { selectRole: "Select a role to enter", opening: "Opening..." },
  HI: { selectRole: "प्रवेश करने के लिए भूमिका चुनें", opening: "खुल रहा है..." },
  MR: { selectRole: "प्रवेश करण्यासाठी भूमिका निवडा", opening: "उघडत आहे..." },
};

const VIEW_CARDS: ViewCard[] = [
  {
    id: "PUBLIC",
    title: { EN: "Public Portal", HI: "जन पोर्टल", MR: "सार्वजनिक पोर्टल" },
    subtitle: {
      EN: "Station safety & trends",
      HI: "स्टेशन सुरक्षा व रुझान",
      MR: "स्टेशन सुरक्षा व कल",
    },
    href: "/public",
    icon: Globe,
  },
  {
    id: "OPERATOR",
    title: { EN: "Plant Operator", HI: "संयंत्र संचालक", MR: "प्लांट ऑपरेटर" },
    subtitle: {
      EN: "Live telemetry & alerts",
      HI: "लाइव रीडिंग व चेतावनियाँ",
      MR: "थेट मोजमाप व इशारे",
    },
    href: "/operator",
    email: DEMO_ACCOUNTS[0].email,
    icon: Droplets,
  },
  {
    id: "LAB",
    title: { EN: "Lab Technician", HI: "लैब तकनीशियन", MR: "लॅब तंत्रज्ञ" },
    subtitle: {
      EN: "BIS IS 10500 verification",
      HI: "BIS IS 10500 सत्यापन",
      MR: "BIS IS 10500 पडताळणी",
    },
    href: "/lab",
    email: DEMO_ACCOUNTS[1].email,
    icon: FlaskConical,
  },
  {
    id: "ANALYTICS",
    title: { EN: "Water Manager", HI: "जल प्रबंधक", MR: "जल व्यवस्थापक" },
    subtitle: {
      EN: "Regional risk & escalations",
      HI: "क्षेत्रीय जोखिम व समीक्षा",
      MR: "प्रादेशिक धोका व आढावा",
    },
    href: "/manager",
    email: DEMO_ACCOUNTS[2].email,
    icon: BarChart3,
  },
  {
    id: "ADMIN",
    title: { EN: "System Admin", HI: "सिस्टम एडमिन", MR: "सिस्टम ॲडमिन" },
    subtitle: {
      EN: "Stations & probe faults",
      HI: "स्टेशन व सेंसर रखरखाव",
      MR: "स्टेशन व सेन्सर देखभाल",
    },
    href: "/admin",
    email: DEMO_ACCOUNTS[3].email,
    icon: Settings,
  },
];

function isSafeInternalPath(path: string | null): path is string {
  return Boolean(path && path.startsWith("/") && !path.startsWith("//"));
}

export function RoleSelectorView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession, language, setLanguage } = useSession();

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const nextParam = searchParams.get("next");
  const copy = SELECTOR_COPY[language];

  async function handleSelectViewCard(card: ViewCard) {
    if (!card.email) {
      router.push(card.href);
      return;
    }
    setLoadingId(card.id);
    setLoginError(null);
    try {
      const result = await apiFetch<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: card.email, password: "aquasense123" }),
      });
      setSession(result);

      if (
        isSafeInternalPath(nextParam) &&
        canRoleAccessPath(result.user.role, nextParam.split("?")[0])
      ) {
        router.push(nextParam);
      } else {
        router.push(card.href || getDefaultRouteForRole(result.user.role));
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Failed to sign in");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F7F8F8] px-5 py-12 text-[#0A0A0A]">
      {/* Primary Color Gradient Cloud */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="h-[440px] w-[780px] rounded-full bg-gradient-to-tr from-[#006689]/30 via-[#009FE3]/25 to-[#C2E8FF]/60 blur-3xl" />
        <div className="absolute -translate-x-44 translate-y-16 h-[280px] w-[420px] rounded-full bg-[#006689]/20 blur-3xl" />
        <div className="absolute translate-x-44 -translate-y-16 h-[260px] w-[400px] rounded-full bg-[#00B4D8]/25 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-5xl">
        <div className="mb-10 flex flex-col items-center text-center">
          <img
            src="/aquasense-logo.svg"
            alt="AquaSense"
            className="h-16 w-16 object-contain"
          />
          <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#0A0A0A]">
            AquaSense
          </h1>
          <p className="mt-1 text-xs text-[#525866]">{copy.selectRole}</p>
          <div className="mt-3 inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF]/90 p-0.5">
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
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
          {VIEW_CARDS.map((card) => {
            const Icon = card.icon;
            const isBusy = loadingId === card.id;
            return (
              <button
                key={card.id}
                type="button"
                disabled={loadingId !== null}
                onClick={() => void handleSelectViewCard(card)}
                className="group flex flex-col items-start rounded-2xl border border-[#E3E7EB]/90 bg-[#FFFFFF]/95 p-5 text-left shadow-sm backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-[#006689] cursor-pointer disabled:opacity-60"
              >
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#E3F3FC] text-[#006689] transition-colors group-hover:bg-[#006689] group-hover:text-[#FFFFFF]">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="mt-4 text-sm font-semibold text-[#0A0A0A]">
                  {isBusy ? copy.opening : card.title[language]}
                </span>
                <span className="mt-1 text-xs text-[#525866]">
                  {card.subtitle[language]}
                </span>
              </button>
            );
          })}
        </div>

        {loginError && (
          <p className="mx-auto mt-4 max-w-md rounded-lg bg-[#FDE8E6] px-3.5 py-2 text-center text-xs font-medium text-[#7F1D1D]">
            {loginError}
          </p>
        )}
      </div>
    </div>
  );
}
