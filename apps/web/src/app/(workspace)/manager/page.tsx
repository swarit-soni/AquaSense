import React, { Suspense } from "react";
import type { Metadata } from "next";
import { ManagerPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "Water Manager",
};

export default function ManagerPage() {
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <ManagerPageClient />
    </Suspense>
  );
}
