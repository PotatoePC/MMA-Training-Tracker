"use client";

import { useEffect, useRef, useState } from "react";
import { X, Plus, LayoutTemplate, Timer, ChevronRight } from "lucide-react";
import type {
  CardioSessionData,
  CombatSessionData,
  SessionType,
  StrengthSessionData,
  TrainingSession,
  WorkoutTemplate,
} from "@/lib/types";
import { SESSION_COLORS } from "@/lib/types";
import { formatDayLabel } from "@/lib/calendar";
import { generateId } from "@/lib/formulas";
import { createTemplateFromSession, instantiateTemplate } from "@/lib/templates";
import { StrengthForm } from "./StrengthForm";
import { CardioForm } from "./CardioForm";
import { CombatForm } from "./CombatForm";
import { SessionDetail } from "./SessionDetail";

interface DayDrawerProps {
  dateKey: string;
  sessions: TrainingSession[];
  customExercises: string[];
  customCardioTypes: string[];
  isometricExercises?: string[];
  templates?: WorkoutTemplate[];
  initialView?: "list" | "pick" | SessionType;
  initialStrengthData?: StrengthSessionData | null;
  onClose: () => void;
  onUpsert: (session: TrainingSession, options?: { debounceCloud?: boolean }) => void;
  onDelete: (id: string) => void;
  onSaveTemplate?: (template: WorkoutTemplate) => void;
  onMarkTemplateUsed?: (id: string) => void;
  onImportStrava?: (sessions: TrainingSession[]) => Promise<void> | void;
}

type View = "list" | "pick" | SessionType;
type SaveState = "idle" | "saving" | "saved";

