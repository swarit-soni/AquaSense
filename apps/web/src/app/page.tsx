"use client";

import React, { useEffect, useState } from "react";
import { AdminView } from "@/components/AdminView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { AppShell } from "@/components/AppShell";
import { LabQueueView } from "@/components/LabQueueView";
import { OperatorView } from "@/components/OperatorView";
import { PublicPortalView } from "@/components/PublicPortalView";
import type { UiLanguage } from "@/components/i18n";
import {
  apiFetch,
  type ActiveRoleTab,
  type AuthSession,
  type DemoScenario,
} from "@/components/types";

const SESSION_STORAGE_KEY = "aquasense_session_v1";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveRoleTab>("PUBLIC");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [language, setLanguage] = useState<UiLanguage>("EN");

  // Restore demo session from sessionStorage if present
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthSession;
        if (parsed?.sessionToken && parsed?.user) {
          setSession(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  function handleLoginSuccess(
    newSession: AuthSession,
    targetTab?: ActiveRoleTab,
  ) {
    setSession(newSession);
    try {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(newSession),
      );
    } catch {
      // Ignore storage errors
    }
    if (targetTab) {
      setActiveTab(targetTab);
    }
    setRefreshTick((t) => t + 1);
  }

  async function handleLogout() {
    const token = session?.sessionToken;
    setSession(null);
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (token) {
      try {
        await apiFetch("/api/v1/auth/logout", { method: "POST" }, token);
      } catch {
        // Best-effort server revocation
      }
    }
    setActiveTab("PUBLIC");
  }

  function handleScenarioTriggered(_scenario: DemoScenario, _message: string) {
    setRefreshTick((t) => t + 1);
  }

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      session={session}
      language={language}
      onLoginSuccess={handleLoginSuccess}
      onLogout={handleLogout}
      onScenarioTriggered={handleScenarioTriggered}
    >
      {activeTab === "PUBLIC" && (
        <PublicPortalView
          refreshTick={refreshTick}
          language={language}
          onLanguageChange={setLanguage}
        />
      )}
      {activeTab === "OPERATOR" && session && (
        <OperatorView token={session.sessionToken} refreshTick={refreshTick} />
      )}
      {activeTab === "LAB" && session && (
        <LabQueueView token={session.sessionToken} refreshTick={refreshTick} />
      )}
      {activeTab === "ANALYTICS" && session && (
        <AnalyticsView token={session.sessionToken} refreshTick={refreshTick} />
      )}
      {activeTab === "ADMIN" && session && (
        <AdminView token={session.sessionToken} refreshTick={refreshTick} />
      )}
    </AppShell>
  );
}
