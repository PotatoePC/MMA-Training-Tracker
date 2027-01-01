"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { toast } from "sonner";
import { Cloud, Loader2, User as UserIcon } from "lucide-react";
import { useSessions } from "@/hooks/useSessions";
import { useAuth } from "@/context/AuthContext";
import { addMonths, subMonths, toDateKey } from "@/lib/calendar";
import { instantiateTemplate } from "@/lib/templates";
import type {
  SessionType,
  StrengthSessionData,
  TrainingSession,
  UserProfile,
  WorkoutTemplate,
} from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import { SplashScreen } from "./SplashScreen";
import { OnboardingFlow } from "./OnboardingFlow";
import { SettingsSheet } from "./SettingsSheet";
import { LiquidTabBar, type RoundTab } from "./LiquidTabBar";
import { SummaryView } from "./SummaryView";
import { WorkoutHubView } from "./WorkoutHubView";
import { CalendarMonth } from "./CalendarMonth";
import { Analytics } from "./Analytics";
import { DayDrawer } from "./DayDrawer";
import { AuthModal } from "./AuthModal";

interface DrawerLaunchState {
  view: SessionType;
  strengthData?: StrengthSessionData;
}

function ProfileAvatarButton({
  displayName,
  onClick,
}: {
  displayName: string;
  onClick: () => void;
}) {
  const initial = displayName.trim().charAt(0).toUpperCase();

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open profile and settings"
      className="liquid-glass-btn h-10 w-10 shrink-0 font-display text-sm font-bold text-[var(--ink-primary)]"
    >
      {initial ? initial : <UserIcon className="h-[18px] w-[18px]" />}
    </button>
  );
}

function SyncPill({ syncStatus }: { syncStatus: "synced" | "syncing" | "guest" }) {
  if (syncStatus === "syncing") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--lime-active)] ring-1 ring-[var(--lime-active)]/20">
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        Syncing
      </span>
    );
  }
  if (syncStatus === "synced") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] font-medium text-[#1ab8ff] ring-1 ring-[#1ab8ff]/20">
        <Cloud className="h-2.5 w-2.5" />
        Synced
      </span>
    );
  }
  return null;
}

function BootLoader() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)]"
      role="status"
      aria-label="Loading Round"
    >
      <div className="round-splash-pulse">
        <svg
          width="64"
          height="64"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          <g transform="rotate(-90 32 32)">
            <circle
              cx="32"
              cy="32"
              r="26"
              stroke="rgba(250, 17, 79, 0.18)"
              strokeWidth="6"
            />
            <circle
              cx="32"
              cy="32"
              r="26"
              stroke="#fa114f"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="163.36"
              strokeDashoffset="52"
            />
            <circle
              cx="32"
              cy="32"
              r="18"
              stroke="rgba(168, 240, 20, 0.18)"
              strokeWidth="6"
            />
            <circle
              cx="32"
              cy="32"
              r="18"
              stroke="#a8f014"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="113.1"
              strokeDashoffset="44"
            />
            <circle
              cx="32"
              cy="32"
              r="10"
              stroke="rgba(30, 234, 239, 0.18)"
              strokeWidth="6"
            />
            <circle
              cx="32"
              cy="32"
              r="10"
              stroke="#1eeaef"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="62.83"
              strokeDashoffset="28"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}

