import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  savedLearningPlanSchema,
  type SavedLearningPlan
} from "@/lib/learning-plan/schema";

const SAVED_PLAN_DIR = path.join(process.cwd(), "data");
const SAVED_PLAN_FILE = path.join(SAVED_PLAN_DIR, "saved-learning-plan.json");

export async function readSavedLearningPlan(): Promise<SavedLearningPlan | null> {
  try {
    const content = await readFile(SAVED_PLAN_FILE, "utf8");
    return savedLearningPlanSchema.parse(JSON.parse(content));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return null;
    }

    throw error;
  }
}

export async function writeSavedLearningPlan(payload: SavedLearningPlan): Promise<void> {
  await mkdir(SAVED_PLAN_DIR, { recursive: true });
  await writeFile(SAVED_PLAN_FILE, JSON.stringify(payload, null, 2), "utf8");
}

export function getSavedLearningPlanFilePath() {
  return SAVED_PLAN_FILE;
}
