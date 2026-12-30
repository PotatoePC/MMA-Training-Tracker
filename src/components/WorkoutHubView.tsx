"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardList,
  ClipboardPlus,
  Copy,
  Dumbbell,
  Flame,
  Footprints,
  LayoutGrid,
  Minus,
  Pencil,
  Play,
  Plus,
  Repeat,
  Shield,
  Swords,
  Timer,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  DEFAULT_EXERCISES,
  type ExerciseMode,
  type SessionType,
  type TemplateExercise,
  type WorkoutTemplate,
} from "@/lib/types";
import { generateId } from "@/lib/formulas";
import { dedupeExerciseNames, normalizeExerciseKey } from "@/lib/exercises";
import {
  MAX_TARGET_SETS,
  MIN_TARGET_SETS,
  clampTargetSets,
  duplicateTemplate,
} from "@/lib/templates";

export interface WorkoutHubViewProps {
  templates: WorkoutTemplate[];
  customExercises: string[];
  isometricExercises?: string[];
  displayName?: string;
  onOpenSettings: () => void;
  onQuickStart: (type: SessionType) => void;
  onLaunchTemplate: (template: WorkoutTemplate) => void;
  onSaveTemplate: (template: WorkoutTemplate) => void;
  onDeleteTemplate: (id: string) => void;
}

type FilterKey = "all" | "strength" | "templates" | "cardio" | "combat";

interface FilterDef {
  id: FilterKey;
  label: string;
  Icon: typeof LayoutGrid;
}

const FILTER_OPTIONS: FilterDef[] = [
  { id: "all", label: "All", Icon: LayoutGrid },
  { id: "strength", label: "Strength", Icon: Dumbbell },
  { id: "templates", label: "Templates", Icon: ClipboardList },
  { id: "cardio", label: "Cardio", Icon: Footprints },
  { id: "combat", label: "Combat", Icon: Swords },
];

function formatLastUsedShort(iso?: string): string {
  if (!iso) return "READY";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "READY";

  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);

  if (diffDays <= 0) return "TODAY";
  if (diffDays === 1) return "YESTERDAY";
  if (diffDays < 7) return `${diffDays}D AGO`;

  return date
    .toLocaleDateString(undefined, { month: "short", day: "numeric" })
    .toUpperCase();
}

interface DraftExercise {
  id: string;
  name: string;
  mode: ExerciseMode;
  targetSets: number;
  notes: string;
}

interface WorkoutRowProps {
  title: string;
  subtitle: string;
  wash: string;
  accent: string;
  borderTint: string;
  icon: React.ReactNode;
  onCardClick: () => void;
  onPlayClick: () => void;
  playAriaLabel: string;
  footer?: React.ReactNode;
}

function WorkoutRowCard({
  title,
  subtitle,
  wash,
  accent,
  borderTint,
  icon,
  onCardClick,
  onPlayClick,
  playAriaLabel,
  footer,
}: WorkoutRowProps) {
  return (
    <m.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, scale: 0.98 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden rounded-[24px] transition-[filter] duration-150 hover:brightness-105"
      style={{
        backgroundColor: wash,
        border: `1px solid ${borderTint}`,
      }}
    >
      <div className="flex min-h-[82px] w-full items-center gap-3 px-5 py-4">
        <m.button
          type="button"
          whileTap={{ scale: 0.985 }}
          onClick={onCardClick}
          className="flex min-w-0 flex-1 items-center gap-4 rounded-[16px] text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--lime-active)]/60"
        >
          {/* Left icon (clean container-free placement matching Apple Fitness) */}
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center"
            style={{ color: accent }}
          >
            {icon}
          </span>

          {/* Center text */}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-[17px] font-bold leading-snug tracking-[-0.015em] text-[var(--ink-primary)] sm:text-[18px]">
              {title}
            </span>
            <span
              className="mt-0.5 block truncate font-mono text-[11px] font-medium uppercase tracking-[0.05em] tabular-nums sm:text-[12px]"
              style={{ color: accent }}
            >
              {subtitle}
            </span>
          </span>
        </m.button>

        {/* Right solid circular Play button (sibling, never nested) */}
        <m.button
          type="button"
          whileTap={{ scale: 0.9 }}
          whileHover={{ scale: 1.06 }}
          onClick={onPlayClick}
          aria-label={playAriaLabel}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-on-neon)] shadow-[0_6px_18px_rgba(6,8,12,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--lime-active)]/70"
          style={{ backgroundColor: accent }}
        >
          <Play className="h-[18px] w-[18px] translate-x-[1px] fill-current stroke-current" />
        </m.button>
      </div>

      <AnimatePresence initial={false}>{footer}</AnimatePresence>
    </m.div>
  );
}