export function AppShell() {
  const {
    sessions,
    customExercises,
    customCardioTypes,
    isometricExercises,
    templates,
    profile,
    ready,
    syncStatus,
    syncNow,
    upsertSession,
    deleteSession,
    saveTemplate,
    deleteTemplate,
    markTemplateUsed,
    updateProfile,
    importSessions,
    reset,
  } = useSessions();

  const { user } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [activeTab, setActiveTab] = useState<RoundTab>("summary");

  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [drawerLaunchState, setDrawerLaunchState] =
    useState<DrawerLaunchState | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("strava");
    if (
      status !== "connected" &&
      status !== "error" &&
      status !== "not_configured"
    ) {
      return;
    }

    url.searchParams.delete("strava");
    const cleanedUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", cleanedUrl);

    if (status === "connected") {
      toast.success(
        "Strava connected. Open any day and choose Cardio to import activities."
      );
    } else if (status === "error") {
      toast.error(
        "Strava connection failed or was canceled. Try connecting again."
      );
    } else {
      toast.info(
        "Strava is not configured yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to enable imports."
      );
    }
  }, []);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const onPrevMonth = useCallback(() => {
    setViewDate((d) => subMonths(d, 1));
  }, []);

  const onNextMonth = useCallback(() => {
    setViewDate((d) => addMonths(d, 1));
  }, []);

  const onToday = useCallback(() => {
    const now = new Date();
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setDrawerLaunchState(null);
    setSelectedDate(toDateKey(now));
  }, []);

  const handleSelectDate = useCallback((dateKey: string) => {
    setDrawerLaunchState(null);
    setSelectedDate(dateKey);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setSelectedDate(null);
    setDrawerLaunchState(null);
  }, []);

  const handleLaunchSession = useCallback((type: SessionType) => {
    const now = new Date();
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setDrawerLaunchState({ view: type });
    setSelectedDate(toDateKey(now));
  }, []);

  const handleLaunchTemplate = useCallback(
    (template: WorkoutTemplate) => {
      void markTemplateUsed(template.id);
      const instantiated = instantiateTemplate(template, customExercises);
      const now = new Date();
      setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
      setDrawerLaunchState({
        view: "strength",
        strengthData: instantiated,
      });
      setSelectedDate(toDateKey(now));
    },
    [customExercises, markTemplateUsed]
  );

  const handleImportStrava = useCallback(
    async (imported: TrainingSession[]): Promise<void> => {
      await importSessions(imported);
    },
    [importSessions]
  );

  const handleCompleteOnboarding = useCallback(
    (nextProfile: UserProfile) => {
      void updateProfile({ ...nextProfile, onboardingCompleted: true });
      setShowOnboarding(false);
    },
    [updateProfile]
  );

  const handleSaveProfile = useCallback(
    (nextProfile: UserProfile) => {
      void updateProfile(nextProfile);
    },
    [updateProfile]
  );

  const handleSyncNow = useCallback(async () => {
    const ok = await syncNow();
    if (ok) {
      toast.success("Synced with cloud.");
    } else {
      toast.error("Could not reach cloud — data is safely saved locally.");
    }
    return ok;
  }, [syncNow]);

  const handleResetData = useCallback(() => {
    void reset();
    toast.success("Training log cleared.");
  }, [reset]);

  if (!ready) {
    return <BootLoader />;
  }

  const needsOnboarding = !profile.onboardingCompleted || showOnboarding;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Subtle ambient top radial glow matching Round's dark obsidian feel */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[420px]"
        style={{
          background:
            "radial-gradient(60% 55% at 50% -10%, rgba(168, 240, 20, 0.08) 0%, rgba(30, 234, 239, 0.04) 38%, rgba(250, 17, 79, 0.025) 62%, rgba(6, 8, 12, 0) 100%)",
        }}
      />

      {!showSplash && needsOnboarding ? (
        <OnboardingFlow
          initialProfile={profile}
          onComplete={handleCompleteOnboarding}
          onOpenAuth={() => setAuthModalOpen(true)}
          userEmail={user?.email ?? null}
        />
      ) : (
        <>
          <main className="relative z-10 mx-auto w-full max-w-[520px] px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-5 lg:max-w-5xl lg:px-8 lg:pt-8">
            <AnimatePresence mode="wait">
              <m.div
                key={activeTab}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              >
                {activeTab === "summary" && (
                  <SummaryView
                    profile={profile}
                    sessions={sessions}
                    templates={templates}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onOpenTab={setActiveTab}
                    onSelectDate={handleSelectDate}
                    onLaunchSession={handleLaunchSession}
                    onLaunchTemplate={handleLaunchTemplate}
                  />
                )}

                {activeTab === "workout" && (
                  <WorkoutHubView
                    displayName={profile.displayName}
                    templates={templates}
                    customExercises={customExercises}
                    isometricExercises={isometricExercises}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onQuickStart={handleLaunchSession}
                    onLaunchTemplate={handleLaunchTemplate}
                    onSaveTemplate={saveTemplate}
                    onDeleteTemplate={deleteTemplate}
                  />
                )}

                {activeTab === "calendar" && (
                  <div className="space-y-4">
                    <header className="flex items-end justify-between px-0.5">
                      <div>
                        <div className="mb-1 flex items-center gap-2">
                          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                            Training Log
                          </span>
                          <SyncPill syncStatus={syncStatus} />
                        </div>
                        <h1 className="font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[var(--ink-primary)]">
                          Calendar
                        </h1>
                      </div>
                      <ProfileAvatarButton
                        displayName={profile.displayName}
                        onClick={() => setSettingsOpen(true)}
                      />
                    </header>

                    <CalendarMonth
                      year={year}
                      month={month}
                      sessions={sessions}
                      selectedDate={selectedDate}
                      onSelectDate={handleSelectDate}
                      onPrevMonth={onPrevMonth}
                      onNextMonth={onNextMonth}
                      onToday={onToday}
                    />

                    <RecentJournals
                      sessions={sessions}
                      onSelectDate={handleSelectDate}
                    />
                  </div>
                )}

                {activeTab === "trends" && (
                  <div className="space-y-4">
                    <header className="flex items-end justify-between px-0.5">
                      <div>
                        <div className="mb-1 flex items-center gap-2">
                          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                            Progress
                          </span>
                          <SyncPill syncStatus={syncStatus} />
                        </div>
                        <h1 className="font-display text-[32px] font-extrabold leading-[1.08] tracking-[-0.03em] text-[var(--ink-primary)]">
                          Trends
                        </h1>
                      </div>
                      <ProfileAvatarButton
                        displayName={profile.displayName}
                        onClick={() => setSettingsOpen(true)}
                      />
                    </header>

                    <Analytics sessions={sessions} />
                  </div>
                )}
              </m.div>
            </AnimatePresence>
          </main>

          <LiquidTabBar activeTab={activeTab} onChange={setActiveTab} />

          <SettingsSheet
            isOpen={settingsOpen}
            profile={profile}
            userEmail={user?.email ?? null}
            syncStatus={syncStatus}
            onClose={() => setSettingsOpen(false)}
            onSaveProfile={handleSaveProfile}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSyncNow={handleSyncNow}
            onReplayOnboarding={() => {
              setSettingsOpen(false);
              setShowOnboarding(true);
            }}
            onResetData={handleResetData}
          />

          {selectedDate && (
            <DayDrawer
              dateKey={selectedDate}
              sessions={sessions}
              customExercises={customExercises}
              customCardioTypes={customCardioTypes}
              isometricExercises={isometricExercises}
              templates={templates}
              initialView={drawerLaunchState?.view}
              initialStrengthData={drawerLaunchState?.strengthData ?? null}
              onClose={handleCloseDrawer}
              onUpsert={upsertSession}
              onDelete={deleteSession}
              onSaveTemplate={saveTemplate}
              onMarkTemplateUsed={markTemplateUsed}
              onImportStrava={handleImportStrava}
            />
          )}
        </>
      )}

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
    </div>
  );
}

function RecentJournals({
  sessions,
  onSelectDate,
}: {
  sessions: TrainingSession[];
  onSelectDate: (dateKey: string) => void;
}) {
  const combat = sessions
    .filter((s) => s.type === "grappling" || s.type === "striking")
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  if (!combat.length) return null;

  return (
    <section className="squircle-card p-5">
      <h3 className="font-display mb-3 text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
        Recent Combat Journals
      </h3>
      <div className="space-y-2.5">
        {combat.map((s) => {
          const colors = SESSION_COLORS[s.type];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectDate(s.date)}
              className="w-full rounded-[20px] bg-[var(--bg-elevated)]/80 p-3.5 text-left transition hover:bg-[var(--bg-hover)]/75 active:scale-[0.99]"
              style={{ borderLeftWidth: 3, borderLeftColor: colors.hex }}
            >
              <div className="mb-1 flex items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold tracking-[0.01em]"
                  style={{ color: colors.hex }}
                >
                  {colors.label}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                  {s.date}
                </span>
              </div>
              <p className="line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                {s.combat?.learned || "No notes"}
              </p>
              <p className="mt-1.5 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                Felt {s.combat?.feltRating}/10
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
