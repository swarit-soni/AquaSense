"use client";

import React, { useState } from "react";
import {
  Activity,
  BarChart3,
  CloudRain,
  FlaskConical,
  Globe,
  LogOut,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import { translateRole, type UiLanguage } from "./i18n";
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
  language: UiLanguage;
  onLoginSuccess: (session: AuthSession, targetTab?: ActiveRoleTab) => void;
  onLogout: () => Promise<void>;
  onScenarioTriggered: (scenario: DemoScenario, message: string) => void;
  children: React.ReactNode;
}

const ROLE_TABS: Array<{
  id: ActiveRoleTab;
  labelEn: string;
  labelHi: string;
  shortEn: string;
  shortHi: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredRole?: AuthSession["user"]["role"];
}> = [
  {
    id: "PUBLIC",
    labelEn: "Public Portal",
    labelHi: "सार्वजनिक पोर्टल",
    shortEn: "Public",
    shortHi: "पोर्टल",
    icon: Globe,
  },
  {
    id: "OPERATOR",
    labelEn: "Operator",
    labelHi: "ऑपरेटर",
    shortEn: "Operator",
    shortHi: "ऑपरेटर",
    icon: ShieldAlert,
    requiredRole: "PLANT_OPERATOR",
  },
  {
    id: "LAB",
    labelEn: "Lab Queue",
    labelHi: "लैब कतार",
    shortEn: "Lab",
    shortHi: "लैब",
    icon: FlaskConical,
    requiredRole: "LAB_TECHNICIAN",
  },
  {
    id: "ANALYTICS",
    labelEn: "Manager Analytics",
    labelHi: "प्रबंधक विश्लेषण",
    shortEn: "Analytics",
    shortHi: "विश्लेषण",
    icon: BarChart3,
    requiredRole: "WATER_MANAGER",
  },
  {
    id: "ADMIN",
    labelEn: "System Admin",
    labelHi: "सिस्टम एडमिन",
    shortEn: "Admin",
    shortHi: "एडमिन",
    icon: Settings,
    requiredRole: "SYSTEM_ADMIN",
  },
];

const DEMO_SCENARIOS: Array<{
  id: DemoScenario;
  labelEn: string;
  labelHi: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}> = [
  {
    id: "MONSOON_RUNOFF",
    labelEn: "Monsoon Runoff",
    labelHi: "मानसून अपवाह",
    icon: CloudRain,
    accentClass: "hover:bg-[#CFEAFC] hover:text-[#001E2B]",
  },
  {
    id: "CHEMICAL_SPIKE",
    labelEn: "Chemical Spike",
    labelHi: "रासायनिक स्पाइक",
    icon: Zap,
    accentClass: "hover:bg-[#FDE2C8] hover:text-[#6C250D]",
  },
  {
    id: "FLATLINED_PROBE",
    labelEn: "Flatlined Probe",
    labelHi: "फ्लैटलाइन प्रोब",
    icon: Wrench,
    accentClass: "hover:bg-[#E3DCFA] hover:text-[#1B1633]",
  },
  {
    id: "RESET",
    labelEn: "Reset Demo",
    labelHi: "डेमो रीसेट",
    icon: RotateCcw,
    accentClass: "hover:bg-[#D1F0DF] hover:text-[#093B21]",
  },
];

