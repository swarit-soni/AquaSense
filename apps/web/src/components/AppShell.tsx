"use client";

import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  ChevronDown,
  CloudRain,
  Droplets,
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
  railLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredRole?: AuthSession["user"]["role"];
}> = [
  {
    id: "OPERATOR",
    label: "Operator Console",
    shortLabel: "Operator",
    railLabel: "Operator Console",
    icon: Droplets,
    requiredRole: "PLANT_OPERATOR",
  },
  {
    id: "LAB",
    label: "Lab Workspace",
    shortLabel: "Lab",
    railLabel: "Lab Workspace",
    icon: FlaskConical,
    requiredRole: "LAB_TECHNICIAN",
  },
  {
    id: "ANALYTICS",
    label: "Manager Oversight",
    shortLabel: "Manager",
    railLabel: "Manager Oversight",
    icon: BarChart3,
    requiredRole: "WATER_MANAGER",
  },
  {
    id: "ADMIN",
    label: "System Admin",
    shortLabel: "Admin",
    railLabel: "System Admin",
    icon: Settings,
    requiredRole: "SYSTEM_ADMIN",
  },
  {
    id: "PUBLIC",
    label: "Public Portal",
    shortLabel: "Public",
    railLabel: "Public Portal",
    icon: Globe,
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

const RAIL_CONTEXT_CARDS: Record<
  Exclude<ActiveRoleTab, "PUBLIC">,
  { title: string; subtitle: string; badge: string }
> = {
  OPERATOR: {
    title: "Plant Operations",
    subtitle: "Live WQMS telemetry, AI risk forecasts & SOP containment",
    badge: "BIS IS 10500",
  },
  LAB: {
    title: "District Water Lab",
    subtitle: "Prioritized confirmatory queue & NABL BIS verification",
    badge: "IS 10500:2012",
  },
  ANALYTICS: {
    title: "DWSM Regional View",
    subtitle: "Multi-station oversight, priority sites & grounded AI",
    badge: "Executive",
  },
  ADMIN: {
    title: "Network Health",
    subtitle: "WQMS registry, escalation routing & isolated probe faults",
    badge: "Nodal Admin",
  },
};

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
  const [showSimulatorBar, setShowSimulatorBar] = useState(true);

  const [loggingInEmail, setLoggingInEmail] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [manualEmail, setManualEmail] = useState("");
  const [manualPassword, setManualPassword] = useState("");

  const activeTabMeta = ROLE_TABS.find((t) => t.id === activeTab);
  const isPublicMode = activeTab === "PUBLIC";
  const needsAuth = !isPublicMode;
  const isRoleMismatch =
    needsAuth &&
    session !== null &&
    activeTabMeta?.requiredRole !== undefined &&
    session.user.role !== activeTabMeta.requiredRole &&
    !(session.user.role === "SYSTEM_ADMIN" && activeTab !== "LAB");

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

  const scenarioToast = scenarioNotice && (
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
  );

  const authBanner = needsAuth && (!session || isRoleMismatch) && (
    <section className="mb-6 rounded-3xl border border-[#DFE3E7] bg-[#FFFFFF] p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6DEFF] px-3 py-1 text-xs font-semibold text-[#1C1736]">
            <KeyRound className="h-3.5 w-3.5" />
            Role-Based Access Control
          </div>
          <h2 className="font-display text-lg font-bold text-[#000000]">
            {isRoleMismatch
              ? `Switch role for ${activeTabMeta?.label}`
              : `Sign in to access ${activeTabMeta?.label}`}
          </h2>
          <p className="text-sm text-[#44474E]">
            Use a 1-click demo credential (password{" "}
            <code className="rounded bg-[#F0F4F7] px-1.5 py-0.5 font-mono text-xs font-semibold text-[#001E2B]">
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
                  <span className="rounded-full bg-[#006689] px-2 py-0.5 text-[11px] font-semibold text-[#FFFFFF]">
                    Recommended
                  </span>
                )}
              </div>
              <span className="mt-1 text-xs font-medium text-[#006689]">
                {isBusy ? "Signing in..." : acct.email}
              </span>
              <span className="mt-1.5 text-xs leading-snug text-[#44474E]">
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
  );

  // -------------------------------------------------------------------------
  // 1. Clean Public Water Safety Portal Shell (Login-Free Header, No Sidebar)
  // -------------------------------------------------------------------------
  if (isPublicMode) {
    return (
      <div className="min-h-screen bg-[#F7F8F8] text-[#000000]">
        <header className="sticky top-0 z-30 border-b border-[#DFE3E7] bg-[#FFFFFF]">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            {/* Public Brand Mark */}
            <div className="flex items-center gap-3">
              <img
                src="/aquasense-logo.svg"
                alt="AquaSense iconmark"
                className="h-9 w-9 shrink-0 object-contain"
              />
              <div>
                <h1 className="font-display text-base font-bold tracking-tight text-[#000000]">
                  AquaSense Public Water Safety Portal
                </h1>
                <p className="text-xs text-[#44474E]">
                  Intelligence That Flows. · Open Citizen Access (No Login
                  Required)
                </p>
              </div>
            </div>

            {/* Right Controls: Live Simulator Toggle + Role Workspace Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSimulatorBar((s) => !s)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  showSimulatorBar
                    ? "border-[#006689] bg-[#C2E8FF] text-[#001E2B]"
                    : "border-[#DFE3E7] bg-[#F0F4F7] text-[#44474E] hover:bg-[#C2E8FF]/60 hover:text-[#001E2B]"
                }`}
              >
                <Activity className="h-3.5 w-3.5 text-[#006689]" />
                Demo Simulator
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showSimulatorBar ? "rotate-180" : ""}`}
                />
              </button>

              <nav
                aria-label="Switch to Staff Workspaces"
                className="flex flex-wrap items-center gap-1 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] p-1"
              >
                {ROLE_TABS.filter((t) => t.id !== "PUBLIC").map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onTabChange(tab.id)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-[#44474E] hover:bg-[#FFFFFF] hover:text-[#000000] transition-colors cursor-pointer"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{tab.shortLabel}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* Collapsible Live Scenario Simulator Bar */}
          {showSimulatorBar && (
            <div className="border-t border-[#DFE3E7] bg-[#F0F4F7]/85">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
                <span className="text-xs font-semibold text-[#001E2B]">
                  Live Telemetry Pipeline Simulator — inject a scenario to watch
                  public readings update:
                </span>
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
          )}
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          {scenarioToast}
          {children}
        </main>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. Internal Role Workspace Shell (248px Persistent M3 Left Navigation Rail)
  // -------------------------------------------------------------------------
  const railContext =
    RAIL_CONTEXT_CARDS[activeTab as Exclude<ActiveRoleTab, "PUBLIC">];

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8F8] text-[#000000] lg:flex-row">
      {/* Persistent 248px Left Navigation Rail (Desktop) */}
      <aside className="hidden w-[248px] shrink-0 flex-col justify-between border-r border-[#DFE3E7] bg-[#FFFFFF] px-4 py-5 lg:flex lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
        <div>
          {/* Brand Emblem */}
          <div className="flex items-center gap-2.5 px-2">
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense iconmark"
              className="h-9 w-9 shrink-0 object-contain"
            />
            <div>
              <p className="font-display text-base font-bold leading-tight tracking-tight text-[#000000]">
                AquaSense
              </p>
              <p className="text-xs text-[#44474E]">Intelligence That Flows.</p>
            </div>
          </div>

          {/* Role Workspaces Navigation */}
          <div className="mt-7">
            <p className="px-3 text-xs font-semibold text-[#44474E]">
              Role Workspaces
            </p>
            <nav
              aria-label="AquaSense Role Workspaces"
              className="mt-2.5 space-y-1"
            >
              {ROLE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#C2E8FF] text-[#001E2B]"
                        : "text-[#44474E] hover:bg-[#F0F4F7] hover:text-[#000000]"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isActive ? "text-[#006689]" : "text-[#44474E]"}`}
                    />
                    <span className="truncate">{tab.railLabel}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Role Context Summary Card (M3 Tonal Container Low) */}
          <div className="mt-6 rounded-2xl bg-[#F0F4F7] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#000000]">
                {railContext.title}
              </p>
              <span className="rounded-full bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#006689]">
                {railContext.badge}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#44474E]">
              {railContext.subtitle}
            </p>
          </div>
        </div>

        {/* Bottom Rail: Live Scenario Simulator + Active Session */}
        <div className="mt-6 space-y-3 border-t border-[#DFE3E7] pt-4">
          <div>
            <div className="flex items-center gap-1.5 px-1 text-xs font-semibold text-[#44474E]">
              <Activity className="h-3.5 w-3.5 text-[#006689]" />
              <span>Live Simulator</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {DEMO_SCENARIOS.map((sc) => {
                const Icon = sc.icon;
                const isBusy = triggeringScenario === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    disabled={triggeringScenario !== null}
                    onClick={() => void handleTriggerScenario(sc.id)}
                    className={`inline-flex items-center justify-center gap-1 rounded-full border border-[#DFE3E7] bg-[#F7F8F8] px-2.5 py-1.5 text-[11px] font-semibold text-[#000000] transition-colors cursor-pointer disabled:opacity-50 ${sc.accentClass}`}
                  >
                    <Icon
                      className={`h-3 w-3 shrink-0 ${isBusy ? "animate-spin" : ""}`}
                    />
                    <span className="truncate">
                      {isBusy ? "..." : sc.label.split(" ")[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {session ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#DFE3E7] bg-[#F0F4F7] px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#000000]">
                  {session.user.fullName}
                </p>
                <p className="truncate text-[11px] font-medium text-[#605A7D]">
                  {session.user.role.replace(/_/g, " ")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onLogout()}
                title="Sign out"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DFE3E7] bg-[#FFFFFF] text-[#44474E] hover:bg-[#FFDAD6] hover:text-[#410002] transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl bg-[#E6DEFF]/60 px-3 py-2 text-xs font-semibold text-[#1C1736]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Sign in required</span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Compact Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DFE3E7] bg-[#FFFFFF] px-4 py-3 lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense iconmark"
              className="h-8 w-8 object-contain"
            />
            <div>
              <p className="font-display text-sm font-bold text-[#000000]">
                AquaSense
              </p>
              <p className="text-[11px] text-[#44474E]">
                Intelligence That Flows.
              </p>
            </div>
          </div>

          {session && (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DFE3E7] bg-[#F0F4F7] px-3 py-1.5 text-xs font-semibold text-[#44474E]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
        </div>

        <nav
          aria-label="Mobile Role Workspaces"
          className="mt-3 flex gap-1.5 overflow-x-auto pb-1"
        >
          {ROLE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#C2E8FF] text-[#001E2B]"
                    : "bg-[#F0F4F7] text-[#44474E]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.shortLabel}
              </button>
            );
          })}
        </nav>

        {/* Live Scenario Simulator Bar (Mobile / Narrow Viewports) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#DFE3E7] pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#001E2B]">
            <Activity className="h-3.5 w-3.5 text-[#006689]" />
            Live Demo:
          </span>
          {DEMO_SCENARIOS.map((sc) => {
            const Icon = sc.icon;
            const isBusy = triggeringScenario === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={triggeringScenario !== null}
                onClick={() => void handleTriggerScenario(sc.id)}
                className={`inline-flex items-center gap-1 rounded-full border border-[#DFE3E7] bg-[#F7F8F8] px-2.5 py-1 text-[11px] font-semibold text-[#000000] transition-colors cursor-pointer disabled:opacity-50 ${sc.accentClass}`}
              >
                <Icon
                  className={`h-3 w-3 shrink-0 ${isBusy ? "animate-spin" : ""}`}
                />
                <span>{isBusy ? "Running..." : sc.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Fluid Workspace Area */}
      <div className="min-w-0 flex-1">
        <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8">
          {scenarioToast}
          {authBanner}
          {(!needsAuth || (session && !isRoleMismatch)) && children}
        </main>
      </div>
    </div>
  );
}