export function DayDrawer({
  dateKey,
  sessions,
  customExercises,
  customCardioTypes,
  isometricExercises = [],
  templates = [],
  initialView,
  initialStrengthData = null,
  onClose,
  onUpsert,
  onDelete,
  onSaveTemplate,
  onMarkTemplateUsed,
  onImportStrava,
}: DayDrawerProps) {
  const hasInitialTemplateData = Boolean(
    initialStrengthData && initialStrengthData.exercises.length > 0
  );

  const [view, setView] = useState<View>(() => {
    if (initialView) return initialView;
    if (initialStrengthData) return "strength";
    return "list";
  });

  const [initialLaunchMeta] = useState(() =>
    hasInitialTemplateData
      ? { id: generateId(), createdAt: new Date().toISOString() }
      : null
  );

  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialLaunchMeta?.id ?? null
  );
  const [activeCreatedAt, setActiveCreatedAt] = useState<string | null>(
    initialLaunchMeta?.createdAt ?? null
  );
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [editingStrength, setEditingStrength] = useState<
    StrengthSessionData | undefined
  >(initialStrengthData ?? undefined);
  const [editingCardio, setEditingCardio] = useState<
    CardioSessionData | undefined
  >(undefined);
  const [editingCombat, setEditingCombat] = useState<
    CombatSessionData | undefined
  >(undefined);
  const [saveState, setSaveState] = useState<SaveState>(
    hasInitialTemplateData ? "saved" : "idle"
  );

  // Refs keep rapid auto-saves synchronized with stable IDs
  const activeIdRef = useRef<string | null>(initialLaunchMeta?.id ?? null);
  const activeCreatedAtRef = useRef<string | null>(
    initialLaunchMeta?.createdAt ?? null
  );
  const hasPersistedActiveRef = useRef<boolean>(hasInitialTemplateData);
  const saveTimerRef = useRef<number | null>(null);
  const didLaunchInitialRef = useRef(false);

  useEffect(() => {
    if (
      hasInitialTemplateData &&
      initialStrengthData &&
      initialLaunchMeta &&
      !didLaunchInitialRef.current
    ) {
      didLaunchInitialRef.current = true;
      onUpsert(
        {
          id: initialLaunchMeta.id,
          date: dateKey,
          type: "strength",
          createdAt: initialLaunchMeta.createdAt,
          updatedAt: initialLaunchMeta.createdAt,
          strength: initialStrengthData,
        },
        { debounceCloud: true }
      );
    }
  }, [
    dateKey,
    hasInitialTemplateData,
    initialLaunchMeta,
    initialStrengthData,
    onUpsert,
  ]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const [y, m, d] = dateKey.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  const daySessions = sessions.filter((s) => s.date === dateKey);

  const clearSaveTimer = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };

  const resetActiveSession = () => {
    clearSaveTimer();
    activeIdRef.current = null;
    activeCreatedAtRef.current = null;
    hasPersistedActiveRef.current = false;
    setActiveSessionId(null);
    setActiveCreatedAt(null);
    setIsEditingExisting(false);
    setEditingStrength(undefined);
    setEditingCardio(undefined);
    setEditingCombat(undefined);
    setSaveState("idle");
  };

  const ensureActiveMeta = () => {
    if (!activeIdRef.current) {
      const id = generateId();
      const createdAt = new Date().toISOString();
      activeIdRef.current = id;
      activeCreatedAtRef.current = createdAt;
      setActiveSessionId(id);
      setActiveCreatedAt(createdAt);
      return { id, createdAt };
    }
    const createdAt = activeCreatedAtRef.current ?? new Date().toISOString();
    activeCreatedAtRef.current = createdAt;
    return { id: activeIdRef.current, createdAt };
  };

  const markSavingThenSaved = () => {
    clearSaveTimer();
    setSaveState("saving");
    saveTimerRef.current = window.setTimeout(() => {
      setSaveState("saved");
      saveTimerRef.current = null;
    }, 220);
  };

  const startNewSession = (
    type: SessionType,
    strengthPreset?: StrengthSessionData
  ) => {
    clearSaveTimer();
    const id = generateId();
    const createdAt = new Date().toISOString();
    activeIdRef.current = id;
    activeCreatedAtRef.current = createdAt;
    setActiveSessionId(id);
    setActiveCreatedAt(createdAt);
    setIsEditingExisting(false);
    setEditingCardio(undefined);
    setEditingCombat(undefined);
    setEditingStrength(strengthPreset);

    if (type === "strength" && strengthPreset?.exercises?.length) {
      hasPersistedActiveRef.current = true;
      onUpsert(
        {
          id,
          date: dateKey,
          type: "strength",
          createdAt,
          updatedAt: createdAt,
          strength: strengthPreset,
        },
        { debounceCloud: true }
      );
      setSaveState("saved");
    } else {
      hasPersistedActiveRef.current = false;
      setSaveState("idle");
    }

    setView(type);
  };

  const handleEditSession = (session: TrainingSession) => {
    clearSaveTimer();
    activeIdRef.current = session.id;
    activeCreatedAtRef.current = session.createdAt;
    hasPersistedActiveRef.current = true;
    setActiveSessionId(session.id);
    setActiveCreatedAt(session.createdAt);
    setIsEditingExisting(true);
    setEditingStrength(session.strength);
    setEditingCardio(session.cardio);
    setEditingCombat(session.combat);
    setSaveState("saved");
    setView(session.type);
  };

  const handleLaunchTemplate = (template: WorkoutTemplate) => {
    const data = instantiateTemplate(template, customExercises);
    onMarkTemplateUsed?.(template.id);
    startNewSession("strength", data);
  };

  const autoSaveSession = (
    type: SessionType,
    payload:
      | { strength: StrengthSessionData }
      | { cardio: CardioSessionData }
      | { combat: CombatSessionData }
  ) => {
    const { id, createdAt } = ensureActiveMeta();
    const now = new Date().toISOString();
    hasPersistedActiveRef.current = true;
    onUpsert(
      {
        id,
        date: dateKey,
        type,
        createdAt,
        updatedAt: now,
        ...payload,
      },
      { debounceCloud: true }
    );
    markSavingThenSaved();
  };

  const finalizeSession = (
    type: SessionType,
    payload:
      | { strength: StrengthSessionData }
      | { cardio: CardioSessionData }
      | { combat: CombatSessionData }
  ) => {
    clearSaveTimer();
    const { id, createdAt } = ensureActiveMeta();
    const now = new Date().toISOString();
    onUpsert(
      {
        id,
        date: dateKey,
        type,
        createdAt,
        updatedAt: now,
        ...payload,
      },
      { debounceCloud: false }
    );
    resetActiveSession();
    setView("list");
  };

  const handleDiscardActive = () => {
    const idToDelete = activeIdRef.current;
    const wasPersisted = hasPersistedActiveRef.current;
    resetActiveSession();
    if (wasPersisted && idToDelete) {
      onDelete(idToDelete);
    }
    setView("list");
  };

  const handleCancelForm = () => {
    const wasPersisted = hasPersistedActiveRef.current;
    const wasEditing = isEditingExisting;
    resetActiveSession();
    setView(wasPersisted || wasEditing ? "list" : "pick");
  };

  const handleSaveAsTemplate = (name: string, data: StrengthSessionData) => {
    if (!onSaveTemplate) return;
    const template = createTemplateFromSession(name, data);
    onSaveTemplate(template);
  };

  const presets: { type: SessionType; desc: string }[] = [
    { type: "strength", desc: "Weights · sets · isometrics" },
    { type: "cardio", desc: "Run · bike · duration" },
    { type: "grappling", desc: "BJJ · wrestling journal" },
    { type: "striking", desc: "Boxing · Muay Thai journal" },
  ];

  const headerSubtitle =
    view === "list"
      ? "Day detail"
      : view === "pick"
        ? "Add session"
        : isEditingExisting
          ? `Edit ${SESSION_COLORS[view].label}`
          : SESSION_COLORS[view].label;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-[#05070b]/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden
      />

      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-[var(--bg-surface)] shadow-2xl ring-1 ring-[var(--line-subtle)]">
        <div className="flex items-center justify-between border-b border-[var(--line-subtle)] px-5 py-4">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
              {headerSubtitle}
            </p>
            <h2 className="font-display text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
              {formatDayLabel(dateObj)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {view === "list" && (
            <div className="space-y-4">
              {daySessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--line-subtle)] py-12 text-center">
                  <p className="text-sm text-[var(--ink-secondary)]">
                    No sessions logged this day
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Tap below to add your first entry
                  </p>
                </div>
              ) : (
                daySessions.map((s) => (
                  <SessionDetail
                    key={s.id}
                    session={s}
                    onEdit={handleEditSession}
                    onDelete={(id) => {
                      onDelete(id);
                    }}
                  />
                ))
              )}
            </div>
          )}

          {view === "pick" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3">
                <p className="mb-1 text-sm text-[var(--ink-secondary)]">
                  Choose a session type
                </p>
                {presets.map(({ type, desc }) => {
                  const c = SESSION_COLORS[type];
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => startNewSession(type)}
                      className="flex items-center gap-4 rounded-2xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] p-4 text-left shadow-sm transition hover:bg-[var(--bg-hover)] hover:shadow-md"
                      style={{ borderLeftWidth: 4, borderLeftColor: c.hex }}
                    >
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold text-[var(--accent-ink)]"
                        style={{ backgroundColor: c.hex }}
                      >
                        {c.label[0]}
                      </span>
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">{c.label}</p>
                        <p className="text-xs text-[var(--ink-muted)]">{desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {templates.length > 0 && (
                <div className="space-y-2.5 border-t border-[var(--line-subtle)] pt-4">
                  <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                    <LayoutTemplate className="h-3.5 w-3.5 text-sky-400" />
                    <span>Start from Template</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {templates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleLaunchTemplate(tpl)}
                        className="group flex items-center justify-between gap-3 rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/90 px-3.5 py-3 text-left transition hover:border-sky-500/40 hover:bg-[var(--bg-hover)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                              {tpl.name}
                            </p>
                            <span className="shrink-0 text-[11px] tabular-nums text-[var(--ink-muted)]">
                              {tpl.exercises.length}{" "}
                              {tpl.exercises.length === 1
                                ? "exercise"
                                : "exercises"}
                            </span>
                          </div>
                          {tpl.exercises.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {tpl.exercises.slice(0, 4).map((ex) => {
                                const isIso = ex.mode === "isometric";
                                return (
                                  <span
                                    key={ex.id}
                                    className={[
                                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                      isIso
                                        ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
                                        : "border-sky-500/25 bg-sky-500/10 text-sky-300",
                                    ].join(" ")}
                                  >
                                    {isIso && <Timer className="h-2.5 w-2.5" />}
                                    <span className="max-w-[110px] truncate">
                                      {ex.name}
                                    </span>
                                  </span>
                                );
                              })}
                              {tpl.exercises.length > 4 && (
                                <span className="rounded-full bg-[var(--bg-hover)] px-2 py-0.5 text-[10px] tabular-nums text-[var(--ink-secondary)]">
                                  +{tpl.exercises.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)] transition group-hover:translate-x-0.5 group-hover:text-sky-400" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setView("list")}
                className="text-sm text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
              >
                ← Back to day
              </button>
            </div>
          )}

          {view === "strength" && (
            <StrengthForm
              key={`${activeSessionId ?? "new-strength"}-${activeCreatedAt ?? ""}`}
              customExercises={customExercises}
              isometricExercises={isometricExercises}
              sessions={sessions}
              dateKey={dateKey}
              excludeSessionId={activeSessionId ?? undefined}
              initial={editingStrength}
              saveState={saveState}
              onAutoSave={(data) => autoSaveSession("strength", { strength: data })}
              onSaveAsTemplate={onSaveTemplate ? handleSaveAsTemplate : undefined}
              onSubmit={(data) => finalizeSession("strength", { strength: data })}
              onCancel={handleCancelForm}
              onDiscard={handleDiscardActive}
            />
          )}

          {view === "cardio" && (
            <CardioForm
              key={`${activeSessionId ?? "new-cardio"}-${activeCreatedAt ?? ""}`}
              customCardioTypes={customCardioTypes}
              initial={editingCardio}
              saveState={saveState}
              onAutoSave={(data) => autoSaveSession("cardio", { cardio: data })}
              onSubmit={(data) => finalizeSession("cardio", { cardio: data })}
              onCancel={handleCancelForm}
              onDiscard={handleDiscardActive}
              onImportStrava={onImportStrava}
            />
          )}

          {view === "grappling" && (
            <CombatForm
              key={`${activeSessionId ?? "new-grappling"}-${activeCreatedAt ?? ""}`}
              type="grappling"
              initial={editingCombat}
              saveState={saveState}
              onAutoSave={(data) => autoSaveSession("grappling", { combat: data })}
              onSubmit={(data) => finalizeSession("grappling", { combat: data })}
              onCancel={handleCancelForm}
              onDiscard={handleDiscardActive}
            />
          )}

          {view === "striking" && (
            <CombatForm
              key={`${activeSessionId ?? "new-striking"}-${activeCreatedAt ?? ""}`}
              type="striking"
              initial={editingCombat}
              saveState={saveState}
              onAutoSave={(data) => autoSaveSession("striking", { combat: data })}
              onSubmit={(data) => finalizeSession("striking", { combat: data })}
              onCancel={handleCancelForm}
              onDiscard={handleDiscardActive}
            />
          )}
        </div>

        {view === "list" && (
          <div className="border-t border-[var(--line-subtle)] p-4">
            <button
              type="button"
              onClick={() => setView("pick")}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-sm transition hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-4 w-4" />
              Add Session
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
