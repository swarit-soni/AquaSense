"use client";

import React, { useState } from "react";
import { LogOut, SlidersHorizontal } from "lucide-react";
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

  const activeTabMeta = ROLE_TABS.find((t) => t.id === activeTab);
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

  const showAuthGate = needsAuth && (!session || isRoleMismatch);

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

          <nav
            aria-label="Workspaces"
            className="flex items-center gap-1 overflow-x-auto"
          >
            {ROLE_TABS.map((tab) => {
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

          <div className="relative flex items-center gap-1.5">
            {session && (
              <>
                <span className="hidden text-xs text-[#525866] sm:inline">
                  {session.user.fullName}
                </span>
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

        {showAuthGate ? (
          <section className="mx-auto max-w-md rounded-xl border border-[#E3E7EB] bg-[#FFFFFF] p-6">
            <h1 className="text-base font-semibold text-[#0A0A0A]">
              {isRoleMismatch
                ? `Switch account for ${activeTabMeta?.label}`
                : `Sign in to ${activeTabMeta?.label}`}
            </h1>

            <form
              onSubmit={(e) => void handleManualLogin(e)}
              className="mt-4 space-y-3"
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
                  className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] outline-none focus:border-[#006689]"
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
                  className="w-full rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0A0A0A] outline-none focus:border-[#006689]"
                />
              </div>
              <button
                type="submit"
                disabled={loggingInEmail !== null}
                className="w-full rounded-lg bg-[#006689] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#005270] transition-colors cursor-pointer disabled:opacity-50"
              >
                {loggingInEmail ? "Signing in..." : "Sign in"}
              </button>
            </form>

            {loginError && (
              <p className="mt-3 rounded-lg bg-[#FDE8E6] px-3 py-2 text-xs font-medium text-[#7F1D1D]">
                {loginError}
              </p>
            )}

            <div className="mt-5 border-t border-[#E3E7EB] pt-4">
              <p className="text-[11px] font-medium text-[#525866]">
                Quick access
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acct) => {
                  const isTarget = acct.tab === activeTab;
                  return (
                    <button
                      key={acct.email}
                      type="button"
                      disabled={loggingInEmail !== null}
                      onClick={() => void handleQuickLogin(acct.email, acct.tab)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                        isTarget
                          ? "border-[#006689] bg-[#E3F3FC] text-[#001E2B]"
                          : "border-[#E3E7EB] bg-[#F7F8F8] text-[#525866] hover:text-[#0A0A0A]"
                      }`}
                    >
                      {acct.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
