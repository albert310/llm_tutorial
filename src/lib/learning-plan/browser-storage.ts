import { z } from "zod";
import {
  savedLearningPlanSchema,
  type SavedLearningPlan
} from "@/lib/learning-plan/schema";

const LEARNING_PLAN_STORAGE_KEY = "llm_tutorial.learning_plans";

export const storedLearningPlanSchema = savedLearningPlanSchema.extend({
  id: z.string().min(1)
});

const storedLearningPlansSchema = z.array(storedLearningPlanSchema);

export type StoredLearningPlan = z.infer<typeof storedLearningPlanSchema>;

function sortStoredLearningPlans(plans: StoredLearningPlan[]) {
  return [...plans].sort((left, right) => {
    const leftTimestamp = Date.parse(left.savedAt);
    const rightTimestamp = Date.parse(right.savedAt);

    return rightTimestamp - leftTimestamp;
  });
}

export function readStoredLearningPlans(): StoredLearningPlan[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const rawValue = window.localStorage.getItem(LEARNING_PLAN_STORAGE_KEY);
    if (!rawValue) {
      return [];
    }

    return sortStoredLearningPlans(storedLearningPlansSchema.parse(JSON.parse(rawValue)));
  } catch (error) {
    console.error("[learning-plan-local-storage-read-error]", error);
    return [];
  }
}

export function writeStoredLearningPlans(plans: StoredLearningPlan[]) {
  const normalizedPlans = sortStoredLearningPlans(plans);

  window.localStorage.setItem(LEARNING_PLAN_STORAGE_KEY, JSON.stringify(normalizedPlans));

  return normalizedPlans;
}

export function upsertStoredLearningPlan(
  plan: SavedLearningPlan & { id: string }
): StoredLearningPlan[] {
  const normalizedPlan = storedLearningPlanSchema.parse(plan);
  const currentPlans = readStoredLearningPlans().filter(
    (candidate) => candidate.id !== normalizedPlan.id
  );

  return writeStoredLearningPlans([normalizedPlan, ...currentPlans]);
}
