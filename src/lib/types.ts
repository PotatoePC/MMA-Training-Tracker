export type SessionType = "strength" | "cardio" | "grappling" | "striking";
export type ExerciseMode = "reps" | "isometric";

export interface ExerciseSet {
  id: string;
  weightKg: number;
  reps?: number;
  timeSeconds?: number;
}

export interface StrengthExercise {
  id: string;
  name: string;
  mode?: ExerciseMode;
  sets: ExerciseSet[];
  rpe?: number; // legacy read-only; no longer collected or displayed in UI
}

export interface StrengthSessionData {
  exercises: StrengthExercise[];
  rpe?: number; // legacy read-only; no longer collected or displayed in UI
}

export interface TemplateExercise {
  id: string;
  name: string;
  mode: ExerciseMode;
  targetSets: number;
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  description?: string;
  exercises: TemplateExercise[];
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
}

export type RunKind =
  | "easy"
  | "tempo"
  | "intervals"
  | "long"
  | "race"
  | "recovery";

export interface RunSplit {
  id: string;
  label: string;
  distanceKm?: number;
  durationSeconds: number;
}

export interface CardioSessionData {
  cardioType: string;
  durationMinutes: number;
  durationSeconds?: number;
  runMode: boolean;
  runKind?: RunKind;
  distanceKm?: number;
  avgHeartRate?: number;
  elevationGainM?: number;
  cadenceSpm?: number;
  splits?: RunSplit[];
  stravaActivityId?: number;
  source?: "manual" | "strava";
  notes?: string;
}

export interface CombatSessionData {
  feltRating: number;
  learned: string;
  improvements: string;
}

export interface TrainingSession {
  id: string;
  date: string; // YYYY-MM-DD
  type: SessionType;
  createdAt: string;
  updatedAt?: string;
  strength?: StrengthSessionData;
  cardio?: CardioSessionData;
  combat?: CombatSessionData;
}

export type RingMetricId =
  | "weekly_sessions"
  | "strength_sets"
  | "cardio_km"
  | "cardio_minutes"
  | "combat_sessions"
  | "strength_volume_kg"
  | "isometric_seconds";

export interface RingConfig {
  id: RingMetricId;
  target: number;
}

export interface UserProfile {
  displayName: string;
  onboardingCompleted: boolean;
  rings: [RingConfig, RingConfig, RingConfig];
}

export interface AppData {
  sessions: TrainingSession[];
  customExercises: string[];
  customCardioTypes: string[];
  isometricExercises?: string[];
  templates?: WorkoutTemplate[];
  profile?: UserProfile;
  version: number;
}

export const SESSION_COLORS: Record<
  SessionType,
  { bg: string; text: string; dot: string; border: string; label: string; hex: string }
> = {
  strength: {
    bg: "bg-lime-500/15",
    text: "text-lime-300",
    dot: "bg-lime-400",
    border: "border-lime-500/35",
    label: "Strength",
    hex: "#a8f014",
  },
  cardio: {
    bg: "bg-sky-500/15",
    text: "text-sky-300",
    dot: "bg-sky-400",
    border: "border-sky-500/35",
    label: "Cardio",
    hex: "#1ab8ff",
  },
  grappling: {
    bg: "bg-rose-500/15",
    text: "text-rose-300",
    dot: "bg-rose-400",
    border: "border-rose-500/35",
    label: "Grappling",
    hex: "#e06d9f",
  },
  striking: {
    bg: "bg-red-500/15",
    text: "text-red-300",
    dot: "bg-red-400",
    border: "border-red-500/35",
    label: "Striking",
    hex: "#fa4d56",
  },
};

export const DEFAULT_EXERCISES = [
  "Barbell Back Squat",
  "Bench Press",
  "Deadlift",
  "Overhead Press",
  "Pull-Ups",
  "Romanian Deadlift",
  "Barbell Row",
  "Front Squat",
];

export const DEFAULT_CARDIO_TYPES = [
  "5k Run",
  "1k Intervals",
  "Home Route",
  "Assault Bike",
  "Rowing Erg",
  "Road Work",
];
