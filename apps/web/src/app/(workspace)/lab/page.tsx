import React, { Suspense } from "react";
import type { Metadata } from "next";
import { LabPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "Lab Technician",
};

export default function LabPage() {
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <LabPageClient />
    </Suspense>
  );
}
