"use client";

import React, { useEffect, useState } from "react";
import { AdminView } from "@/components/AdminView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { AppShell } from "@/components/AppShell";
import { LabQueueView } from "@/components/LabQueueView";
import { OperatorView } from "@/components/OperatorView";
import { PublicPortalView } from "@/components/PublicPortalView";
import {
  apiFetch,
  type ActiveRoleTab,
  type AuthSession,
} from "@/components/types";
import type { UserRole } from "@/lib/enums";

const SESSION_STORAGE_KEY = "aquasense_session_v1";

function getDefaultTabForRole(role: UserRole): ActiveRoleTab {
  switch (role) {
    case "PLANT_OPERATOR":
      return "OPERATOR";
    case "LAB_TECHNICIAN":
      return "LAB";
    case "WATER_MANAGER":
      return "ANALYTICS";
    case "SYSTEM_ADMIN":
      return "ADMIN";
    default:
      return "PUBLIC";
  }
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveRoleTab>("PUBLIC");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [showLogin, setShowLogin] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthSession;
        if (parsed?.sessionToken && parsed?.user) {
          setSession(parsed);
          setActiveTab(getDefaultTabForRole(parsed.user.role));
          setShowLogin(false);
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
    setShowLogin(false);
    try {
      window.sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(newSession),
      );
    } catch {
      // Ignore storage errors
    }
    setActiveTab(targetTab ?? getDefaultTabForRole(newSession.user.role));
    setRefreshTick((t) => t + 1);
  }

  function handleEnterPublic() {
    setActiveTab("PUBLIC");
    setShowLogin(false);
  }

  async function handleLogout() {
    const token = session?.sessionToken;
    setSession(null);
    setShowLogin(true);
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

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={(tab) => {
        setShowLogin(false);
        setActiveTab(tab);
      }}
      session={session}
      showLogin={showLogin}
      onOpenLogin={() => setShowLogin(true)}
      onEnterPublic={handleEnterPublic}
      onLoginSuccess={handleLoginSuccess}
      onLogout={handleLogout}
      onScenarioTriggered={() => setRefreshTick((t) => t + 1)}
    >
      {activeTab === "PUBLIC" && (
        <PublicPortalView refreshTick={refreshTick} />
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
