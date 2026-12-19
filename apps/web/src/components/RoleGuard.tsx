"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import {
  getDefaultRouteForRole,
  useSession,
} from "@/components/SessionProvider";
import type { UserRole } from "@/lib/enums";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  children: (ctx: { token: string; refreshTick: number }) => React.ReactNode;
}

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { session, isHydrated, refreshTick } = useSession();

  useEffect(() => {
    if (!isHydrated) return;
    if (!session) {
      const qs = searchParams.toString();
      const fullPath = qs ? `${pathname}?${qs}` : pathname;
      router.replace(`/?next=${encodeURIComponent(fullPath)}`);
    }
  }, [isHydrated, session, pathname, searchParams, router]);

  if (!isHydrated || !session) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-xs text-[#525866]">Loading workspace...</p>
      </div>
    );
  }

  if (!allowedRoles.includes(session.user.role)) {
    const defaultRoute = getDefaultRouteForRole(session.user.role);
    return (
      <div className="mx-auto my-12 max-w-md rounded-2xl border border-[#E3E7EB] bg-[#FFFFFF] p-6 text-center shadow-sm">
        <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDE8E6] text-[#BA1A1A]">
          <ShieldAlert className="h-5 w-5" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-[#0A0A0A]">
          Access Restricted
        </h2>
        <p className="mt-1.5 text-xs text-[#525866]">
          Your current role ({session.user.role.replace(/_/g, " ")}) does not
          have permission to view this workspace.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2.5">
          <Link
            href={defaultRoute}
            className="rounded-lg bg-[#006689] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#00506B] transition-colors"
          >
            Go to My Workspace
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors"
          >
            Switch View
          </Link>
        </div>
      </div>
    );
  }

  return <>{children({ token: session.sessionToken, refreshTick })}</>;
}
