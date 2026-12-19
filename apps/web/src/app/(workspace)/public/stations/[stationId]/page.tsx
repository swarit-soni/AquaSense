import React, { Suspense } from "react";
import type { Metadata } from "next";
import { PublicStationPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "Station Water Safety",
};

export default async function PublicStationDetailPage({
  params,
}: {
  params: Promise<{ stationId: string }>;
}) {
  const { stationId } = await params;
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <PublicStationPageClient stationId={decodeURIComponent(stationId)} />
    </Suspense>
  );
}
