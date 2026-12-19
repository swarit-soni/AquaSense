import React, { Suspense } from "react";
import type { Metadata } from "next";
import { AdminPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "System Admin",
};

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <AdminPageClient />
    </Suspense>
  );
}
