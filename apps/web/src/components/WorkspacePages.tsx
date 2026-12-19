"use client";

import React, { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminView } from "@/components/AdminView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { LabQueueView } from "@/components/LabQueueView";
import { OperatorView } from "@/components/OperatorView";
import { PublicPortalView } from "@/components/PublicPortalView";
import { RoleGuard } from "@/components/RoleGuard";
import { useSession } from "@/components/SessionProvider";
import { UserRole } from "@/lib/enums";

function useSectionNavigation(basePath: string) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const section = searchParams.get("section") ?? "home";

  const onSectionChange = useCallback(
    (nextSection: string) => {
      if (nextSection === "home") {
        router.push(basePath);
      } else {
        router.push(`${basePath}?section=${encodeURIComponent(nextSection)}`);
      }
    },
    [router, basePath],
  );

  return { section, onSectionChange };
}

export function PublicPageClient() {
  const { refreshTick, language, setLanguage } = useSession();
  const { section, onSectionChange } = useSectionNavigation("/public");

  return (
    <PublicPortalView
      refreshTick={refreshTick}
      section={section}
      onSectionChange={onSectionChange}
      language={language}
      onLanguageChange={setLanguage}
    />
  );
}

export function PublicStationPageClient({ stationId }: { stationId: string }) {
  const { refreshTick, language, setLanguage } = useSession();
  const { section, onSectionChange } = useSectionNavigation("/public");

  return (
    <PublicPortalView
      refreshTick={refreshTick}
      section={section}
      onSectionChange={onSectionChange}
      language={language}
      onLanguageChange={setLanguage}
      initialStationId={stationId}
    />
  );
}

export function OperatorPageClient() {
  const { section, onSectionChange } = useSectionNavigation("/operator");

  return (
    <RoleGuard
      allowedRoles={[UserRole.PLANT_OPERATOR, UserRole.SYSTEM_ADMIN]}
    >
      {({ token, refreshTick }) => (
        <OperatorView
          token={token}
          refreshTick={refreshTick}
          section={section}
          onSectionChange={onSectionChange}
        />
      )}
    </RoleGuard>
  );
}

export function LabPageClient() {
  const { section, onSectionChange } = useSectionNavigation("/lab");

  return (
    <RoleGuard allowedRoles={[UserRole.LAB_TECHNICIAN]}>
      {({ token, refreshTick }) => (
        <LabQueueView
          token={token}
          refreshTick={refreshTick}
          section={section}
          onSectionChange={onSectionChange}
        />
      )}
    </RoleGuard>
  );
}

export function ManagerPageClient() {
  const { section, onSectionChange } = useSectionNavigation("/manager");

  return (
    <RoleGuard
      allowedRoles={[UserRole.WATER_MANAGER, UserRole.SYSTEM_ADMIN]}
    >
      {({ token, refreshTick }) => (
        <AnalyticsView
          token={token}
          refreshTick={refreshTick}
          section={section}
          onSectionChange={onSectionChange}
        />
      )}
    </RoleGuard>
  );
}

export function AdminPageClient() {
  const { section, onSectionChange } = useSectionNavigation("/admin");

  return (
    <RoleGuard allowedRoles={[UserRole.SYSTEM_ADMIN]}>
      {({ token, refreshTick }) => (
        <AdminView
          token={token}
          refreshTick={refreshTick}
          section={section}
          onSectionChange={onSectionChange}
        />
      )}
    </RoleGuard>
  );
}
