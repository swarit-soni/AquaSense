"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ClipboardCheck,
  Cpu,
  Droplets,
  FileCheck2,
  FileText,
  FlaskConical,
  Globe,
  History,
  Home,
  LayoutGrid,
  ListChecks,
  LogOut,
  MapPin,
  NotebookPen,
  Radio,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import type { PublicLanguage } from "./public-i18n";
import {
  DEMO_ACCOUNTS,
  apiFetch,
  type ActiveRoleTab,
  type AuthSession,
  type DemoScenario,
} from "./types";

export interface SidebarNavItem {
  id: string;
  label: Record<PublicLanguage, string>;
  icon: React.ComponentType<{ className?: string }>;
}

export const ROLE_NAV_ITEMS: Record<ActiveRoleTab, SidebarNavItem[]> = {
  PUBLIC: [
    {
      id: "home",
      label: { EN: "Home", HI: "होम", MR: "मुख्यपृष्ठ" },
      icon: Home,
    },
    {
      id: "map",
      label: { EN: "Map", HI: "मानचित्र", MR: "नकाशा" },
      icon: MapPin,
    },
    {
      id: "past-data",
      label: { EN: "Past Data", HI: "पिछला डेटा", MR: "मागील डेटा" },
      icon: History,
    },
    {
      id: "predictions",
      label: { EN: "Predictions", HI: "पूर्वानुमान", MR: "अंदाज" },
      icon: Sparkles,
    },
    {
      id: "recommendations",
      label: { EN: "Recommendations", HI: "सुझाव", MR: "शिफारसी" },
      icon: ShieldCheck,
    },
  ],
  OPERATOR: [
    {
      id: "home",
      label: { EN: "Home", HI: "होम", MR: "मुख्यपृष्ठ" },
      icon: Home,
    },
    {
      id: "parameters",
      label: { EN: "Parameters", HI: "पैरामीटर", MR: "मापदंड" },
      icon: Activity,
    },
    {
      id: "alerts",
      label: { EN: "Alerts", HI: "चेतावनियाँ", MR: "इशारे" },
      icon: AlertTriangle,
    },
    {
      id: "treatment-log",
      label: { EN: "Treatment Log", HI: "उपचार लॉग", MR: "उपचार नोंद" },
      icon: NotebookPen,
    },
  ],
  LAB: [
    {
      id: "home",
      label: { EN: "Home", HI: "होम", MR: "मुख्यपृष्ठ" },
      icon: Home,
    },
    {
      id: "queue",
      label: { EN: "Queue", HI: "कतार", MR: "रांग" },
      icon: ListChecks,
    },
    {
      id: "outcome",
      label: { EN: "Record Outcome", HI: "परिणाम दर्ज करें", MR: "निष्कर्ष नोंदवा" },
      icon: ClipboardCheck,
    },
    {
      id: "completed",
      label: { EN: "Completed Reports", HI: "पूर्ण रिपोर्ट", MR: "पूर्ण अहवाल" },
      icon: FileCheck2,
    },
  ],
  ANALYTICS: [
    {
      id: "home",
      label: { EN: "Home", HI: "होम", MR: "मुख्यपृष्ठ" },
      icon: Home,
    },
    {
      id: "stations",
      label: { EN: "Stations", HI: "स्टेशन", MR: "स्टेशन" },
      icon: Radio,
    },
    {
      id: "trends",
      label: { EN: "Trends", HI: "रुझान", MR: "कल" },
      icon: TrendingUp,
    },
    {
      id: "reports",
      label: { EN: "Reports & Exports", HI: "रिपोर्ट व निर्यात", MR: "अहवाल व निर्यात" },
      icon: FileText,
    },
  ],
  ADMIN: [
    {
      id: "home",
      label: { EN: "Home", HI: "होम", MR: "मुख्यपृष्ठ" },
      icon: Home,
    },
    {
      id: "stations",
      label: { EN: "Stations", HI: "स्टेशन", MR: "स्टेशन" },
      icon: Radio,
    },
    {
      id: "hardware",
      label: { EN: "Hardware", HI: "हार्डवेयर", MR: "हार्डवेअर" },
      icon: Cpu,
    },
    {
      id: "routing",
      label: { EN: "Users & Routing", HI: "उपयोगकर्ता व रूटिंग", MR: "वापरकर्ते व रूटिंग" },
      icon: Users,
    },
  ],
};

const ROLE_WORKSPACE_TITLE: Record<
  ActiveRoleTab,
  Record<PublicLanguage, string>
