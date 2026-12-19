import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

export default function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F7F8F8]">
          <p className="text-xs text-[#525866]">Loading workspace...</p>
        </div>
      }
    >
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