export function AppShell({
  activeTab,
  onTabChange,
  session,
  language,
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

  const isHi = language === "HI";
  const activeTabMeta = ROLE_TABS.find((t) => t.id === activeTab);
  const activeTabLabel = activeTabMeta
    ? isHi
      ? activeTabMeta.labelHi
      : activeTabMeta.labelEn
    : "";
  const needsAuth = activeTab !== "PUBLIC";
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

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#0B131E]">
      {/* Minimal Borderless Top App Bar */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand Emblem */}
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F1F5F9] p-1">
              <img
                src="/aquasense-logo.svg"
                alt="AquaSense iconmark"
                className="h-8 w-8 object-contain"
              />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-[#0B131E]">
                AquaSense
              </span>
              <p className="text-xs text-[#3E4C5E]">
                {isHi
                  ? "प्रवाहमान बुद्धिमत्ता · दृष्टि से परे संवेदना"
                  : "Intelligence That Flows. · Sense Beyond Sight."}
              </p>
            </div>
          </div>

          {/* Tonal Segmented Role Tabs */}
          <nav
            aria-label="AquaSense Role Workspaces"
            className="flex flex-wrap items-center gap-1 rounded-full bg-[#F1F5F9] p-1"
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
                      ? "bg-[#005C7A] text-[#FFFFFF]"
                      : "text-[#3E4C5E] hover:bg-[#FFFFFF]/80 hover:text-[#0B131E]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">
                    {isHi ? tab.labelHi : tab.labelEn}
                  </span>
                  <span className="md:hidden">
                    {isHi ? tab.shortHi : tab.shortEn}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Active Session Control (shown only when signed in) */}
          {session && (
            <div className="flex items-center gap-2 rounded-full bg-[#F1F5F9] py-1 pl-3.5 pr-1.5">
              <div className="text-right leading-tight">
                <p className="text-xs font-semibold text-[#0B131E]">
                  {session.user.fullName}
                </p>
                <p className="text-[10px] font-medium text-[#534D70]">
                  {translateRole(session.user.role, language)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onLogout()}
                title={isHi ? "लॉग आउट" : "Sign out"}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#FFFFFF] text-[#3E4C5E] hover:bg-[#FDD2CE] hover:text-[#410002] transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Live Demo Simulator Bar */}
        <div className="bg-[#F7F9FB]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#001E2B]">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#CFEAFC] text-[#005C7A]">
                <Activity className="h-3.5 w-3.5" />
              </span>
              <span>
                {isHi ? "लाइव परिदृश्य सिम्युलेटर" : "Live Scenario Simulator"}
              </span>
              <span className="hidden text-[11px] font-normal text-[#3E4C5E] sm:inline">
                {isHi
                  ? "लाइव पाइपलाइन में रीयल-टाइम टेलीमेट्री भेजें"
                  : "Inject real-time telemetry into the live pipeline"}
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
                    className={`inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] px-3 py-1 text-xs font-semibold text-[#0B131E] transition-colors cursor-pointer disabled:opacity-50 ${sc.accentClass}`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                    />
                    {isBusy
                      ? isHi
                        ? "चल रहा है..."
                        : "Running..."
                      : isHi
                        ? sc.labelHi
                        : sc.labelEn}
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
            className={`mb-5 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm ${
              scenarioNotice.type === "success"
                ? "bg-[#CFEAFC] text-[#001E2B]"
                : "bg-[#FDD2CE] text-[#410002]"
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
              {isHi ? "बंद करें" : "Dismiss"}
            </button>
          </div>
        )}

        {/* 1-Click Demo Role Login Banner when needed */}
        {needsAuth && (!session || isRoleMismatch) && (
          <section className="mb-6 rounded-3xl bg-[#FFFFFF] p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#0B131E]">
                  {isRoleMismatch
                    ? isHi
                      ? `${activeTabLabel} के लिए भूमिका बदलें`
                      : `Switch role for ${activeTabLabel}`
                    : isHi
                      ? `${activeTabLabel} एक्सेस करने के लिए साइन इन करें`
                      : `Sign in to access ${activeTabLabel}`}
                </h2>
                <p className="text-sm text-[#3E4C5E]">
                  {isHi ? (
                    <>
                      1-क्लिक डेमो खाते का उपयोग करें (पासवर्ड{" "}
                      <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-xs font-semibold text-[#001E2B]">
                        aquasense123
                      </code>
                      ) या अपने स्टेशन खाते से साइन इन करें।
                    </>
                  ) : (
                    <>
                      Use a 1-click demo credential (password{" "}
                      <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-xs font-semibold text-[#001E2B]">
                        aquasense123
                      </code>
                      ) or sign in with your station account.
                    </>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowManualLogin((prev) => !prev)}
                className="self-start rounded-full bg-[#F1F5F9] px-4 py-2 text-xs font-semibold text-[#0B131E] hover:bg-[#CFEAFC] hover:text-[#001E2B] transition-colors cursor-pointer lg:self-center"
              >
                {showManualLogin
                  ? isHi
                    ? "मैनुअल लॉगिन छुपाएँ"
                    : "Hide Manual Login"
                  : isHi
                    ? "ईमेल से लॉगिन"
                    : "Manual Email Login"}
              </button>
            </div>

            {/* Demo Quick-Login Cards */}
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
                    className={`flex flex-col items-start rounded-2xl p-4 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                      isRecommended
                        ? "bg-[#CFEAFC] text-[#001E2B]"
                        : "bg-[#F1F5F9] hover:bg-[#F1F5F9]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#0B131E]">
                        {isHi ? translateRole(acct.role, "HI") : acct.label}
                      </span>
                      {isRecommended && (
                        <span className="rounded-full bg-[#005C7A] px-2 py-0.5 text-[10px] font-semibold text-[#FFFFFF]">
                          {isHi ? "अनुशंसित" : "Recommended"}
                        </span>
                      )}
                    </div>
                    <span className="mt-1 text-xs font-medium text-[#005C7A]">
                      {isBusy
                        ? isHi
                          ? "साइन इन हो रहा है..."
                          : "Signing in..."
                        : acct.email}
                    </span>
                    <span className="mt-1.5 text-[11px] leading-snug text-[#3E4C5E]">
                      {acct.description}
                    </span>
                  </button>
                );
              })}
            </div>

            {showManualLogin && (
              <form
                onSubmit={(e) => void handleManualLogin(e)}
                className="mt-4 flex flex-wrap items-end gap-3 rounded-2xl bg-[#F1F5F9] p-4"
              >
                <div className="min-w-[200px] flex-1">
                  <label className="mb-1 block text-xs font-semibold text-[#3E4C5E]">
                    {isHi ? "ईमेल" : "Email"}
                  </label>
                  <input
                    type="email"
                    required
                    value={manualEmail}
                    onChange={(e) => setManualEmail(e.target.value)}
                    placeholder="operator@aquasense.in"
                    className="w-full rounded-full bg-[#FFFFFF] px-4 py-2 text-sm text-[#0B131E] outline-none focus:bg-[#FFFFFF]"
                  />
                </div>
                <div className="min-w-[180px] flex-1">
                  <label className="mb-1 block text-xs font-semibold text-[#3E4C5E]">
                    {isHi ? "पासवर्ड" : "Password"}
                  </label>
                  <input
                    type="password"
                    required
                    value={manualPassword}
                    onChange={(e) => setManualPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-full bg-[#FFFFFF] px-4 py-2 text-sm text-[#0B131E] outline-none focus:bg-[#FFFFFF]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingInEmail !== null}
                  className="rounded-full bg-[#005C7A] px-6 py-2 text-sm font-semibold text-[#FFFFFF] hover:bg-[#00465E] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isHi ? "साइन इन" : "Sign In"}
                </button>
              </form>
            )}

            {loginError && (
              <p className="mt-3 rounded-xl bg-[#FDD2CE] px-3.5 py-2 text-xs font-semibold text-[#410002]">
                {loginError}
              </p>
            )}
          </section>
        )}

        {/* Active Workspace Content */}
        {(!needsAuth || (session && !isRoleMismatch)) && children}
      </main>
    </div>
  );
}
