import React, { Suspense } from "react";
import type { Metadata } from "next";
import { OperatorPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "Plant Operator",
};

export default function OperatorPage() {
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <OperatorPageClient />
    </Suspense>
  );
}
