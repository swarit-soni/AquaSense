"use client";

import React, { useState } from "react";
import { ArrowLeft, LogIn, LogOut, SlidersHorizontal } from "lucide-react";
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
  onCloseLogin: () => void;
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
  onCloseLogin,
  onLoginSuccess,
  onLogout,
  onScenarioTriggered,
  children,
}: AppShellProps) {
  const [loggingInEmail, setLoggingInEmail] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [manualEmail, setManualEmail] = useState("");
  const [manualPassword, setManualPassword] = useState("");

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
      setLoginError(err instanceof Error ? err.message : "Failed to sign in");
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
  // Dedicated Pre-Dashboard Login Screen (with primary-color gradient cloud)
  // -------------------------------------------------------------------------
  if (showLogin) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F7F8F8] px-4 py-12 text-[#0A0A0A]">
        {/* Primary Color Gradient Cloud */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <div className="h-[460px] w-[580px] rounded-full bg-gradient-to-tr from-[#006689]/30 via-[#009FE3]/25 to-[#C2E8FF]/60 blur-3xl" />
          <div className="absolute -translate-x-28 translate-y-20 h-[280px] w-[360px] rounded-full bg-[#006689]/20 blur-3xl" />
          <div className="absolute translate-x-28 -translate-y-16 h-[260px] w-[340px] rounded-full bg-[#00B4D8]/25 blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={onCloseLogin}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#525866] hover:bg-[#FFFFFF]/80 hover:text-[#0A0A0A] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Public Portal
            </button>

            <div className="flex items-center gap-2">
              <img
                src="/aquasense-logo.svg"
                alt="AquaSense"
                className="h-6 w-6 object-contain"
              />
              <span className="font-display text-sm font-semibold tracking-tight text-[#0A0A0A]">
                AquaSense
              </span>
            </div>
          </div>

          <section className="rounded-2xl border border-[#E3E7EB]/90 bg-[#FFFFFF]/95 p-7 shadow-sm backdrop-blur-md">
            <h1 className="text-lg font-semibold tracking-tight text-[#0A0A0A]">
              Sign in to AquaSense
            </h1>
            <p className="mt-1 text-xs text-[#525866]">
              Access your Operator, Lab, Manager, or Admin workspace.
            </p>

            <form
              onSubmit={(e) => void handleManualLogin(e)}
              className="mt-5 space-y-3.5"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-[#525866]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="operator@aquasense.in"
                  className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#0A0A0A] outline-none focus:border-[#006689]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#525866]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={manualPassword}
                  onChange={(e) => setManualPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-sm text-[#0A0A0A] outline-none focus:border-[#006689]"
                />
              </div>
              <button
                type="submit"
                disabled={loggingInEmail !== null}
                className="w-full rounded-lg bg-[#006689] px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
              >
                {loggingInEmail ? "Signing in..." : "Sign in"}
              </button>
            </form>

            {loginError && (
              <p className="mt-3 rounded-lg bg-[#FDE8E6] px-3 py-2 text-xs font-medium text-[#7F1D1D]">
                {loginError}
              </p>
            )}

            <div className="mt-6 border-t border-[#E3E7EB] pt-4">
              <p className="text-[11px] font-medium text-[#525866]">
                Quick demo sign-in
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loggingInEmail !== null}
                    onClick={() => void handleQuickLogin(acct.email, acct.tab)}
                    className="rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-3 py-2 text-left text-xs font-medium text-[#0A0A0A] hover:border-[#006689] hover:bg-[#E3F3FC]/60 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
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
            onClick={() => onTabChange("PUBLIC")}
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
            {session ? (
              <>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="hidden rounded-md px-2 py-1 text-xs text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] transition-colors cursor-pointer sm:inline"
                  title="Switch account"
                >
                  {session.user.fullName}
                </button>
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A] transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#006689] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in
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