> = {
  PUBLIC: { EN: "Public Portal", HI: "जन पोर्टल", MR: "सार्वजनिक पोर्टल" },
  OPERATOR: { EN: "Plant Operator", HI: "संयंत्र संचालक", MR: "प्लांट ऑपरेटर" },
  LAB: { EN: "Lab Technician", HI: "लैब तकनीशियन", MR: "लॅब तंत्रज्ञ" },
  ANALYTICS: { EN: "Water Manager", HI: "जल प्रबंधक", MR: "जल व्यवस्थापक" },
  ADMIN: { EN: "System Admin", HI: "सिस्टम एडमिन", MR: "सिस्टम ॲडमिन" },
};

const SHELL_COPY: Record<
  PublicLanguage,
  {
    selectRole: string;
    opening: string;
    publicViewer: string;
    openAccess: string;
    switchRole: string;
    roles: string;
    simulate: string;
    running: string;
    dismiss: string;
  }
> = {
  EN: {
    selectRole: "Select a role to enter",
    opening: "Opening...",
    publicViewer: "Public Viewer",
    openAccess: "Open Access",
    switchRole: "Switch Role",
    roles: "Roles",
    simulate: "Simulate",
    running: "Running...",
    dismiss: "Dismiss",
  },
  HI: {
    selectRole: "प्रवेश करने के लिए भूमिका चुनें",
    opening: "खुल रहा है...",
    publicViewer: "नागरिक दर्शक",
    openAccess: "खुली पहुँच",
    switchRole: "भूमिका बदलें",
    roles: "भूमिकाएँ",
    simulate: "सिमुलेट करें",
    running: "चल रहा है...",
    dismiss: "बंद करें",
  },
  MR: {
    selectRole: "प्रवेश करण्यासाठी भूमिका निवडा",
    opening: "उघडत आहे...",
    publicViewer: "सार्वजनिक दर्शक",
    openAccess: "मुक्त प्रवेश",
    switchRole: "भूमिका बदला",
    roles: "भूमिका",
    simulate: "सिम्युलेट करा",
    running: "सुरू आहे...",
    dismiss: "बंद करा",
  },
};

interface AppShellProps {
  activeTab: ActiveRoleTab;
  activeSection: string;
  onSectionChange: (section: string) => void;
  language: PublicLanguage;
  onLanguageChange: (lang: PublicLanguage) => void;
  session: AuthSession | null;
  showLogin: boolean;
  onOpenLogin: () => void;
  onEnterPublic: () => void;
  onLoginSuccess: (session: AuthSession, targetTab?: ActiveRoleTab) => void;
  onLogout: () => Promise<void>;
  onScenarioTriggered: () => void;
  children: React.ReactNode;
}

const VIEW_CARDS: Array<{
  id: ActiveRoleTab;
  title: Record<PublicLanguage, string>;
  subtitle: Record<PublicLanguage, string>;
  email?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "PUBLIC",
    title: { EN: "Public Portal", HI: "जन पोर्टल", MR: "सार्वजनिक पोर्टल" },
    subtitle: {
      EN: "Station safety & trends",
      HI: "स्टेशन सुरक्षा व रुझान",
      MR: "स्टेशन सुरक्षा व कल",
    },
    icon: Globe,
  },
  {
    id: "OPERATOR",
    title: { EN: "Plant Operator", HI: "संयंत्र संचालक", MR: "प्लांट ऑपरेटर" },
    subtitle: {
      EN: "Live telemetry & alerts",
      HI: "लाइव रीडिंग व चेतावनियाँ",
      MR: "थेट मोजमाप व इशारे",
    },
    email: DEMO_ACCOUNTS[0].email,
    icon: Droplets,
  },
  {
    id: "LAB",
    title: { EN: "Lab Technician", HI: "लैब तकनीशियन", MR: "लॅब तंत्रज्ञ" },
    subtitle: {
      EN: "BIS IS 10500 verification",
      HI: "BIS IS 10500 सत्यापन",
      MR: "BIS IS 10500 पडताळणी",
    },
    email: DEMO_ACCOUNTS[1].email,
    icon: FlaskConical,
  },
  {
    id: "ANALYTICS",
    title: { EN: "Water Manager", HI: "जल प्रबंधक", MR: "जल व्यवस्थापक" },
    subtitle: {
      EN: "Regional risk & escalations",
      HI: "क्षेत्रीय जोखिम व समीक्षा",
      MR: "प्रादेशिक धोका व आढावा",
    },
    email: DEMO_ACCOUNTS[2].email,
    icon: BarChart3,
  },
  {
    id: "ADMIN",
    title: { EN: "System Admin", HI: "सिस्टम एडमिन", MR: "सिस्टम ॲडमिन" },
    subtitle: {
      EN: "Stations & probe faults",
      HI: "स्टेशन व सेंसर रखरखाव",
      MR: "स्टेशन व सेन्सर देखभाल",
    },
    email: DEMO_ACCOUNTS[3].email,
    icon: Settings,
  },
];

