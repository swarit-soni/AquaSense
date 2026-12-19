"use client";

import React from "react";
import { AdminView } from "@/components/AdminView";
import { AnalyticsView } from "@/components/AnalyticsView";
import { LabQueueView } from "@/components/LabQueueView";
import { OperatorView } from "@/components/OperatorView";
import { PublicPortalView } from "@/components/PublicPortalView";
import { RoleGuard } from "@/components/RoleGuard";
import { useSession } from "@/components/SessionProvider";
import { UserRole } from "@/lib/enums";

export function PublicPageClient() {
  const { refreshTick } = useSession();
  return <PublicPortalView refreshTick={refreshTick} />;
}

export function PublicStationPageClient({ stationId }: { stationId: string }) {
  const { refreshTick } = useSession();
  return (
    <PublicPortalView
      refreshTick={refreshTick}
      initialStationId={stationId}
    />
  );
}

export function OperatorPageClient() {
  return (
    <RoleGuard
      allowedRoles={[UserRole.PLANT_OPERATOR, UserRole.SYSTEM_ADMIN]}
    >
      {({ token, refreshTick }) => (
        <OperatorView token={token} refreshTick={refreshTick} />
      )}
    </RoleGuard>
  );
}

export function LabPageClient() {
  return (
    <RoleGuard allowedRoles={[UserRole.LAB_TECHNICIAN]}>
      {({ token, refreshTick }) => (
        <LabQueueView token={token} refreshTick={refreshTick} />
      )}
    </RoleGuard>
  );
}

export function ManagerPageClient() {
  return (
    <RoleGuard
      allowedRoles={[UserRole.WATER_MANAGER, UserRole.SYSTEM_ADMIN]}
    >
      {({ token, refreshTick }) => (
        <AnalyticsView token={token} refreshTick={refreshTick} />
      )}
    </RoleGuard>
  );
}

export function AdminPageClient() {
  return (
    <RoleGuard allowedRoles={[UserRole.SYSTEM_ADMIN]}>
      {({ token, refreshTick }) => (
        <AdminView token={token} refreshTick={refreshTick} />
      )}
    </RoleGuard>
  );
}
