import React, { Suspense } from "react";
import { RoleSelectorView } from "@/components/RoleSelectorView";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F7F8F8]">
          <p className="text-xs text-[#525866]">Loading AquaSense...</p>
        </div>
      }
    >
      <RoleSelectorView />
    </Suspense>
  );
}
