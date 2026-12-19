"use client";

import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  CloudRain,
  FlaskConical,
  Globe,
  KeyRound,
  LogOut,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Wrench,
  Zap,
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
  onLoginSuccess: (session: AuthSession, targetTab?: ActiveRoleTab) => void;
  onLogout: () => Promise<void>;
  onScenarioTriggered: (scenario: DemoScenario, message: string) => void;
  children: React.ReactNode;
}

const ROLE_TABS: Array<{
  id: ActiveRoleTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredRole?: AuthSession["user"]["role"];
}> = [
  { id: "PUBLIC", label: "Public Portal", shortLabel: "Public", icon: Globe },
  {
    id: "OPERATOR",
    label: "Operator",
    shortLabel: "Operator",
    icon: ShieldAlert,
    requiredRole: "PLANT_OPERATOR",
  },
  {
    id: "LAB",
    label: "Lab Queue",
    shortLabel: "Lab",
    icon: FlaskConical,
    requiredRole: "LAB_TECHNICIAN",
  },
  {
    id: "ANALYTICS",
    label: "Manager Analytics",
    shortLabel: "Analytics",
    icon: BarChart3,
    requiredRole: "WATER_MANAGER",
  },
  {
    id: "ADMIN",
    label: "System Admin",
    shortLabel: "Admin",
    icon: Settings,
    requiredRole: "SYSTEM_ADMIN",
  },
];

const DEMO_SCENARIOS: Array<{
  id: DemoScenario;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}> = [
  {
    id: "MONSOON_RUNOFF",
    label: "Monsoon Runoff",
    icon: CloudRain,
    accentClass: "hover:bg-[#C2E8FF] hover:text-[#001E2B]",
  },
  {
    id: "CHEMICAL_SPIKE",
    label: "Chemical Spike",
    icon: Zap,
    accentClass: "hover:bg-[#FFEDD5] hover:text-[#7C2D12]",
  },
  {
    id: "FLATLINED_PROBE",
    label: "Flatlined Probe",
    icon: Wrench,
    accentClass: "hover:bg-[#E6DEFF] hover:text-[#1C1736]",
  },
  {
    id: "RESET",
    label: "Reset Demo",
    icon: RotateCcw,
    accentClass: "hover:bg-[#D8F3E5] hover:text-[#0D4A2B]",
  },
];

