"use client";

import React, { useState } from "react";
import {
  BarChart3,
  Droplets,
  FlaskConical,
  Globe,
  LogOut,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import {
  DEMO_ACCOUNTS,
  apiFetch,
  type ActiveRoleTab,
  type AuthSession,
  type DemoScenario,
} from "./types";

interface AppShellProps {
  activeTab: ActiveRoleTab;
  onTabChange: (tab: ActiveRoleTab) => void;
  session: AuthSession | null;
  showLogin: boolean;
  onOpenLogin: () => void;
  onEnterPublic: () => void;
  onLoginSuccess: (session: AuthSession, targetTab?: ActiveRoleTab) => void;
  onLogout: () => Promise<void>;
  onScenarioTriggered: () => void;
  children: React.ReactNode;
}

const ROLE_TABS: Array<{
  id: ActiveRoleTab;
  label: string;
  requiredRole?: AuthSession["user"]["role"];
}> = [
  { id: "PUBLIC", label: "Public" },
  { id: "OPERATOR", label: "Operator", requiredRole: "PLANT_OPERATOR" },
  { id: "LAB", label: "Lab", requiredRole: "LAB_TECHNICIAN" },
  { id: "ANALYTICS", label: "Manager", requiredRole: "WATER_MANAGER" },
  { id: "ADMIN", label: "Admin", requiredRole: "SYSTEM_ADMIN" },
];

const VIEW_CARDS: Array<{
  id: ActiveRoleTab;
  title: string;
  subtitle: string;
  email?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "PUBLIC",
    title: "Public Portal",
    subtitle: "Station safety & trends",
    icon: Globe,
  },
  {
    id: "OPERATOR",
    title: "Plant Operator",
    subtitle: "Live telemetry & alerts",
    email: DEMO_ACCOUNTS[0].email,
    icon: Droplets,
  },
  {
    id: "LAB",
    title: "Lab Technician",
    subtitle: "BIS IS 10500 verification",
    email: DEMO_ACCOUNTS[1].email,
    icon: FlaskConical,
  },
  {
    id: "ANALYTICS",
    title: "Water Manager",
    subtitle: "Regional risk & escalations",
    email: DEMO_ACCOUNTS[2].email,
    icon: BarChart3,
  },
  {
    id: "ADMIN",
    title: "System Admin",
    subtitle: "Stations & probe faults",
    email: DEMO_ACCOUNTS[3].email,
    icon: Settings,
  },
];

const DEMO_SCENARIOS: Array<{ id: DemoScenario; label: string }> = [
  { id: "MONSOON_RUNOFF", label: "Monsoon Runoff" },
  { id: "CHEMICAL_SPIKE", label: "Chemical Spike" },
  { id: "FLATLINED_PROBE", label: "Flatlined Probe" },
  { id: "RESET", label: "Reset Demo" },
];

export function AppShell({
  activeTab,
  onTabChange,
  session,
  showLogin,
  onOpenLogin,
  onEnterPublic,
  onLoginSuccess,
  onLogout,
  onScenarioTriggered,
  children,
}: AppShellProps) {
  const [loadingTab, setLoadingTab] = useState<ActiveRoleTab | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [triggeringScenario, setTriggeringScenario] =
    useState<DemoScenario | null>(null);
  const [scenarioNotice, setScenarioNotice] = useState<string | null>(null);

  const visibleTabs = session
    ? ROLE_TABS.filter(
        (t) =>
          t.id === "PUBLIC" ||
          t.requiredRole === session.user.role ||
          (session.user.role === "SYSTEM_ADMIN" && t.id !== "LAB"),
      )
    : [];

  async function handleSelectViewCard(card: (typeof VIEW_CARDS)[number]) {
    if (!card.email) {
      onEnterPublic();
      return;
    }
    setLoadingTab(card.id);
    setLoginError(null);
    try {
      const result = await apiFetch<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: card.email, password: "aquasense123" }),
      });
      onLoginSuccess(result, card.id);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Failed to sign in");
    } finally {
      setLoadingTab(null);
    }
  }

  async function handleTriggerScenario(scenario: DemoScenario) {
    setTriggeringScenario(scenario);
    setScenarioNotice(null);
    try {
      const res = await apiFetch<{ message?: string; summary?: string }>(
        "/api/v1/demo/trigger",
        {
          method: "POST",
          body: JSON.stringify({ scenario }),
        },
        session?.sessionToken,
      );
      setScenarioNotice(
        res.message ||
          res.summary ||
          `Applied ${scenario.replace(/_/g, " ").toLowerCase()}.`,
      );
      setDemoMenuOpen(false);
      onScenarioTriggered();
    } catch (err) {
      setScenarioNotice(
        err instanceof Error ? err.message : "Failed to run scenario",
      );
    } finally {
      setTriggeringScenario(null);
    }
  }

  // -------------------------------------------------------------------------
  // 5-Card Prototype View Selector (with primary-color gradient cloud)
  // -------------------------------------------------------------------------
  if (showLogin) {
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
            <p className="mt-1 text-xs text-[#525866]">
              Select a role to enter
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {VIEW_CARDS.map((card) => {
              const Icon = card.icon;
              const isBusy = loadingTab === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={loadingTab !== null}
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

  return (
    <div className="min-h-screen bg-[#F7F8F8] text-[#0A0A0A]">
      <header className="sticky top-0 z-30 border-b border-[#E3E7EB] bg-[#FFFFFF]">
        <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-4 px-5 sm:px-8">
          <button
            type="button"
            onClick={onOpenLogin}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense"
              className="h-6 w-6 shrink-0 object-contain"
            />
            <span className="font-display text-sm font-semibold tracking-tight text-[#0A0A0A]">
              AquaSense
            </span>
          </button>

          {visibleTabs.length > 0 && (
            <nav
              aria-label="Workspaces"
              className="flex items-center gap-1 overflow-x-auto"
            >
              {visibleTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#E3F3FC] text-[#001E2B]"
                        : "text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenLogin}
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
            >
              Switch View
            </button>

            {session && (
              <button
                type="button"
                onClick={() => void onLogout()}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setDemoMenuOpen((o) => !o)}
              title="Demo scenarios"
              aria-label="Demo scenarios"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                demoMenuOpen
                  ? "bg-[#E3F3FC] text-[#001E2B]"
                  : "text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            {demoMenuOpen && (
              <div className="absolute right-0 top-10 z-40 w-44 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                  Simulate
                </p>
                {DEMO_SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={triggeringScenario !== null}
                    onClick={() => void handleTriggerScenario(sc.id)}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span>
                      {triggeringScenario === sc.id ? "Running..." : sc.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-5 py-6 sm:px-8">
        {scenarioNotice && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#0A0A0A]">
            <span>{scenarioNotice}</span>
            <button
              type="button"
              onClick={() => setScenarioNotice(null)}
              className="text-[#525866] hover:text-[#0A0A0A] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
