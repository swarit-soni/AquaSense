"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, SlidersHorizontal } from "lucide-react";
import { useSession } from "@/components/SessionProvider";
import {
  apiFetch,
  type ActiveRoleTab,
  type AuthSession,
  type DemoScenario,
} from "./types";

interface AppShellProps {
  children: React.ReactNode;
}

const ROLE_TABS: Array<{
  id: ActiveRoleTab;
  label: string;
  href: string;
  requiredRole?: AuthSession["user"]["role"];
}> = [
  { id: "PUBLIC", label: "Public", href: "/public" },
  {
    id: "OPERATOR",
    label: "Operator",
    href: "/operator",
    requiredRole: "PLANT_OPERATOR",
  },
  { id: "LAB", label: "Lab", href: "/lab", requiredRole: "LAB_TECHNICIAN" },
  {
    id: "ANALYTICS",
    label: "Manager",
    href: "/manager",
    requiredRole: "WATER_MANAGER",
  },
  { id: "ADMIN", label: "Admin", href: "/admin", requiredRole: "SYSTEM_ADMIN" },
];

const DEMO_SCENARIOS: Array<{ id: DemoScenario; label: string }> = [
  { id: "MONSOON_RUNOFF", label: "Monsoon Runoff" },
  { id: "CHEMICAL_SPIKE", label: "Chemical Spike" },
  { id: "FLATLINED_PROBE", label: "Flatlined Probe" },
  { id: "RESET", label: "Reset Demo" },
];

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout, triggerRefresh } = useSession();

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

  async function handleLogout() {
    await logout();
    router.push("/");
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
      triggerRefresh();
    } catch (err) {
      setScenarioNotice(
        err instanceof Error ? err.message : "Failed to run scenario",
      );
    } finally {
      setTriggeringScenario(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8F8] text-[#0A0A0A]">
      <header className="sticky top-0 z-30 border-b border-[#E3E7EB] bg-[#FFFFFF]">
        <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2 text-left">
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense"
              className="h-6 w-6 shrink-0 object-contain"
            />
            <span className="font-display text-sm font-semibold tracking-tight text-[#0A0A0A]">
              AquaSense
            </span>
          </Link>

          {visibleTabs.length > 0 && (
            <nav
              aria-label="Workspaces"
              className="flex items-center gap-1 overflow-x-auto"
            >
              {visibleTabs.map((tab) => {
                const isActive =
                  pathname === tab.href || pathname.startsWith(`${tab.href}/`);
                return (
                  <Link
                    key={tab.id}
                    href={tab.href}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-[#E3F3FC] text-[#001E2B]"
                        : "text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A]"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="relative flex items-center gap-2">
            <Link
              href="/"
              className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors"
            >
              Switch View
            </Link>

            {session && (
              <button
                type="button"
                onClick={() => void handleLogout()}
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
