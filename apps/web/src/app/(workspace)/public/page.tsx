import React, { Suspense } from "react";
import type { Metadata } from "next";
import { PublicPageClient } from "@/components/WorkspacePages";

export const metadata: Metadata = {
  title: "Public Water Safety Portal",
};

export default function PublicPortalPage() {
  return (
    <Suspense fallback={<p className="text-xs text-[#525866]">Loading...</p>}>
      <PublicPageClient />
    </Suspense>
  );
}
