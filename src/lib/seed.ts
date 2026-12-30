import type { AppData, TrainingSession } from "./types";
import { DEFAULT_CARDIO_TYPES, DEFAULT_EXERCISES } from "./types";
import { DEFAULT_USER_PROFILE, normalizeUserProfile } from "./rings";

export const SEED_SESSIONS: TrainingSession[] = [];

export function createSeedData(): AppData {
  return {
    sessions: [],
    customExercises: [...DEFAULT_EXERCISES],
    customCardioTypes: [...DEFAULT_CARDIO_TYPES],
    isometricExercises: [],
    templates: [],
    profile: normalizeUserProfile(DEFAULT_USER_PROFILE),
    version: 1,
  };
}
