import { jsonError, jsonOk } from "@/lib/api/json";
import { analyzeLearningGoal } from "@/lib/llm/structured";
import { learningGoalIntakeRequestSchema } from "@/lib/llm/types";

export async function POST(request: Request) {
  try {
    const body = learningGoalIntakeRequestSchema.parse(await request.json());
    const intake = await analyzeLearningGoal(body);

    return jsonOk(intake);
  } catch (error) {
    return jsonError(error);
  }
}
