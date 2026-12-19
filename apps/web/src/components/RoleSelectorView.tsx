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
import {
  DEMO_ACCOUNTS,
  apiFetch,
  type AuthSession,
} from "@/components/types";

interface ViewCard {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  email?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const VIEW_CARDS: ViewCard[] = [
  {
    id: "PUBLIC",
    title: "Public Portal",
    subtitle: "Station safety & trends",
    href: "/public",
    icon: Globe,
  },
  {
    id: "OPERATOR",
    title: "Plant Operator",
    subtitle: "Live telemetry & alerts",
    href: "/operator",
    email: DEMO_ACCOUNTS[0].email,
    icon: Droplets,
  },
  {
    id: "LAB",
    title: "Lab Technician",
    subtitle: "BIS IS 10500 verification",
    href: "/lab",
    email: DEMO_ACCOUNTS[1].email,
    icon: FlaskConical,
  },
  {
    id: "ANALYTICS",
    title: "Water Manager",
    subtitle: "Regional risk & escalations",
    href: "/manager",
    email: DEMO_ACCOUNTS[2].email,
    icon: BarChart3,
  },
  {
    id: "ADMIN",
    title: "System Admin",
    subtitle: "Stations & probe faults",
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
  const { setSession } = useSession();

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const nextParam = searchParams.get("next");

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
        <div className="h-[420px] w-[760px] rounded-full bg-gradient-to-tr from-[#006689]/30 via-[#009FE3]/25 to-[#C2E8FF]/60 blur-3xl" />
        <div className="absolute -translate-x-44 translate-y-16 h-[280px] w-[420px] rounded-full bg-[#006689]/20 blur-3xl" />
        <div className="absolute translate-x-44 -translate-y-16 h-[260px] w-[400px] rounded-full bg-[#00B4D8]/25 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-5xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <img
            src="/aquasense-logo.svg"
            alt="AquaSense"
            className="h-9 w-9 object-contain"
          />
          <h1 className="mt-3 font-display text-xl font-semibold tracking-tight text-[#0A0A0A]">
            AquaSense
          </h1>
          <p className="mt-1 text-xs text-[#525866]">Select a role to enter</p>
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
                  {isBusy ? "Opening..." : card.title}
                </span>
                <span className="mt-1 text-xs text-[#525866]">
                  {card.subtitle}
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