const DEMO_SCENARIOS: Array<{ id: DemoScenario; label: string }> = [
  { id: "MONSOON_RUNOFF", label: "Monsoon Runoff" },
  { id: "CHEMICAL_SPIKE", label: "Chemical Spike" },
  { id: "FLATLINED_PROBE", label: "Flatlined Probe" },
  { id: "RESET", label: "Reset Demo" },
];

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function AppShell({
  activeTab,
  activeSection,
  onSectionChange,
  language,
  onLanguageChange,
  session,
  showLogin,
  onOpenLogin,
  onEnterPublic,
  onLoginSuccess,
  onLogout,
  onScenarioTriggered,
  children,
}: AppShellProps) {
  const shellCopy = SHELL_COPY[language];
  const [loadingTab, setLoadingTab] = useState<ActiveRoleTab | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [triggeringScenario, setTriggeringScenario] =
    useState<DemoScenario | null>(null);
  const [scenarioNotice, setScenarioNotice] = useState<string | null>(null);

  async function handleSelectViewCard(card: (typeof VIEW_CARDS)[number]) {
    if (!card.email) {
      onEnterPublic();
      return;
    }
    setLoadingTab(card.id);
    setLoginError(null);
    try {
      const result = await apiFetch<AuthSession>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: card.email, password: "aquasense123" }),
      });
      onLoginSuccess(result, card.id);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Failed to sign in");
    } finally {
      setLoadingTab(null);
    }
  }

  async function handleTriggerScenario(scenario: DemoScenario) {
    setTriggeringScenario(scenario);
    setScenarioNotice(null);
    try {
      const res = await apiFetch<{ message?: string; summary?: string }>(
        "/api/v1/demo/trigger",
        {
          method: "POST",
          body: JSON.stringify({ scenario }),
        },
        session?.sessionToken,
      );
      setScenarioNotice(
        res.message ||
          res.summary ||
          `Applied ${scenario.replace(/_/g, " ").toLowerCase()}.`,
      );
      setDemoMenuOpen(false);
      onScenarioTriggered();
    } catch (err) {
      setScenarioNotice(
        err instanceof Error ? err.message : "Failed to run scenario",
      );
    } finally {
      setTriggeringScenario(null);
    }
  }

  // -------------------------------------------------------------------------
  // 5-Card Prototype View Selector (bigger iconmark + primary gradient cloud)
  // -------------------------------------------------------------------------
  if (showLogin) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F7F8F8] px-5 py-12 text-[#0A0A0A]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <div className="h-[440px] w-[780px] rounded-full bg-gradient-to-tr from-[#006689]/30 via-[#009FE3]/25 to-[#C2E8FF]/60 blur-3xl" />
          <div className="absolute -translate-x-44 translate-y-16 h-[280px] w-[420px] rounded-full bg-[#006689]/20 blur-3xl" />
          <div className="absolute translate-x-44 -translate-y-16 h-[260px] w-[400px] rounded-full bg-[#00B4D8]/25 blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-5xl">
          <div className="mb-10 flex flex-col items-center text-center">
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense"
              className="h-16 w-16 object-contain"
            />
            <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#0A0A0A]">
              AquaSense
            </h1>
            <p className="mt-1 text-xs text-[#525866]">
              {shellCopy.selectRole}
            </p>
            <div className="mt-3 inline-flex rounded-lg border border-[#E3E7EB] bg-[#FFFFFF]/90 p-0.5">
              {(
                [
                  { code: "EN", label: "EN" },
                  { code: "HI", label: "हिन्दी" },
                  { code: "MR", label: "मराठी" },
                ] as const
              ).map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onLanguageChange(lang.code)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    language === lang.code
                      ? "bg-[#006689] text-[#FFFFFF]"
                      : "text-[#525866] hover:text-[#0A0A0A]"
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            {VIEW_CARDS.map((card) => {
              const Icon = card.icon;
              const isBusy = loadingTab === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  disabled={loadingTab !== null}
                  onClick={() => void handleSelectViewCard(card)}
                  className="group flex flex-col items-start rounded-2xl border border-[#E3E7EB]/90 bg-[#FFFFFF]/95 p-5 text-left shadow-sm backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-[#006689] cursor-pointer disabled:opacity-60"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#E3F3FC] text-[#006689] transition-colors group-hover:bg-[#006689] group-hover:text-[#FFFFFF]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="mt-4 text-sm font-semibold text-[#0A0A0A]">
                    {isBusy ? shellCopy.opening : card.title[language]}
                  </span>
                  <span className="mt-1 text-xs text-[#525866]">
                    {card.subtitle[language]}
                  </span>
                </button>
              );
            })}
          </div>

          {loginError && (
            <p className="mx-auto mt-4 max-w-md rounded-lg bg-[#FDE8E6] px-3.5 py-2 text-center text-xs font-medium text-[#7F1D1D]">
              {loginError}
            </p>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Per-View Sidebar AppShell (No top header, profile pinned to bottom)
  // -------------------------------------------------------------------------
  const navItems = ROLE_NAV_ITEMS[activeTab];
  const workspaceTitle = ROLE_WORKSPACE_TITLE[activeTab][language];
  const profileName =
    activeTab === "PUBLIC"
      ? shellCopy.publicViewer
      : (session?.user.fullName ?? workspaceTitle);
  const profileSub =
    activeTab === "PUBLIC" ? shellCopy.openAccess : workspaceTitle;

  return (
    <div className="flex min-h-screen bg-[#F7F8F8] text-[#0A0A0A]">
      {/* Role-Specific Left Sidebar (Desktop) */}
      <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-[#E3E7EB] bg-[#FFFFFF] px-3 py-5 md:flex md:sticky md:top-0 md:h-screen">
        <div>
          <button
            type="button"
            onClick={onOpenLogin}
            className="flex items-center gap-2.5 px-2.5 text-left cursor-pointer"
          >
            <img
              src="/aquasense-logo.svg"
              alt="AquaSense"
              className="h-7 w-7 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold leading-tight tracking-tight text-[#0A0A0A]">
                AquaSense
              </p>
              <p className="truncate text-[11px] text-[#525866]">
                {workspaceTitle}
              </p>
            </div>
          </button>

          <nav aria-label={workspaceTitle} className="mt-7 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSectionChange(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#E3F3FC] text-[#001E2B]"
                      : "text-[#525866] hover:bg-[#F2F4F6] hover:text-[#0A0A0A]"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-[#006689]" : "text-[#525866]"
                    }`}
                  />
                  <span className="truncate">{item.label[language]}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Profile View + Switch View + Simulate */}
        <div className="relative border-t border-[#E3E7EB] pt-3.5">
          {demoMenuOpen && (
            <div className="absolute bottom-24 left-0 right-0 z-40 rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] p-1 shadow-sm">
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#525866]">
                {shellCopy.simulate}
              </p>
              {DEMO_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  disabled={triggeringScenario !== null}
                  onClick={() => void handleTriggerScenario(sc.id)}
                  className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {triggeringScenario === sc.id
                      ? shellCopy.running
                      : sc.label}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2.5 px-1.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#E3F3FC] text-[11px] font-semibold text-[#006689]">
              {getInitials(profileName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#0A0A0A]">
                {profileName}
              </p>
              <p className="truncate text-[11px] text-[#525866]">{profileSub}</p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenLogin}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] px-2.5 py-1.5 text-[11px] font-medium text-[#0A0A0A] hover:bg-[#F2F4F6] transition-colors cursor-pointer"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#525866]" />
              {shellCopy.switchRole}
            </button>

            <button
              type="button"
              onClick={() => setDemoMenuOpen((o) => !o)}
              title="Simulate scenario"
              aria-label="Simulate scenario"
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                demoMenuOpen
                  ? "border-[#006689] bg-[#E3F3FC] text-[#001E2B]"
                  : "border-[#E3E7EB] bg-[#F7F8F8] text-[#525866] hover:text-[#0A0A0A]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            {session && activeTab !== "PUBLIC" && (
              <button
                type="button"
                onClick={() => void onLogout()}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#E3E7EB] bg-[#F7F8F8] text-[#525866] hover:text-[#BA1A1A] transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Fluid Main Workspace */}
      <div className="min-w-0 flex-1 pb-20 md:pb-0">
        <main className="mx-auto w-full max-w-[1440px] px-5 py-6 sm:px-8">
          {scenarioNotice && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-[#E3E7EB] bg-[#FFFFFF] px-3.5 py-2 text-xs text-[#0A0A0A]">
              <span>{scenarioNotice}</span>
              <button
                type="button"
                onClick={() => setScenarioNotice(null)}
                className="text-[#525866] hover:text-[#0A0A0A] cursor-pointer"
              >
                {shellCopy.dismiss}
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav Bar (no top header) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#E3E7EB] bg-[#FFFFFF] px-2 py-2 md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSectionChange(item.id)}
              className={`flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium cursor-pointer ${
                isActive ? "text-[#006689]" : "text-[#525866]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label[language]}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenLogin}
          className="flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium text-[#525866] cursor-pointer"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>{shellCopy.roles}</span>
        </button>
      </nav>
    </div>
  );
}