export function AppShell({
  activeTab,
  onTabChange,
  session,
  onLoginSuccess,
  onLogout,
  onScenarioTriggered,
  children,
}: AppShellProps) {
  const [triggeringScenario, setTriggeringScenario] =
    useState<DemoScenario | null>(null);
  const [scenarioNotice, setScenarioNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [loggingInEmail, setLoggingInEmail] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [manualEmail, setManualEmail] = useState("");
  const [manualPassword, setManualPassword] = useState("");

  const activeTabMeta = ROLE_TABS.find((t) => t.id === activeTab);
  const needsAuth = activeTab !== "PUBLIC";
  const isRoleMismatch =
    needsAuth &&
    session !== null &&
    activeTabMeta?.requiredRole !== undefined &&
    session.user.role !== activeTabMeta.requiredRole &&
    session.user.role !== "SYSTEM_ADMIN";

  async function handleQuickLogin(email: string, targetTab?: ActiveRoleTab) {
    setLoggingInEmail(email);
    setLoginError(null);
    try {
      const result = await apiFetch<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password: "aquasense123" }),
      });
      onLoginSuccess(result, targetTab);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Failed to sign in to demo account",
      );
    } finally {
      setLoggingInEmail(null);
    }
  }

  async function handleManualLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!manualEmail.trim() || !manualPassword) return;
    setLoggingInEmail(manualEmail.trim());
    setLoginError(null);
    try {
      const result = await apiFetch<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: manualEmail.trim(),
          password: manualPassword,
        }),
      });
      onLoginSuccess(result);
      setShowManualLogin(false);
      setManualPassword("");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setLoggingInEmail(null);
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
      const msg =
        res.message ||
        res.summary ||
        `Scenario "${scenario.replace(/_/g, " ")}" applied across AquaSense.`;
      setScenarioNotice({ type: "success", text: msg });
      onScenarioTriggered(scenario, msg);
    } catch (err) {
      setScenarioNotice({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to trigger live scenario",
      });
    } finally {
      setTriggeringScenario(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8F8] text-[#000000]">
      {/* M3 Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DFE3E7] bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand Emblem */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#DFE3E7] bg-[#FFFFFF] p-1">
              <img
                src="/aquasense-logo.svg"
                alt="AquaSense iconmark"
                className="h-8 w-8 object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-[#000000]">
                  AquaSense
                </span>
                <span className="rounded-full bg-[#C2E8FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#001E2B]">
                  BIS IS 10500
                </span>
              </div>
              <p className="text-xs text-[#44474E]">
                Intelligence That Flows. · Sense Beyond Sight.
              </p>
            </div>
          </div>

          {/* M3 Segmented Role Tabs */}
          <nav
            aria-label="AquaSense Role Workspaces"
            className="flex flex-wrap items-center gap-1 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] p-1"
          >
            {ROLE_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#44474E] hover:bg-[#FFFFFF]/80 hover:text-[#000000]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{tab.label}</span>
                  <span className="md:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Session Pill */}
          <div className="flex items-center gap-2">
            {session ? (
              <div className="flex items-center gap-2 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] py-1 pl-3 pr-1.5">
                <div className="text-right leading-tight">
                  <p className="text-xs font-semibold text-[#000000]">
                    {session.user.fullName}
                  </p>
                  <p className="text-[10px] font-medium text-[#605A7D]">
                    {session.user.role.replace(/_/g, " ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  title="Sign out"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#FFFFFF] text-[#44474E] border border-[#DFE3E7] hover:bg-[#FFDAD6] hover:text-[#410002] transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D8F3E5] px-3 py-1 text-xs font-semibold text-[#0D4A2B]">
                <Globe className="h-3.5 w-3.5" />
                Public Access
              </span>
            )}
          </div>
        </div>

        {/* Live Demo Simulator Bar */}
        <div className="border-t border-[#DFE3E7] bg-[#F0F4F7]/75">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#001E2B]">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#C2E8FF] text-[#006689]">
                <Activity className="h-3.5 w-3.5" />
              </span>
              <span>Live Scenario Simulator</span>
              <span className="hidden text-[11px] font-normal text-[#44474E] sm:inline">
                Inject real-time telemetry into the live pipeline
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {DEMO_SCENARIOS.map((sc) => {
                const Icon = sc.icon;
                const isBusy = triggeringScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={triggeringScenario !== null}
                    onClick={() => void handleTriggerScenario(sc.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#000000] transition-colors cursor-pointer disabled:opacity-50 ${sc.accentClass}`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                    />
                    {isBusy ? "Running..." : sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Scenario Trigger Toast */}
        {scenarioNotice && (
          <div
            className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              scenarioNotice.type === "success"
                ? "border-[#C2E8FF] bg-[#C2E8FF]/50 text-[#001E2B]"
                : "border-[#FFDAD6] bg-[#FFDAD6] text-[#410002]"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span className="font-medium">{scenarioNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setScenarioNotice(null)}
              className="rounded-full px-2.5 py-0.5 text-xs font-semibold hover:bg-black/5 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1-Click Demo Role Login Banner when needed */}
        {needsAuth && (!session || isRoleMismatch) && (
          <section className="mb-6 rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3 py-1 text-xs font-semibold text-[#1C1736]">
                  <KeyRound className="h-3.5 w-3.5" />
                  Role-Based Access Control
                </div>
                <h2 className="text-lg font-bold text-[#000000]">
                  {isRoleMismatch
                    ? `Switch role for ${activeTabMeta?.label}`
                    : `Sign in to access ${activeTabMeta?.label}`}
                </h2>
                <p className="text-sm text-[#44474E]">
                  Use a 1-click demo credential (password{" "}
                  <code className="rounded bg-[#F0F4F7] px-1.5 py-0.5 text-xs font-semibold text-[#001E2B]">
                    aquasense123
                  </code>
                  ) or sign in with your station account.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowManualLogin((prev) => !prev)}
                className="self-start rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#C2E8FF] hover:text-[#001E2B] transition-colors cursor-pointer lg:self-center"
              >
                {showManualLogin ? "Hide Manual Login" : "Manual Email Login"}
              </button>
            </div>

            {/* Demo Quick-Login Pills */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {DEMO_ACCOUNTS.map((acct) => {
                const isRecommended = acct.tab === activeTab;
                const isBusy = loggingInEmail === acct.email;
                return (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loggingInEmail !== null}
                    onClick={() => void handleQuickLogin(acct.email, acct.tab)}
                    className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      isRecommended
                        ? "border-[#006689] bg-[#C2E8FF]/40"
                        : "border-[#DFE3E7] bg-[#F0F4F7]/60 hover:bg-[#F0F4F7]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#000000]">
                        {acct.label}
                      </span>
                      {isRecommended && (
                        <span className="rounded-full bg-[#006689] px-2 py-0.5 text-[10px] font-semibold text-[#FFFFFF]">
                          Recommended
                        </span>
                      )}
                    </div>
                    <span className="mt-1 text-xs font-medium text-[#006689]">
                      {isBusy ? "Signing in..." : acct.email}
                    </span>
                    <span className="mt-1.5 text-[11px] leading-snug text-[#44474E]">
                      {acct.description}
                    </span>
                  </button>
                );
              })}
            </div>

            {showManualLogin && (
              <form
                onSubmit={(e) => void handleManualLogin(e)}
                className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl bg-[#F0F4F7] p-4"
              >
                <div className="min-w-[200px] flex-1">
                  <label className="mb-1 block text-xs font-semibold text-[#44474E]">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="operator@aquasense.in"
                    className="w-full rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-4 py-2 text-sm text-[#000000] outline-none focus:border-[#006689]"
                  />
                </div>
                <div className="min-w-[180px] flex-1">
                  <label className="mb-1 block text-xs font-semibold text-[#44474E]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={manualPassword}
                    onChange={(e) => setManualPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-full border border-[#DFE3E7] bg-[#FFFFFF] px-4 py-2 text-sm text-[#000000] outline-none focus:border-[#006689]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingInEmail !== null}
                  className="rounded-full bg-[#006689] px-6 py-2 text-sm font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-60"
                >
                  Sign In
                </button>
              </form>
            )}

            {loginError && (
              <p className="mt-3 rounded-xl bg-[#FFDAD6] px-3.5 py-2 text-xs font-semibold text-[#410002]">
                {loginError}
              </p>
            )}
          </section>
        )}

        {/* Active Workspace Content */}
        {(!needsAuth || session) && children}
      </main>
    </div>
  );
}
