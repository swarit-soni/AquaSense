"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { apiFetch, type AuthSession } from "@/components/types";
import type { PublicLanguage } from "@/components/public-i18n";
import type { UserRole } from "@/lib/enums";

export const SESSION_STORAGE_KEY = "aquasense_session_v1";

export function getDefaultRouteForRole(role: UserRole): string {
  switch (role) {
    case "PLANT_OPERATOR":
      return "/operator";
    case "LAB_TECHNICIAN":
      return "/lab";
    case "WATER_MANAGER":
      return "/manager";
    case "SYSTEM_ADMIN":
      return "/admin";
    default:
      return "/public";
  }
}

export function canRoleAccessPath(role: UserRole, path: string): boolean {
  if (path === "/" || path === "/public" || path.startsWith("/public/")) {
    return true;
  }
  if (path === "/operator" || path.startsWith("/operator/")) {
    return role === "PLANT_OPERATOR" || role === "SYSTEM_ADMIN";
  }
  if (path === "/lab" || path.startsWith("/lab/")) {
    return role === "LAB_TECHNICIAN";
  }
  if (path === "/manager" || path.startsWith("/manager/")) {
    return role === "WATER_MANAGER" || role === "SYSTEM_ADMIN";
  }
  if (path === "/admin" || path.startsWith("/admin/")) {
    return role === "SYSTEM_ADMIN";
  }
  return false;
}

interface SessionContextValue {
  session: AuthSession | null;
  isHydrated: boolean;
  refreshTick: number;
  language: PublicLanguage;
  setLanguage: (lang: PublicLanguage) => void;
  setSession: (next: AuthSession | null) => void;
  logout: () => Promise<void>;
  triggerRefresh: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [language, setLanguage] = useState<PublicLanguage>("EN");

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthSession;
        if (parsed?.sessionToken && parsed?.user) {
          setSessionState(parsed);
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      setIsHydrated(true);
    }
  }, []);

  const setSession = useCallback((next: AuthSession | null) => {
    setSessionState(next);
    try {
      if (next) {
        window.sessionStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify(next),
        );
      } else {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    setRefreshTick((t) => t + 1);
  }, []);

  const logout = useCallback(async () => {
    const token = session?.sessionToken;
    setSessionState(null);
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
  }, [session]);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        session,
        isHydrated,
        refreshTick,
        language,
        setLanguage,
        setSession,
        logout,
        triggerRefresh,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used within a SessionProvider");
  }
  return ctx;
}
