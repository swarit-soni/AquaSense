import React from "react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8F8] px-5 text-center text-[#0A0A0A]">
      <img
        src="/aquasense-logo.svg"
        alt="AquaSense"
        className="h-9 w-9 object-contain"
      />
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[#006689]">
        404 — Page Not Found
      </p>
      <h1 className="mt-1 font-display text-xl font-semibold tracking-tight">
        We couldn&apos;t find that route
      </h1>
      <p className="mt-2 max-w-sm text-xs text-[#525866]">
        The workspace or station page you requested doesn&apos;t exist or may
        have moved.
      </p>
      <div className="mt-6 flex items-center gap-2.5">
        <Link
          href="/"
          className="rounded-lg bg-[#006689] px-4 py-2 text-xs font-medium text-[#FFFFFF] hover:bg-[#00506B] transition-colors"
        >
          Select a Role
        </Link>
        <Link
          href="/public"
          className="rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors"
        >
          Public Portal
        </Link>
      </div>
    </div>
  );
}