export function WorkoutHubView({
  templates,
  customExercises,
  isometricExercises = [],
  displayName,
  onOpenSettings,
  onQuickStart,
  onLaunchTemplate,
  onSaveTemplate,
  onDeleteTemplate,
}: WorkoutHubViewProps) {
  const userInitial = useMemo(() => {
    const trimmed = displayName?.trim();
    return trimmed ? trimmed.charAt(0).toUpperCase() : "";
  }, [displayName]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedTemplateId, setExpandedTemplateId] = useState<string | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline create / edit template state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [draftName, setDraftName] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([]);
  const [customName, setCustomName] = useState("");
  const [customMode, setCustomMode] = useState<ExerciseMode>("reps");
  const [formError, setFormError] = useState<string | null>(null);

  const isoKeys = useMemo(
    () => new Set(isometricExercises.map((n) => normalizeExerciseKey(n))),
    [isometricExercises]
  );

  const availableExercises = useMemo(
    () => dedupeExerciseNames([...DEFAULT_EXERCISES, ...customExercises]),
    [customExercises]
  );

  const sortedTemplates = useMemo(
    () =>
      [...templates].sort((a, b) => {
        const aTime =
          Date.parse(a.lastUsedAt ?? a.updatedAt ?? a.createdAt) || 0;
        const bTime =
          Date.parse(b.lastUsedAt ?? b.updatedAt ?? b.createdAt) || 0;
        return bTime - aTime;
      }),
    [templates]
  );

  const openNewTemplate = () => {
    setEditingTemplateId(null);
    setDraftName("");
    setDraftDescription("");
    setDraftExercises([]);
    setCustomName("");
    setCustomMode("reps");
    setFormError(null);
    setIsEditorOpen(true);
    setExpandedTemplateId(null);
    setConfirmDeleteId(null);
  };

  const openEditTemplate = (template: WorkoutTemplate) => {
    setEditingTemplateId(template.id);
    setDraftName(template.name);
    setDraftDescription(template.description ?? "");
    setDraftExercises(
      template.exercises.map((ex) => ({
        id: ex.id || generateId(),
        name: ex.name,
        mode: ex.mode === "isometric" ? "isometric" : "reps",
        targetSets: clampTargetSets(ex.targetSets),
        notes: ex.notes ?? "",
      }))
    );
    setCustomName("");
    setCustomMode("reps");
    setFormError(null);
    setIsEditorOpen(true);
    setConfirmDeleteId(null);
  };

  const closeEditor = () => {
    setIsEditorOpen(false);
    setEditingTemplateId(null);
    setFormError(null);
  };

  const addDraftExercise = (name: string, explicitMode?: ExerciseMode) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = normalizeExerciseKey(trimmed);
    const exists = draftExercises.some(
      (ex) => normalizeExerciseKey(ex.name) === key
    );
    if (exists) return;

    const detectedMode: ExerciseMode =
      explicitMode ?? (isoKeys.has(key) ? "isometric" : "reps");

    setDraftExercises((prev) => [
      ...prev,
      {
        id: generateId(),
        name: trimmed,
        mode: detectedMode,
        targetSets: 3,
        notes: "",
      },
    ]);
    setFormError(null);
  };

  const handleAddCustomExercise = () => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    addDraftExercise(trimmed, customMode);
    setCustomName("");
  };

  const updateDraftExercise = (
    id: string,
    patch: Partial<Pick<DraftExercise, "mode" | "targetSets" | "notes">>
  ) => {
    setDraftExercises((prev) =>
      prev.map((ex) => (ex.id === id ? { ...ex, ...patch } : ex))
    );
  };

  const moveDraftExercise = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= draftExercises.length) return;
    setDraftExercises((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  const removeDraftExercise = (id: string) => {
    setDraftExercises((prev) => prev.filter((ex) => ex.id !== id));
  };

  const handleSaveDraft = () => {
    const name = draftName.trim();
    if (!name) {
      setFormError("Give this template a name.");
      return;
    }
    if (draftExercises.length === 0) {
      setFormError("Add at least one exercise.");
      return;
    }

    const now = new Date().toISOString();
    const existing = editingTemplateId
      ? templates.find((t) => t.id === editingTemplateId)
      : undefined;

    const exercises: TemplateExercise[] = draftExercises.map((ex) => {
      const trimmedNotes = ex.notes.trim();
      return {
        id: ex.id,
        name: ex.name.trim(),
        mode: ex.mode,
        targetSets: clampTargetSets(ex.targetSets),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      };
    });

    const trimmedDesc = draftDescription.trim();
    const saved: WorkoutTemplate = {
      id: existing ? existing.id : generateId(),
      name,
      ...(trimmedDesc ? { description: trimmedDesc } : {}),
      exercises,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      ...(existing?.lastUsedAt ? { lastUsedAt: existing.lastUsedAt } : {}),
    };

    onSaveTemplate(saved);
    closeEditor();
    setExpandedTemplateId(null);
  };

  const handleDuplicateTemplate = (template: WorkoutTemplate) => {
    const copy = duplicateTemplate(template);
    onSaveTemplate(copy);
    setExpandedTemplateId(null);
    setConfirmDeleteId(null);
  };

  const showStrength = filter === "all" || filter === "strength";
  const showCardio = filter === "all" || filter === "cardio";
  const showCombat = filter === "all" || filter === "combat";
  const showTemplates =
    filter === "all" || filter === "templates" || filter === "strength";

  return (
    <div className="mx-auto w-full max-w-[520px] px-4 pt-5 pb-[calc(98px+env(safe-area-inset-bottom))] lg:max-w-[920px] lg:px-6 lg:pt-8">
      {/* Header */}
      <header className="mb-4 flex items-center justify-between gap-3 lg:mb-5">
        <h1 className="font-display text-[32px] font-extrabold leading-[1.06] tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[34px]">
          Workout
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openNewTemplate}
            aria-label="Create new workout template"
            className="liquid-glass-btn h-10 w-10 text-[var(--ink-primary)]"
          >
            <Plus className="h-[19px] w-[19px] stroke-[2.2]" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open profile and settings"
            className="liquid-glass-btn h-10 w-10 text-[14px] font-bold text-[var(--ink-primary)]"
          >
            {userInitial ? (
              <span className="font-display">{userInitial}</span>
            ) : (
              <User className="h-[18px] w-[18px] stroke-[2]" />
            )}
          </button>
        </div>
      </header>

      {/* 2-Up Quick Control Cards */}
      <div className="grid grid-cols-2 gap-3">
        <m.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={() => onQuickStart("strength")}
          className="flex flex-col items-center justify-center rounded-[22px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-3.5 text-center transition-colors hover:bg-[var(--bg-hover)]"
        >
          <Dumbbell className="h-[19px] w-[19px] text-[var(--lime-active)]" />
          <span className="mt-1.5 font-display text-[14px] font-semibold leading-tight text-[var(--ink-primary)]">
            Quick Start
          </span>
          <span className="mt-0.5 text-[12px] font-medium text-[var(--ink-muted)]">
            Log instantly
          </span>
        </m.button>

        <m.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={openNewTemplate}
          className="flex flex-col items-center justify-center rounded-[22px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-3.5 text-center transition-colors hover:bg-[var(--bg-hover)]"
        >
          <ClipboardPlus className="h-[19px] w-[19px] text-[var(--ink-primary)]" />
          <span className="mt-1.5 font-display text-[14px] font-semibold leading-tight text-[var(--ink-primary)]">
            New Template
          </span>
          <span className="mt-0.5 text-[12px] font-medium text-[var(--ink-muted)]">
            Save a plan
          </span>
        </m.button>
      </div>

      {/* Horizontal Scrollable Filter Pill Strip */}
      <nav
        aria-label="Workout filters"
        className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1"
      >
        {FILTER_OPTIONS.map(({ id, label, Icon }) => {
          const active = filter === id;
          return (
            <m.button
              key={id}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => setFilter(id)}
              aria-pressed={active}
              className={`inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                active
                  ? "bg-[var(--lime-active)] text-[var(--ink-on-neon)]"
                  : "border border-[var(--line-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]/90 hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Icon className="h-[14px] w-[14px] stroke-[2.2]" />
              <span>{label}</span>
            </m.button>
          );
        })}
      </nav>

      {/* Inline Create / Edit Template Form */}
      <AnimatePresence initial={false}>
        {isEditorOpen && (
          <m.section
            key="template-editor"
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="squircle-card mt-4 space-y-4 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[17px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
                {editingTemplateId ? "Edit Template" : "New Template"}
              </h2>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close template editor"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={draftName}
                onChange={(e) => {
                  setDraftName(e.target.value);
                  setFormError(null);
                }}
                placeholder="Template name (e.g. Upper Power)"
                className="w-full rounded-[14px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--lime-active)]/60"
              />
              <input
                type="text"
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                placeholder="Short note (optional)"
                className="w-full rounded-[14px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--lime-active)]/60"
              />
            </div>

            {/* Quick-add exercise chips */}
            <div>
              <p className="mb-2 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Quick Add Exercises
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableExercises.map((exName) => {
                  const key = normalizeExerciseKey(exName);
                  const isSelected = draftExercises.some(
                    (d) => normalizeExerciseKey(d.name) === key
                  );
                  const isIso = isoKeys.has(key);
                  return (
                    <button
                      key={exName}
                      type="button"
                      disabled={isSelected}
                      onClick={() => addDraftExercise(exName)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                        isSelected
                          ? "cursor-default border-[var(--line-subtle)] bg-[var(--bg-elevated)]/40 text-[var(--ink-muted)] line-through"
                          : isIso
                            ? "border-amber-400/35 bg-amber-400/12 text-amber-300 hover:bg-amber-400/20"
                            : "border-sky-400/30 bg-sky-400/12 text-sky-300 hover:bg-sky-400/20"
                      }`}
                    >
                      {isIso ? (
                        <Timer className="h-3 w-3 shrink-0" />
                      ) : (
                        <Repeat className="h-3 w-3 shrink-0" />
                      )}
                      <span>{exName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom exercise input + mode toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomExercise();
                  }
                }}
                placeholder="Add custom exercise…"
                className="min-w-[160px] flex-1 rounded-[14px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--lime-active)]/60"
              />
              <div className="inline-flex rounded-[12px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] p-0.5">
                <button
                  type="button"
                  onClick={() => setCustomMode("reps")}
                  className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${
                    customMode === "reps"
                      ? "bg-sky-400/20 text-sky-300"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Repeat className="h-3 w-3" />
                  Reps
                </button>
                <button
                  type="button"
                  onClick={() => setCustomMode("isometric")}
                  className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold transition-colors ${
                    customMode === "isometric"
                      ? "bg-amber-400/20 text-amber-300"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <Timer className="h-3 w-3" />
                  Hold
                </button>
              </div>
              <button
                type="button"
                onClick={handleAddCustomExercise}
                className="inline-flex h-9 items-center gap-1 rounded-[12px] bg-[var(--bg-hover)] px-3 text-[13px] font-semibold text-[var(--ink-primary)] hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {/* Draft Exercise List */}
            {draftExercises.length > 0 && (
              <div className="space-y-2">
                {draftExercises.map((ex, idx) => (
                  <div
                    key={ex.id}
                    className="rounded-[16px] border border-[var(--line-subtle)] bg-[var(--bg-elevated)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate font-display text-[14px] font-semibold text-[var(--ink-primary)]">
                          {ex.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateDraftExercise(ex.id, {
                              mode: ex.mode === "reps" ? "isometric" : "reps",
                            })
                          }
                          aria-label={`Toggle mode for ${ex.name}`}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            ex.mode === "isometric"
                              ? "bg-amber-400/18 text-amber-300"
                              : "bg-sky-400/18 text-sky-300"
                          }`}
                        >
                          {ex.mode === "isometric" ? (
                            <Timer className="h-3 w-3" />
                          ) : (
                            <Repeat className="h-3 w-3" />
                          )}
                          {ex.mode === "isometric" ? "Hold" : "Reps"}
                        </button>

                        <button
                          type="button"
                          onClick={() => moveDraftExercise(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${ex.name} up`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveDraftExercise(idx, 1)}
                          disabled={idx === draftExercises.length - 1}
                          aria-label={`Move ${ex.name} down`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeDraftExercise(ex.id)}
                          aria-label={`Remove ${ex.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-red-400/80 hover:bg-red-500/15 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {/* Target Sets Stepper 1–12 */}
                      <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-card)] px-1.5 py-0.5">
                        <button
                          type="button"
                          aria-label={`Decrease sets for ${ex.name}`}
                          onClick={() =>
                            updateDraftExercise(ex.id, {
                              targetSets: Math.max(
                                MIN_TARGET_SETS,
                                ex.targetSets - 1
                              ),
                            })
                          }
                          disabled={ex.targetSets <= MIN_TARGET_SETS}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[52px] text-center font-mono text-[12px] font-medium tabular-nums text-[var(--ink-primary)]">
                          {ex.targetSets} {ex.targetSets === 1 ? "set" : "sets"}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase sets for ${ex.name}`}
                          onClick={() =>
                            updateDraftExercise(ex.id, {
                              targetSets: Math.min(
                                MAX_TARGET_SETS,
                                ex.targetSets + 1
                              ),
                            })
                          }
                          disabled={ex.targetSets >= MAX_TARGET_SETS}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={ex.notes}
                        onChange={(e) =>
                          updateDraftExercise(ex.id, { notes: e.target.value })
                        }
                        placeholder="Cue or note (optional)"
                        className="min-w-[140px] flex-1 rounded-full border border-[var(--line-subtle)] bg-[var(--bg-card)] px-3 py-1 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--lime-active)]/50"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {formError && (
              <p className="text-[13px] font-medium text-red-400">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeEditor}
                className="rounded-full border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-[13px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--lime-active)] px-5 py-2 text-[13px] font-bold text-[var(--ink-on-neon)] transition-colors hover:bg-[var(--lime-hover)]"
              >
                <Check className="h-4 w-4 stroke-[2.5]" />
                {editingTemplateId ? "Save Changes" : "Save Template"}
              </button>
            </div>
          </m.section>
        )}
      </AnimatePresence>

      {/* Full-Width Color-Tinted Workout Row Cards */}
      <div className="mt-4 space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        <AnimatePresence mode="popLayout">
          {showStrength && (
            <WorkoutRowCard
              key="row-strength"
              title="Strength — Quick Start"
              subtitle="WEIGHTS · ISOMETRICS · AUTO-SAVE"
              wash="var(--wash-lime)"
              accent="#a8f014"
              borderTint="rgba(168, 240, 20, 0.14)"
              icon={<Dumbbell className="h-7 w-7 stroke-[2]" />}
              onCardClick={() => onQuickStart("strength")}
              onPlayClick={() => onQuickStart("strength")}
              playAriaLabel="Start strength workout"
            />
          )}

          {showCardio && (
            <WorkoutRowCard
              key="row-cardio"
              title="Outdoor Run / Cardio"
              subtitle="PACE · SPLITS · STRAVA"
              wash="var(--wash-cyan)"
              accent="#1ab8ff"
              borderTint="rgba(26, 184, 255, 0.16)"
              icon={<Footprints className="h-7 w-7 stroke-[2]" />}
              onCardClick={() => onQuickStart("cardio")}
              onPlayClick={() => onQuickStart("cardio")}
              playAriaLabel="Start run or cardio session"
            />
          )}

          {showCombat && (
            <WorkoutRowCard
              key="row-grappling"
              title="Grappling"
              subtitle="BJJ · WRESTLING JOURNAL"
              wash="var(--wash-rose)"
              accent="#e06d9f"
              borderTint="rgba(224, 109, 159, 0.16)"
              icon={<Shield className="h-7 w-7 stroke-[2]" />}
              onCardClick={() => onQuickStart("grappling")}
              onPlayClick={() => onQuickStart("grappling")}
              playAriaLabel="Start grappling session"
            />
          )}

          {showCombat && (
            <WorkoutRowCard
              key="row-striking"
              title="Striking"
              subtitle="BOXING · MUAY THAI JOURNAL"
              wash="var(--wash-coral)"
              accent="#fa4d56"
              borderTint="rgba(250, 77, 86, 0.16)"
              icon={<Flame className="h-7 w-7 stroke-[2]" />}
              onCardClick={() => onQuickStart("striking")}
              onPlayClick={() => onQuickStart("striking")}
              playAriaLabel="Start striking session"
            />
          )}

          {showTemplates &&
            sortedTemplates.map((template) => {
              const hasIso = template.exercises.some(
                (ex) => ex.mode === "isometric"
              );
              const totalSets = template.exercises.reduce(
                (sum, ex) => sum + Math.max(1, ex.targetSets),
                0
              );
              const wash = hasIso ? "var(--wash-gold)" : "var(--wash-lime)";
              const accent = hasIso ? "#ffd426" : "#a8f014";
              const borderTint = hasIso
                ? "rgba(255, 212, 38, 0.16)"
                : "rgba(168, 240, 20, 0.14)";
              const isExpanded = expandedTemplateId === template.id;
              const isConfirmingDelete = confirmDeleteId === template.id;

              const subtitle = `${template.exercises.length} EX · ${totalSets} SETS · ${formatLastUsedShort(
                template.lastUsedAt
              )}`;

              return (
                <WorkoutRowCard
                  key={`tpl-${template.id}`}
                  title={template.name}
                  subtitle={subtitle}
                  wash={wash}
                  accent={accent}
                  borderTint={borderTint}
                  icon={
                    hasIso ? (
                      <Timer className="h-7 w-7 stroke-[2]" />
                    ) : (
                      <ClipboardList className="h-7 w-7 stroke-[2]" />
                    )
                  }
                  onCardClick={() => {
                    setExpandedTemplateId((prev) =>
                      prev === template.id ? null : template.id
                    );
                    setConfirmDeleteId(null);
                  }}
                  onPlayClick={() => onLaunchTemplate(template)}
                  playAriaLabel={`Start ${template.name}`}
                  footer={
                    isExpanded ? (
                      <m.div
                        key={`tpl-actions-${template.id}`}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden border-t border-[var(--line-subtle)]"
                      >
                        <div className="space-y-2.5 px-5 py-3">
                          {template.description && (
                            <p className="text-[13px] text-[var(--ink-secondary)]">
                              {template.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1.5">
                            {template.exercises.map((ex) => (
                              <span
                                key={ex.id}
                                className="rounded-full bg-[var(--bg-canvas)]/45 px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
                              >
                                {ex.name} · {ex.targetSets}
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => openEditTemplate(template)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-canvas)]/50 px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]/75"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateTemplate(template)}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-canvas)]/50 px-3 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]/75"
                            >
                              <Copy className="h-3.5 w-3.5" />
                              Duplicate
                            </button>

                            {isConfirmingDelete ? (
                              <div className="ml-auto flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTemplate(template.id);
                                    setConfirmDeleteId(null);
                                    setExpandedTemplateId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full bg-red-500/25 px-3 py-1.5 text-[12px] font-semibold text-red-300 hover:bg-red-500/35"
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-full bg-[var(--bg-canvas)]/45 px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(template.id)}
                                className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-canvas)]/40 px-3 py-1.5 text-[12px] font-semibold text-red-300/90 hover:bg-red-500/20"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </m.div>
                    ) : null
                  }
                />
              );
            })}
        </AnimatePresence>

        {/* Clean empty state when filtering to Templates with none saved yet */}
        {filter === "templates" && sortedTemplates.length === 0 && (
          <div className="squircle-card col-span-full flex flex-col items-center justify-center px-6 py-10 text-center">
            <ClipboardList className="h-8 w-8 text-[var(--ink-muted)]" />
            <p className="mt-2.5 font-display text-[16px] font-semibold text-[var(--ink-primary)]">
              No saved templates yet
            </p>
            <p className="mt-1 max-w-xs text-[13px] text-[var(--ink-secondary)]">
              Save your go-to lifting or conditioning splits to launch them in
              one tap.
            </p>
            <button
              type="button"
              onClick={openNewTemplate}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--lime-active)] px-4 py-2 text-[13px] font-bold text-[var(--ink-on-neon)] hover:bg-[var(--lime-hover)]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Create Template
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
